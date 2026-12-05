"use client";
import { useState } from "react";
import { ErrorText, Segmented, fmt, type ToolProps } from "./kit";
import { Headline, ModeSwitch, Steps, ValueGrid } from "./_converters-2/ui";
import { nf } from "./_converters-2/num";
import { PointInput } from "./_math-2/points";
import { Dot, Plane } from "./_math-2/svg";
import { R, add, half, mul, num, par, show, sub, type Frac } from "./_math-2/rat";

const TWO: Frac = { n: 2n, d: 1n };

export default function MidpointCalculator({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"mid" | "end">("mid");
  const [dims, setDims] = useState<"2" | "3">("2");
  const [a, setA] = useState(["2", "3", "0"]);
  const [b, setB] = useState(["8", "-1", "0"]);
  const D = dims === "3" ? 3 : 2;
  const qa = a.slice(0, D).map(R),
    qb = b.slice(0, D).map(R);
  const badA = a.slice(0, D).map((s, i) => !!s.trim() && !qa[i]),
    badB = b.slice(0, D).map((s, i) => !!s.trim() && !qb[i]);
  const ok = qa.every(Boolean) && qb.every(Boolean);
  const ax = ["x", "y", "z"].slice(0, D);
  const sub1 = ["₁", "₂"];
  let res: Frac[] = [];
  if (ok) {
    const A = qa as Frac[],
      B = qb as Frac[];
    res = mode === "mid" ? A.map((x, i) => half(add(x, B[i]))) : A.map((x, i) => sub(mul(TWO, B[i]), x)); // end = 2M − A
  }
  const pt = (xs: Frac[]) => `(${xs.map(show).join(", ")})`;
  const dec = (xs: Frac[]) => `(${xs.map((x) => nf(num(x), 8)).join(", ")})`;
  const exactNeeded = res.some((x) => x.d !== 1n);
  return (
    <div className="space-y-4">
      <div className="panel space-y-4">
        <div className="flex flex-wrap items-end gap-4">
          <ModeSwitch
            value={mode}
            onChange={setMode}
            label={t.mode}
            options={[
              { value: "mid", label: t.findMid },
              { value: "end", label: t.findEnd },
            ]}
          />
          <Segmented
            value={dims}
            onChange={setDims}
            label={t.dimensions}
            options={[
              { value: "2", label: "2D" },
              { value: "3", label: "3D" },
            ]}
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <PointInput label={mode === "mid" ? fmt(t.endpoint, { n: 1 }) : t.knownEnd} value={a} onChange={setA} dims={D as 2 | 3} bad={badA} />
          <PointInput label={mode === "mid" ? fmt(t.endpoint, { n: 2 }) : t.midpoint} value={b} onChange={setB} dims={D as 2 | 3} bad={badB} />
        </div>
      </div>
      <ErrorText msg={[...badA, ...badB].some(Boolean) ? t.badNumber : null} />
      {ok && (
        <>
          <Headline label={mode === "mid" ? t.midpoint : t.otherEnd} value={pt(res)} sub={exactNeeded ? `≈ ${dec(res)}` : undefined} copy={pt(res)} c={c} />
          <ValueGrid c={c} items={ax.map((k, i) => ({ label: k, value: show(res[i]) }))} />
          {D === 2 && (
            <Plane
              points={[[num(qa[0]!), num(qa[1]!)], [num(qb[0]!), num(qb[1]!)], [num(res[0]), num(res[1])]]}
              label={t.graph}
            >
              {(map) => {
                const P = map([num(qa[0]!), num(qa[1]!)]),
                  Q = map([num(qb[0]!), num(qb[1]!)]),
                  M = map([num(res[0]), num(res[1])]);
                const [e1, e2] = mode === "mid" ? [P, Q] : [P, M];
                const mid = mode === "mid" ? M : Q;
                return (
                  <>
                    <line x1={e1[0]} y1={e1[1]} x2={e2[0]} y2={e2[1]} className="stroke-brand-primary" strokeWidth={2} />
                    <Dot p={e1} label="A" />
                    <Dot p={e2} label="B" />
                    <circle cx={mid[0]} cy={mid[1]} r={6} className="fill-semantic-warning stroke-surface-card" strokeWidth={2} />
                    <text x={mid[0] + 9} y={mid[1] + 16} className="fill-text-primary text-[12px] font-medium">
                      M
                    </text>
                  </>
                );
              }}
            </Plane>
          )}
          <Steps
            title={t.steps}
            steps={
              mode === "mid"
                ? [
                    { label: t.formula, math: `M = (${ax.map((k) => `(${k}${sub1[0]} + ${k}${sub1[1]}) / 2`).join(", ")})` },
                    ...ax.map((k, i) => ({ math: `${k} = (${show(qa[i]!)} + ${par(qb[i]!)}) / 2 = ${show(add(qa[i]!, qb[i]!))} / 2 = ${show(res[i])}` })),
                  ]
                : [
                    { label: t.formulaEnd, math: `B = 2M − A  →  (${ax.map((k) => `2·${k}ₘ − ${k}ₐ`).join(", ")})` },
                    ...ax.map((k, i) => ({ math: `${k} = 2·${par(qb[i]!)} − ${par(qa[i]!)} = ${show(res[i])}` })),
                  ]
            }
          />
        </>
      )}
    </div>
  );
}
