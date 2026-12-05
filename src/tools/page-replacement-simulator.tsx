"use client";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { NumberField } from "@/components/ui/NumberField";
import { Controls, CopyButton, ErrorText, Field, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Plot } from "./eng-plot";
import { DataTable, H } from "./_eng-computer/ui";
import { PALGOS, simulatePaging, type PAlgo } from "./_eng-computer/paging";
import { cn } from "@/lib/utils";

const EXAMPLES = [
  { key: "exSilber", refs: "7 0 1 2 0 3 0 4 2 3 0 3 2 1 2 0 1 7 0 1", frames: 3 },
  { key: "exBelady", refs: "1 2 3 4 1 2 5 1 2 3 4 5", frames: 3 },
  { key: "exLocality", refs: "1 2 3 2 1 4 2 1 5 2 1 2 3 4 5", frames: 4 },
];

export default function PageReplacementSimulator({ t, c }: ToolProps) {
  const [refText, setRefText] = useState(EXAMPLES[0].refs);
  const [frames, setFrames] = useState<number | null>(3);
  const [algo, setAlgo] = useState<PAlgo>("fifo");

  const refs = useMemo(() => {
    const parts = refText.split(/[\s,;]+/).filter(Boolean);
    if (!parts.length) return null;
    if (parts.some((p) => !/^\d+$/.test(p))) return null;
    return parts.map(Number);
  }, [refText]);

  const F = Math.max(1, Math.min(frames ?? 3, 20));
  const res = useMemo(() => (refs ? simulatePaging(refs, F, algo) : null), [refs, F, algo]);
  const compare = useMemo(() => (refs ? PALGOS.map((a) => ({ a, r: simulatePaging(refs, F, a) })) : []), [refs, F]);
  const curve = useMemo(() => {
    if (!refs) return null;
    const maxF = Math.min(Math.max(new Set(refs).size, 2), 12);
    const fs = Array.from({ length: maxF }, (_, i) => i + 1);
    const series = PALGOS.map((a) => ({ a, pts: fs.map((f) => [f, simulatePaging(refs, f, a).faults] as [number, number]) }));
    const belady = series.filter((s) => s.pts.some((p, i) => i > 0 && p[1] > s.pts[i - 1][1])).map((s) => ({ a: s.a, at: s.pts.findIndex((p, i) => i > 0 && p[1] > s.pts[i - 1][1]) + 1 }));
    return { series, belady };
  }, [refs]);

  const row = res ? res.steps.map((s) => (s.hit ? "H" : "F")).join(" ") : "";

  return (
    <div className="space-y-4">
      <Controls>
        <Field label={t.refs} className="min-w-60 flex-1">
          <Input value={refText} dir="ltr" className="font-mono" aria-label={t.refs} onChange={(e) => setRefText(e.target.value)} />
        </Field>
        <div className="w-32">
          <NumberField label={t.frames} value={frames} min={1} max={20} onChange={setFrames} />
        </div>
        <Select label={t.example} size="sm" value="" placeholder={t.pickExample} onChange={(v) => { const e = EXAMPLES[+v]; setRefText(e.refs); setFrames(e.frames); }} options={EXAMPLES.map((e, i) => ({ value: String(i), label: t[e.key] }))} containerClassName="w-56" />
      </Controls>
      <Panel>
        <Segmented label={t.algorithm} value={algo} options={PALGOS.map((a) => ({ value: a, label: t["a_" + a] }))} onChange={setAlgo} />
        <p className="mt-2 text-xs text-text-tertiary">{t["d_" + algo]}</p>
        {!refs && <ErrorText msg={t.errRefs} />}
      </Panel>

      {res && refs && (
        <>
          <Panel>
            <Stats>
              <Stat live label={t.faults} value={res.faults} />
              <Stat label={t.hits} value={res.hits} />
              <Stat label={t.faultRate} value={`${((res.faults / refs.length) * 100).toFixed(1)}%`} />
              <Stat label={t.hitRate} value={`${((res.hits / refs.length) * 100).toFixed(1)}%`} />
            </Stats>
          </Panel>
          <Panel>
            <H end={<CopyButton text={row} c={c} />}>{t.frameTable}</H>
            <div className="max-w-full overflow-auto rounded-xl border border-border" dir="ltr">
              <table className="border-collapse text-center font-mono text-sm tabular-nums">
                <thead>
                  <tr>
                    <th scope="col" className="sticky start-0 border-b border-border bg-surface-section px-2 py-1.5 text-start text-xs font-medium text-text-secondary">{t.ref}</th>
                    {res.steps.map((s, i) => (
                      <th key={i} scope="col" className="min-w-9 border-b border-s border-border bg-surface-section px-2 py-1.5 font-semibold text-text-primary">{s.ref}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {Array.from({ length: F }, (_, f) => (
                    <tr key={f}>
                      <th scope="row" className="sticky start-0 border-b border-border bg-surface-section px-2 py-1 text-start text-xs font-medium text-text-secondary whitespace-nowrap">{fmt(t.frame, { n: f + 1 })}</th>
                      {res.steps.map((s, i) => {
                        const v = s.frames[f];
                        const fresh = !s.hit && s.slot === f;
                        const hitCell = s.hit && s.slot === f;
                        return (
                          <td key={i} className={cn("border-b border-s border-border px-2 py-1", fresh && "bg-semantic-error-muted font-semibold text-semantic-error-muted-foreground", hitCell && "bg-semantic-success-muted font-semibold text-semantic-success-muted-foreground", algo === "clock" && s.pointer === f && "underline decoration-2 underline-offset-4")}>
                            {v === null ? "" : v}
                            {v !== null && s.bits && <sup className="ms-0.5 text-[9px] text-text-tertiary">{s.bits[f]}</sup>}
                            {v !== null && s.counts && <sub className="ms-0.5 text-[9px] text-text-tertiary">{s.counts[f]}</sub>}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                  <tr>
                    <th scope="row" className="sticky start-0 bg-surface-section px-2 py-1 text-start text-xs font-medium text-text-secondary">{t.result}</th>
                    {res.steps.map((s, i) => (
                      <td key={i} className={cn("border-s border-border px-2 py-1 text-xs font-semibold", s.hit ? "text-semantic-success" : "text-semantic-error")}>{s.hit ? "H" : "F"}</td>
                    ))}
                  </tr>
                  <tr>
                    <th scope="row" className="sticky start-0 border-t border-border bg-surface-section px-2 py-1 text-start text-xs font-medium text-text-secondary">{t.victim}</th>
                    {res.steps.map((s, i) => (
                      <td key={i} className="border-s border-t border-border px-2 py-1 text-xs text-text-tertiary">{s.victim ?? ""}</td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="mt-2 text-xs text-text-tertiary">{algo === "clock" ? t.legendClock : algo === "lfu" || algo === "mfu" ? t.legendCount : t.legend}</p>
          </Panel>
          <Panel className="space-y-4">
            <H>{t.compareTitle}</H>
            <DataTable
              head={[t.algorithm, t.faults, t.hits, t.faultRate]}
              rows={compare.map(({ a, r }) => [t["a_" + a], r.faults, r.hits, `${((r.faults / refs.length) * 100).toFixed(1)}%`])}
              highlight={(i) => (compare[i].a === algo ? "bg-brand-primary-light" : undefined)}
            />
            {curve && (
              <>
                <p className="label">{t.curveTitle}</p>
                <Plot series={curve.series.map((s) => ({ label: t["a_" + s.a], points: s.pts }))} xLabel={t.frames} yLabel={t.faults} height={300} exportName="page-faults-vs-frames" xTickFormat={(v) => (Number.isInteger(v) ? String(v) : "")} yTickFormat={(v) => (Number.isInteger(v) ? String(v) : "")} />
                {curve.belady.length > 0 ? (
                  <p className="text-sm text-semantic-warning">{fmt(t.beladyYes, { list: curve.belady.map((b) => `${t["a_" + b.a]} (${b.at - 1} → ${b.at})`).join(", ") })}</p>
                ) : (
                  <p className="text-sm text-text-tertiary">{t.beladyNo}</p>
                )}
              </>
            )}
          </Panel>
        </>
      )}
    </div>
  );
}
