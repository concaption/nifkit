"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Controls, CopyButton, ErrorText, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Plot, type Series, sample } from "./eng-plot";
import { fmtFixed, fmtNum } from "./_eng-math/field";
import { compile, derive, show } from "./_eng-math/expr";
import { bisection, brackets, convergenceOrder, newton, refineRoot, secant, type RootResult } from "./_eng-math/numerics";
import { DataTable, DecimalsField, ExprField, evalConst, useExpr } from "./_eng-math/ui";

type Method = "bisection" | "falsepos" | "newton" | "secant";
const EXAMPLES = [
  { f: "x^3 - 2x - 5", a: "2", b: "3", x0: "2" },
  { f: "cos(x) - x", a: "0", b: "1", x0: "1" },
  { f: "e^(-x) - x", a: "0", b: "1", x0: "0" },
  { f: "x^2 - 2", a: "1", b: "2", x0: "1" },
  { f: "x sin(x) - 1", a: "0", b: "2", x0: "1" },
];

export default function RootFinder({ t, c }: ToolProps) {
  const [src, setSrc] = useState(EXAMPLES[0].f);
  const [method, setMethod] = useState<Method | "compare">("newton");
  const [aS, setA] = useState("2");
  const [bS, setB] = useState("3");
  const [x0S, setX0] = useState("2");
  const [tolS, setTol] = useState("1e-10");
  const [maxIt, setMaxIt] = useState<number | null>(50);
  const [dec, setDec] = useState(8);

  const ex = useExpr(src, ["x"], t);
  const deriv = useMemo(() => {
    if (!ex.node) return null;
    try {
      const d = derive(ex.node);
      return { text: show(d), fn: compile(d, ["x"]) };
    } catch {
      return null;
    }
  }, [ex.node]);

  const a = evalConst(aS), b = evalConst(bS), x0 = evalConst(x0S), tol = evalConst(tolS) ?? 1e-10;
  const N = maxIt ?? 50;

  const runs = useMemo(() => {
    if (!ex.fn) return null;
    const f = (x: number) => ex.fn!(x);
    const df = deriv?.fn ? (x: number) => deriv.fn(x) : (x: number) => (f(x + 1e-6) - f(x - 1e-6)) / 2e-6;
    const out: Partial<Record<Method, RootResult>> = {};
    const want = method === "compare" ? (["bisection", "falsepos", "newton", "secant"] as Method[]) : [method];
    for (const m of want) {
      if ((m === "bisection" || m === "falsepos") && a !== null && b !== null) out[m] = bisection(f, Math.min(a, b), Math.max(a, b), tol, N, m === "falsepos");
      if (m === "newton" && x0 !== null) out[m] = newton(f, df, x0, tol, N);
      if (m === "secant" && a !== null && b !== null) out[m] = secant(f, a, b, tol, N);
    }
    return out;
  }, [ex.fn, deriv, method, a, b, x0, tol, N]);

  const current = method !== "compare" ? runs?.[method] : undefined;

  const range = useMemo((): [number, number] => {
    const pts = [a, b, x0, current?.root].filter((v): v is number => v !== null && v !== undefined && Number.isFinite(v));
    if (!pts.length) return [-5, 5];
    let lo = Math.min(...pts), hi = Math.max(...pts);
    if (hi - lo < 1e-9) {
      lo -= 1;
      hi += 1;
    }
    const pad = (hi - lo) * 0.6;
    return [lo - pad, hi + pad];
  }, [a, b, x0, current?.root]);

  const allRoots = useMemo(() => {
    if (!ex.fn) return [];
    const f = (x: number) => ex.fn!(x);
    return brackets(f, range[0], range[1])
      .map(([l, h]) => refineRoot(f, l, h))
      .filter((v): v is number => v !== null)
      .filter((v, i, arr) => i === 0 || Math.abs(v - arr[i - 1]) > 1e-9);
  }, [ex.fn, range]);

  const fx = (n: number) => fmtFixed(n, dec);
  const table = useMemo(() => {
    if (!current) return null;
    if (method === "bisection" || method === "falsepos") return { head: ["n", "a", "b", "f(a)", "f(b)", "c", "f(c)", method === "bisection" ? "(b - a)/2" : "|Δc|"], rows: current.rows.map((r) => [String(r.n), fx(r.a), fx(r.b), fx(r.fa), fx(r.fb), fx(r.c), fx(r.fc), fmtNum(r.err, 3)]) };
    if (method === "newton") return { head: ["n", "xₙ", "f(xₙ)", "f'(xₙ)", "xₙ₊₁ = xₙ - f/f'", "|Δx|"], rows: current.rows.map((r) => [String(r.n), fx(r.x), fx(r.fx), fx(r.dfx), fx(r.xn), fmtNum(r.err, 3)]) };
    return { head: ["n", "xₙ₋₁", "xₙ", "f(xₙ₋₁)", "f(xₙ)", "xₙ₊₁", "|Δx|"], rows: current.rows.map((r) => [String(r.n), fx(r.x0), fx(r.x1), fx(r.f0), fx(r.f1), fx(r.xn), fmtNum(r.err, 3)]) };
  }, [current, method, dec]); // eslint-disable-line react-hooks/exhaustive-deps

  const plot = useMemo(() => {
    if (!ex.fn) return null;
    const f = (x: number) => ex.fn!(x);
    const pts = sample(f, range[0], range[1], 500);
    const ys = pts.map((p) => p[1]).filter(Number.isFinite).sort((p, q) => p - q);
    // Robust y-range: ignore the extreme 2 percent so poles do not flatten the curve.
    const lo = ys[Math.floor(ys.length * 0.02)] ?? -1, hi = ys[Math.floor(ys.length * 0.98)] ?? 1;
    const span = Math.max(1e-9, hi - lo);
    const series: Series[] = [{ points: pts, label: "f(x)" }];
    const markers: { x: number; y: number; label?: string; color?: string }[] = [];
    if (current) {
      const its = current.rows;
      if (method === "newton")
        its.slice(0, 8).forEach((r, i) => {
          series.push({ points: [[r.x, r.fx], [r.xn, 0]], color: "#f59e0b", dashed: true, width: 1.2 });
          markers.push({ x: r.x, y: r.fx, label: i < 4 ? `x${r.n - 1}` : undefined, color: "#f59e0b" });
        });
      else if (method === "secant")
        its.slice(0, 8).forEach((r) => {
          series.push({ points: [[r.x0, r.f0], [r.xn, 0]], color: "#a855f7", dashed: true, width: 1.2 });
          markers.push({ x: r.x1, y: r.f1, color: "#a855f7" });
        });
      else its.slice(0, 12).forEach((r, i) => markers.push({ x: r.c, y: 0, label: i < 4 ? `c${r.n}` : undefined, color: "#0ea5e9" }));
      if (Number.isFinite(current.root)) markers.push({ x: current.root, y: 0, label: fmtNum(current.root, 6), color: "var(--color-brand-primary)" });
    }
    return { series, markers, yDomain: [lo - span * 0.15, hi + span * 0.15] as [number, number] };
  }, [ex.fn, range, current, method]);

  const conv = useMemo(() => {
    if (!runs) return null;
    const s: Series[] = [];
    (Object.keys(runs) as Method[]).forEach((m, i) => {
      const r = runs[m]!;
      s.push({ points: r.rows.map((row) => [row.n, Math.max(row.err, 1e-17)]), label: t[`m_${m}`], color: ["var(--color-brand-primary)", "#0ea5e9", "#22c55e", "#a855f7"][i] });
    });
    return s.some((x) => x.points.length > 1) ? s : null;
  }, [runs, t]);

  const reasonText = (r: RootResult) => t[`r_${r.reason}`];
  const tableText = table ? [table.head.join("\t"), ...table.rows.map((r) => r.join("\t"))].join("\n") : "";
  const needBracket = method === "bisection" || method === "falsepos" || method === "compare";
  const bracketBad = needBracket && ex.fn && a !== null && b !== null && !(ex.fn(a) * ex.fn(b) <= 0);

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
                setX0(e.x0);
              }}
            >
              <span dir="ltr" className="font-mono">
                {e.f}
              </span>
            </Button>
          ))}
        </div>
        {deriv && (method === "newton" || method === "compare") && (
          <p className="text-sm text-text-secondary">
            {t.derivative}{" "}
            <span dir="ltr" className="font-mono text-text-primary">
              f&apos;(x) = {deriv.text}
            </span>
          </p>
        )}
      </Panel>

      <Controls>
        <Segmented
          label={t.method}
          showLabel
          value={method}
          onChange={setMethod}
          options={[
            { value: "bisection", label: t.m_bisection },
            { value: "falsepos", label: t.m_falsepos },
            { value: "newton", label: t.m_newton },
            { value: "secant", label: t.m_secant },
            { value: "compare", label: t.m_compare },
          ]}
        />
      </Controls>
      <Controls>
        {(needBracket || method === "secant") && (
          <>
            <ExprField className="w-32" label={method === "secant" ? "x₀" : "a"} value={aS} onChange={setA} error={a === null ? t.e_num : null} />
            <ExprField className="w-32" label={method === "secant" ? "x₁" : "b"} value={bS} onChange={setB} error={b === null ? t.e_num : null} />
          </>
        )}
        {(method === "newton" || method === "compare") && <ExprField className="w-32" label={method === "compare" ? t.x0newton : "x₀"} value={x0S} onChange={setX0} error={x0 === null ? t.e_num : null} />}
        <ExprField className="w-32" label={t.tol} value={tolS} onChange={setTol} />
        <div className="w-36">
          <NumberField label={t.maxIt} value={maxIt} min={1} max={500} onChange={setMaxIt} />
        </div>
        <DecimalsField label={t.decimals} value={dec} onChange={setDec} />
      </Controls>
      {bracketBad && (
        <Panel>
          <ErrorText msg={t.e_bracket} />
        </Panel>
      )}

      {current && (
        <Stats>
          <Stat live label={t.root} value={<span dir="ltr">{fmtNum(current.root, dec)}</span>} hint={reasonText(current)} />
          <Stat label="f(root)" value={<span dir="ltr">{ex.fn ? fmtNum(ex.fn(current.root), 3) : "-"}</span>} />
          <Stat label={t.iterations} value={String(current.rows.length)} />
          <Stat label={t.order} value={(() => {
            const p = convergenceOrder(current.rows.map((r) => r.err).slice(0, -1));
            return p === null ? "-" : fmtNum(p, 2);
          })()} hint={t.orderHint} />
        </Stats>
      )}

      {method === "compare" && runs && (
        <Panel className="space-y-3">
          <h2 className="text-sm font-medium text-text-primary">{t.comparison}</h2>
          <DataTable
            head={[t.method, t.root, "f(root)", t.iterations, t.status]}
            rows={(Object.keys(runs) as Method[]).map((m) => {
              const r = runs[m]!;
              return [t[`m_${m}`], fmtNum(r.root, dec), ex.fn ? fmtNum(ex.fn(r.root), 3) : "-", String(r.rows.length), reasonText(r)];
            })}
          />
        </Panel>
      )}

      {plot && (
        <Panel className="space-y-3">
          <h2 className="text-sm font-medium text-text-primary">{t.plot}</h2>
          <Plot series={plot.series} markers={plot.markers} yDomain={plot.yDomain} xDomain={range} hLines={[{ value: 0, dashed: false }]} xLabel="x" yLabel="f(x)" exportName="root-finder" legend={false} />
          {allRoots.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-text-secondary">{fmt(t.allRoots, { n: allRoots.length })}</span>
              {allRoots.slice(0, 12).map((r) => (
                <Button key={r} size="sm" variant="ghost" onClick={() => setX0(fmtNum(r, 4))} title={t.useAsStart}>
                  <span dir="ltr" className="font-mono">
                    {fmtNum(r, dec)}
                  </span>
                </Button>
              ))}
            </div>
          )}
        </Panel>
      )}

      {table && (
        <Panel className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-medium text-text-primary">{t.iterTable}</h2>
            <CopyButton text={tableText} c={c} />
          </div>
          <p className="text-sm text-text-secondary">{t[`how_${method}`]}</p>
          <DataTable head={table.head} rows={table.rows} highlight={(i) => i === table.rows.length - 1} />
        </Panel>
      )}

      {conv && (
        <Panel className="space-y-3">
          <h2 className="text-sm font-medium text-text-primary">{t.convergence}</h2>
          <Plot series={conv} yLog xLabel={t.iteration} yLabel={t.errAxis} height={260} exportName="root-convergence" />
        </Panel>
      )}
    </div>
  );
}
