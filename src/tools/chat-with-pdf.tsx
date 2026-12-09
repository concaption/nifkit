"use client";
import { useMemo, useState } from "react";
import { FileText } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { ErrorText, FileDrop, ProgressBar, fmt, formatBytes, type ToolProps } from "./kit";
import { pdfSample } from "./_pdf/sample";
import { Chat, type Msg } from "./_tk-ai/Chat";
import { AiEngine, useAi } from "./_tk-ai/engine";
import { chunkPages, topChunks, withPages, type Chunk } from "./_tk-ai/retrieve";
import { useRunner } from "./_tk-ai/ui";

// How much document text goes with each question. Gemini reads long context well; the on-device model has a small window.
const GEMINI_FULL = 600_000;
const GEMINI_BUDGET = 200_000;
const DEVICE_BUDGET = 3_500;
/** The open models read about 8k tokens; keep room for the question, history and answer. */
const OPEN_BUDGET = 12_000;

type Doc = { name: string; size: number; pages: number; words: number; chunks: Chunk[]; full: string };

export default function ChatWithPdf({ t, c }: ToolProps) {
  const ai = useAi({ device: true });
  const run = useRunner(t);
  const [doc, setDoc] = useState<Doc | null>(null);
  const [prog, setProg] = useState<number | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [pending, setPending] = useState<string | null>(null);

  async function open(files: File[]) {
    const f = files[0];
    if (!f) return;
    setLoadErr(null);
    setDoc(null);
    setMsgs([]);
    setProg(0);
    try {
      const { extractText } = await import("./_pdf-2/text");
      const pages = await extractText(new Uint8Array(await f.arrayBuffer()), (n, total) => setProg(n / total));
      const full = pages.map((p) => `[Page ${p.n}]\n${p.text.trim()}`).join("\n\n");
      const words = pages.reduce((s, p) => s + (p.text.match(/\S+/g)?.length ?? 0), 0);
      if (words < 5) {
        setLoadErr(t.noText);
        return;
      }
      setDoc({ name: f.name, size: f.size, pages: pages.length, words, chunks: chunkPages(pages), full });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setLoadErr(/password/i.test(msg) ? t.locked : fmt(t.readFail, { msg }));
    } finally {
      setProg(null);
    }
  }

  const sent = useMemo(() => (doc ? (ai.engine === "gemini" && doc.full.length <= GEMINI_FULL ? "all" : "parts") : "parts"), [doc, ai.engine]);

  async function ask(q: string) {
    if (!doc) return;
    const history = msgs.slice(-6);
    setMsgs((m) => [...m, { role: "user", text: q }]);
    setPending("");
    const context = sent === "all" ? doc.full : withPages(topChunks(doc.chunks, q + " " + history.map((h) => h.text).join(" ").slice(0, 300), ai.engine === "gemini" ? GEMINI_BUDGET : ai.engine === "open" ? OPEN_BUDGET : DEVICE_BUDGET));
    const r = await run.go((signal) =>
      ai.run({
        system:
          "You answer questions about a PDF document using only the document text you are given. Pages are marked [Page n]. Cite the pages you used like (p. 3). If the answer is not in the text, say so plainly. Answer in the language of the question. Be concise; use short lists where they help. Plain text, no Markdown headings.",
        prompt: `Document "${doc.name}":\n\n${context}\n\nQuestion: ${q}`,
        history,
        temperature: 0.3,
        signal,
        onText: setPending,
      }),
    );
    setPending(null);
    if (r != null) setMsgs((m) => [...m, { role: "model", text: r.trim() }]);
    else setMsgs((m) => (m[m.length - 1]?.role === "user" ? m.slice(0, -1) : m));
  }

  return (
    <div className="space-y-4">
      <AiEngine ai={ai} t={t} c={c} />
      {!doc ? (
        <>
          <FileDrop accept="application/pdf,.pdf" onFiles={open} c={c} sample={pdfSample({ pages: 3 })} sampleLabel={c.trySample} />
          {prog != null && <ProgressBar label={t.reading} value={Math.round(prog * 100)} max={100} />}
          <ErrorText msg={loadErr} />
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-border bg-surface-card px-4 py-3">
            <FileText size={20} aria-hidden="true" className="shrink-0 text-brand-primary" />
            <div className="min-w-0 flex-1 text-sm">
              <p className="truncate font-medium text-text-primary" dir="auto">
                {doc.name}
              </p>
              <p className="text-xs text-text-tertiary">
                {fmt(t.docInfo, { pages: doc.pages, words: doc.words.toLocaleString(), size: formatBytes(doc.size) })} · {sent === "all" ? t.sendsAll : t.sendsParts}
              </p>
            </div>
            <Button type="button" size="sm" variant="secondary" onClick={() => setDoc(null)} disabled={run.busy}>
              {c.change}
            </Button>
          </div>
          <Chat
            t={t}
            c={c}
            msgs={msgs}
            pending={pending}
            busy={run.busy}
            disabled={!ai.ready}
            suggestions={[t.q1, t.q2, t.q3, t.q4]}
            onSend={ask}
            onStop={run.stop}
            onClear={() => setMsgs([])}
            filename={doc.name.replace(/\.pdf$/i, "") + "-chat.md"}
          />
          <ErrorText msg={run.err} />
        </>
      )}
    </div>
  );
}
