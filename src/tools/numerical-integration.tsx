"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Controls, CopyButton, ErrorText, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Plot, type Series, sample } from "./eng-plot";
import { fmtFixed, fmtNum } from "./_eng-math/field";
import { integrateAdaptive, quad, type QuadMethod } from "./_eng-math/numerics";
import { DataTable, DecimalsField, ExprField, evalConst, useExpr } from "./_eng-math/ui";

const METHODS: QuadMethod[] = ["left", "right", "mid", "trap", "simp13", "simp38", "gauss"];
const EXAMPLES = [
  { f: "sin(x)", a: "0", b: "pi", exact: "2" },
  { f: "e^(-x^2)", a: "0", b: "1", exact: "" },
  { f: "1/(1 + x^2)", a: "0", b: "1", exact: "pi/4" },
  { f: "x^3 - 2x + 1", a: "-1", b: "2", exact: "" },
  { f: "sqrt(x)", a: "0", b: "4", exact: "16/3" },
];
const COLORS: Record<QuadMethod, string> = { left: "#0ea5e9", right: "#14b8a6", mid: "#22c55e", trap: "#f59e0b", simp13: "var(--color-brand-primary)", simp38: "#a855f7", gauss: "#ef4444" };

function validN(m: QuadMethod, n: number) {
  if (m === "simp13") return n % 2 === 0;
  if (m === "simp38") return n % 3 === 0;
  return n >= 1;
}

