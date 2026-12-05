"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Textarea } from "@/components/ui/Textarea";
import { Check, Controls, CopyButton, ErrorText, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { Plot, type Series, sample } from "./eng-plot";
import { fmtNum } from "./_eng-math/field";
import { cubicSpline, dividedDifferences, lagrangeBasis, lagrangeBasisPoly, newtonToPoly, polyEval, polyStr, splineEval } from "./_eng-math/numerics";
import { DataTable, DecimalsField, ExprField, StepBlock, evalConst, parsePairs } from "./_eng-math/ui";

type Method = "linear" | "lagrange" | "newton" | "spline";
const EXAMPLES = [
  { key: "sq", pts: "1, 1\n2, 4\n4, 16\n5, 25", x: "3" },
  { key: "log", pts: "1, 0\n4, 1.386294\n6, 1.791759", x: "2" },
  { key: "table", pts: "0, 1\n0.5, 1.6487\n1, 2.7183\n1.5, 4.4817\n2, 7.3891", x: "1.2" },
  { key: "runge", pts: "-1, 0.0385\n-0.6, 0.1\n-0.2, 0.5\n0.2, 0.5\n0.6, 0.1\n1, 0.0385", x: "0.8" },
];

export default function InterpolationCalculator({ t, c }: ToolProps) {
  const [text, setText] = useState(EXAMPLES[0].pts);
  const [xS, setX] = useState("3");
  const [method, setMethod] = useState<Method>("newton");
  const [clamped, setClamped] = useState(false);
  const [s0S, setS0] = useState("0");
  const [snS, setSn] = useState("0");
  const [dec, setDec] = useState(6);

  const data = useMemo(() => parsePairs(text), [text]);
  const xq = evalConst(xS);
  const s0 = evalConst(s0S), sn = evalConst(snS);

  const res = useMemo(() => {
    const { xs: rx, ys: ry } = data;
    if (rx.length < 2) return { error: t.e_few };
    if (new Set(rx).size !== rx.length) return { error: t.e_dup };
    const order = rx.map((_, i) => i).sort((p, q) => rx[p] - rx[q]);
    const xs = order.map((i) => rx[i]), ys = order.map((i) => ry[i]);
    const xv = xq ?? xs[0];
    const extrap = xv < xs[0] || xv > xs[xs.length - 1];
    if (method === "linear") {
      let i = 0;
      while (i < xs.length - 2 && xv > xs[i + 1]) i++;
      const v = ys[i] + ((ys[i + 1] - ys[i]) * (xv - xs[i])) / (xs[i + 1] - xs[i]);
      const f = (x: number) => {
        let k = 0;
        while (k < xs.length - 2 && x > xs[k + 1]) k++;
        return ys[k] + ((ys[k + 1] - ys[k]) * (x - xs[k])) / (xs[k + 1] - xs[k]);
      };
      return { xs, ys, xv, v, f, extrap, seg: i };
    }
    if (method === "lagrange") {
      const L = lagrangeBasis(xs, xv);
      const polys = xs.map((_, i) => lagrangeBasisPoly(xs, i));
      const poly = polys.reduce((acc, p, i) => acc.map((v, k) => v + ys[i] * (p[k] ?? 0)), Array(xs.length).fill(0) as number[]);
      return { xs, ys, xv, v: L.reduce((s, l, i) => s + l * ys[i], 0), f: (x: number) => polyEval(poly, x), extrap, L, polys, poly };
    }
    if (method === "newton") {
      const dd = dividedDifferences(xs, ys);
      const coef = dd.map((col) => col[0]);
      const poly = newtonToPoly(xs, coef);
      // Nested (Horner-like) evaluation steps.
      const nested: { k: number; v: number }[] = [];
      let acc = coef[coef.length - 1];
      nested.push({ k: coef.length - 1, v: acc });
      for (let k = coef.length - 2; k >= 0; k--) {
        acc = coef[k] + (xv - xs[k]) * acc;
        nested.push({ k, v: acc });
      }
      return { xs, ys, xv, v: acc, f: (x: number) => polyEval(poly, x), extrap, dd, coef, poly, nested };
    }
    if (xs.length < 3 && !clamped) return { error: t.e_spline3 };
    if (clamped && (s0 === null || sn === null)) return { error: t.e_slopes };
    const sp = cubicSpline(xs, ys, clamped ? [s0!, sn!] : undefined);
    let seg = 0;
    while (seg < xs.length - 2 && xv > xs[seg + 1]) seg++;
    return { xs, ys, xv, v: splineEval(sp, xv), f: (x: number) => splineEval(sp, x), extrap, sp, seg };
  }, [data, xq, method, clamped, s0, sn, t]);

  const r = res as {
    error?: string;
    xs: number[];
    ys: number[];
    xv: number;
    v: number;
    f: (x: number) => number;
    extrap: boolean;
    seg?: number;
    L?: number[];
    polys?: number[][];
    poly?: number[];
    dd?: number[][];
    coef?: number[];
    nested?: { k: number; v: number }[];
    sp?: ReturnType<typeof cubicSpline>;
  };
  const N = (v: number) => fmtNum(v, dec);
  const plot = useMemo(() => {
    if (r.error) return null;
    const lo = Math.min(r.xs[0], r.xv), hi = Math.max(r.xs[r.xs.length - 1], r.xv), pad = (hi - lo) * 0.08 || 1;
    const series: Series[] = [{ points: sample(r.f, lo - pad, hi + pad, 400), label: t[`m_${method}`] }, { points: r.xs.map((x, i) => [x, r.ys[i]]), dots: true, color: "#0ea5e9", label: t.dataPts }];
    return { series, markers: xq !== null ? [{ x: r.xv, y: r.v, label: `(${fmtNum(r.xv, 4)}, ${fmtNum(r.v, 4)})`, color: "#ef4444" }] : [] };
  }, [r, method, xq, t]);

  const copyText = r.error ? "" : [`P(${N(r.xv)}) = ${N(r.v)}`, r.poly ? `P(x) = ${polyStr(r.poly, dec)}` : ""].filter(Boolean).join("\n");

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel className="space-y-3">
          <Textarea label={t.points} value={text} onChange={(e) => setText(e.target.value)} rows={7} dir="ltr" className="font-mono text-sm" spellCheck={false} />
          <p className="text-xs text-text-tertiary">{t.pointsHint}</p>
          {data.bad.length > 0 && <ErrorText msg={fmt(t.e_lines, { l: data.bad.join(", ") })} />}
        </Panel>
        <Panel className="space-y-4">
          <ExprField label={t.evalAt} prefix="x =" value={xS} onChange={setX} error={xq === null ? t.e_num : null} />
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-text-secondary">{t.examples}</span>
            {EXAMPLES.map((e) => (
              <Button
                key={e.key}
                size="sm"
                variant="secondary"
                onClick={() => {
                  setText(e.pts);
                  setX(e.x);
                }}
              >
                {t[`eg_${e.key}`]}
              </Button>
            ))}
          </div>
        </Panel>
      </div>
      <Controls>
        <Segmented label={t.method} showLabel value={method} onChange={setMethod} options={(["linear", "lagrange", "newton", "spline"] as Method[]).map((m) => ({ value: m, label: t[`m_${m}`] }))} />
        {method === "spline" && <Check label={t.clamped} v={clamped} set={setClamped} />}
        {method === "spline" && clamped && (
          <>
            <ExprField className="w-28" label="S'(x₀)" value={s0S} onChange={setS0} />
            <ExprField className="w-28" label="S'(xₙ)" value={snS} onChange={setSn} />
          </>
        )}
        <DecimalsField label={t.decimals} value={dec} onChange={setDec} />
      </Controls>

      {r.error ? (
        <Panel>
          <ErrorText msg={r.error} />
        </Panel>
      ) : (
        <>
          <Stats>
            <Stat live label={fmt(t.valueAt, { x: N(r.xv) })} value={<span dir="ltr">{N(r.v)}</span>} hint={r.extrap ? t.extrapWarn : t[`m_${method}`]} />
            <Stat label={t.nPoints} value={String(r.xs.length)} />
            {(method === "lagrange" || method === "newton") && <Stat label={t.degree} value={String(r.xs.length - 1)} />}
          </Stats>
          {r.poly && (
            <Panel className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-medium text-text-primary">{t.polynomial}</h2>
                <CopyButton text={copyText} c={c} />
              </div>
              <p className="font-mono text-sm text-text-primary [overflow-wrap:anywhere]" dir="ltr">
                P(x) = {polyStr(r.poly, dec)}
              </p>
            </Panel>
          )}
          {plot && (
            <Panel className="space-y-3">
              <h2 className="text-sm font-medium text-text-primary">{t.plot}</h2>
              <Plot series={plot.series} markers={plot.markers} xLabel="x" yLabel="y" exportName="interpolation" />
            </Panel>
          )}

          <Panel className="space-y-4">
            <h2 className="text-sm font-medium text-text-primary">{t.steps}</h2>
            {method === "linear" && r.seg !== undefined && (
              <StepBlock title={fmt(t.s_interval, { a: N(r.xs[r.seg]), b: N(r.xs[r.seg + 1]) })}>
                <p className="font-mono text-[13px] text-text-secondary [overflow-wrap:anywhere]" dir="ltr">
                  y = y₀ + (y₁ - y₀)(x - x₀)/(x₁ - x₀) = {N(r.ys[r.seg])} + ({N(r.ys[r.seg + 1])} - {N(r.ys[r.seg])})({N(r.xv)} - {N(r.xs[r.seg])})/({N(r.xs[r.seg + 1])} - {N(r.xs[r.seg])}) = {N(r.v)}
                </p>
              </StepBlock>
            )}
            {method === "lagrange" && r.L && r.polys && (
              <>
                <StepBlock title={t.s_basis} note={t.n_basis}>
                  <DataTable
                    head={["i", "xᵢ", "yᵢ", "Lᵢ(x)", `Lᵢ(${N(r.xv)})`, "yᵢ·Lᵢ"]}
                    rows={r.xs.map((x, i) => [String(i), N(x), N(r.ys[i]), polyStr(r.polys![i], dec), N(r.L![i]), N(r.ys[i] * r.L![i])])}
                  />
                </StepBlock>
                <StepBlock title={t.s_sum}>
                  <p className="font-mono text-[13px] text-text-secondary [overflow-wrap:anywhere]" dir="ltr">
                    P({N(r.xv)}) = {r.L.map((l, i) => `(${N(r.ys[i])})(${N(l)})`).join(" + ")} = {N(r.v)}
                  </p>
                </StepBlock>
              </>
            )}
            {method === "newton" && r.dd && r.coef && r.nested && (
              <>
                <StepBlock title={t.s_dd} note={t.n_dd}>
                  <DataTable
                    head={["i", "xᵢ", "f[xᵢ]", ...r.dd.slice(1).map((_, j) => fmt(t.orderN, { n: j + 1 }))]}
                    rows={r.xs.map((x, i) => [String(i), N(x), ...r.dd!.map((col) => (col[i] !== undefined ? N(col[i]) : ""))])}
                    highlight={(i) => i === 0}
                  />
                </StepBlock>
                <StepBlock title={t.s_newtonForm}>
                  <p className="font-mono text-[13px] text-text-secondary [overflow-wrap:anywhere]" dir="ltr">
                    P(x) = {r.coef.map((cf, k) => `${k ? (cf < 0 ? " - " : " + ") : cf < 0 ? "-" : ""}${N(Math.abs(cf))}${r.xs.slice(0, k).map((x) => `(x ${x < 0 ? "+" : "-"} ${N(Math.abs(x))})`).join("")}`).join("")}
                  </p>
                </StepBlock>
                <StepBlock title={t.s_nested}>
                  {r.nested.map((s, i) => (
                    <p key={i} className="font-mono text-[13px] text-text-secondary" dir="ltr">
                      {i === 0 ? `b${s.k} = c${s.k} = ${N(s.v)}` : `b${s.k} = c${s.k} + (x - x${s.k})·b${s.k + 1} = ${N(r.coef![s.k])} + (${N(r.xv)} - ${N(r.xs[s.k])})(${N(r.nested![i - 1].v)}) = ${N(s.v)}`}
                    </p>
                  ))}
                </StepBlock>
              </>
            )}
            {method === "spline" && r.sp && (
              <>
                <StepBlock title={clamped ? t.s_clamped : t.s_natural} note={t.n_spline}>
                  <DataTable head={["i", "xᵢ", "hᵢ = xᵢ₊₁ - xᵢ", "Mᵢ = S''(xᵢ)"]} rows={r.xs.map((x, i) => [String(i), N(x), i < r.xs.length - 1 ? N(r.xs[i + 1] - x) : "", N(r.sp!.M[i])])} />
                </StepBlock>
                <StepBlock title={t.s_segments} note={t.n_segments}>
                  <DataTable
                    head={[t.interval, "a", "b", "c", "d"]}
                    rows={r.sp.a.map((_, i) => [`[${N(r.xs[i])}, ${N(r.xs[i + 1])}]`, N(r.sp!.a[i]), N(r.sp!.b[i]), N(r.sp!.c[i]), N(r.sp!.d[i])])}
                    highlight={(i) => i === r.seg}
                  />
                </StepBlock>
                {r.seg !== undefined && (
                  <StepBlock title={t.s_evalSeg}>
                    <p className="font-mono text-[13px] text-text-secondary [overflow-wrap:anywhere]" dir="ltr">
                      S({N(r.xv)}) = {N(r.sp.a[r.seg])} + ({N(r.sp.b[r.seg])})(t) + ({N(r.sp.c[r.seg])})(t²) + ({N(r.sp.d[r.seg])})(t³), t = {N(r.xv - r.xs[r.seg])} → {N(r.v)}
                    </p>
                  </StepBlock>
                )}
              </>
            )}
          </Panel>
        </>
      )}
    </div>
  );
}
