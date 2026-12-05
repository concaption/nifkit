"use client";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Check, Controls, CopyButton, ErrorText, Field, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Plot, SERIES_COLORS, type Series } from "./eng-plot";
import { DataTable, H } from "./_eng-computer/ui";
import { DALGOS, simulateDisk, type DAlgo } from "./_eng-computer/disk";

export default function DiskSchedulingSimulator({ t, c }: ToolProps) {
  const [reqText, setReqText] = useState("98, 183, 37, 122, 14, 124, 65, 67");
  const [head, setHead] = useState<number | null>(53);
  const [cyl, setCyl] = useState<number | null>(200);
  const [dir, setDir] = useState<"up" | "down">("up");
  const [algo, setAlgo] = useState<DAlgo>("sstf");
  const [countJump, setCountJump] = useState(true);

  const C = Math.max(2, cyl ?? 200);
  const H0 = head ?? 0;
  const parsed = useMemo(() => {
    const parts = reqText.split(/[\s,;]+/).filter(Boolean);
    if (!parts.length || parts.some((p) => !/^\d+$/.test(p))) return { err: t.errReqs };
    const reqs = parts.map(Number);
    if (reqs.some((r) => r >= C) || H0 >= C || H0 < 0) return { err: fmt(t.errRange, { max: C - 1 }) };
    return { reqs };
  }, [reqText, C, H0, t]);

  const res = useMemo(() => ("reqs" in parsed && parsed.reqs ? simulateDisk(parsed.reqs, H0, C, dir, algo, countJump) : null), [parsed, H0, C, dir, algo, countJump]);
  const compare = useMemo(() => ("reqs" in parsed && parsed.reqs ? DALGOS.map((a) => ({ a, r: simulateDisk(parsed.reqs!, H0, C, dir, a, countJump) })) : []), [parsed, H0, C, dir, countJump]);
  const directional = algo !== "fcfs" && algo !== "sstf";

  const series: Series[] = [];
  if (res) {
    // Solid line for seeks, dashed for the return jump of C-SCAN / C-LOOK. y = step number (downwards).
    let run: [number, number][] = [[H0, 0]];
    res.moves.forEach((m, i) => {
      if (m.jump) {
        if (run.length > 1) series.push({ points: run, color: SERIES_COLORS[0] });
        series.push({ points: [[m.from, -i], [m.to, -(i + 1)]], dashed: true, color: "var(--color-text-tertiary)", width: 1.5 });
        run = [[m.to, -(i + 1)]];
      } else run.push([m.to, -(i + 1)]);
    });
    if (run.length > 1) series.push({ points: run, color: SERIES_COLORS[0] });
  }
  const markers = res ? [{ x: H0, y: 0, label: String(H0), color: "var(--color-text-primary)" }, ...res.moves.map((m, i) => ({ x: m.to, y: -(i + 1), label: String(m.to), color: m.serviced === null ? "var(--color-text-tertiary)" : undefined }))] : [];
  const seq = res ? [H0, ...res.moves.map((m) => m.to)].join(" → ") : "";

  return (
    <div className="space-y-4">
      <Controls>
        <Field label={t.requests} className="min-w-60 flex-1">
          <Input value={reqText} dir="ltr" className="font-mono" aria-label={t.requests} onChange={(e) => setReqText(e.target.value)} />
        </Field>
        <div className="w-32"><NumberField label={t.head} value={head} min={0} onChange={setHead} /></div>
        <div className="w-36"><NumberField label={t.cylinders} value={cyl} min={2} max={1000000} onChange={setCyl} /></div>
      </Controls>
      <Panel className="space-y-3">
        <Segmented label={t.algorithm} value={algo} options={DALGOS.map((a) => ({ value: a, label: t["a_" + a] }))} onChange={setAlgo} />
        <div className="flex flex-wrap items-center gap-4">
          <Segmented label={t.direction} showLabel value={dir} options={[{ value: "up", label: t.up }, { value: "down", label: t.down }]} onChange={setDir} />
          <Check label={t.countJump} v={countJump} set={setCountJump} />
        </div>
        <p className="text-xs text-text-tertiary">{t["d_" + algo]}{!directional ? " " + t.dirUnused : ""}</p>
        {"err" in parsed && <ErrorText msg={parsed.err} />}
      </Panel>
      {res && (
        <>
          <Panel>
            <Stats>
              <Stat live label={t.total} value={res.total} hint={t.cylindersUnit} />
              <Stat label={t.avgSeek} value={(res.total / Math.max(1, res.order.length)).toFixed(2)} />
              <Stat label={t.serviced} value={res.order.length} />
              <Stat label={t.withJump} value={res.totalWithJumps} />
            </Stats>
            <div className="mt-4">
              <H end={<CopyButton text={seq} c={c} />}>{t.chart}</H>
              <Plot series={series} markers={markers} xDomain={[0, C - 1]} xLabel={t.cylinder} yLabel={t.step} height={Math.max(260, 60 + res.moves.length * 26)} yTickFormat={(v) => (Number.isInteger(v) ? String(-v) : "")} legend={false} exportName={`disk-${algo}`} />
              <p className="mt-2 break-words font-mono text-xs text-text-secondary" dir="ltr">{seq}</p>
            </div>
          </Panel>
          <Panel>
            <H>{t.movesTitle}</H>
            <DataTable
              head={["#", t.from, t.to, t.distance, t.note]}
              rows={res.moves.map((m, i) => [i + 1, m.from, m.to, m.jump && !countJump ? <span key="d" className="text-text-tertiary">({Math.abs(m.to - m.from)})</span> : Math.abs(m.to - m.from), m.jump ? t.jump : m.serviced === null ? t.toEdge : t.service])}
            />
          </Panel>
          <Panel>
            <H>{t.compareTitle}</H>
            <DataTable
              head={[t.algorithm, t.total, t.avgSeek, t.orderCol]}
              rows={compare.map(({ a, r }) => [t["a_" + a], r.total, (r.total / Math.max(1, r.order.length)).toFixed(2), <span key="o" className="font-mono text-xs">{r.order.join(" ")}</span>])}
              highlight={(i) => (compare[i].a === algo ? "bg-brand-primary-light" : undefined)}
            />
          </Panel>
        </>
      )}
    </div>
  );
}
