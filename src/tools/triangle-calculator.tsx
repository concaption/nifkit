"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { ErrorText, Segmented, fmt, type ToolProps } from "./kit";
import { nf, parseNum } from "./_converters-2/num";
import { KV, Num, Steps } from "./_converters-2/ui";
import { props, solveTriangle, type Tri } from "./_math-2/triangle";
import { fit, type Pt } from "./_math-2/svg";

type Key = "a" | "b" | "c" | "A" | "B" | "C";
const KEYS: Key[] = ["a", "b", "c", "A", "B", "C"];

function Drawing({ tri, unit, label }: { tri: Tri; unit: "deg" | "rad"; label: string }) {
  const [, b, c] = tri.s;
  const A = tri.A[0];
  const pts: Pt[] = [
    [0, 0],
    [c, 0],
    [b * Math.cos(A), b * Math.sin(A)],
  ];
  const W = 420,
    H = 280;
  const m = fit(pts, W, H, 40);
  const P = pts.map(m);
  const cen: Pt = [(P[0][0] + P[1][0] + P[2][0]) / 3, (P[0][1] + P[1][1] + P[2][1]) / 3];
  const away = (p: Pt, d: number): Pt => {
    const vx = p[0] - cen[0],
      vy = p[1] - cen[1];
    const l = Math.hypot(vx, vy) || 1;
    return [p[0] + (vx / l) * d, p[1] + (vy / l) * d];
  };
  const mid = (i: number, j: number): Pt => [(P[i][0] + P[j][0]) / 2, (P[i][1] + P[j][1]) / 2];
  const ang = (r: number) => (unit === "deg" ? `${nf((r * 180) / Math.PI, 2)}°` : `${nf(r, 4)} rad`);
  // vertex 0 = A, 1 = B, 2 = C. Side a = BC, b = AC, c = AB.
  const sideLabels: [Pt, string][] = [
    [away(mid(1, 2), 16), `a = ${nf(tri.s[0], 4)}`],
    [away(mid(0, 2), 16), `b = ${nf(tri.s[1], 4)}`],
    [away(mid(0, 1), 16), `c = ${nf(tri.s[2], 4)}`],
  ];
  return (
    <div className="panel p-2" dir="ltr">
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label={label}>
        <polygon points={P.map((p) => p.join(",")).join(" ")} className="fill-brand-primary-light stroke-brand-primary" strokeWidth={2} strokeLinejoin="round" />
        {P.map((p, i) => {
          const q = away(p, 18);
          return (
            <g key={i}>
              <circle cx={p[0]} cy={p[1]} r={3.5} className="fill-brand-primary" />
              <text x={q[0]} y={q[1] + 4} textAnchor="middle" className="fill-text-primary text-[14px] font-semibold">
                {"ABC"[i]}
              </text>
              <text x={p[0] + (cen[0] - p[0]) * 0.28} y={p[1] + (cen[1] - p[1]) * 0.28 + 4} textAnchor="middle" className="fill-text-secondary text-[11px]">
                {ang(tri.A[i])}
              </text>
            </g>
          );
        })}
        {sideLabels.map(([p, s], i) => (
          <text key={i} x={p[0]} y={p[1] + 4} textAnchor="middle" className="fill-text-primary text-[12px]">
            {s}
          </text>
        ))}
      </svg>
    </div>
  );
}

