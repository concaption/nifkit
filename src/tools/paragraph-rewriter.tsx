"use client";
import { useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ArrowLeftRight, RefreshCw, Square, Wand2 } from "@/components/icons";
import { Controls, CopyButton, DownloadButton, ErrorText, Field, fmt, PaneHeader, Segmented, type ToolProps } from "./kit";
import { classifyError, pageLang, readStream } from "./_ai-writing/ai";
import { FallbackStatus, useAiWithFallback } from "./_ai-writing/gen";
import { MiniStats } from "./_ai-writing/MiniStats";
import { ROUGH_DRAFT } from "./_ai-writing/samples";
import { words } from "./_ai-writing/text";
import { TextInput } from "./_ai-writing/TextInput";
import { aiErrorText, GeminiSwitch, useGeminiChoice } from "./_tk-ai/engine";

type Tone = "more-formal" | "as-is" | "more-casual";
type Len = "shorter" | "as-is" | "longer";

const SAMPLE = ROUGH_DRAFT.split("\n\n")[0];
const SYSTEM = "You rewrite text the user gives you. Keep the meaning, facts, names and numbers. Reply with only the rewritten text: no preamble, no quotes, no notes.";

export default function ParagraphRewriter({ t, c }: ToolProps) {
  const [text, setText] = useState(SAMPLE);
  const [tone, setTone] = useState<Tone>("more-formal");
  const [len, setLen] = useState<Len>("as-is");
  const [context, setContext] = useState("");
  const [out, setOut] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);

  const opts = useMemo(() => ({ tone, length: len, format: "plain-text", outputLanguage: pageLang() }), [tone, len]);
  const ai = useAiWithFallback("Rewriter", opts, SYSTEM);
  // Optional second engine: Gemini with the user's own key (more capable, any browser; text goes to Google).
  const g = useGeminiChoice(!!ai.active, ai.checking, true);

  const presets = [t.presetClear, t.presetSimple, t.presetPersuasive, t.presetFriendly, t.presetFlow];

  async function run() {
    setErr(null);
    if (!text.trim() || !g.ready) return;
    const ac = new AbortController();
    abort.current = ac;
    setBusy(true);
    setOut("");
    try {
      if (g.on) {
        const toneWord = tone === "more-formal" ? "more formal" : tone === "more-casual" ? "more casual" : "the same tone";
        const lenWord = len === "shorter" ? "noticeably shorter" : len === "longer" ? "noticeably longer, with more detail" : "about the same length";
        const prompt = `Rewrite the text below in its own language. Make it ${toneWord} and ${lenWord}.${context.trim() ? ` Also: ${context.trim()}.` : ""}\n\nText:\n${text}`;
        await g.run({ system: SYSTEM, prompt, temperature: 0.7, signal: ac.signal, onText: setOut });
      } else if (ai.active === "primary") {
        const r = await ai.p.get();
        await readStream(r.rewriteStreaming(text, { context: context.trim() || undefined, signal: ac.signal }), setOut);
      } else {
        const s = await ai.lm.get();
        // Each run starts from the system prompt only, so earlier rewrites do not leak into this one.
        const session = typeof s.clone === "function" ? await s.clone() : s;
        const toneWord = tone === "more-formal" ? "more formal" : tone === "more-casual" ? "more casual" : "the same tone";
        const lenWord = len === "shorter" ? "noticeably shorter" : len === "longer" ? "noticeably longer, with more detail" : "about the same length";
        const prompt = `Rewrite the text below. Make it ${toneWord} and ${lenWord}.${context.trim() ? ` Also: ${context.trim()}.` : ""}\n\nText:\n${text}`;
        await readStream(session.promptStreaming(prompt, { signal: ac.signal }), setOut);
        if (session !== s) session.destroy?.();
      }
    } catch (e) {
      const k = classifyError(e);
      if (k.kind !== "aborted" && !ac.signal.aborted) setErr(g.on ? aiErrorText(e, t) : k.kind === "activation" ? t.aiNeedsClick : k.kind === "quota" ? t.aiTooLong : fmt(t.aiFailed, { msg: k.message }));
    } finally {
      setBusy(false);
      abort.current = null;
    }
  }

  const inW = useMemo(() => words(text).length, [text]);
  const outW = useMemo(() => words(out).length, [out]);

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          label={t.tone}
          showLabel
          value={tone}
          onChange={setTone}
          options={[
            { value: "more-formal", label: t.formal },
            { value: "as-is", label: t.asIs },
            { value: "more-casual", label: t.casual },
          ]}
        />
        <Segmented
          label={t.length}
          showLabel
          value={len}
          onChange={setLen}
          options={[
            { value: "shorter", label: t.shorter },
            { value: "as-is", label: t.asIs },
            { value: "longer", label: t.longer },
          ]}
        />
        <Field label={t.instruction} className="min-w-56 flex-1">
          <Input value={context} onChange={(e) => setContext(e.target.value)} placeholder={t.instructionPh} dir="auto" aria-label={t.instruction} />
        </Field>
        <div className="flex w-full flex-wrap gap-1.5">
          {presets.map((p) => (
            <Button key={p} type="button" size="sm" variant={context === p ? "primary" : "secondary"} onClick={() => setContext(context === p ? "" : p)}>
              {p}
            </Button>
          ))}
        </div>
      </Controls>

      <GeminiSwitch g={g} t={t} c={c}>
        <FallbackStatus t={t} primary="Rewriter" ai={ai} onDownload={() => (ai.active === "lm" ? ai.lm : ai.p).get().catch(() => {})} />
      </GeminiSwitch>

      <div className="grid gap-4 lg:grid-cols-2">
        <TextInput value={text} set={setText} c={c} label={t.original} openLabel={t.openFile} placeholder={t.placeholder} example={SAMPLE} exampleLabel={t.example} />
        <div className="min-w-0">
          <PaneHeader label={t.rewritten} htmlFor="rw-out">
            <Button type="button" size="sm" variant="ghost" className="gap-1.5" disabled={!out || busy} onClick={() => setText(out)}>
              <ArrowLeftRight size={15} aria-hidden="true" />
              {t.useAsInput}
            </Button>
            <DownloadButton data={out} filename="rewritten.txt" c={c} />
            <CopyButton text={out} c={c} />
          </PaneHeader>
          <textarea id="rw-out" readOnly value={out} dir="auto" placeholder={t.outPh} className="field min-h-40 max-h-[70vh] resize-y bg-surface-section text-[15px] leading-6 [field-sizing:content]" />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="primary" className="gap-1.5" isLoading={busy} disabled={!text.trim() || busy || !g.ready} onClick={run}>
          {out ? <RefreshCw size={15} aria-hidden="true" /> : <Wand2 size={15} aria-hidden="true" />}
          {out ? t.again : t.rewrite}
        </Button>
        {busy && (
          <Button type="button" variant="secondary" className="gap-1.5" onClick={() => abort.current?.abort()}>
            <Square size={15} aria-hidden="true" />
            {t.stop}
          </Button>
        )}
      </div>
      <ErrorText msg={err} />
      {out && !busy && (
        <MiniStats
          items={[
            [t.wordsBefore, inW.toLocaleString()],
            [t.wordsAfter, outW.toLocaleString()],
            [t.change, inW ? `${outW >= inW ? "+" : ""}${Math.round((outW / inW - 1) * 100)}%` : "0%"],
          ]}
        />
      )}
    </div>
  );
}
