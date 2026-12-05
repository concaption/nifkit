"use client";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Search } from "@/components/icons";
import { Check, Controls, CopyButton, ErrorText, fmt, Panel, Segmented, type ToolProps } from "./kit";
import { classifyError, isReady, useAiModel } from "./_ai-writing/ai";
import { AiStatus } from "./_ai-writing/AiStatus";
import { detectOffline, langName, scriptCounts, type Guess } from "./_ai-writing/detect";
import { MULTI_LANG } from "./_ai-writing/samples";
import { TextInput } from "./_ai-writing/TextInput";

type Engine = "auto" | "ai" | "offline";
const LINES_MAX = 500;

function Bar({ value }: { value: number }) {
  return (
    <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-section">
      <div className="h-full rounded-full bg-brand-primary" style={{ width: `${Math.max(1, Math.round(value * 100))}%` }} />
    </div>
  );
}

export default function LanguageDetector({ t, c }: ToolProps) {
  const [text, setText] = useState(MULTI_LANG);
  const [engine, setEngine] = useState<Engine>("auto");
  const [perLine, setPerLine] = useState(false);
  const [aiRes, setAiRes] = useState<{ for: string; perLine: boolean; top: Guess[]; lines: Guess[][] } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const ai = useAiModel("LanguageDetector", {});
  const aiOk = isReady(ai.state);
  const eff: "ai" | "offline" = engine === "offline" || !aiOk ? "offline" : "ai";

  const lines = useMemo(() => (perLine ? text.split(/\r?\n/).filter((l) => l.trim()).slice(0, LINES_MAX) : []), [text, perLine]);

  async function detectAi(src: string, byLine: boolean) {
    setErr(null);
    setBusy(true);
    try {
      const d = await ai.get();
      const map = (r: { detectedLanguage: string; confidence: number }[]) => r.filter((x) => x.detectedLanguage !== "und").map((x) => ({ lang: x.detectedLanguage, confidence: x.confidence }));
      const top = map(await d.detect(src.slice(0, 20000))).slice(0, 5);
      const ls: Guess[][] = [];
      if (byLine) for (const l of src.split(/\r?\n/).filter((x) => x.trim()).slice(0, LINES_MAX)) ls.push(map(await d.detect(l)).slice(0, 1));
      setAiRes({ for: src, perLine: byLine, top, lines: ls });
    } catch (e) {
      const k = classifyError(e);
      setErr(k.kind === "activation" ? t.aiNeedsClick : fmt(t.aiFailed, { msg: k.message }));
    } finally {
      setBusy(false);
    }
  }

  // With the model already on the device, detect as you type (debounced).
  useEffect(() => {
    if (eff !== "ai" || ai.state !== "available" || !text.trim()) return;
    const id = setTimeout(() => detectAi(text, perLine), 350);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eff, ai.state, text, perLine]);

  const offline = useMemo(() => (eff === "offline" && text.trim() ? detectOffline(text, 5) : []), [eff, text]);
  const offlineLines = useMemo(() => (eff === "offline" ? lines.map((l) => detectOffline(l, 1)) : []), [eff, lines]);
  const scripts = useMemo(() => {
    const { counts, letters } = scriptCounts(text.slice(0, 50000));
    return Object.entries(counts)
      .map(([s, n]) => ({ s, share: n / (letters || 1) }))
      .filter((x) => x.share >= 0.01)
      .sort((a, b) => b.share - a.share);
  }, [text]);

  const fresh = aiRes && aiRes.for === text && aiRes.perLine === perLine;
  const top = eff === "offline" ? offline : fresh ? aiRes.top : [];
  const lineRes = eff === "offline" ? offlineLines : fresh ? aiRes.lines : [];
  const best = top[0];
  const level = (v: number) => (v >= 0.8 ? t.high : v >= 0.5 ? t.medium : t.low);
  const lineCsv = lines.map((l, i) => `${lineRes[i]?.[0]?.lang ?? "und"}\t${l}`).join("\n");

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          label={t.engine}
          showLabel
          value={eff}
          onChange={(v) => setEngine(v)}
          options={[
            { value: "ai", label: t.engineAi },
            { value: "offline", label: t.engineOffline },
          ]}
        />
        <Check label={t.perLine} v={perLine} set={setPerLine} />
      </Controls>

      {(engine !== "offline" || eff === "ai") && <AiStatus t={t} apis={["LanguageDetector"]} state={ai.state} progress={ai.progress} onDownload={() => ai.get().catch(() => {})} fallback />}
      {eff === "offline" && <p className="text-[13px] text-text-secondary">{t.offlineNote}</p>}

      <TextInput value={text} set={setText} c={c} openLabel={t.openFile} placeholder={t.placeholder} example={MULTI_LANG} exampleLabel={t.example} />

      {eff === "ai" && ai.state !== "available" && (
        <Button type="button" variant="primary" className="gap-1.5" isLoading={busy} disabled={!text.trim() || busy} onClick={() => detectAi(text, perLine)}>
          <Search size={16} aria-hidden="true" />
          {t.detect}
        </Button>
      )}
      <ErrorText msg={err} />

      {best && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel aria-live="polite">
            <p className="text-xs text-text-secondary">{t.language}</p>
            <p className="mt-1 text-2xl font-semibold text-text-primary">{langName(best.lang)}</p>
            <p className="mt-0.5 text-sm text-text-secondary">
              <span>{langName(best.lang, best.lang)}</span>
              <span className="mx-1.5" aria-hidden="true">
                ·
              </span>
              <code dir="ltr" className="font-mono">
                {best.lang}
              </code>
            </p>
            <p className="mt-3 text-sm text-text-primary">{fmt(t.confidence, { pct: `${Math.round(best.confidence * 100)}%`, level: level(best.confidence) })}</p>
            {[...text.trim()].length < 20 && <p className="mt-2 text-xs text-text-tertiary">{t.shortHint}</p>}
          </Panel>
          <Panel>
            <p className="mb-3 text-sm font-medium text-text-primary">{t.candidates}</p>
            <ul className="space-y-2.5">
              {top.map((g) => (
                <li key={g.lang} className="flex items-center gap-3 text-sm">
                  <span className="w-32 shrink-0 truncate text-text-primary">{langName(g.lang)}</span>
                  <Bar value={g.confidence} />
                  <span className="w-12 shrink-0 text-end tabular-nums text-text-secondary" dir="ltr">
                    {(g.confidence * 100).toFixed(g.confidence < 0.1 ? 1 : 0)}%
                  </span>
                </li>
              ))}
            </ul>
            {scripts.length > 0 && (
              <>
                <p className="mb-2 mt-4 text-sm font-medium text-text-primary">{t.scripts}</p>
                <p className="text-sm text-text-secondary" dir="ltr">
                  {scripts.map((s) => `${s.s} ${Math.round(s.share * 100)}%`).join(" · ")}
                </p>
              </>
            )}
          </Panel>
        </div>
      )}

      {perLine && lines.length > 0 && lineRes.length > 0 && (
        <Panel className="min-w-0">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium text-text-primary">{fmt(t.lines, { n: lines.length })}</p>
            <CopyButton text={lineCsv} c={c} />
          </div>
          <div className="max-h-96 overflow-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-start text-xs text-text-secondary">
                  <th className="py-1.5 pe-3 text-start font-medium">{t.language}</th>
                  <th className="py-1.5 pe-3 text-start font-medium">%</th>
                  <th className="py-1.5 text-start font-medium">{t.line}</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((l, i) => {
                  const g = lineRes[i]?.[0];
                  return (
                    <tr key={i} className="border-b border-border last:border-0">
                      <td className="whitespace-nowrap py-1.5 pe-3 text-text-primary">{g ? langName(g.lang) : "?"}</td>
                      <td className="py-1.5 pe-3 tabular-nums text-text-secondary" dir="ltr">
                        {g ? Math.round(g.confidence * 100) : 0}
                      </td>
                      <td className="max-w-0 truncate py-1.5 text-text-primary" dir="auto" title={l}>
                        {l}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>
      )}
    </div>
  );
}
