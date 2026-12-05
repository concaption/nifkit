"use client";
import { useDeferredValue, useMemo, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Check, Controls, fmt, Panel, Stat, Stats, type ToolProps } from "./kit";
import { Chart, type Series } from "./_debug/Chart";
import { gcStats, parseGc } from "./_debug/gc";
import { LogInput, useLog } from "./_debug/LogInput";
import { GC_LOG } from "./_debug/samples";

const fmtMb = (v: number) => (v >= 1024 ? `${(v / 1024).toFixed(v >= 10240 ? 0 : 1)} GB` : `${v.toFixed(v >= 100 ? 0 : 1)} MB`);
const fmtMs = (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(2)} s` : `${v.toFixed(v >= 10 ? 0 : 1)} ms`);
const fmtT = (s: number) => (s >= 3600 ? `${(s / 3600).toFixed(1)}h` : s >= 120 ? `${(s / 60).toFixed(1)}m` : `${s.toFixed(s >= 10 ? 0 : 1)}s`);

/** Least squares slope of y over x. */
function slope(pts: [number, number][]) {
  const n = pts.length;
  if (n < 3) return 0;
  const mx = pts.reduce((s, p) => s + p[0], 0) / n;
  const my = pts.reduce((s, p) => s + p[1], 0) / n;
  let num = 0;
  let den = 0;
  for (const [x, y] of pts) {
    num += (x - mx) * (y - my);
    den += (x - mx) ** 2;
  }
  return den ? num / den : 0;
}

export default function GcLogVisualizer({ t, c }: ToolProps) {
  const [log, setLog] = useLog();
  const [showBefore, setShowBefore] = useState(true);
  const [showCommitted, setShowCommitted] = useState(true);
  const [concurrent, setConcurrent] = useState(false);
  const text = useDeferredValue(log.text);
  const gc = useMemo(() => (text.trim() ? parseGc(text) : null), [text]);
  const st = useMemo(() => (gc ? gcStats(gc) : null), [gc]);

  const heap: Series[] = useMemo(() => {
    if (!gc) return [];
    const ev = gc.events.filter((e) => e.after !== undefined);
    const s: Series[] = [];
    if (showCommitted && ev.some((e) => e.committed)) s.push({ name: t.committed, kind: "line", tone: "muted", points: ev.filter((e) => e.committed).map((e) => [e.t, e.committed!]) });
    if (showBefore) s.push({ name: t.before, kind: "dot", tone: "warning", points: ev.map((e) => [e.t, e.before!]) });
    s.push({ name: t.after, kind: "area", tone: "brand", points: ev.map((e) => [e.t, e.after!]) });
    const full = ev.filter((e) => e.full);
    if (full.length) s.push({ name: t.fullGc, kind: "dot", tone: "error", points: full.map((e) => [e.t, e.after!]) });
    return s;
  }, [gc, showBefore, showCommitted, t]);
  const pauses: Series[] = useMemo(() => {
    if (!gc) return [];
    const ev = gc.events.filter((e) => e.ms !== undefined && (e.pause || concurrent));
    const s: Series[] = [{ name: t.pauseYoung, kind: "bar", tone: "brand", points: ev.filter((e) => e.pause && !e.full).map((e) => [e.t, e.ms!]) }];
    const full = ev.filter((e) => e.full);
    if (full.length) s.push({ name: t.fullGc, kind: "bar", tone: "error", points: full.map((e) => [e.t, e.ms!]) });
    if (concurrent) s.push({ name: t.concurrentPhase, kind: "dot", tone: "muted", points: ev.filter((e) => !e.pause).map((e) => [e.t, e.ms!]) });
    return s;
  }, [gc, concurrent, t]);

  const warnings = useMemo(() => {
    if (!gc || !st) return [];
    const w: { tone: "error" | "warning"; text: string }[] = [];
    if (st.fulls) w.push({ tone: "error", text: fmt(t.wFull, { n: st.fulls }) });
    const hum = gc.events.filter((e) => /Humongous/i.test(e.cause ?? "")).length;
    if (hum) w.push({ tone: "warning", text: fmt(t.wHumongous, { n: hum }) });
    if (/to-space (?:exhausted|overflow)|Evacuation Failure/i.test(text)) w.push({ tone: "error", text: t.wToSpace });
    if (/Allocation Stall/i.test(text)) w.push({ tone: "error", text: t.wStall });
    const long = gc.events.filter((e) => e.pause && (e.ms ?? 0) > 200).length;
    if (long) w.push({ tone: "warning", text: fmt(t.wLong, { n: long }) });
    if (st.throughput < 95) w.push({ tone: "warning", text: fmt(t.wThroughput, { p: st.throughput.toFixed(1) }) });
    const young = gc.events.filter((e) => !e.full && e.after !== undefined).map((e) => [e.t, e.after!] as [number, number]);
    const sl = slope(young);
    if (young.length >= 5 && sl > 0 && sl * st.span > (st.peakAfter || 1) * 0.3) w.push({ tone: "warning", text: fmt(t.wGrowth, { r: fmtMb(sl * 60) }) });
    return w;
  }, [gc, st, text, t]);

  return (
    <div className="space-y-4">
      <LogInput value={log} onChange={setLog} c={c} label={t.input} accept=".log,.txt,.gz,.current,.0,.1,text/plain" placeholder={t.placeholder} sample={GC_LOG} sampleLabel={t.sample} hint={t.dropHint} />
      {gc && !gc.events.length && <p className="text-sm text-semantic-warning">{t.none}</p>}
      {gc && st && gc.events.length > 0 && (
        <>
          <Stats>
            <Stat label={t.collector} value={gc.collector} hint={gc.maxHeap ? fmt(t.maxHeap, { v: fmtMb(gc.maxHeap) }) : undefined} />
            <Stat label={t.throughput} value={`${st.throughput.toFixed(2)}%`} hint={fmt(t.over, { v: fmtT(st.span) })} />
            <Stat label={t.pauses} value={st.pauses} hint={fmt(t.totalPause, { v: fmtMs(st.totalPause) })} />
            <Stat label={t.maxPause} value={fmtMs(st.maxPause)} hint={fmt(t.avgP95, { a: fmtMs(st.avgPause), p: fmtMs(st.p95) })} />
            <Stat label={t.allocRate} value={`${fmtMb(st.allocRate)}/s`} />
            <Stat label={t.peakAfter} value={fmtMb(st.peakAfter)} hint={fmt(t.peakBefore, { v: fmtMb(st.peakBefore) })} />
          </Stats>
          {warnings.length > 0 && (
            <Panel className="space-y-1.5">
              <h2 className="text-sm font-semibold text-text-primary">{t.findings}</h2>
              <ul className="space-y-1 text-sm">
                {warnings.map((w, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <Badge variant={w.tone}>{w.tone === "error" ? t.problem : t.note}</Badge>
                    <span className="text-text-primary">{w.text}</span>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          {heap[heap.length - 1]?.points.length > 0 && (
            <Panel className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-semibold text-text-primary">{t.heapChart}</h2>
                <Controls>
                  <Check label={t.before} v={showBefore} set={setShowBefore} />
                  <Check label={t.committed} v={showCommitted} set={setShowCommitted} />
                </Controls>
              </div>
              <Chart series={heap} xFmt={fmtT} yFmt={fmtMb} label={t.heapChart} />
            </Panel>
          )}
          <Panel className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-text-primary">{t.pauseChart}</h2>
              <Check label={t.showConcurrent} v={concurrent} set={setConcurrent} />
            </div>
            <Chart series={pauses} xFmt={fmtT} yFmt={fmtMs} label={t.pauseChart} height={180} />
          </Panel>
          <Panel className="overflow-x-auto p-0">
            <table className="w-full min-w-[34rem] text-sm">
              <thead className="bg-surface-section text-text-secondary">
                <tr>
                  <th className="px-3 py-2 text-start font-medium">{t.kind}</th>
                  <th className="px-3 py-2 text-end font-medium">{t.count}</th>
                  <th className="px-3 py-2 text-end font-medium">{t.total}</th>
                  <th className="px-3 py-2 text-end font-medium">{t.avg}</th>
                  <th className="px-3 py-2 text-end font-medium">{t.max}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {st.byKind.map(([k, v]) => (
                  <tr key={k}>
                    <td className="px-3 py-1.5 font-mono text-[12px] text-text-primary" dir="ltr">
                      {k}
                    </td>
                    <td className="px-3 py-1.5 text-end tabular-nums">{v.n}</td>
                    <td className="px-3 py-1.5 text-end tabular-nums">{fmtMs(v.total)}</td>
                    <td className="px-3 py-1.5 text-end tabular-nums">{fmtMs(v.total / v.n)}</td>
                    <td className="px-3 py-1.5 text-end tabular-nums">{fmtMs(v.max)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
          <p className="text-xs text-text-tertiary">{fmt(t.parsed, { n: gc.events.length, l: gc.lines })}</p>
        </>
      )}
    </div>
  );
}
