"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play, RotateCcw, Shuffle, SkipForward } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { ExportButtons } from "./eng-plot";
import { Controls, Stat, Stats, fmt, type ToolProps } from "./kit";
import { type Algo, type Op, counts, record, replay } from "./_eng-systems/sorting";
import { rng } from "./_eng-systems/comms";
import { Note, Table, statFit } from "./_eng-systems/ui";

const ALGOS: Algo[] = ["bubble", "insertion", "selection", "merge", "quick", "heap"];
const BIG_O: Record<Algo, [string, string, string, string, string]> = {
  bubble: ["O(n)", "O(n²)", "O(n²)", "O(1)", "yes"],
  insertion: ["O(n)", "O(n²)", "O(n²)", "O(1)", "yes"],
  selection: ["O(n²)", "O(n²)", "O(n²)", "O(1)", "no"],
  merge: ["O(n log n)", "O(n log n)", "O(n log n)", "O(n)", "yes"],
  quick: ["O(n log n)", "O(n log n)", "O(n²)", "O(log n)", "no"],
  heap: ["O(n log n)", "O(n log n)", "O(n log n)", "O(1)", "no"],
};
type Pattern = "random" | "nearly" | "reversed" | "few" | "custom";

function makeArray(p: Pattern, n: number, seed: number, custom: string): number[] {
  const r = rng(seed);
  if (p === "custom") {
    const v = custom
      .split(/[\s,;]+/)
      .map(Number)
      .filter((x) => Number.isFinite(x));
    return v.slice(0, 200);
  }
  const base = Array.from({ length: n }, (_, i) => i + 1);
  if (p === "reversed") return base.reverse();
  if (p === "few") return base.map(() => 1 + Math.floor(r.u() * 5) * Math.max(1, Math.round(n / 5)));
  if (p === "nearly") {
    for (let k = 0; k < Math.max(1, Math.round(n / 10)); k++) {
      const i = Math.floor(r.u() * n),
        j = Math.min(n - 1, i + 1 + Math.floor(r.u() * 3));
      [base[i], base[j]] = [base[j], base[i]];
    }
    return base;
  }
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(r.u() * (i + 1));
    [base[i], base[j]] = [base[j], base[i]];
  }
  return base;
}

