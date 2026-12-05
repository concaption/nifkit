"use client";
import { useState } from "react";
import { ErrorText, fmt, type ToolProps } from "./kit";
import { nf, parseNum, pf } from "./_converters-2/num";
import { Headline, KV, ModeSwitch, Num, Steps } from "./_converters-2/ui";
import { fit, type Pt } from "./_math-2/svg";

/** √n for a positive integer n as k√m ("5√2"), or null when n is not a safe integer. */
function simplifySqrt(n: number): string | null {
  if (!Number.isSafeInteger(n) || n < 0 || n > 1e12) return null;
  let k = 1,
    m = n;
  for (let f = 2; f * f <= m; f++) {
    while (m % (f * f) === 0) {
      m /= f * f;
      k *= f;
    }
  }
  if (m === 1) return String(k);
  return `${k === 1 ? "" : k}√${m}`;
}
const isInt = (x: number) => Math.abs(x - Math.round(x)) < 1e-9;

type Solve = "c" | "a" | "b";

export default function PythagoreanCalculator({ t, c }: ToolProps) {
  const [mode, setMode] = useState<Solve>("c");
  const [x1, setX1] = useState("3");
  const [x2, setX2] = useState("4");
  const p = parseNum(x1),
    q = parseNum(x2);
  const labels: Record<Solve, [string, string]> = { c: ["a", "b"], a: ["b", "c"], b: ["a", "c"] };
  const [l1, l2] = labels[mode];
  let err: string | null = null;
  let a = NaN,
    b = NaN,
    hyp = NaN;
  if ([x1, x2].every((s) => s.trim())) {
    if (!(p > 0 && q > 0)) err = t.positive;
    else if (mode === "c") {
      a = p;
      b = q;
      hyp = Math.hypot(p, q);
    } else {
      // q is the hypotenuse
      if (q <= p) err = t.hypLonger;
      else {
        hyp = q;
        if (mode === "a") {
          b = p;
          a = Math.sqrt(q * q - p * p);
        } else {
          a = p;
          b = Math.sqrt(q * q - p * p);
        }
      }
    }
  }
  const ok = Number.isFinite(a) && Number.isFinite(b) && Number.isFinite(hyp);
  const ans = mode === "c" ? hyp : mode === "a" ? a : b;
  const sq = mode === "c" ? p * p + q * q : q * q - p * p;
  const exact = ok && isInt(p * p) && isInt(q * q) ? simplifySqrt(Math.round(sq)) : null;
  const steps = ok
    ? mode === "c"
      ? [
          { label: t.theorem, math: "a² + b² = c²" },
          { label: t.substitute, math: `c² = ${pf(p)}² + ${pf(q)}² = ${pf(p * p)} + ${pf(q * q)} = ${pf(sq)}` },
          { label: t.root, math: `c = √${pf(sq)}${exact && exact !== pf(hyp) ? ` = ${exact}` : ""} ≈ ${pf(hyp, 8)}` },
        ]
      : [
          { label: t.theorem, math: `${mode}² = c² − ${l1}²` },
          { label: t.substitute, math: `${mode}² = ${pf(q)}² − ${pf(p)}² = ${pf(q * q)} − ${pf(p * p)} = ${pf(sq)}` },
          { label: t.root, math: `${mode} = √${pf(sq)}${exact && exact !== pf(ans) ? ` = ${exact}` : ""} ≈ ${pf(ans, 8)}` },
        ]
    : [];
  const triple = ok && [a, b, hyp].every(isInt);
  // Drawing: right angle at C, a vertical, b horizontal.
  const pts: Pt[] = ok ? [[0, 0], [b, 0], [0, a]] : [];
  const W = 360,
    H = 260;
  const m = ok ? fit(pts, W, H, 36) : null;
  const P = m ? pts.map(m) : [];
  const sz = 14;
  return (
    <div className="space-y-4">
      <ModeSwitch
        value={mode}
        onChange={(v) => {
          setMode(v);
          if (v === "c") (setX1("3"), setX2("4"));
          else (setX1(v === "a" ? "4" : "3"), setX2("5"));
        }}
        label={t.solveFor}
        options={[
          { value: "c", label: t.solveC },
          { value: "a", label: t.solveA },
          { value: "b", label: t.solveB },
        ]}
      />
      <div className="panel grid gap-4 sm:grid-cols-2">
        <Num label={fmt(t.leg, { s: l1 })} value={x1} onChange={setX1} />
        <Num label={l2 === "c" ? t.hyp : fmt(t.leg, { s: l2 })} value={x2} onChange={setX2} />
      </div>
      <ErrorText msg={err} />
      {ok && (
        <>
          <Headline label={mode === "c" ? t.hyp : fmt(t.leg, { s: mode })} value={`${mode} = ${nf(ans, 10)}`} sub={exact && exact !== pf(ans) ? fmt(t.exact, { v: `${mode} = ${exact}` }) : triple ? t.triple : undefined} copy={pf(ans, 12)} c={c} />
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="panel p-2" dir="ltr">
              <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label={t.drawing}>
                <polygon points={P.map((x) => x.join(",")).join(" ")} className="fill-brand-primary-light stroke-brand-primary" strokeWidth={2} strokeLinejoin="round" />
                <path d={`M ${P[0][0] + sz} ${P[0][1]} L ${P[0][0] + sz} ${P[0][1] - sz} L ${P[0][0]} ${P[0][1] - sz}`} className="fill-none stroke-text-secondary" strokeWidth={1.2} />
                <text x={(P[0][0] + P[1][0]) / 2} y={P[0][1] + 20} textAnchor="middle" className={mode === "b" ? "fill-brand-primary text-[13px] font-semibold" : "fill-text-primary text-[13px]"}>{`b = ${nf(b, 4)}`}</text>
                <text x={P[0][0] - 8} y={(P[0][1] + P[2][1]) / 2} textAnchor="end" className={mode === "a" ? "fill-brand-primary text-[13px] font-semibold" : "fill-text-primary text-[13px]"}>{`a = ${nf(a, 4)}`}</text>
                <text x={(P[1][0] + P[2][0]) / 2 + 10} y={(P[1][1] + P[2][1]) / 2 - 8} className={mode === "c" ? "fill-brand-primary text-[13px] font-semibold" : "fill-text-primary text-[13px]"}>{`c = ${nf(hyp, 4)}`}</text>
              </svg>
            </div>
            <KV
              rows={[
                ["a", nf(a, 8)],
                ["b", nf(b, 8)],
                ["c", nf(hyp, 8)],
                [t.angleA, `${nf((Math.atan2(a, b) * 180) / Math.PI, 6)}°`],
                [t.angleB, `${nf((Math.atan2(b, a) * 180) / Math.PI, 6)}°`],
                [t.area, nf((a * b) / 2, 8)],
                [t.perimeter, nf(a + b + hyp, 8)],
                [t.altitude, nf((a * b) / hyp, 8)],
              ]}
            />
          </div>
          <Steps title={t.steps} steps={steps} />
        </>
      )}
    </div>
  );
}