export default function TriangleCalculator({ t }: ToolProps) {
  const [v, setV] = useState<Record<Key, string>>({ a: "5", b: "7", c: "", A: "", B: "", C: "60" });
  const [unit, setUnit] = useState<"deg" | "rad">("deg");
  const [pick, setPick] = useState(0);
  const toRad = (x: number) => (unit === "deg" ? (x * Math.PI) / 180 : x);
  const val = (k: Key) => {
    const s = v[k].trim();
    if (!s) return null;
    const n = parseNum(s);
    return Number.isFinite(n) ? n : NaN;
  };
  const bad = KEYS.filter((k) => Number.isNaN(val(k) as number));
  const sides = (["a", "b", "c"] as Key[]).map(val);
  const angles = (["A", "B", "C"] as Key[]).map((k) => {
    const x = val(k);
    return x == null ? null : toRad(x);
  });
  const res = bad.length ? { sols: [], error: "number" } : solveTriangle(sides, angles);
  const sol = res.sols[Math.min(pick, res.sols.length - 1)];
  const P = sol ? props(sol) : null;
  const ang = (r: number) => (unit === "deg" ? `${nf((r * 180) / Math.PI, 6)}°` : `${nf(r, 8)} rad`);
  const presets: [string, Partial<Record<Key, string>>][] = [
    [t.preset345, { a: "3", b: "4", c: "5" }],
    [t.presetEq, { a: "6", b: "6", c: "6" }],
    [t.presetSAS, { a: "5", b: "7", C: "60" }],
    [t.presetSSA, { a: "6", b: "8", A: "35" }],
  ];
  return (
    <div className="space-y-4">
      <div className="panel space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <Segmented
            value={unit}
            onChange={(u) => {
              // Convert typed angles so the triangle stays the same.
              const conv = (s: string) => {
                const n = parseNum(s);
                if (!s.trim() || !Number.isFinite(n)) return s;
                const r = u === "rad" ? (n * Math.PI) / 180 : (n * 180) / Math.PI;
                return String(Number(r.toPrecision(10)));
              };
              setV((o) => ({ ...o, A: conv(o.A), B: conv(o.B), C: conv(o.C) }));
              setUnit(u);
            }}
            label={t.angleUnit}
            showLabel
            options={[
              { value: "deg", label: t.degrees },
              { value: "rad", label: t.radians },
            ]}
          />
          <Button variant="ghost" size="sm" onClick={() => setV({ a: "", b: "", c: "", A: "", B: "", C: "" })}>
            {t.clearAll}
          </Button>
        </div>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          {KEYS.map((k) => (
            <Num
              key={k}
              label={k === k.toLowerCase() ? fmt(t.side, { s: k }) : fmt(t.angle, { s: k })}
              value={v[k]}
              onChange={(s) => (setPick(0), setV((o) => ({ ...o, [k]: s })))}
              suffix={k === k.toUpperCase() ? (unit === "deg" ? "°" : "rad") : undefined}
              invalid={bad.includes(k)}
            />
          ))}
        </div>
        <p className="text-xs text-text-tertiary">{t.hint}</p>
        <div className="flex flex-wrap gap-2">
          {presets.map(([name, p]) => (
            <Button key={name} size="sm" variant="secondary" onClick={() => (setPick(0), setV({ a: "", b: "", c: "", A: "", B: "", C: "", ...p }))}>
              {name}
            </Button>
          ))}
        </div>
      </div>
      <ErrorText msg={res.error ? t["e_" + res.error] : null} />
      {res.sols.length > 1 && (
        <div className="space-y-2">
          <p className="text-sm text-text-secondary">{t.ambiguous}</p>
          <Segmented value={String(pick)} onChange={(x) => setPick(Number(x))} label={t.solution} options={res.sols.map((_, i) => ({ value: String(i), label: fmt(t.solutionN, { n: i + 1 }) }))} />
        </div>
      )}
      {sol && P && (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            <Drawing tri={sol} unit={unit} label={t.drawing} />
            <KV
              rows={[
                ["a", nf(sol.s[0], 8)],
                ["b", nf(sol.s[1], 8)],
                ["c", nf(sol.s[2], 8)],
                ["A", ang(sol.A[0])],
                ["B", ang(sol.A[1])],
                ["C", ang(sol.A[2])],
                [t.type, `${t["t_" + P.sideType]}, ${t["t_" + P.angleType]}`],
              ]}
            />
          </div>
          <KV
            rows={[
              [t.area, nf(P.area, 8)],
              [t.perimeter, nf(P.p, 8)],
              [t.semi, nf(P.sp, 8)],
              [fmt(t.height, { s: "a" }), nf(P.h[0], 8)],
              [fmt(t.height, { s: "b" }), nf(P.h[1], 8)],
              [fmt(t.height, { s: "c" }), nf(P.h[2], 8)],
              [fmt(t.median, { s: "a" }), nf(P.m[0], 8)],
              [fmt(t.median, { s: "b" }), nf(P.m[1], 8)],
              [fmt(t.median, { s: "c" }), nf(P.m[2], 8)],
              [t.inradius, nf(P.r, 8)],
              [t.circumradius, nf(P.R, 8)],
            ]}
          />
          <Steps
            title={fmt(t.steps, { m: sol.method })}
            steps={[
              ...sol.steps.map((s) => ({ math: s })),
              { label: t.heron, math: `s = (a + b + c) / 2 = ${nf(P.sp, 6)};  Area = √(s(s − a)(s − b)(s − c)) = ${nf(P.area, 6)}` },
            ]}
          />
        </>
      )}
    </div>
  );
}
