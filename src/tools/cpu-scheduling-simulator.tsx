"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { NumberField } from "@/components/ui/NumberField";
import { Plus, Trash2 } from "@/components/icons";
import { Check, Controls, CopyButton, ErrorText, Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
import { DataTable, H, HUES } from "./_eng-computer/ui";
import { Gantt } from "./_eng-computer/gantt";
import { ALGOS, schedule, type Algo, type Proc } from "./_eng-computer/sched";

type Row = { id: string; at: string; bt: string; pr: string };

const EXAMPLES: { key: string; algo: Algo; q?: number; rows: [string, number, number, number][] }[] = [
  { key: "exFcfs", algo: "fcfs", rows: [["P1", 0, 24, 0], ["P2", 0, 3, 0], ["P3", 0, 3, 0]] },
  { key: "exSjf", algo: "sjf", rows: [["P1", 0, 6, 0], ["P2", 0, 8, 0], ["P3", 0, 7, 0], ["P4", 0, 3, 0]] },
  { key: "exSrtf", algo: "srtf", rows: [["P1", 0, 8, 0], ["P2", 1, 4, 0], ["P3", 2, 9, 0], ["P4", 3, 5, 0]] },
  { key: "exPrio", algo: "prio", rows: [["P1", 0, 10, 3], ["P2", 0, 1, 1], ["P3", 0, 2, 4], ["P4", 0, 1, 5], ["P5", 0, 5, 2]] },
  { key: "exRr", algo: "rr", q: 4, rows: [["P1", 0, 24, 0], ["P2", 0, 3, 0], ["P3", 0, 3, 0]] },
  { key: "exRrArr", algo: "rr", q: 2, rows: [["P1", 0, 5, 0], ["P2", 1, 4, 0], ["P3", 2, 2, 0], ["P4", 4, 1, 0]] },
];

const toRows = (r: [string, number, number, number][]): Row[] => r.map(([id, at, bt, pr]) => ({ id, at: String(at), bt: String(bt), pr: String(pr) }));
const n3 = (v: number) => String(Math.round(v * 1000) / 1000);

export default function CpuSchedulingSimulator({ t, c }: ToolProps) {
  const [rows, setRows] = useState<Row[]>(toRows(EXAMPLES[2].rows));
  const [algo, setAlgo] = useState<Algo>("srtf");
  const [q, setQ] = useState<number | null>(2);
  const [cs, setCs] = useState<number | null>(0);
  const [highIsLarger, setHighIsLarger] = useState(false);

  const usesPrio = algo === "prio" || algo === "prio-p";
  const parsed = useMemo(() => {
    const procs: Proc[] = [];
    for (const r of rows) {
      const at = Number(r.at), bt = Number(r.bt), pr = Number(r.pr || 0);
      if (!r.id.trim() || !Number.isFinite(at) || at < 0 || !Number.isFinite(bt) || bt <= 0 || !Number.isFinite(pr)) return { err: fmt(t.errRow, { id: r.id || "?" }) };
      procs.push({ id: r.id.trim(), at, bt, pr });
    }
    if (new Set(procs.map((p) => p.id)).size !== procs.length) return { err: t.errDup };
    if (!procs.length) return { err: t.errEmpty };
    return { procs };
  }, [rows, t]);

  const opts = { quantum: q ?? 2, cs: cs ?? 0, highIsLarger };
  const res = useMemo(() => ("procs" in parsed && parsed.procs ? schedule(parsed.procs, algo, opts) : null), [parsed, algo, opts.quantum, opts.cs, opts.highIsLarger]); // eslint-disable-line react-hooks/exhaustive-deps
  const compare = useMemo(() => ("procs" in parsed && parsed.procs ? ALGOS.map((a) => ({ a, r: schedule(parsed.procs!, a, opts) })) : []), [parsed, opts.quantum, opts.cs, opts.highIsLarger]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (i: number, k: keyof Row, v: string) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const add = () => setRows((rs) => [...rs, { id: "P" + (rs.length + 1), at: String(rs.length), bt: "3", pr: "1" }]);
  const load = (k: number) => {
    const e = EXAMPLES[k];
    setRows(toRows(e.rows));
    setAlgo(e.algo);
    if (e.q) setQ(e.q);
    setCs(0);
  };
  const ids = rows.map((r) => r.id.trim());
  const csv = res ? [["Process", "Arrival", "Burst", "Priority", "Start", "Completion", "Turnaround", "Waiting", "Response"].join(","), ...res.stats.map((s) => [s.id, s.at, s.bt, s.pr, s.start, s.ct, s.tat, s.wt, s.rt].join(","))].join("\n") : "";
  const best = compare.length ? Math.min(...compare.map((x) => x.r.avgWt)) : 0;

  return (
    <div className="space-y-4">
      <Controls>
        <Select label={t.algorithm} size="sm" value={algo} onChange={(v) => setAlgo(v as Algo)} options={ALGOS.map((a) => ({ value: a, label: t["a_" + a] }))} containerClassName="w-64" />
        {algo === "rr" && (
          <div className="w-32">
            <NumberField label={t.quantum} value={q} min={0.5} step={1} onChange={setQ} />
          </div>
        )}
        <div className="w-36">
          <NumberField label={t.cs} value={cs} min={0} step={0.5} onChange={setCs} />
        </div>
        {usesPrio && <Check label={t.highIsLarger} v={highIsLarger} set={setHighIsLarger} />}
        <Select label={t.example} size="sm" value="" placeholder={t.pickExample} onChange={(v) => load(+v)} options={EXAMPLES.map((e, i) => ({ value: String(i), label: t[e.key] }))} containerClassName="w-60" />
      </Controls>

      <Panel>
        <H end={<Button size="sm" variant="secondary" onClick={add}><Plus size={14} aria-hidden="true" />{t.addProcess}</Button>}>{t.processes}</H>
        <div className="space-y-2">
          <div className="grid grid-cols-[1fr_1fr_1fr_1fr_2.5rem] gap-2 text-xs font-medium text-text-secondary">
            <span>{t.process}</span>
            <span>{t.arrival}</span>
            <span>{t.burst}</span>
            <span className={usesPrio ? "" : "opacity-40"}>{t.priority}</span>
            <span />
          </div>
          {rows.map((r, i) => (
            <div key={i} className="grid grid-cols-[1fr_1fr_1fr_1fr_2.5rem] items-center gap-2">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: HUES[i % HUES.length] }} aria-hidden="true" />
                <input className="field min-w-0" value={r.id} dir="ltr" aria-label={t.process} onChange={(e) => set(i, "id", e.target.value)} />
              </span>
              <input className="field min-w-0" inputMode="decimal" value={r.at} dir="ltr" aria-label={`${t.arrival} ${r.id}`} onChange={(e) => set(i, "at", e.target.value)} />
              <input className="field min-w-0" inputMode="decimal" value={r.bt} dir="ltr" aria-label={`${t.burst} ${r.id}`} onChange={(e) => set(i, "bt", e.target.value)} />
              <input className="field min-w-0 disabled:opacity-40" inputMode="decimal" value={r.pr} dir="ltr" disabled={!usesPrio} aria-label={`${t.priority} ${r.id}`} onChange={(e) => set(i, "pr", e.target.value)} />
              <IconButton label={c.remove} variant="ghost" size="sm" disabled={rows.length <= 1} onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}>
                <Trash2 size={15} />
              </IconButton>
            </div>
          ))}
        </div>
        {usesPrio && <p className="mt-2 text-xs text-text-tertiary">{highIsLarger ? t.prioNoteHigh : t.prioNoteLow}</p>}
        {"err" in parsed && <ErrorText msg={parsed.err} />}
      </Panel>

      {res && (
        <>
          <Panel>
            <H>{fmt(t.ganttTitle, { a: t["a_" + algo] })}</H>
            <Gantt slices={res.slices} ids={ids} idleLabel={t.idle} csLabel="CS" exportName={`gantt-${algo}`} ariaLabel={t.ganttTitle} />
            <Stats className="mt-4">
              <Stat live label={t.avgWt} value={n3(res.avgWt)} />
              <Stat label={t.avgTat} value={n3(res.avgTat)} />
              <Stat label={t.avgRt} value={n3(res.avgRt)} />
              <Stat label={t.util} value={`${n3(res.util * 100)}%`} hint={fmt(t.throughput, { v: n3(res.throughput) })} />
            </Stats>
          </Panel>
          <Panel>
            <H end={<CopyButton text={csv} c={c} />}>{t.perProcess}</H>
            <DataTable
              head={[t.process, t.arrival, t.burst, ...(usesPrio ? [t.priority] : []), t.firstRun, t.completion, t.turnaround, t.waiting, t.response]}
              rows={[
                ...res.stats.map((s) => [<b key="i">{s.id}</b>, n3(s.at), n3(s.bt), ...(usesPrio ? [s.pr] : []), n3(s.start), n3(s.ct), n3(s.tat), n3(s.wt), n3(s.rt)]),
                [<b key="avg">{t.average}</b>, "", "", ...(usesPrio ? [""] : []), "", "", <b key="t">{n3(res.avgTat)}</b>, <b key="w">{n3(res.avgWt)}</b>, <b key="r">{n3(res.avgRt)}</b>],
              ]}
            />
            <p className="mt-2 text-xs text-text-tertiary">{t.formulas}</p>
          </Panel>
          <Panel>
            <H>{t.compareTitle}</H>
            <DataTable
              head={[t.algorithm, t.avgWt, t.avgTat, t.avgRt, t.switches, t.makespan]}
              rows={compare.map(({ a, r }) => [<span key="a" className={a === algo ? "font-semibold" : ""}>{t["a_" + a]}</span>, n3(r.avgWt), n3(r.avgTat), n3(r.avgRt), r.switches, n3(r.makespan)])}
              highlight={(i) => (Math.abs(compare[i].r.avgWt - best) < 1e-9 ? "bg-semantic-success-muted" : undefined)}
            />
            <p className="mt-2 text-xs text-text-tertiary">{t.compareNote}</p>
          </Panel>
        </>
      )}
    </div>
  );
}
