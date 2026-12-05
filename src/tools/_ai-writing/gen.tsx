"use client";
// A task API (Writer, Rewriter, Proofreader) with the general Prompt API (LanguageModel) as a fallback, so the
// tool works in Chrome versions that ship only one of them.
import { useMemo } from "react";
import { isReady, pageLang, useAiModel, type AiName } from "./ai";
import { AiStatus } from "./AiStatus";

export function useAiWithFallback(primary: AiName, primaryOpts: object, system: string) {
  const p = useAiModel(primary, primaryOpts);
  const lang = pageLang();
  const lmOpts = useMemo(() => ({ expectedInputs: [{ type: "text", languages: [lang] }], expectedOutputs: [{ type: "text", languages: [lang] }] }), [lang]);
  const lm = useAiModel("LanguageModel", lmOpts, { initialPrompts: [{ role: "system", content: system }] });
  const active: "primary" | "lm" | null = isReady(p.state) ? "primary" : isReady(lm.state) ? "lm" : null;
  const checking = p.state === "checking" || (!isReady(p.state) && lm.state === "checking");
  return { p, lm, active, checking };
}

export function FallbackStatus({ t, primary, ai, fallback = false, onDownload }: { t: Record<string, string>; primary: AiName; ai: ReturnType<typeof useAiWithFallback>; fallback?: boolean; onDownload: () => void }) {
  if (ai.checking) return <AiStatus t={t} apis={[primary]} state="checking" />;
  if (ai.active === "primary") return <AiStatus t={t} apis={[primary]} state={ai.p.state} progress={ai.p.progress} onDownload={onDownload} />;
  if (ai.active === "lm") return <AiStatus t={t} apis={["LanguageModel"]} state={ai.lm.state} progress={ai.lm.progress} onDownload={onDownload} />;
  return <AiStatus t={t} apis={[primary, "LanguageModel"]} state={ai.p.state === "unsupported" ? ai.lm.state === "unsupported" ? "unsupported" : ai.lm.state : ai.p.state} fallback={fallback} />;
}
