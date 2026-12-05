"use client";
import { useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Controls, DownloadButton, ErrorText, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Diagram, fmtEng, niceTicks } from "./eng-plot";
import { type Col, type Row, CodeNote, NumIn, ResultTable, RowsEditor, Working, mkRows, num } from "./_eng-civil-industrial/ui";
import { type ActResult, normCdf, normInv, parsePreds, pathVariance, pertTime, solveCpm } from "./_eng-civil-industrial/cpm";

type Mode = "cpm" | "pert";

// Hillier and Lieberman's "Reliable Construction" project (three-time estimates in weeks).
const CONSTRUCTION: (string | number)[][] = [
  ["A", "", 2, 1, 2, 3],
  ["B", "A", 4, 2, 3.5, 8],
  ["C", "B", 10, 6, 9, 18],
  ["D", "C", 6, 4, 5.5, 10],
  ["E", "C", 4, 1, 4.5, 5],
  ["F", "E", 5, 4, 4, 10],
  ["G", "D", 7, 5, 6.5, 11],
  ["H", "E, G", 9, 5, 8, 17],
  ["I", "C", 7, 3, 7.5, 9],
  ["J", "F, I", 8, 3, 9, 9],
  ["K", "J", 4, 4, 4, 4],
  ["L", "J", 5, 1, 5.5, 7],
  ["M", "H", 2, 1, 2, 3],
  ["N", "K, L", 6, 5, 5.5, 9],
];
const SOFTWARE: (string | number)[][] = [
  ["A", "", 3, 2, 3, 4],
  ["B", "A", 5, 3, 5, 9],
  ["C", "A", 4, 2, 4, 6],
  ["D", "B", 6, 4, 6, 8],
  ["E", "B, C", 3, 2, 3, 4],
  ["F", "D, E", 2, 1, 2, 3],
];
const PRESETS: Record<string, { rows: (string | number)[][]; mode: Mode; unit: string }> = {
  construction: { rows: CONSTRUCTION, mode: "pert", unit: "weeks" },
  software: { rows: SOFTWARE, mode: "cpm", unit: "days" },
};
const ALL_KEYS: Col[] = ["id", "preds", "d", "a", "m", "b"].map((key) => ({ key, label: key }));

const NW = 104, NH = 58, CX = 150, CY = 80, PAD = 20;