export default function NumericalIntegration({ t, c }: ToolProps) {
  const [src, setSrc] = useState(EXAMPLES[0].f);
  const [aS, setA] = useState("0");
  const [bS, setB] = useState("pi");
  const [exactS, setExact] = useState("2");
  const [method, setMethod] = useState<QuadMethod>("simp13");
  const [n, setN] = useState<number | null>(6);
  const [panels, setPanels] = useState<number | null>(1);
  const [dec, setDec] = useState(8);

  const ex = useExpr(src, ["x"], t);
  const a = evalConst(aS), b = evalConst(bS);
  const exactUser = exactS.trim() ? evalConst(exactS) : null;
  const N = n ?? 1;
  const nOk = method === "gauss" ? N >= 1 && N <= 20 : validN(method, N);

  const res = useMemo(() => {
    if (!ex.fn || a === null || b === null || a === b || !nOk) return null;
    const f = (x: number) => ex.fn!(x);
    const q = quad(f, a, b, method, N, method === "gauss" ? Math.max(1, panels ?? 1) : 1);
    const ref = exactUser ?? integrateAdaptive(f, a, b);
    return { q, ref, refIsExact: exactUser !== null };
  }, [ex.fn, a, b, method, N, panels, exactUser, nOk]);

  const sweep = useMemo(() => {
    if (!ex.fn || a === null || b === null || a === b || !res) return null;
    const f = (x: number) => ex.fn!(x);
    const rows: { m: QuadMethod; n: number; v: number; err: number }[] = [];
    for (const m of METHODS) {
      const base = m === "simp38" ? 3 : m === "gauss" ? 1 : 2;
      for (let k = 0; k < 8; k++) {
        const nn = m === "gauss" ? k + 2 : base * 2 ** k;
        const v = quad(f, a, b, m, nn).value;
        rows.push({ m, n: nn, v, err: Math.abs(v - res.ref) });
      }
    }
    return rows;
  }, [ex.fn, a, b, res]);

  const plot = useMemo(() => {
    if (!ex.fn || a === null || b === null || !res) return null;
    const f = (x: number) => ex.fn!(x);
    const lo = Math.min(a, b), hi = Math.max(a, b), pad = (hi - lo) * 0.08;
    const series: Series[] = [
      { points: sample(f, lo - pad, hi + pad, 400), label: "f(x)", color: "var(--color-text-secondary)", width: 1.5 },
      { points: sample(f, lo, hi, 300), area: true, color: "var(--color-brand-primary)", width: 0 },
    ];
    const rows = res.q.rows;
    const h = (b - a) / N;
    const shapes: Series[] = [];
    if (N <= 60 && (method === "left" || method === "right" || method === "mid"))
      for (let i = 0; i < N; i++) {
        const x0 = a + i * h, x1 = x0 + h, y = rows[i].fx;
        shapes.push({ points: [[x0, 0], [x0, y], [x1, y], [x1, 0]], color: COLORS[method], width: 1.2 });
      }
    if (N <= 60 && method === "trap")
      for (let i = 0; i < N; i++) shapes.push({ points: [[rows[i].x, 0], [rows[i].x, rows[i].fx], [rows[i + 1].x, rows[i + 1].fx], [rows[i + 1].x, 0]], color: COLORS.trap, width: 1.2 });
    if (N <= 60 && (method === "simp13" || method === "simp38")) {
      const step = method === "simp13" ? 2 : 3;
      for (let i = 0; i + step <= N; i += step) {
        const xs = rows.slice(i, i + step + 1).map((r) => r.x), ys = rows.slice(i, i + step + 1).map((r) => r.fx);
        const L = (x: number) => xs.reduce((s, xi, k) => s + ys[k] * xs.reduce((p, xj, j) => (j === k ? p : (p * (x - xj)) / (xi - xj)), 1), 0);
        shapes.push({ points: sample(L, xs[0], xs[xs.length - 1], 30), color: COLORS[method], dashed: true, width: 1.4 });
      }
    }
    const markers = (N <= 80 || method === "gauss" ? rows : []).map((r) => ({ x: r.x, y: r.fx, color: COLORS[method] }));
    return { series: [...series, ...shapes], markers };
  }, [ex.fn, a, b, res, method, N]);

  const errPlot = useMemo(() => {
    if (!sweep) return null;
    const s: Series[] = METHODS.map((m) => ({ points: sweep.filter((r) => r.m === m && r.err > 0).map((r) => [r.n, Math.max(r.err, 1e-17)] as [number, number]), label: t[`m_${m}`], color: COLORS[m] }));
    return s.some((x) => x.points.length) ? s : null;
  }, [sweep, t]);

  const fx = (v: number) => fmtFixed(v, dec);
  const tableRows = res?.q.rows.slice(0, 2000).map((r) => [String(r.i), fx(r.x), fx(r.fx), fx(r.w), fx(r.term)]) ?? [];
  const tableText = res ? ["i\tx\tf(x)\tweight\tw*f(x)", ...tableRows.map((r) => r.join("\t")), `sum\t\t\t\t${res.q.value}`].join("\n") : "";
  const err = res ? res.q.value - res.ref : NaN;
  const selSweep = sweep?.filter((r) => r.m === method) ?? [];

  return (
    <div className="space-y-4">
      <Panel className="space-y-4">
        <ExprField label={t.fx} prefix="f(x) =" value={src} onChange={setSrc} error={ex.error} />
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-text-secondary">{t.examples}</span>
          {EXAMPLES.map((e) => (
            <Button
              key={e.f}
              size="sm"
              variant="secondary"
              onClick={() => {
                setSrc(e.f);
                setA(e.a);
                setB(e.b);
                setExact(e.exact);
              }}
            >
              <span dir="ltr" className="font-mono">
                {e.f}
              </span>
            </Button>
          ))}
        </div>
      </Panel>
      <Controls>
        <Segmented label={t.method} showLabel value={method} onChange={setMethod} options={METHODS.map((m) => ({ value: m, label: t[`m_${m}`] }))} />
      </Controls>
      <Controls>
        <ExprField className="w-32" label={t.lower} value={aS} onChange={setA} error={a === null ? t.e_num : null} />
        <ExprField className="w-32" label={t.upper} value={bS} onChange={setB} error={b === null ? t.e_num : null} />
        <div className="w-36">
          <NumberField label={method === "gauss" ? t.points : t.n} value={n} min={1} max={method === "gauss" ? 20 : 2000} onChange={setN} />
        </div>
        {method === "gauss" && (
          <div className="w-36">
            <NumberField label={t.panels} value={panels} min={1} max={200} onChange={setPanels} />
          </div>
        )}
        <ExprField className="w-40" label={t.exact} value={exactS} onChange={setExact} placeholder={t.auto} error={exactS.trim() && exactUser === null ? t.e_num : null} />
        <DecimalsField label={t.decimals} value={dec} onChange={setDec} />
      </Controls>

      {!nOk && (
        <Panel className="space-y-2">
          <ErrorText msg={method === "simp13" ? t.e_even : method === "simp38" ? t.e_three : t.e_n} />
          {method !== "gauss" && (
            <Button size="sm" variant="secondary" onClick={() => setN(method === "simp13" ? N + 1 : Math.ceil(N / 3) * 3)}>
              {fmt(t.useN, { n: method === "simp13" ? N + 1 : Math.max(3, Math.ceil(N / 3) * 3) })}
            </Button>
          )}
        </Panel>
      )}
      {a !== null && b !== null && a === b && (
        <Panel>
          <ErrorText msg={t.e_same} />
        </Panel>
      )}

      {res && (
        <Stats>
          <Stat live label={t.approx} value={<span dir="ltr">{fmtNum(res.q.value, dec)}</span>} hint={t[`m_${method}`]} />
          <Stat label={res.refIsExact ? t.exactVal : t.refVal} value={<span dir="ltr">{fmtNum(res.ref, dec)}</span>} hint={res.refIsExact ? undefined : t.refHint} />
          <Stat label={t.absErr} value={<span dir="ltr">{fmtNum(Math.abs(err), 3)}</span>} />
          <Stat label={t.relErr} value={<span dir="ltr">{res.ref !== 0 ? fmtNum((Math.abs(err) / Math.abs(res.ref)) * 100, 3) + " %" : "-"}</span>} />
        </Stats>
      )}

      {plot && (
        <Panel className="space-y-3">
          <h2 className="text-sm font-medium text-text-primary">{t.area}</h2>
          <Plot series={plot.series} markers={plot.markers} hLines={[{ value: 0, dashed: false }]} xLabel="x" yLabel="f(x)" legend={false} exportName="integral" />
          <p className="text-sm text-text-secondary">{t[`how_${method}`]}</p>
        </Panel>
      )}

      {res && (
        <Panel className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-medium text-text-primary">{fmt(t.tableTitle, { h: fmtNum(res.q.h, dec) })}</h2>
            <CopyButton text={tableText} c={c} />
          </div>
          <DataTable head={["i", "xᵢ", "f(xᵢ)", t.weight, t.term]} rows={[...tableRows, [t.sum, "", "", "", fmtNum(res.q.value, dec)]]} highlight={(i) => i === tableRows.length} />
          {res.q.rows.length > 2000 && <p className="text-xs text-text-tertiary">{t.truncated}</p>}
        </Panel>
      )}

      {selSweep.length > 0 && (
        <Panel className="space-y-3">
          <h2 className="text-sm font-medium text-text-primary">{t.errVsN}</h2>
          <DataTable
            head={[method === "gauss" ? t.points : "n", t.approx, t.absErr, t.ratio]}
            rows={selSweep.map((r, i) => [String(r.n), fmtNum(r.v, dec), fmtNum(r.err, 3), i && r.err > 0 && selSweep[i - 1].err > 0 ? fmtNum(selSweep[i - 1].err / r.err, 3) : "-"])}
          />
          <p className="text-xs text-text-tertiary">{t.ratioHint}</p>
          {errPlot && <Plot series={errPlot} xLog yLog xLabel={t.nAxis} yLabel={t.absErr} height={300} exportName="integration-error" />}
        </Panel>
      )}
    </div>
  );
}
