"use client";
import { useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { RefreshCw, Sparkles, Square } from "@/components/icons";
import { Controls, CopyButton, DownloadButton, ErrorText, Field, fmt, PaneHeader, Segmented, chipClass, type ToolProps } from "./kit";
import { classifyError, pageLang, readStream } from "./_ai-writing/ai";
import { FallbackStatus, useAiWithFallback } from "./_ai-writing/gen";
import { WRITER_PROMPT } from "./_ai-writing/samples";
import { words } from "./_ai-writing/text";
import { TextInput } from "./_ai-writing/TextInput";
import { aiErrorText, GeminiSwitch, useGeminiChoice } from "./_tk-ai/engine";

type Tone = "formal" | "neutral" | "casual";
type Len = "short" | "medium" | "long";
type Format = "plain-text" | "markdown";
const KINDS = ["email", "reply", "post", "paragraph", "blogIntro", "product", "bio", "coverLetter", "story", "other"] as const;
type Kind = (typeof KINDS)[number];

// Task context for the model (English instructions to the model, not UI text).
const KIND_CONTEXT: Record<Kind, string> = {
  email: "The output is an email. Include a greeting, a clear body and a sign-off. Do not invent a subject line unless asked.",
  reply: "The output is a reply to a message. Answer the points directly.",
  post: "The output is a social media post. Hook the reader in the first line. Use short paragraphs. No hashtags unless asked.",
  paragraph: "The output is a single well-structured paragraph.",
  blogIntro: "The output is the introduction to a blog post. Open with a hook and end by saying what the reader will learn.",
  product: "The output is a product description for an online shop. Lead with the main benefit, then key features.",
  bio: "The output is a short professional bio written in the third person unless asked otherwise.",
  coverLetter: "The output is a cover letter for a job application.",
  story: "The output is a short story.",
  other: "",
};
const SYSTEM = "You are a writing assistant. Write exactly what the user asks for. Reply with only the requested text: no preamble, no notes, no options.";
const LEN_WORDS: Record<Len, string> = { short: "under 100 words", medium: "about 150 to 250 words", long: "about 300 to 500 words" };

export default function AiWriter({ t, c }: ToolProps) {
  const [prompt, setPrompt] = useState(WRITER_PROMPT);
  const [kind, setKind] = useState<Kind>("email");
  const [tone, setTone] = useState<Tone>("neutral");
  const [len, setLen] = useState<Len>("short");
  const [format, setFormat] = useState<Format>("plain-text");
  const [context, setContext] = useState("");
  const [drafts, setDrafts] = useState<string[]>([]);
  const [cur, setCur] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);

  const opts = useMemo(() => ({ tone, length: len, format, sharedContext: KIND_CONTEXT[kind] || undefined, outputLanguage: pageLang() }), [tone, len, format, kind]);
  const ai = useAiWithFallback("Writer", opts, SYSTEM);
  // Optional second engine: Gemini with the user's own key (more capable, any browser; text goes to Google).
  const g = useGeminiChoice(!!ai.active, ai.checking, true);

  async function run() {
    setErr(null);
    if (!prompt.trim() || !g.ready) return;
    const ac = new AbortController();
    abort.current = ac;
    setBusy(true);
    const idx = drafts.length;
    setDrafts((d) => [...d, ""].slice(-8));
    setCur(Math.min(idx, 7));
    const write = (s: string) =>
      setDrafts((d) => {
        const n = [...d];
        n[n.length - 1] = s;
        return n;
      });
    try {
      if (g.on) {
        const lines = [
          prompt.trim(),
          "",
          KIND_CONTEXT[kind],
          `Tone: ${tone}. Length: ${LEN_WORDS[len]}. Format: ${format === "markdown" ? "Markdown" : "plain text, no Markdown"}. Write in the language of the request.`,
          context.trim() ? `Background: ${context.trim()}` : "",
        ];
        await g.run({ system: SYSTEM, prompt: lines.filter(Boolean).join("\n"), temperature: 0.8, signal: ac.signal, onText: write });
      } else if (ai.active === "primary") {
        const w = await ai.p.get();
        await readStream(w.writeStreaming(prompt, { context: context.trim() || undefined, signal: ac.signal }), write);
      } else {
        const s = await ai.lm.get();
        const session = typeof s.clone === "function" ? await s.clone() : s;
        const lines = [
          prompt.trim(),
          "",
          KIND_CONTEXT[kind],
          `Tone: ${tone}. Length: ${LEN_WORDS[len]}. Format: ${format === "markdown" ? "Markdown" : "plain text, no Markdown"}.`,
          context.trim() ? `Background: ${context.trim()}` : "",
        ];
        await readStream(session.promptStreaming(lines.filter(Boolean).join("\n"), { signal: ac.signal }), write);
        if (session !== s) session.destroy?.();
      }
    } catch (e) {
      const k = classifyError(e);
      if (k.kind !== "aborted" && !ac.signal.aborted) {
        setErr(g.on ? aiErrorText(e, t) : k.kind === "activation" ? t.aiNeedsClick : k.kind === "quota" ? t.aiTooLong : fmt(t.aiFailed, { msg: k.message }));
        setDrafts((d) => (d[d.length - 1] ? d : d.slice(0, -1)));
      }
    } finally {
      setBusy(false);
      abort.current = null;
    }
  }

  const out = drafts[cur] ?? "";
  const n = useMemo(() => words(out).length, [out]);

  return (
    <div className="space-y-4">
      <Controls>
        <Select label={t.kind} value={kind} onChange={(v) => setKind(v as Kind)} containerClassName="w-48" options={KINDS.map((k) => ({ value: k, label: t[`kind_${k}`] }))} />
        <Segmented
          label={t.tone}
          showLabel
          value={tone}
          onChange={setTone}
          options={[
            { value: "formal", label: t.formal },
            { value: "neutral", label: t.neutral },
            { value: "casual", label: t.casual },
          ]}
        />
        <Segmented
          label={t.length}
          showLabel
          value={len}
          onChange={setLen}
          options={[
            { value: "short", label: t.short },
            { value: "medium", label: t.medium },
            { value: "long", label: t.long },
          ]}
        />
        <Segmented
          label={t.format}
          showLabel
          value={format}
          onChange={setFormat}
          options={[
            { value: "plain-text", label: t.plain },
            { value: "markdown", label: "Markdown" },
          ]}
        />
      </Controls>

      <GeminiSwitch g={g} t={t} c={c}>
        <FallbackStatus t={t} primary="Writer" ai={ai} onDownload={() => (ai.active === "lm" ? ai.lm : ai.p).get().catch(() => {})} />
      </GeminiSwitch>

      <TextInput value={prompt} set={setPrompt} c={c} label={t.prompt} openLabel={t.openFile} placeholder={t.promptPh} example={WRITER_PROMPT} exampleLabel={t.example} />
      <Field label={t.context} hint={t.contextHint}>
        <Input value={context} onChange={(e) => setContext(e.target.value)} placeholder={t.contextPh} dir="auto" aria-label={t.context} />
      </Field>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="primary" className="gap-1.5" isLoading={busy} disabled={!prompt.trim() || busy || !g.ready} onClick={run}>
          {drafts.length ? <RefreshCw size={15} aria-hidden="true" /> : <Sparkles size={15} aria-hidden="true" />}
          {drafts.length ? t.another : t.write}
        </Button>
        {busy && (
          <Button type="button" variant="secondary" className="gap-1.5" onClick={() => abort.current?.abort()}>
            <Square size={15} aria-hidden="true" />
            {t.stop}
          </Button>
        )}
      </div>
      <ErrorText msg={err} />

      {drafts.length > 0 && (
        <div className="min-w-0">
          <PaneHeader label={fmt(t.draftWords, { n })} htmlFor="writer-out">
            <DownloadButton data={out} filename={format === "markdown" ? "draft.md" : "draft.txt"} c={c} />
            <CopyButton text={out} c={c} />
          </PaneHeader>
          {drafts.length > 1 && (
            <div className="mb-2 flex flex-wrap gap-1.5" role="tablist" aria-label={t.drafts}>
              {drafts.map((_, i) => (
                <button
                  key={i}
                  type="button"
                  role="tab"
                  aria-selected={i === cur}
                  onClick={() => setCur(i)}
                  disabled={busy}
                  className={chipClass({ active: i === cur, size: "sm" })}
                >
                  {fmt(t.draftN, { n: i + 1 })}
                </button>
              ))}
            </div>
          )}
          <textarea
            id="writer-out"
            value={out}
            onChange={(e) => setDrafts((d) => d.map((x, i) => (i === cur ? e.target.value : x)))}
            readOnly={busy}
            dir="auto"
            className="field min-h-48 max-h-[70vh] resize-y text-[15px] leading-6 [field-sizing:content]"
          />
          <p className="mt-1 text-xs text-text-tertiary">{t.editHint}</p>
        </div>
      )}
    </div>
  );
}