export default function CpmPert({ t, c }: ToolProps) {
  const [preset, setPreset] = useState("construction");
  const [mode, setMode] = useState<Mode>("pert");
  const [unit, setUnit] = useState("weeks");
  const [rows, setRows] = useState<Row[]>(() => mkRows(ALL_KEYS, CONSTRUCTION));
  const [target, setTarget] = useState(47);
  const [prob, setProb] = useState(95);

  const applyPreset = (p: string) => {
    setPreset(p);
    setRows(mkRows(ALL_KEYS, PRESETS[p].rows));
    setMode(PRESETS[p].mode);
    setUnit(PRESETS[p].unit);
    setTarget(p === "construction" ? 47 : 20);
  };

  const cols: Col[] = [
    { key: "id", label: t.colId, text: true, width: "min-w-14 w-16" },
    { key: "preds", label: t.colPreds, text: true, width: "min-w-24", placeholder: "-" },
    ...(mode === "cpm"
      ? [{ key: "d", label: t.colDuration, width: "min-w-20" }]
      : [
          { key: "a", label: t.colA, width: "min-w-16" },
          { key: "m", label: t.colM, width: "min-w-16" },
          { key: "b", label: t.colB, width: "min-w-16" },
        ]),
  ];

  const { res, inputErr } = useMemo(() => {
    const acts = [];
    for (const r of rows) {
      const id = (r.id ?? "").trim();
      if (!id) continue;
      let d: number, variance = 0;
      if (mode === "cpm") d = num(r, "d");
      else {
        const a = num(r, "a"), m = num(r, "m"), b = num(r, "b");
        if (!(a <= m && m <= b)) return { res: null, inputErr: fmt(t.errAmb, { id }) };
        ({ te: d, variance } = pertTime(a, m, b));
      }
      acts.push({ id, preds: parsePreds(r.preds ?? ""), d, variance });
    }
    const s = solveCpm(acts);
    if (!s.ok) {
      const msg = { empty: t.errEmpty, duplicate: t.errDuplicate, unknown: t.errUnknown, cycle: t.errCycle, duration: t.errDuration }[s.error];
      return { res: null, inputErr: fmt(msg, { id: s.detail }) };
    }
    return { res: s, inputErr: null };
  }, [rows, mode, t]);

  const u = t["unit_" + unit] ?? unit;
  const pert = mode === "pert";
  // PERT: use the critical path with the largest variance (conservative when several are critical).
  const crit = res ? [...res.paths].sort((p, q) => pathVariance(res.acts, q) - pathVariance(res.acts, p))[0] ?? [] : [];
  const variance = res && pert ? pathVariance(res.acts, crit) : 0;
  const sd = Math.sqrt(variance);
  const zT = sd > 0 && res ? (target - res.duration) / sd : NaN;
  const pT = sd > 0 ? normCdf(zT) : res ? (target >= res.duration ? 1 : 0) : NaN;
  const tP = res ? res.duration + normInv(Math.min(0.9999, Math.max(0.0001, prob / 100))) * sd : NaN;

  const steps = useMemo(() => {
    if (!res) return [] as string[];
    const n = (v: number) => fmtEng(v);
    const by = new Map(res.acts.map((a) => [a.id, a]));
    const L: string[] = [];
    if (pert) {
      L.push("# " + t.stepPert);
      L.push("te = (a + 4m + b) / 6,   σ² = ((b - a) / 6)²");
      for (const r of rows) {
        const a = by.get((r.id ?? "").trim());
        if (!a) continue;
        L.push(`${a.id}: te = (${r.a} + 4×${r.m} + ${r.b}) / 6 = ${n(a.d)},   σ² = ((${r.b} - ${r.a}) / 6)² = ${n(a.variance)}`);
      }
    }
    L.push("# " + t.stepForward);
    for (const id of res.order) {
      const a = by.get(id)!;
      const es = a.preds.length ? `max(${a.preds.map((p) => `EF${p} ${n(by.get(p)!.ef)}`).join(", ")}) = ${n(a.es)}` : "0";
      L.push(`${id}: ES = ${es},   EF = ${n(a.es)} + ${n(a.d)} = ${n(a.ef)}`);
    }
    L.push(fmt(t.stepDuration, { d: n(res.duration) }));
    L.push("# " + t.stepBackward);
    for (const id of [...res.order].reverse()) {
      const a = by.get(id)!;
      const lf = a.succs.length ? `min(${a.succs.map((s) => `LS${s} ${n(by.get(s)!.ls)}`).join(", ")}) = ${n(a.lf)}` : n(res.duration);
      L.push(`${id}: LF = ${lf},   LS = ${n(a.lf)} - ${n(a.d)} = ${n(a.ls)},   TF = LS - ES = ${n(a.tf)},   FF = ${n(a.ff)}`);
    }
    if (pert && crit.length) {
      L.push("# " + t.stepProb);
      L.push(`σ²(${crit.join("-")}) = ${crit.map((id) => n(by.get(id)!.variance)).join(" + ")} = ${n(variance)},   σ = ${n(sd)}`);
      if (sd > 0) {
        L.push(`Z = (T - Te) / σ = (${n(target)} - ${n(res.duration)}) / ${n(sd)} = ${n(zT)}`);
        L.push(`P(T ≤ ${n(target)}) = Φ(${n(zT)}) = ${n(pT)}`);
        L.push(`T(${n(prob)}%) = Te + z·σ = ${n(res.duration)} + ${n(normInv(prob / 100))} × ${n(sd)} = ${n(tP)}`);
      }
    }
    return L;
  }, [res, rows, pert, t, crit, variance, sd, target, zT, pT, prob, tP]);

  const csv = res
    ? ["id,predecessors,duration,ES,EF,LS,LF,TF,FF,critical", ...res.acts.map((a) => [a.id, `"${a.preds.join(" ")}"`, a.d, a.es, a.ef, a.ls, a.lf, a.tf, a.ff, a.critical ? "yes" : "no"].map((v) => (typeof v === "number" ? +v.toFixed(4) : v)).join(","))].join("\n")
    : "";

  const unitOpts = ["days", "weeks", "hours", "months"].map((k) => ({ value: k, label: t["unit_" + k] }));

  return (
    <div className="space-y-4">
      <Controls>
        <div className="min-w-48 flex-1">
          <Select label={t.preset} value={preset} onChange={applyPreset} options={Object.keys(PRESETS).map((k) => ({ value: k, label: t["preset_" + k] }))} />
        </div>
        <Segmented value={mode} onChange={setMode} options={[{ value: "cpm", label: t.modeCpm }, { value: "pert", label: t.modePert }]} label={t.mode} showLabel />
        <div className="w-36">
          <Select label={t.unit} value={unit} onChange={setUnit} options={unitOpts} />
        </div>
      </Controls>

      <Panel className="space-y-3">
        <h3 className="text-sm font-semibold text-text-primary">{t.activities}</h3>
        <RowsEditor
          cols={cols}
          rows={rows}
          onChange={setRows}
          addLabel={t.addActivity}
          removeLabel={t.removeActivity}
          rowLabel={t.activity}
          extraHead={pert ? "te / σ²" : undefined}
          extraCell={
            pert
              ? (r) => {
                  const a = num(r, "a"), m = num(r, "m"), b = num(r, "b");
                  if (![a, m, b].every(Number.isFinite)) return "-";
                  const p = pertTime(a, m, b);
                  return `${fmtEng(p.te)} / ${fmtEng(p.variance)}`;
                }
              : undefined
          }
        />
        <p className="text-xs text-text-tertiary">{pert ? t.hintPert : t.hintCpm}</p>
      </Panel>

      <ErrorText msg={inputErr} />

      {res && (
        <>
          <Stats>
            <Stat label={pert ? t.expectedDuration : t.duration} value={`${fmtEng(res.duration)} ${u}`} />
            <Stat label={t.criticalPath} value={<span dir="ltr">{crit.join(" → ") || "-"}</span>} hint={res.paths.length > 1 ? fmt(t.nPaths, { n: res.paths.length }) : undefined} />
            {pert && <Stat label={t.pathSd} value={`${fmtEng(sd)} ${u}`} hint={`σ² = ${fmtEng(variance)}`} />}
            <Stat label={t.activitiesCount} value={String(res.acts.length)} hint={fmt(t.nCritical, { n: res.acts.filter((a) => a.critical).length })} />
          </Stats>

          {pert && (
            <Panel className="space-y-3">
              <h3 className="text-sm font-semibold text-text-primary">{t.probability}</h3>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex items-end gap-3">
                  <NumIn className="w-36" label={t.targetTime} value={target} onChange={setTarget} unit={u} min={0} />
                  <Stat className="flex-1" label={fmt(t.pMeet, { t: fmtEng(target) })} value={Number.isFinite(pT) ? `${(pT * 100).toFixed(2)}%` : "-"} hint={Number.isFinite(zT) ? `Z = ${zT.toFixed(3)}` : undefined} />
                </div>
                <div className="flex items-end gap-3">
                  <NumIn className="w-36" label={t.confidence} value={prob} onChange={setProb} unit="%" min={0.01} max={99.99} />
                  <Stat className="flex-1" label={t.timeFor} value={`${fmtEng(tP)} ${u}`} />
                </div>
              </div>
              {res.paths.length > 1 && <p className="text-xs text-text-tertiary">{t.multiPathNote}</p>}
            </Panel>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-text-primary">{t.schedule}</h3>
            <DownloadButton data={csv} filename="cpm-schedule.csv" type="text/csv" c={c} label="CSV" />
          </div>
          <ResultTable
            head={[t.colId, t.colPreds, t.colDuration, "ES", "EF", "LS", "LF", t.totalFloat, t.freeFloat]}
            rows={res.acts.map((a) => [a.id, a.preds.join(", ") || "-", fmtEng(a.d), fmtEng(a.es), fmtEng(a.ef), fmtEng(a.ls), fmtEng(a.lf), fmtEng(a.tf), fmtEng(a.ff)])}
            highlight={res.acts.map((a) => a.critical)}
          />
          <p className="text-xs text-text-tertiary">{t.highlightNote}</p>

          <Panel className="space-y-2">
            <h3 className="text-sm font-semibold text-text-primary">{t.network}</h3>
            <Network acts={res.acts} t={t} />
          </Panel>
          <Panel className="space-y-2">
            <h3 className="text-sm font-semibold text-text-primary">{t.gantt}</h3>
            <Gantt acts={res.acts} duration={res.duration} unit={u} t={t} />
          </Panel>

          <Working title={t.working} lines={steps} />
        </>
      )}
      <CodeNote>{t.note}</CodeNote>
    </div>
  );
}

function Network({ acts, t }: { acts: ActResult[]; t: Record<string, string> }) {
  // Columns by longest-path level; order inside a column by the average row of predecessors.
  const levels: ActResult[][] = [];
  for (const a of acts) (levels[a.level] ??= []).push(a);
  const pos = new Map<string, { x: number; y: number }>();
  levels.forEach((col, li) => {
    const keyed = col.map((a, i) => {
      const ys = a.preds.map((p) => pos.get(p)?.y ?? 0);
      return { a, k: ys.length ? ys.reduce((s, v) => s + v, 0) / ys.length : i * CY };
    });
    keyed.sort((p, q) => p.k - q.k);
    keyed.forEach(({ a }, i) => pos.set(a.id, { x: PAD + li * CX, y: PAD + 14 + i * CY }));
  });
  const rowsMax = Math.max(...levels.map((l) => l.length));
  const W = PAD * 2 + (levels.length - 1) * CX + NW;
  const H = PAD * 2 + 14 + (rowsMax - 1) * CY + NH;
  const by = new Map(acts.map((a) => [a.id, a]));
  const n = (v: number) => fmtEng(v, 3);
  return (
    <div className="overflow-x-auto">
      <div style={{ minWidth: Math.min(W, 1100) * 0.75 }}>
        <Diagram width={W} height={H} ariaLabel={t.network} exportName="cpm-network">
          <defs>
            <marker id="cpm-arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
              <path d="M0,0 L10,5 L0,10 z" fill="var(--color-text-tertiary)" />
            </marker>
            <marker id="cpm-arr-c" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
              <path d="M0,0 L10,5 L0,10 z" fill="var(--color-brand-primary)" />
            </marker>
          </defs>
          {acts.flatMap((a) =>
            a.succs.map((s) => {
              const p = pos.get(a.id)!, q = pos.get(s)!;
              const b = by.get(s)!;
              const critical = a.critical && b.critical && Math.abs(b.es - a.ef) < 1e-9;
              const x1 = p.x + NW, y1 = p.y + NH / 2, x2 = q.x - 2, y2 = q.y + NH / 2;
              const mx = (x1 + x2) / 2;
              return <path key={a.id + ">" + s} d={`M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`} fill="none" stroke={critical ? "var(--color-brand-primary)" : "var(--color-text-tertiary)"} strokeWidth={critical ? 2.2 : 1.2} markerEnd={`url(#${critical ? "cpm-arr-c" : "cpm-arr"})`} />;
            }),
          )}
          {acts.map((a) => {
            const p = pos.get(a.id)!;
            const stroke = a.critical ? "var(--color-brand-primary)" : "var(--color-text-secondary)";
            return (
              <g key={a.id} fontSize="11" textAnchor="middle">
                <rect x={p.x} y={p.y} width={NW} height={NH} rx={6} fill="var(--color-surface-card)" stroke={stroke} strokeWidth={a.critical ? 2 : 1.2} />
                <line x1={p.x} x2={p.x + NW} y1={p.y + 19} y2={p.y + 19} stroke="var(--color-border)" />
                <line x1={p.x} x2={p.x + NW} y1={p.y + 39} y2={p.y + 39} stroke="var(--color-border)" />
                <text x={p.x + 17} y={p.y + 14} fill="var(--color-text-secondary)">{n(a.es)}</text>
                <text x={p.x + NW / 2} y={p.y + 14} fill="var(--color-text-secondary)">{n(a.d)}</text>
                <text x={p.x + NW - 17} y={p.y + 14} fill="var(--color-text-secondary)">{n(a.ef)}</text>
                <text x={p.x + NW / 2} y={p.y + 34} fontSize="13" fontWeight="600" fill={a.critical ? "var(--color-brand-primary)" : "var(--color-text-primary)"}>
                  {a.id.length > 12 ? a.id.slice(0, 11) + "…" : a.id}
                </text>
                <text x={p.x + 17} y={p.y + 53} fill="var(--color-text-secondary)">{n(a.ls)}</text>
                <text x={p.x + NW / 2} y={p.y + 53} fill="var(--color-text-tertiary)">{n(a.tf)}</text>
                <text x={p.x + NW - 17} y={p.y + 53} fill="var(--color-text-secondary)">{n(a.lf)}</text>
              </g>
            );
          })}
          <text x={PAD} y={PAD} fontSize="10" fill="var(--color-text-tertiary)">
            {t.nodeKey}
          </text>
        </Diagram>
      </div>
    </div>
  );
}

function Gantt({ acts, duration, unit, t }: { acts: ActResult[]; duration: number; unit: string; t: Record<string, string> }) {
  const list = [...acts].sort((a, b) => a.es - b.es || a.ef - b.ef);
  const W = 640, LX = 64, RX = 16, RH = 24, TOP = 10;
  const H = TOP + list.length * RH + 34;
  const span = duration || 1;
  const X = (v: number) => LX + (v / span) * (W - LX - RX);
  const ticks = niceTicks(0, span, 8).filter((v) => v >= 0 && v <= span + 1e-9);
  return (
    <Diagram width={W} height={H} ariaLabel={t.gantt} exportName="cpm-gantt">
      {ticks.map((v) => (
        <g key={v}>
          <line x1={X(v)} x2={X(v)} y1={TOP} y2={TOP + list.length * RH} stroke="var(--color-border)" strokeWidth={0.6} />
          <text x={X(v)} y={TOP + list.length * RH + 14} fontSize="10" textAnchor="middle" fill="var(--color-text-tertiary)">
            {fmtEng(v)}
          </text>
        </g>
      ))}
      <text x={(LX + W - RX) / 2} y={H - 4} fontSize="11" textAnchor="middle" fill="var(--color-text-secondary)">
        {t.time} ({unit})
      </text>
      {list.map((a, i) => {
        const y = TOP + i * RH + 4;
        return (
          <g key={a.id}>
            <text x={LX - 6} y={y + 12} fontSize="11" textAnchor="end" fill="var(--color-text-primary)">
              {a.id.length > 9 ? a.id.slice(0, 8) + "…" : a.id}
            </text>
            {a.tf > 0 && <rect x={X(a.ef)} y={y + 4} width={Math.max(0, X(a.ef + a.tf) - X(a.ef))} height={8} rx={2} fill="none" stroke="var(--color-text-tertiary)" strokeDasharray="3 2" />}
            <rect x={X(a.es)} y={y} width={Math.max(1.5, X(a.ef) - X(a.es))} height={16} rx={3} fill={a.critical ? "var(--color-brand-primary)" : "#0ea5e9"} opacity={a.critical ? 0.9 : 0.75} />
          </g>
        );
      })}
    </Diagram>
  );
}
