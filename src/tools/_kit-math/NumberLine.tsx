"use client";
// A number line that shades a union of intervals with open / closed end dots. Shared by kit-math tools.
import { useMemo } from "react";

export type LineInterval = { lo: number; hi: number; loIn: boolean; hiIn: boolean };

const fmt = (x: number) => {
  const r = Number(x.toPrecision(4));
  return Math.abs(r) < 1e-12 ? "0" : String(r);
};

export function NumberLine({ intervals, points, label }: { intervals: LineInterval[]; points: { x: number; label: string; filled: boolean }[]; label: string }) {
  const W = 640;
  const H = 74;
  const pad = 28;
  const y = 34;
  const { min, max } = useMemo(() => {
    const xs = points.map((p) => p.x).filter(Number.isFinite);
    if (!xs.length) return { min: -5, max: 5 };
    let a = Math.min(...xs);
    let b = Math.max(...xs);
    if (a === b) {
      a -= 3;
      b += 3;
    }
    const m = (b - a) * 0.35;
    return { min: a - m, max: b + m };
  }, [points]);
  const X = (v: number) => pad + ((Math.max(min, Math.min(max, v)) - min) / (max - min)) * (W - 2 * pad);
  // Up to 7 evenly spaced integer-ish ticks.
  const ticks = useMemo(() => {
    const span = max - min;
    const step = Math.pow(10, Math.floor(Math.log10(span / 6)));
    const mult = [1, 2, 5, 10].find((m) => span / (step * m) <= 8) ?? 10;
    const s = step * mult;
    const out: number[] = [];
    for (let v = Math.ceil(min / s) * s; v <= max; v += s) out.push(Number(v.toPrecision(10)));
    return out;
  }, [min, max]);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={label} style={{ direction: "ltr" }}>
      <line x1={pad - 16} x2={W - pad + 16} y1={y} y2={y} className="stroke-text-tertiary" strokeWidth={1.5} markerEnd="url(#nl-arrow)" markerStart="url(#nl-arrow-s)" />
      <defs>
        <marker id="nl-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto">
          <path d="M0 0 L10 5 L0 10 z" className="fill-text-tertiary" />
        </marker>
        <marker id="nl-arrow-s" viewBox="0 0 10 10" refX="2" refY="5" markerWidth="7" markerHeight="7" orient="auto">
          <path d="M10 0 L0 5 L10 10 z" className="fill-text-tertiary" />
        </marker>
      </defs>
      {ticks.map((v) => (
        <g key={v}>
          <line x1={X(v)} x2={X(v)} y1={y - 4} y2={y + 4} className="stroke-text-tertiary" strokeWidth={1} />
          <text x={X(v)} y={y + 22} textAnchor="middle" className="fill-text-tertiary" fontSize={12}>
            {fmt(v)}
          </text>
        </g>
      ))}
      {intervals.map((iv, i) => {
        const a = iv.lo === -Infinity ? pad - 14 : X(iv.lo);
        const b = iv.hi === Infinity ? W - pad + 14 : X(iv.hi);
        return <line key={i} x1={a} x2={b} y1={y} y2={y} className="stroke-brand-primary" strokeWidth={6} strokeLinecap="round" opacity={0.85} />;
      })}
      {points.map((p, i) => (
        <g key={i}>
          <circle cx={X(p.x)} cy={y} r={6.5} strokeWidth={2.5} className={p.filled ? "fill-brand-primary stroke-brand-primary" : "fill-surface-card stroke-brand-primary"} />
          <text x={X(p.x)} y={y - 14} textAnchor="middle" className="fill-text-primary" fontSize={12} fontWeight={600}>
            {p.label}
          </text>
        </g>
      ))}
    </svg>
  );
}