export default function SortingVisualizer({ t }: ToolProps) {
  const [algo, setAlgo] = useState<Algo>("quick");
  const [size, setSize] = useState(32);
  const [speed, setSpeed] = useState(30);
  const [pattern, setPattern] = useState<Pattern>("random");
  const [custom, setCustom] = useState("38 27 43 3 9 82 10");
  const [seed, setSeed] = useState(7);
  const [k, setK] = useState(0);
  const [playing, setPlaying] = useState(false);
  const svgRef = useRef<SVGSVGElement>(null);

  const input = useMemo(() => makeArray(pattern, size, seed, custom), [pattern, size, seed, custom]);
  const ops = useMemo<Op[]>(() => record(algo, input), [algo, input]);
  const state = useMemo(() => replay(input, ops, k), [input, ops, k]);
  const op = k > 0 ? ops[k - 1] : null;
  const compareAll = useMemo(() => ALGOS.map((a) => ({ a, ...counts(record(a, input)) })), [input]);

  useEffect(() => {
    setK(0);
    setPlaying(false);
  }, [algo, input]);

  useEffect(() => {
    if (!playing) return;
    const ms = Math.max(5, 1000 / speed);
    const per = speed > 200 ? Math.ceil(speed / 200) : 1;
    const id = setInterval(() => {
      setK((x) => {
        const nx = Math.min(ops.length, x + per);
        if (nx >= ops.length) setPlaying(false);
        return nx;
      });
    }, ms);
    return () => clearInterval(id);
  }, [playing, speed, ops.length]);

  const n = state.a.length;
  const maxV = Math.max(1, ...input.map((v) => Math.abs(v)));
  const W = 640,
    H = 300;
  const bw = n ? W / n : W;
  const hot = new Set<number>();
  if (op && (op.t === "cmp" || op.t === "swap")) {
    hot.add(op.i);
    hot.add(op.j);
  } else if (op && op.t === "set") hot.add(op.i);
  const colorFor = (i: number) => {
    if (op && op.t === "swap" && hot.has(i)) return "#ef4444";
    if (op && op.t === "set" && hot.has(i)) return "#a855f7";
    if (op && op.t === "cmp" && hot.has(i)) return "#f59e0b";
    if (state.sorted.has(i)) return "#22c55e";
    return "var(--color-brand-primary)";
  };
  const opText = !op ? t.ready : op.t === "cmp" ? fmt(t.opCmp, { i: op.i, j: op.j, a: state.a[op.i], b: state.a[op.j] }) : op.t === "swap" ? fmt(t.opSwap, { i: op.i, j: op.j }) : op.t === "set" ? fmt(t.opSet, { i: op.i, v: op.v }) : fmt(t.opDone, { i: op.i });

  return (
    <div className="space-y-4">
      <Controls className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Select label={t.algo} value={algo} onChange={(v) => setAlgo(v as Algo)} options={ALGOS.map((a) => ({ value: a, label: t["a_" + a] }))} />
        <Select
          label={t.pattern}
          value={pattern}
          onChange={(v) => setPattern(v as Pattern)}
          options={(["random", "nearly", "reversed", "few", "custom"] as Pattern[]).map((p) => ({ value: p, label: t["p_" + p] }))}
        />
        {pattern === "custom" ? (
          <div className="min-w-0 sm:col-span-2">
            <label className="label" htmlFor="sort-custom">
              {t.custom}
            </label>
            <input id="sort-custom" dir="ltr" className="field font-mono" value={custom} onChange={(e) => setCustom(e.target.value)} />
          </div>
        ) : (
          <Slider label={t.size} value={size} onChange={setSize} min={5} max={120} step={1} showValue />
        )}
        <Slider label={t.speed} value={speed} onChange={setSpeed} min={1} max={500} step={1} showValue formatValue={(v) => fmt(t.perSec, { n: v })} />
      </Controls>
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => (k >= ops.length ? (setK(0), setPlaying(true)) : setPlaying(!playing))} disabled={!ops.length}>
          {playing ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
          {playing ? t.pause : t.play}
        </Button>
        <Button variant="secondary" onClick={() => setK((x) => Math.max(0, x - 1))} disabled={k === 0 || playing}>
          {t.back}
        </Button>
        <Button variant="secondary" onClick={() => setK((x) => Math.min(ops.length, x + 1))} disabled={k >= ops.length || playing}>
          <SkipForward size={16} aria-hidden="true" />
          {t.step}
        </Button>
        <Button variant="secondary" onClick={() => setK(ops.length)} disabled={k >= ops.length}>
          {t.finish}
        </Button>
        <Button
          variant="ghost"
          onClick={() => {
            setPlaying(false);
            setK(0);
          }}
        >
          <RotateCcw size={16} aria-hidden="true" />
          {t.reset}
        </Button>
        {pattern !== "custom" && pattern !== "reversed" && (
          <Button variant="ghost" onClick={() => setSeed((s) => s + 1)}>
            <Shuffle size={16} aria-hidden="true" />
            {t.shuffle}
          </Button>
        )}
      </div>
      <Stats className={statFit}>
        <Stat label={t.stepOf} value={`${k} / ${ops.length}`} live />
        <Stat label={t.comparisons} value={String(state.cmps)} live />
        <Stat label={algo === "merge" ? t.writes : t.swaps} value={String(algo === "merge" ? state.writes : state.swaps)} live />
        <Stat label={t.n} value={String(n)} />
      </Stats>
      <div className="panel min-w-0 space-y-2" dir="ltr">
        <p className="text-sm text-text-secondary" aria-live="polite">
          {opText}
        </p>
        <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label={t.bars}>
          {state.a.map((v, i) => {
            const h = (Math.abs(v) / maxV) * (H - 24);
            return (
              <g key={i}>
                <rect x={i * bw + (bw > 6 ? 1 : 0)} y={H - h} width={Math.max(1, bw - (bw > 6 ? 2 : 0))} height={h} rx={bw > 10 ? 2 : 0} fill={colorFor(i)} />
                {n <= 24 && (
                  <text x={i * bw + bw / 2} y={H - h - 6} textAnchor="middle" fontSize={11} fill="var(--color-text-secondary)">
                    {v}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-text-secondary">
          {[
            ["#f59e0b", t.lgCmp],
            ["#ef4444", t.lgSwap],
            ["#a855f7", t.lgSet],
            ["#22c55e", t.lgDone],
          ].map(([col, lab]) => (
            <span key={lab} className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: col }} aria-hidden="true" />
              {lab}
            </span>
          ))}
          <div className="ms-auto">
            <ExportButtons target={svgRef} name={`sorting-${algo}-step-${k}`} />
          </div>
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="panel min-w-0">
          <div className="mb-2 text-sm font-medium text-text-primary">{t.compareTitle}</div>
          <Table head={[t.algo, t.comparisons, t.swapsWrites]} rows={compareAll.map((r) => [t["a_" + r.a], String(r.cmps), String(r.a === "merge" ? r.writes : r.swaps)])} />
        </div>
        <div className="panel min-w-0">
          <div className="mb-2 text-sm font-medium text-text-primary">{t.complexity}</div>
          <Table head={[t.algo, t.best, t.avg, t.worst, t.space, t.stable]} rows={ALGOS.map((a) => [t["a_" + a], ...BIG_O[a].slice(0, 4), BIG_O[a][4] === "yes" ? t.yes : t.no])} />
        </div>
      </div>
      <Note>{t.note}</Note>
    </div>
  );
}
