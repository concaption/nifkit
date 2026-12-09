"use client";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Sparkles, Square } from "@/components/icons";
import { Controls, ErrorText, Field, fmt, Output, Segmented, type ToolProps } from "./kit";
import { chunkText, classifyError, isReady, pageLang, readStream, useAiModel } from "./_ai-writing/ai";
import { AiStatus, JobProgress } from "./_ai-writing/AiStatus";
import { MiniStats } from "./_ai-writing/MiniStats";
import { ARTICLE } from "./_ai-writing/samples";
import { words } from "./_ai-writing/text";
import { extractiveSummary, type SumLength, type SumType } from "./_ai-writing/textrank";
import { TextInput } from "./_ai-writing/TextInput";
import { aiErrorText, KeyPanel, runOpen, useGeminiChoice } from "./_tk-ai/engine";
import { initOpenModel, useOpenModel } from "./_open-model/client";
import { OpenModelPanel } from "./_open-model/OpenModelPanel";

type Engine = "auto" | "ai" | "offline" | "gemini" | "open";
const KIND_ASK: Record<SumType, string> = { "key-points": "the key points as a short bulleted list (use - bullets)", tldr: "a TL;DR", teaser: "a teaser that makes people want to read the full text", headline: "a single headline" };
const LEN_ASK: Record<SumLength, string> = { short: "short", medium: "medium length", long: "fairly detailed" };

