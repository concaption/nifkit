"use client";
// Schematic primitives for the eng-systems pack (copied from eng-electrical), drawn inside eng-plot's <Diagram>. Theme tokens only,
// so drawings follow dark mode and the exporter inlines the colours.
import type { ReactNode } from "react";

export const INK = "var(--color-text-primary)";
export const SUB = "var(--color-text-secondary)";
export const ACC = "var(--color-brand-primary)";
type P = [number, number];

export function Wire({ pts, color = INK }: { pts: P[]; color?: string }) {
  return <polyline points={pts.map((p) => p.join(",")).join(" ")} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" />;
}
export function Dot({ at, color = INK }: { at: P; color?: string }) {
  return <circle cx={at[0]} cy={at[1]} r={3.5} fill={color} />;
}
export function Txt({ at, children, anchor = "middle", size = 13, color = INK, weight }: { at: P; children: ReactNode; anchor?: "start" | "middle" | "end"; size?: number; color?: string; weight?: number }) {
  return (
    <text x={at[0]} y={at[1]} textAnchor={anchor} fontSize={size} fill={color} fontWeight={weight} dominantBaseline="middle">
      {children}
    </text>
  );
}
export function Terminal({ at, label, side = "start" }: { at: P; label?: string; side?: "start" | "end" }) {
  return (
    <g>
      <circle cx={at[0]} cy={at[1]} r={4} fill="var(--color-surface-card)" stroke={INK} strokeWidth={2} />
      {label && (
        <Txt at={[at[0] + (side === "start" ? -10 : 10), at[1]]} anchor={side === "start" ? "end" : "start"} color={SUB}>
          {label}
        </Txt>
      )}
    </g>
  );
}
export function Gnd({ at }: { at: P }) {
  const [x, y] = at;
  return (
    <g stroke={INK} strokeWidth={2}>
      <line x1={x} y1={y} x2={x} y2={y + 8} />
      <line x1={x - 12} y1={y + 8} x2={x + 12} y2={y + 8} />
      <line x1={x - 7} y1={y + 13} x2={x + 7} y2={y + 13} />
      <line x1={x - 2.5} y1={y + 18} x2={x + 2.5} y2={y + 18} />
    </g>
  );
}

export type Kind = "R" | "C" | "L" | "V" | "AC" | "LED" | "D" | "I";
/**
 * A two-terminal part between a and b. Body is drawn centred (length 44 for most parts) with leads to the ends.
 * `label` and `value` are drawn beside the body, on the side given by `labelSide` (+1 or -1, perpendicular).
 */
