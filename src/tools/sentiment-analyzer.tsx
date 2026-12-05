"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Textarea";
import { Slider } from "@/components/ui/Slider";
import { Controls, ErrorText, PaneHeader, Segmented, Stat, Stats, download, fmt, type ToolProps } from "./kit";
import { label, loadVader, sentences, type Label, type Scores } from "./_vision-sc/sentiment";
import type { SentIn, SentOut } from "./_vision-sc/sentiment.worker";
import { cn } from "@/lib/utils";

type Row = { text: string; v: Scores; ai?: { label: string; score: number } };
const TONE: Record<Label, string> = { positive: "text-semantic-success", negative: "text-semantic-error", neutral: "text-text-secondary" };
const BG: Record<Label, string> = { positive: "bg-semantic-success", negative: "bg-semantic-error", neutral: "bg-text-tertiary" };

export default function SentimentAnalyzer({ t, c }: ToolProps) {
  const [text, setText] = useState(t.sample);
  const [engine, setEngine] = useState<"vader" | "ai">("vader");
  const [cut, setCut] = useState(5);
  const [rows, setRows] = useState<Row[]>([]);
  const [ai, setAi] = useState<{ busy: boolean; progress: number; err: string | null }>({ busy: false, progress: 0, err: null });
  const worker = useRef<Worker | null>(null);
  const job = useRef(0);

  // VADER is instant: score on every edit.
  useEffect(() => {
    let live = true;
    loadVader().then((V) => {
      if (!live) return;
      setRows(sentences(text).slice(0, 2000).map((s) => ({ text: s, v: V.polarity_scores(s) })));
    });
    return () => {
      live = false;
    };
  }, [text]);

  const runAi = () => {
    const list = rows.map((r) => r.text);
    if (!list.length) return;
    worker.current ??= new Worker(new URL("./_vision-sc/sentiment.worker.ts", import.meta.url));
    const id = ++job.current;
    setAi({ busy: true, progress: 0, err: null });
    worker.current.onmessage = (e: MessageEvent<SentOut>) => {
      const m = e.data;
      if (m.id !== job.current) return;
      if (m.type === "download") setAi((a) => ({ ...a, progress: m.value }));
      else if (m.type === "error") setAi({ busy: false, progress: 0, err: `${t.aiError} ${m.message}` });
      else {
        setRows((rs) => rs.map((r, i) => (r.text === list[i] ? { ...r, ai: m.scores[i] } : r)));
        setAi({ busy: false, progress: 1, err: null });
      }
    };
    worker.current.postMessage({ id, sentences: list } satisfies SentIn);
  };
  useEffect(() => () => worker.current?.terminate(), []);

  const threshold = cut / 100;
  const summary = useMemo(() => {
    if (!rows.length) return null;
    const n = rows.length;
    const avg = (k: keyof Scores) => rows.reduce((s, r) => s + r.v[k], 0) / n;
    const compound = avg("compound");
    const counts = { positive: 0, neutral: 0, negative: 0 } as Record<Label, number>;
    for (const r of rows) counts[label(r.v.compound, threshold)]++;
    return { compound, pos: avg("pos"), neu: avg("neu"), neg: avg("neg"), counts, overall: label(compound, threshold) };
  }, [rows, threshold]);

  const aiLabel = (l?: { label: string }) => (l ? (l.label === "POSITIVE" ? t.positive : t.negative) : "");
  const csv = () =>
    ["sentence,compound,positive,neutral,negative,label" + (engine === "ai" ? ",model_label,model_score" : ""), ...rows.map((r) => [`"${r.text.replace(/"/g, '""')}"`, r.v.compound, r.v.pos, r.v.neu, r.v.neg, label(r.v.compound, threshold), ...(engine === "ai" ? [r.ai?.label ?? "", r.ai?.score.toFixed(4) ?? ""] : [])].join(","))].join("\n");

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          label={t.engine}
          showLabel
          value={engine}
          onChange={setEngine}
          options={[
            { value: "vader", label: t.vader },
            { value: "ai", label: t.aiModel },
          ]}
        />
        <Slider label={t.neutralBand} value={cut} onChange={setCut} min={1} max={30} showValue formatValue={(v) => `+/- ${(v / 100).toFixed(2)}`} className="min-w-48 flex-1" />
      </Controls>
      {engine === "ai" && (
        <div className="panel space-y-2">
          <p className="text-sm text-text-secondary">{t.aiNote}</p>
          <div className="flex flex-wrap items-center gap-3">
            <Button size="sm" onClick={runAi} isLoading={ai.busy} disabled={!rows.length}>
              {t.runAi}
            </Button>
            {ai.busy && ai.progress < 1 && <span className="text-sm tabular-nums text-text-secondary">{fmt(t.downloading, { pct: Math.round(ai.progress * 100) })}</span>}
          </div>
          <ErrorText msg={ai.err} />
        </div>
      )}
      <div>
        <PaneHeader label={c.input} htmlFor="sa-in">
          <Button size="sm" variant="ghost" onClick={() => setText("")}>
            {c.clear}
          </Button>
        </PaneHeader>
        <Textarea id="sa-in" value={text} onChange={(e) => setText(e.target.value)} rows={7} dir="auto" placeholder={t.placeholder} />
      </div>
      {summary && (
        <>
          <Stats>
            <Stat label={t.overall} value={<span className={TONE[summary.overall]}>{t[summary.overall]}</span>} hint={fmt(t.compoundHint, { v: summary.compound.toFixed(3) })} live />
            <Stat label={t.positive} value={`${Math.round(summary.pos * 100)}%`} hint={fmt(t.sentencesN, { n: summary.counts.positive })} />
            <Stat label={t.neutral} value={`${Math.round(summary.neu * 100)}%`} hint={fmt(t.sentencesN, { n: summary.counts.neutral })} />
            <Stat label={t.negative} value={`${Math.round(summary.neg * 100)}%`} hint={fmt(t.sentencesN, { n: summary.counts.negative })} />
          </Stats>
          <div className="panel">
            <span className="label">{t.scale}</span>
            <div className="relative mt-2 h-3 rounded-full bg-gradient-to-r from-semantic-error via-surface-section to-semantic-success" dir="ltr">
              <span className="absolute top-1/2 h-5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-text-primary" style={{ left: `${((summary.compound + 1) / 2) * 100}%` }} />
            </div>
            <div className="mt-1 flex justify-between text-xs text-text-tertiary" dir="ltr">
              <span>-1</span>
              <span>0</span>
              <span>+1</span>
            </div>
          </div>
          <div className="space-y-2">
            <PaneHeader label={fmt(t.perSentence, { n: rows.length })}>
              <Button size="sm" variant="secondary" onClick={() => download(csv(), "sentiment.csv", "text/csv")}>
                {c.download} CSV
              </Button>
            </PaneHeader>
            <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface-card">
              {rows.map((r, i) => {
                const l = label(r.v.compound, threshold);
                return (
                  <li key={i} className="flex gap-3 px-3 py-2">
                    <span className={cn("mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full", BG[l])} aria-hidden="true" />
                    <span className="min-w-0 flex-1 text-sm text-text-primary" dir="auto">
                      {r.text}
                    </span>
                    <span className="shrink-0 text-end text-sm">
                      <span className={cn("block font-medium", TONE[l])}>{t[l]}</span>
                      <span className="block tabular-nums text-text-tertiary" dir="ltr">
                        {r.v.compound >= 0 ? "+" : ""}
                        {r.v.compound.toFixed(3)}
                      </span>
                      {engine === "ai" && r.ai && (
                        <span className="block text-xs text-text-secondary">
                          {t.model}: {aiLabel(r.ai)} {Math.round(r.ai.score * 100)}%
                        </span>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        </>
      )}
      <p className="text-sm text-text-secondary">{t.how}</p>
    </div>
  );
}
