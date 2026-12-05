"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Plus, Trash2 } from "@/components/icons";
import { Check, Controls, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Plot, type Series, fmtEng } from "./eng-plot";
import { CodeNote, NumIn, ResultTable, Working } from "./_eng-civil-industrial/ui";
import { type Constraint, type LpInput, type Sense, type Tableau, drawBox, feasiblePolygon, simplex } from "./_eng-civil-industrial/lp";
import { cn } from "@/lib/utils";

type Model = { maximize: boolean; c: number[]; cons: (Constraint & { id: number })[] };
let cid = 1;
const k = (a: number[], sense: Sense, b: number) => ({ id: cid++, a, sense, b });
const PRESETS: Record<string, () => Model> = {
  wyndor: () => ({ maximize: true, c: [3, 5], cons: [k([1, 0], "<=", 4), k([0, 2], "<=", 12), k([3, 2], "<=", 18)] }),
  paint: () => ({ maximize: true, c: [5, 4], cons: [k([6, 4], "<=", 24), k([1, 2], "<=", 6), k([-1, 1], "<=", 1), k([0, 1], "<=", 2)] }),
  diet: () => ({ maximize: false, c: [0.3, 0.9], cons: [k([1, 1], ">=", 800), k([0.21, -0.3], "<=", 0), k([0.03, -0.01], ">=", 0)] }),
  equality: () => ({ maximize: false, c: [4, 1], cons: [k([3, 1], "=", 3), k([4, 3], ">=", 6), k([1, 2], "<=", 4)] }),
  three: () => ({ maximize: true, c: [5, 4, 3], cons: [k([2, 3, 1], "<=", 5), k([4, 1, 2], "<=", 11), k([3, 4, 2], "<=", 8)] }),
  infeasible: () => ({ maximize: true, c: [1, 1], cons: [k([1, 1], "<=", 1), k([1, 1], ">=", 3)] }),
  unbounded: () => ({ maximize: true, c: [2, 1], cons: [k([1, -1], "<=", 10), k([2, 0], "<=", 40)] }),
};

/** Show a value as a simple fraction p/q (q <= 1000) when it is one, else as a decimal. */
function frac(v: number): string {
  if (!Number.isFinite(v)) return "-";
  if (Math.abs(v - Math.round(v)) < 1e-9) return String(Math.round(v));
  let h1 = 1, h0 = 0, k1 = 0, k0 = 1, x = Math.abs(v);
  for (let i = 0; i < 20; i++) {
    const a = Math.floor(x);
    [h1, h0] = [a * h1 + h0, h1];
    [k1, k0] = [a * k1 + k0, k1];
    if (k1 > 1000) break;
    if (Math.abs(h1 / k1 - Math.abs(v)) < 1e-9) return `${v < 0 ? "-" : ""}${h1}/${k1}`;
    if (x - a < 1e-12) break;
    x = 1 / (x - a);
  }
  return fmtEng(v);
}
const SENSE_LABEL: Record<Sense, string> = { "<=": "≤", ">=": "≥", "=": "=" };