export default function TextSummarizer({ t, c }: ToolProps) {
  const [text, setText] = useState(ARTICLE);
  const [type, setType] = useState<SumType>("key-points");
  const [length, setLength] = useState<SumLength>("medium");
  const [context, setContext] = useState("");
  const [engine, setEngine] = useState<Engine>("auto");
  const [out, setOut] = useState("");
  const [busy, setBusy] = useState(false);
  const [job, setJob] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const abort = useRef<AbortController | null>(null);

  const opts = useMemo(() => ({ type, length, format: "plain-text", outputLanguage: pageLang() }), [type, length]);
  const ai = useAiModel("Summarizer", opts);
  const aiOk = isReady(ai.state);
  // Gemini with the user's own key is a third, opt-in engine (any browser, long text; the text goes to Google).
  const g = useGeminiChoice(false);
  // The free open model is a fourth engine: any browser, downloaded once (see _open-model).
  const om = useOpenModel();
  useEffect(initOpenModel, []);
  const omSaved = om.saved.includes(om.model) || om.phase === "ready";
  const eff: "ai" | "offline" | "gemini" | "open" = engine === "gemini" ? "gemini" : engine === "open" ? "open" : engine === "auto" ? (aiOk ? "ai" : omSaved ? "open" : "offline") : engine === "ai" && aiOk ? "ai" : "offline";

  async function run() {
    setErr(null);
    if (!text.trim()) return;
    if (eff === "offline") return;
    const ac = new AbortController();
    abort.current = ac;
    setBusy(true);
    setOut("");
    try {
      if (eff === "open") {
        const ctx = context.trim();
        const ask = (body: string, final: boolean, onText?: (s: string) => void) =>
          runOpen({
            system: "You summarize text accurately, in the same language as the text. Reply with only the summary.",
            prompt: `Write ${final ? KIND_ASK[type] : "a concise summary"}, ${final ? LEN_ASK[length] : "keeping every key fact"}, of the text below.${ctx ? ` Context: ${ctx}.` : ""}\n\n${body}`,
            temperature: 0.3,
            signal: ac.signal,
            onText,
          });
        // Small models read about 8k tokens: long text is summarised in pieces, then the pieces together.
        const pieces = text.length > 12_000 ? chunkText(text, 10_000) : [text];
        if (pieces.length === 1) {
          await ask(text, true, setOut);
          return;
        }
        const parts: string[] = [];
        for (let i = 0; i < pieces.length; i++) {
          setJob(i / (pieces.length + 1));
          parts.push(await ask(pieces[i], false));
        }
        setJob(pieces.length / (pieces.length + 1));
        await ask(parts.join("\n\n"), true, setOut);
        return;
      }
      if (eff === "gemini") {
        const ctx = context.trim();
        await g.run({
          system: "You summarize text accurately, in the same language as the text. Reply with only the summary.",
          prompt: `Write ${KIND_ASK[type]}, ${LEN_ASK[length]}, of the text below.${ctx ? ` Context: ${ctx}.` : ""}\n\n${text}`,
          temperature: 0.3,
          signal: ac.signal,
          onText: setOut,
        });
        return;
      }
      const s = await ai.get();
      const ctx = context.trim() || undefined;
      try {
        await readStream(s.summarizeStreaming(text, { context: ctx, signal: ac.signal }), setOut);
      } catch (e) {
        if (classifyError(e).kind !== "quota") throw e;
        // Too long for one pass: summarise pieces, then summarise the summaries.
        const quota: number = s.inputQuota && isFinite(s.inputQuota) ? s.inputQuota : 4000;
        const pieces = chunkText(text, Math.max(1500, Math.floor(quota * 2.5)));
        const parts: string[] = [];
        for (let i = 0; i < pieces.length; i++) {
          setJob(i / (pieces.length + 1));
          parts.push(await s.summarize(pieces[i], { context: ctx, signal: ac.signal }));
        }
        setJob(pieces.length / (pieces.length + 1));
        await readStream(s.summarizeStreaming(parts.join("\n\n"), { context: ctx, signal: ac.signal }), setOut);
      }
    } catch (e) {
      const k = classifyError(e);
      if (k.kind === "aborted" || ac.signal.aborted) return;
      if (eff === "gemini" || eff === "open") return setErr(aiErrorText(e, t));
      setErr(k.kind === "activation" ? t.aiNeedsClick : k.kind === "quota" ? t.aiTooLong : fmt(t.aiFailed, { msg: k.message }));
    } finally {
      setBusy(false);
      setJob(null);
      abort.current = null;
    }
  }

  // Offline summaries are cheap: recompute live.
  const deferred = useDeferredValue(text);
  const offlineOut = useMemo(() => (eff === "offline" && deferred.trim() ? extractiveSummary(deferred, type, length) : ""), [eff, deferred, type, length]);
  const shown = eff === "offline" ? offlineOut : out;
  const inWords = useMemo(() => words(deferred).length, [deferred]);
  const outWords = useMemo(() => words(shown).length, [shown]);

  return (
    <div className="space-y-4">
      <Controls>
        <Select
          label={t.type}
          value={type}
          onChange={(v) => setType(v as SumType)}
          containerClassName="w-44"
          options={[
            { value: "key-points", label: t.keyPoints },
            { value: "tldr", label: t.tldr },
            { value: "teaser", label: t.teaser },
            { value: "headline", label: t.headline },
          ]}
        />
        <Segmented
          label={t.length}
          showLabel
          value={length}
          onChange={setLength}
          options={[
            { value: "short", label: t.short },
            { value: "medium", label: t.medium },
            { value: "long", label: t.long },
          ]}
        />
        <Segmented
          label={t.engine}
          showLabel
          value={eff}
          onChange={(v) => setEngine(v)}
          options={[
            { value: "ai", label: t.engineAi },
            { value: "open", label: c.omEngine },
            { value: "gemini", label: t.engGemini },
            { value: "offline", label: t.engineOffline },
          ]}
        />
        {eff !== "offline" && (
          <Field label={t.context} className="min-w-52 flex-1" hint={t.contextHint}>
            <Input value={context} onChange={(e) => setContext(e.target.value)} placeholder={t.contextPh} dir="auto" aria-label={t.context} />
          </Field>
        )}
      </Controls>

      {eff === "gemini" && <KeyPanel t={t} />}
      {eff === "open" && <OpenModelPanel c={c} />}
      {eff !== "gemini" && eff !== "open" && (engine !== "offline" || eff === "ai") && <AiStatus t={t} apis={["Summarizer"]} state={ai.state} progress={ai.progress} onDownload={() => ai.get().catch(() => {})} fallback />}
      {eff === "offline" && <p className="text-[13px] text-text-secondary">{t.offlineNote}</p>}

      <TextInput value={text} set={setText} c={c} openLabel={t.openFile} placeholder={t.placeholder} example={ARTICLE} exampleLabel={t.example} />

      {eff !== "offline" && (
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="primary" className="gap-1.5" isLoading={busy} disabled={!text.trim() || busy || (eff === "gemini" && !g.has) || (eff === "open" && !omSaved)} onClick={run}>
          <Sparkles size={15} aria-hidden="true" />
          {t.summarize}
        </Button>
        {busy && (
          <Button type="button" variant="secondary" className="gap-1.5" onClick={() => abort.current?.abort()}>
            <Square size={15} aria-hidden="true" />
            {t.stop}
          </Button>
        )}
      </div>
      )}
      {job !== null && <JobProgress label={t.longText} value={job} />}
      <ErrorText msg={err} />

      {shown && (
        <>
          <MiniStats
            items={[
              [t.originalWords, inWords.toLocaleString()],
              [t.summaryWords, outWords.toLocaleString()],
              [t.reduction, inWords ? `${Math.max(0, Math.round((1 - outWords / inWords) * 100))}%` : "0%"],
            ]}
          />
          <Output value={shown} c={c} label={t.summary} filename="summary.txt" rows={10} mono={false} />
        </>
      )}
    </div>
  );
}