export function Part({ a, b, kind, label, value, labelSide = 1, color = INK }: { a: P; b: P; kind: Kind; label?: string; value?: string; labelSide?: 1 | -1; color?: string }) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1];
  const len = Math.hypot(dx, dy);
  const ang = (Math.atan2(dy, dx) * 180) / Math.PI;
  const body = kind === "V" || kind === "AC" || kind === "I" ? 36 : kind === "C" ? 14 : kind === "LED" || kind === "D" ? 22 : 44;
  const s = (len - body) / 2;
  const sw = 2;
  let shape: ReactNode = null;
  const B = body;
  if (kind === "R") {
    const n = 6,
      step = B / n;
    let d = `M${s},0`;
    for (let i = 0; i < n; i++) d += ` L${s + step * (i + 0.5)},${i % 2 ? 7 : -7}`;
    d += ` L${s + B},0`;
    shape = <path d={d} fill="none" stroke={color} strokeWidth={sw} strokeLinejoin="round" />;
  } else if (kind === "C") {
    shape = (
      <g stroke={color} strokeWidth={sw}>
        <line x1={s} y1={-12} x2={s} y2={12} />
        <line x1={s + B} y1={-12} x2={s + B} y2={12} />
      </g>
    );
  } else if (kind === "L") {
    const n = 4,
      r = B / n / 2;
    let d = `M${s},0`;
    for (let i = 0; i < n; i++) d += ` a${r},${r} 0 0 1 ${2 * r},0`;
    shape = <path d={d} fill="none" stroke={color} strokeWidth={sw} />;
  } else if (kind === "V" || kind === "AC" || kind === "I") {
    shape = (
      <g stroke={color} strokeWidth={sw} fill="none">
        <circle cx={s + B / 2} cy={0} r={B / 2} />
        {kind === "AC" && <path d={`M${s + 8},0 q5,-10 10,0 t10,0`} />}
        {kind === "I" && <path d={`M${s + 8},0 L${s + B - 8},0 M${s + B - 14},-5 L${s + B - 8},0 L${s + B - 14},5`} />}
        {kind === "V" && (
          <>
            <line x1={s + B - 13} y1={-5} x2={s + B - 13} y2={5} />
            <line x1={s + B - 18} y1={0} x2={s + B - 8} y2={0} />
            <line x1={s + 8} y1={0} x2={s + 15} y2={0} />
          </>
        )}
      </g>
    );
  } else if (kind === "LED" || kind === "D") {
    shape = (
      <g stroke={color} strokeWidth={sw} fill="none" strokeLinejoin="round">
        <path d={`M${s},-10 L${s + B - 4},0 L${s},10 Z`} />
        <line x1={s + B - 4} y1={-10} x2={s + B - 4} y2={10} />
        {kind === "LED" && <path d={`M${s + 6},-13 l7,-9 m-5,0 l5,0 l0,5 M${s + 13},-11 l7,-9 m-5,0 l5,0 l0,5`} strokeWidth={1.4} />}
      </g>
    );
  }
  const mx = (a[0] + b[0]) / 2,
    my = (a[1] + b[1]) / 2;
  // perpendicular unit vector
  const px = -dy / (len || 1),
    py = dx / (len || 1);
  const off = (kind === "V" || kind === "AC" || kind === "I" ? 30 : 20) * labelSide;
  const lx = mx + px * off * -1,
    ly = my + py * off * -1;
  const horiz = Math.abs(dy) < Math.abs(dx);
  const anchor = horiz ? "middle" : lx > mx ? "start" : "end";
  return (
    <g>
      <g transform={`translate(${a[0]} ${a[1]}) rotate(${ang})`}>
        <line x1={0} y1={0} x2={s} y2={0} stroke={color} strokeWidth={sw} />
        <line x1={s + B} y1={0} x2={len} y2={0} stroke={color} strokeWidth={sw} />
        {shape}
      </g>
      {(label || value) && (
        <text x={lx} y={horiz ? ly - (value && label ? 7 : 0) : ly - (value && label ? 8 : 0)} textAnchor={anchor} fontSize={13} fill={INK} dominantBaseline="middle">
          {label && (
            <tspan fontWeight={600} x={lx}>
              {label}
            </tspan>
          )}
          {value && (
            <tspan x={lx} dy={label ? 16 : 0} fill={SUB} fontSize={12}>
              {value}
            </tspan>
          )}
        </text>
      )}
    </g>
  );
}

/** Op-amp triangle with inverting input on top. `at` is the tip (output). Size 80 wide. Returns pin positions via helper. */
export function opampPins(at: P) {
  const [x, y] = at;
  return { out: [x, y] as P, inv: [x - 80, y - 18] as P, non: [x - 80, y + 18] as P };
}
export function OpAmp({ at }: { at: P }) {
  const [x, y] = at;
  return (
    <g stroke={INK} strokeWidth={2} fill="var(--color-surface-card)" strokeLinejoin="round">
      <path d={`M${x - 80},${y - 40} L${x},${y} L${x - 80},${y + 40} Z`} />
      <line x1={x - 74} y1={y - 18} x2={x - 64} y2={y - 18} />
      <line x1={x - 74} y1={y + 18} x2={x - 64} y2={y + 18} />
      <line x1={x - 69} y1={y + 13} x2={x - 69} y2={y + 23} />
    </g>
  );
}