export default function LinearProgrammingSolver({ t }: ToolProps) {
  const [preset, setPreset] = useState("wyndor");
  const [m, setM] = useState<Model>(PRESETS.wyndor);
  const [fractions, setFractions] = useState(true);
  const n = m.c.length;
  const nf = fractions ? frac : (v: number) => fmtEng(v);

  const applyPreset = (p: string) => {
    setPreset(p);
    setM(PRESETS[p]());
  };
  const setN = (v: string) => {
    const nn = Number(v);
    setM((o) => ({
      ...o,
      c: Array.from({ length: nn }, (_, j) => o.c[j] ?? 0),
      cons: o.cons.map((c) => ({ ...c, a: Array.from({ length: nn }, (_, j) => c.a[j] ?? 0) })),
    }));
  };
  const setCon = (id: number, p: Partial<Constraint>) => setM((o) => ({ ...o, cons: o.cons.map((c) => (c.id === id ? { ...c, ...p } : c)) }));

  const input: LpInput = useMemo(() => ({ maximize: m.maximize, c: m.c, cons: m.cons.map(({ a, sense, b }) => ({ a, sense, b })) }), [m]);
  const res = useMemo(() => simplex(input), [input]);
  const xn = (j: number) => `x${j + 1}`;
  const sub = (j: number) => `x${"₁₂₃₄₅₆₇₈"[j] ?? j + 1}`;
  const statusText = { optimal: t.optimal, infeasible: t.infeasible, unbounded: t.unbounded, error: t.error }[res.status];

  // Graphical method for two variables.
  const graph = useMemo(() => {
    if (n !== 2) return null;
    const [X, Y] = drawBox(input, res.status === "optimal" ? res.x : []);
    const poly = feasiblePolygon(input, X, Y);
    const series: Series[] = input.cons.map((c, i) => {
      const [a, b] = c.a;
      const pts: [number, number][] = Math.abs(b) > 1e-12 ? [[0, c.b / b], [X, (c.b - a * X) / b]] : Math.abs(a) > 1e-12 ? [[c.b / a, 0], [c.b / a, Y]] : [];
      return { points: pts, label: `(${i + 1}) ${fmtEng(a)}x₁ ${b < 0 ? "-" : "+"} ${fmtEng(Math.abs(b))}x₂ ${SENSE_LABEL[c.sense]} ${fmtEng(c.b)}`, color: ["#0ea5e9", "#22c55e", "#a855f7", "#f59e0b", "#ef4444", "#14b8a6", "#64748b"][i % 7] };
    });
    if (res.status === "optimal") {
      const [c1, c2] = input.c;
      const z = res.z;
      const pts: [number, number][] = Math.abs(c2) > 1e-12 ? [[0, z / c2], [X, (z - c1 * X) / c2]] : Math.abs(c1) > 1e-12 ? [[z / c1, 0], [z / c1, Y]] : [];
      series.push({ points: pts, label: `Z = ${fmtEng(z)}`, color: "var(--color-brand-primary)", dashed: true });
    }
    return { X, Y, poly, series };
  }, [n, input, res]);

  const steps = useMemo(() => {
    const L: string[] = [];
    const term = (cs: number[]) => cs.map((v, j) => `${j === 0 ? (v < 0 ? "-" : "") : v < 0 ? " - " : " + "}${nf(Math.abs(v))}${sub(j)}`).join("");
    L.push("# " + t.stepModel);
    L.push(`${m.maximize ? "max" : "min"} Z = ${term(m.c)}`);
    m.cons.forEach((c, i) => L.push(`(${i + 1})  ${term(c.a)} ${SENSE_LABEL[c.sense]} ${nf(c.b)}`));
    L.push(`${Array.from({ length: n }, (_, j) => sub(j)).join(", ")} ≥ 0`);
    L.push("# " + t.stepStandard);
    m.cons.forEach((c, i) => {
      const neg = c.b < 0;
      const s: Sense = neg ? (c.sense === "<=" ? ">=" : c.sense === ">=" ? "<=" : "=") : c.sense;
      const a = neg ? c.a.map((v) => -v) : c.a;
      const extra = s === "<=" ? ` + s${i + 1}` : s === ">=" ? ` - e${i + 1} + a${i + 1}` : ` + a${i + 1}`;
      L.push(`(${i + 1})  ${term(a)}${extra} = ${nf(neg ? -c.b : c.b)}${neg ? "   " + t.stepFlipped : ""}`);
    });
    if (!m.maximize) L.push(t.stepMin);
    if (m.cons.some((c) => c.sense !== "<=" || c.b < 0)) L.push(t.stepTwoPhase);
    L.push(t.stepRule);
    return L;
  }, [m, n, t, nf]);

  const zLabel = (tab: Tableau) => (tab.phase === 1 ? "-W" : m.maximize ? "Z" : "-Z");

  return (
    <div className="space-y-4">
      <Controls>
        <div className="min-w-48 flex-1">
          <Select label={t.preset} value={preset} onChange={applyPreset} options={Object.keys(PRESETS).map((p) => ({ value: p, label: t["preset_" + p] }))} />
        </div>
        <Segmented value={m.maximize ? "max" : "min"} onChange={(v) => setM((o) => ({ ...o, maximize: v === "max" }))} options={[{ value: "max", label: t.maximize }, { value: "min", label: t.minimize }]} label={t.goal} showLabel />
        <div className="w-28">
          <Select label={t.variables} value={String(n)} onChange={setN} options={[2, 3, 4, 5, 6, 7, 8].map((v) => ({ value: String(v), label: String(v) }))} />
        </div>
        <Check label={t.fractions} v={fractions} set={setFractions} />
      </Controls>

      <Panel className="space-y-4">
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-text-primary">{fmt(t.objective, { goal: m.maximize ? t.maximize : t.minimize })}</h3>
          <div className="flex flex-wrap items-end gap-2" dir="ltr">
            <span className="pb-2 text-sm text-text-secondary">Z =</span>
            {m.c.map((v, j) => (
              <NumIn key={j} compact className="w-24" label={sub(j)} ariaLabel={fmt(t.coefOf, { v: xn(j) })} value={v} onChange={(x) => setM((o) => ({ ...o, c: o.c.map((y, i) => (i === j ? x : y)) }))} />
            ))}
          </div>
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-text-primary">{t.constraints}</h3>
            <Button size="sm" variant="secondary" onClick={() => setM((o) => ({ ...o, cons: [...o.cons, k(Array(o.c.length).fill(1), "<=", 10)] }))}>
              <Plus size={14} aria-hidden="true" />
              {t.addConstraint}
            </Button>
          </div>
          {m.cons.map((c, i) => (
            <div key={c.id} className="flex flex-wrap items-end gap-2 border-b border-border pb-2 last:border-0" dir="ltr">
              <span className="w-6 pb-2 text-xs text-text-tertiary tabular-nums">({i + 1})</span>
              {c.a.map((v, j) => (
                <NumIn key={j} compact className="w-20" label={sub(j)} ariaLabel={fmt(t.coefIn, { v: xn(j), n: i + 1 })} value={v} onChange={(x) => setCon(c.id, { a: c.a.map((y, q) => (q === j ? x : y)) })} />
              ))}
              <Select containerClassName="w-20" size="sm" aria-label={fmt(t.senseOf, { n: i + 1 })} value={c.sense} onChange={(v) => setCon(c.id, { sense: v as Sense })} options={(["<=", ">=", "="] as Sense[]).map((s) => ({ value: s, label: SENSE_LABEL[s] }))} />
              <NumIn compact className="w-24" label={t.rhs} ariaLabel={fmt(t.rhsOf, { n: i + 1 })} value={c.b} onChange={(x) => setCon(c.id, { b: x })} />
              <IconButton label={fmt(t.removeConstraint, { n: i + 1 })} disabled={m.cons.length <= 1} onClick={() => setM((o) => ({ ...o, cons: o.cons.filter((x) => x.id !== c.id) }))}>
                <Trash2 size={15} />
              </IconButton>
            </div>
          ))}
          <p className="text-xs text-text-tertiary">{t.nonneg}</p>
        </div>
      </Panel>

      <Stats>
        <Stat label={t.status} value={statusText} live />
        {res.status === "optimal" && (
          <>
            <Stat label={m.maximize ? t.maxZ : t.minZ} value={<span dir="ltr">{nf(res.z)}</span>} hint={res.alternative ? t.alternative : undefined} />
            <Stat label={t.solution} value={<span dir="ltr">{res.x.map((v, j) => `${sub(j)} = ${nf(v)}`).join(", ")}</span>} />
            <Stat label={t.iterations} value={String(res.iterations)} />
          </>
        )}
      </Stats>
      {res.status === "infeasible" && <CodeNote>{t.infeasibleHelp}</CodeNote>}
      {res.status === "unbounded" && <CodeNote>{t.unboundedHelp}</CodeNote>}

      {res.status === "optimal" && (
        <ResultTable
          head={[t.constraint, t.lhs, t.rhs, t.slackCol, t.shadow, t.binding]}
          rows={m.cons.map((c, i) => {
            const lhs = c.a.reduce((s, v, j) => s + v * res.x[j], 0);
            return [`(${i + 1})`, nf(lhs), `${SENSE_LABEL[c.sense]} ${nf(c.b)}`, nf(res.slack[i]), nf(res.shadow[i]), res.slack[i] < 1e-9 ? t.yes : t.no];
          })}
        />
      )}

      {graph && (
        <Panel className="space-y-3">
          <h3 className="text-sm font-semibold text-text-primary">{t.graphical}</h3>
          <Plot
            height={400}
            xDomain={[0, graph.X]}
            yDomain={[0, graph.Y]}
            xLabel="x₁"
            yLabel="x₂"
            series={graph.series}
            exportName="lp-feasible-region"
            markers={res.status === "optimal" ? [{ x: res.x[0], y: res.x[1], label: `(${nf(res.x[0])}, ${nf(res.x[1])})` }] : []}
            overlay={(s) => (graph.poly.length > 2 ? <path d={graph.poly.map((p, i) => `${i ? "L" : "M"}${s.x(p.x)},${s.y(p.y)}`).join("") + "Z"} fill="var(--color-brand-primary)" opacity={0.14} /> : null)}
          />
          {graph.poly.length > 0 && (
            <ResultTable
              head={[t.vertex, "x₁", "x₂", "Z"]}
              rows={graph.poly.filter((p) => p.real).map((p, i) => [String.fromCharCode(65 + i), nf(p.x), nf(p.y), nf(p.z)])}
              highlight={graph.poly.filter((p) => p.real).map((p) => res.status === "optimal" && Math.abs(p.z - res.z) < 1e-7 * (1 + Math.abs(res.z)))}
            />
          )}
          <p className="text-xs text-text-tertiary">{res.status === "unbounded" ? t.graphUnbounded : graph.poly.length ? t.graphHint : t.graphEmpty}</p>
        </Panel>
      )}

      <Working title={t.working} lines={steps} />

      <Panel className="space-y-4">
        <h3 className="text-sm font-semibold text-text-primary">{t.tableaus}</h3>
        {res.steps.slice(0, 60).map((tab, i) => (
          <div key={i} className="space-y-1.5">
            <p className="text-xs font-medium text-text-secondary">
              {fmt(t.tableauN, { n: i + 1, p: tab.phase })}
              {tab.enter !== null && tab.leave !== null && " · " + fmt(t.pivotInfo, { e: tab.cols[tab.enter], l: tab.basis[tab.leave] })}
              {tab.note === "optimal" && " · " + t.noteOptimal}
              {tab.note === "phase1done" && " · " + t.notePhase1}
              {tab.note === "infeasible" && " · " + t.noteInfeasible}
              {tab.note === "unbounded" && tab.enter !== null && " · " + fmt(t.noteUnbounded, { e: tab.cols[tab.enter] })}
              {tab.note === "bland" && " · " + t.noteBland}
            </p>
            <div className="overflow-x-auto rounded-xl border border-border" dir="ltr">
              <table className="w-full text-xs tabular-nums">
                <thead className="bg-surface-section text-text-secondary">
                  <tr>
                    <th className="px-2 py-1.5 text-start font-medium">{t.basis}</th>
                    {tab.cols.map((cn_, j) => (
                      <th key={j} className={cn("px-2 py-1.5 text-end font-medium", j === tab.enter && "bg-brand-primary-light text-text-primary")}>
                        {cn_}
                      </th>
                    ))}
                    <th className="px-2 py-1.5 text-end font-medium">RHS</th>
                    {tab.enter !== null && <th className="px-2 py-1.5 text-end font-medium">{t.ratio}</th>}
                  </tr>
                </thead>
                <tbody>
                  {tab.rows.map((r, ri) => (
                    <tr key={ri} className={cn("border-t border-border", ri === tab.leave && "bg-brand-primary-light")}>
                      <td className="px-2 py-1 font-medium text-text-primary">{tab.basis[ri]}</td>
                      {r.map((v, j) => (
                        <td key={j} className={cn("px-2 py-1 text-end text-text-primary", j === tab.enter && ri === tab.leave && "font-bold text-brand-primary")}>
                          {nf(v)}
                        </td>
                      ))}
                      {tab.enter !== null && <td className="px-2 py-1 text-end text-text-tertiary">{tab.ratios[ri] === null ? "-" : nf(tab.ratios[ri]!)}</td>}
                    </tr>
                  ))}
                  <tr className="border-t-2 border-border bg-surface-section">
                    <td className="px-2 py-1 font-medium text-text-primary">{zLabel(tab)}</td>
                    {tab.z.map((v, j) => (
                      <td key={j} className="px-2 py-1 text-end text-text-primary">
                        {nf(v)}
                      </td>
                    ))}
                    {tab.enter !== null && <td />}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        ))}
        {res.steps.length > 60 && <p className="text-xs text-text-tertiary">{fmt(t.moreSteps, { n: res.steps.length - 60 })}</p>}
      </Panel>
      <CodeNote>{t.note}</CodeNote>
    </div>
  );
}
