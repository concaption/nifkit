"use client";
import { useState } from "react";
import { ErrorText, fmt, type ToolProps } from "./kit";
import { bgcd } from "./_converters-2/frac";
import { nf } from "./_converters-2/num";
import { Headline, Steps, ValueGrid } from "./_converters-2/ui";
import { PointInput } from "./_math-2/points";
import { Dot, Plane } from "./_math-2/svg";
import { R, add, div, isZero, lcm, mul, neg, num, par, show, sub, type Frac } from "./_math-2/rat";

/** "3x", "-x", "x/2" style term. */
function term(k: Frac, v: string) {
  if (isZero(k)) return "";
  if (k.n === 1n && k.d === 1n) return v;
  if (k.n === -1n && k.d === 1n) return `-${v}`;
  return k.d === 1n ? `${k.n}${v}` : `(${show(k)})${v}`;
}
/** " + 3", " - 1/2" or "" */
function plusConst(k: Frac) {
  if (isZero(k)) return "";
  return k.n < 0n ? ` − ${show(neg(k))}` : ` + ${show(k)}`;
}

export default function SlopeCalculator({ t, c }: ToolProps) {
  const [p1, setP1] = useState(["1", "2"]);
  const [p2, setP2] = useState(["4", "8"]);
  const q = [...p1, ...p2].map(R);
  const bad = [...p1, ...p2].map((s, i) => !!s.trim() && !q[i]);
  const ok = q.every(Boolean);
  const [x1, y1, x2, y2] = q as Frac[];

  let body = null;
  if (ok) {
    const dx = sub(x2, x1),
      dy = sub(y2, y1);
    const same = isZero(dx) && isZero(dy);
    const vertical = isZero(dx) && !same;
    const m = !isZero(dx) ? div(dy, dx) : null;
    const b = m ? sub(y1, mul(m, x1)) : null;
    const dist = Math.hypot(num(dx), num(dy));
    const angle = (Math.atan2(num(dy), num(dx)) * 180) / Math.PI;
    const incl = ((angle % 180) + 180) % 180;
    // Standard form Ax + By = C with integers: dy·x − dx·y = dy·x1 − dx·y1.
    let A = dy,
      B = neg(dx),
      C = sub(mul(dy, x1), mul(dx, y1));
    const L = lcm(lcm(A.d, B.d), C.d);
    let [a, bb, cc] = [(A.n * L) / A.d, (B.n * L) / B.d, (C.n * L) / C.d];
    const g = bgcd(bgcd(a, bb), cc) || 1n;
    [a, bb, cc] = [a / g, bb / g, cc / g];
    if (a < 0n || (a === 0n && bb < 0n)) [a, bb, cc] = [-a, -bb, -cc];
    A = { n: a, d: 1n };
    B = { n: bb, d: 1n };
    C = { n: cc, d: 1n };
    const std = `${term(A, "x")}${isZero(B) ? "" : B.n < 0n ? ` − ${term(neg(B), "y")}` : `${isZero(A) ? "" : " + "}${term(B, "y")}`} = ${show(C)}`;
    const si = vertical ? `x = ${show(x1)}` : m ? `y = ${term(m, "x") || ""}${term(m, "x") ? plusConst(b!) : show(b!)}` : "";
    const ps = m ? `y ${y1.n < 0n ? `+ ${show(neg(y1))}` : `− ${show(y1)}`} = ${show(m)}(x ${x1.n < 0n ? `+ ${show(neg(x1))}` : `− ${show(x1)}`})` : `x = ${show(x1)}`;
    const pts: [number, number][] = [
      [num(x1), num(y1)],
      [num(x2), num(y2)],
    ];
    body = same ? (
      <ErrorText msg={t.samePoint} />
    ) : (
      <>
        <Headline
          label={t.slope}
          value={vertical ? t.undefinedSlope : `m = ${show(m!)}`}
          sub={vertical ? t.verticalLine : m && m.d !== 1n ? `≈ ${nf(num(m), 10)}` : isZero(dy) ? t.horizontalLine : undefined}
          copy={vertical ? "" : show(m!)}
          c={c}
        />
        <ValueGrid
          c={c}
          items={[
            { label: t.slopeIntercept, value: si },
            { label: t.pointSlope, value: ps },
            { label: t.standard, value: std },
            { label: t.angle, value: `${nf(incl, 6)}°` },
            { label: t.grade, value: vertical ? "-" : `${nf(num(m!) * 100, 6)}%` },
            { label: t.distance, value: nf(dist, 10) },
            { label: t.yIntercept, value: b ? show(b) : "-" },
            { label: t.xIntercept, value: vertical ? show(x1) : m && !isZero(m) ? show(div(neg(b!), m)) : "-" },
            { label: t.midpoint, value: `(${show(div(add(x1, x2), { n: 2n, d: 1n }))}, ${show(div(add(y1, y2), { n: 2n, d: 1n }))})` },
          ]}
        />
        <Plane points={pts} label={t.graph}>
          {(map, v) => {
            let ends: [number, number][];
            if (vertical) ends = [
              [num(x1), v.y0],
              [num(x1), v.y1],
            ];
            else {
              const mm = num(m!),
                bn = num(b!);
              ends = [
                [v.x0, mm * v.x0 + bn],
                [v.x1, mm * v.x1 + bn],
              ];
            }
            const [e1, e2] = ends.map(map);
            const [P1, P2] = pts.map(map);
            const corner = map([pts[1][0], pts[0][1]]);
            return (
              <>
                <line x1={e1[0]} y1={e1[1]} x2={e2[0]} y2={e2[1]} className="stroke-brand-primary" strokeWidth={2} />
                {!vertical && !isZero(dy) && (
                  <>
                    <line x1={P1[0]} y1={P1[1]} x2={corner[0]} y2={corner[1]} className="stroke-semantic-warning" strokeWidth={1.5} strokeDasharray="5 4" />
                    <line x1={corner[0]} y1={corner[1]} x2={P2[0]} y2={P2[1]} className="stroke-semantic-warning" strokeWidth={1.5} strokeDasharray="5 4" />
                    <text x={(P1[0] + corner[0]) / 2} y={corner[1] + (P2[1] < corner[1] ? 16 : -6)} textAnchor="middle" className="fill-text-secondary text-[11px]">{`Δx = ${show(dx)}`}</text>
                    <text x={corner[0] + 6} y={(corner[1] + P2[1]) / 2} className="fill-text-secondary text-[11px]">{`Δy = ${show(dy)}`}</text>
                  </>
                )}
                <Dot p={P1} label={`(${show(x1)}, ${show(y1)})`} />
                <Dot p={P2} label={`(${show(x2)}, ${show(y2)})`} />
              </>
            );
          }}
        </Plane>
        <Steps
          title={t.steps}
          steps={[
            { label: t.stepFormula, math: "m = (y₂ − y₁) / (x₂ − x₁)" },
            { label: t.stepSub, math: `m = (${show(y2)} − ${par(y1)}) / (${show(x2)} − ${par(x1)}) = ${show(dy)} / ${show(dx)}${vertical ? "" : ` = ${show(m!)}`}` },
            ...(m
              ? [
                  { label: t.stepB, math: `b = y₁ − m·x₁ = ${show(y1)} − ${par(m)}·${par(x1)} = ${show(b!)}` },
                  { label: t.stepAngle, math: `θ = atan(m) = atan(${show(m)}) = ${nf(incl, 6)}°` },
                ]
              : [{ label: t.stepVertical, math: `x₂ − x₁ = 0  →  x = ${show(x1)}` }]),
            { label: t.stepDist, math: `d = √(Δx² + Δy²) = √(${par(dx)}² + ${par(dy)}²) = ${nf(dist, 8)}` },
          ]}
        />
      </>
    );
  }

  return (
    <div className="space-y-4">
      <div className="panel grid gap-4 sm:grid-cols-2">
        <PointInput label={fmt(t.point, { n: 1 })} value={p1} onChange={setP1} bad={bad.slice(0, 2)} />
        <PointInput label={fmt(t.point, { n: 2 })} value={p2} onChange={setP2} bad={bad.slice(2)} />
      </div>
      <ErrorText msg={bad.some(Boolean) ? t.badNumber : null} />
      {body}
    </div>
  );
}
