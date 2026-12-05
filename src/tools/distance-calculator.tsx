"use client";
import { useState } from "react";
import { ErrorText, Segmented, fmt, type ToolProps } from "./kit";
import { nf, parseNum, pf } from "./_converters-2/num";
import { Headline, Steps, ValueGrid } from "./_converters-2/ui";
import { PointInput, nums } from "./_math-2/points";
import { Dot, Plane } from "./_math-2/svg";

function simplifySqrt(n: number): string | null {
  if (!Number.isSafeInteger(n) || n < 0 || n > 1e12) return null;
  let k = 1,
    m = n;
  for (let f = 2; f * f <= m; f++)
    while (m % (f * f) === 0) {
      m /= f * f;
      k *= f;
    }
  return m === 1 ? String(k) : `${k === 1 ? "" : k}√${m}`;
}
const p = (x: number) => (x < 0 ? `(${pf(x)})` : pf(x));

export default function DistanceCalculator({ t, c }: ToolProps) {
  const [dims, setDims] = useState<"2" | "3">("2");
  const [a, setA] = useState(["1", "2", "0"]);
  const [b, setB] = useState(["4", "6", "0"]);
  const D = dims === "3" ? 3 : 2;
  const A = nums(parseNum, a.slice(0, D)),
    B = nums(parseNum, b.slice(0, D));
  const ok = A.ok && B.ok;
  const d = ok ? A.n.map((x, i) => B.n[i] - x) : [];
  const sq = d.reduce((s, x) => s + x * x, 0);
  const dist = Math.sqrt(sq);
  const exact = ok && Number.isInteger(Math.round(sq * 1e9) / 1e9) && Math.abs(sq - Math.round(sq)) < 1e-9 ? simplifySqrt(Math.round(sq)) : null;
  const ax = ["x", "y", "z"].slice(0, D);
  return (
    <div className="space-y-4">
      <div className="panel space-y-4">
        <Segmented
          value={dims}
          onChange={setDims}
          label={t.dimensions}
          options={[
            { value: "2", label: "2D" },
            { value: "3", label: "3D" },
          ]}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <PointInput label={fmt(t.point, { n: 1 })} value={a} onChange={setA} dims={D as 2 | 3} bad={A.bad} />
          <PointInput label={fmt(t.point, { n: 2 })} value={b} onChange={setB} dims={D as 2 | 3} bad={B.bad} />
        </div>
      </div>
      <ErrorText msg={[...A.bad, ...B.bad].some(Boolean) ? t.badNumber : null} />
      {ok && (
        <>
          <Headline label={t.distance} value={`d = ${nf(dist, 10)}`} sub={exact && exact !== pf(dist) ? fmt(t.exact, { v: `√${pf(sq)} = ${exact}` }) : undefined} copy={pf(dist, 12)} c={c} />
          <ValueGrid
            c={c}
            items={[
              ...ax.map((k, i) => ({ label: `Δ${k}`, value: pf(d[i], 10) })),
              { label: t.squared, value: pf(sq, 10) },
              { label: t.manhattan, value: pf(d.reduce((s, x) => s + Math.abs(x), 0), 10) },
              { label: t.chebyshev, value: pf(Math.max(...d.map(Math.abs)), 10) },
              ...(D === 2 ? [{ label: t.direction, value: `${nf((Math.atan2(d[1], d[0]) * 180) / Math.PI, 6)}°` }] : []),
            ]}
          />
          {D === 2 && (
            <Plane
              points={[
                [A.n[0], A.n[1]],
                [B.n[0], B.n[1]],
              ]}
              label={t.graph}
            >
              {(map) => {
                const P = map([A.n[0], A.n[1]]),
                  Q = map([B.n[0], B.n[1]]),
                  K = map([B.n[0], A.n[1]]);
                return (
                  <>
                    <polyline points={`${P.join(",")} ${K.join(",")} ${Q.join(",")}`} className="fill-none stroke-semantic-warning" strokeWidth={1.5} strokeDasharray="5 4" />
                    <line x1={P[0]} y1={P[1]} x2={Q[0]} y2={Q[1]} className="stroke-brand-primary" strokeWidth={2.5} />
                    <text x={(P[0] + Q[0]) / 2 - 8} y={(P[1] + Q[1]) / 2 - 8} textAnchor="end" className="fill-brand-primary text-[12px] font-semibold">{`d = ${nf(dist, 4)}`}</text>
                    <Dot p={P} label={`(${pf(A.n[0])}, ${pf(A.n[1])})`} />
                    <Dot p={Q} label={`(${pf(B.n[0])}, ${pf(B.n[1])})`} />
                  </>
                );
              }}
            </Plane>
          )}
          <Steps
            title={t.steps}
            steps={[
              { label: t.formula, math: D === 2 ? "d = √((x₂ − x₁)² + (y₂ − y₁)²)" : "d = √((x₂ − x₁)² + (y₂ − y₁)² + (z₂ − z₁)²)" },
              { label: t.differences, math: ax.map((k, i) => `Δ${k} = ${pf(B.n[i])} − ${p(A.n[i])} = ${pf(d[i])}`).join(",  ") },
              { label: t.squareSum, math: `${d.map((x) => `${p(x)}²`).join(" + ")} = ${d.map((x) => pf(x * x)).join(" + ")} = ${pf(sq)}` },
              { label: t.root, math: `d = √${pf(sq)}${exact && exact !== pf(dist) ? ` = ${exact}` : ""} ≈ ${pf(dist, 10)}` },
            ]}
          />
        </>
      )}
    </div>
  );
}
