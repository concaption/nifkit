"use client";
// SVG helpers for the math-2 pack: fit points into a viewBox, and a coordinate-plane graph.
import type { ReactNode } from "react";

export type Pt = [number, number];

/** Map points (math coordinates, y up) into a W×H box with padding, keeping aspect ratio. */
export function fit(points: Pt[], W: number, H: number, pad: number) {
  const xs = points.map((p) => p[0]),
    ys = points.map((p) => p[1]);
  const minX = Math.min(...xs),
    maxX = Math.max(...xs),
    minY = Math.min(...ys),
    maxY = Math.max(...ys);
  const sx = (W - 2 * pad) / Math.max(maxX - minX, 1e-12),
    sy = (H - 2 * pad) / Math.max(maxY - minY, 1e-12);
  const k = Math.min(sx, sy);
  const ox = pad + (W - 2 * pad - (maxX - minX) * k) / 2,
    oy = pad + (H - 2 * pad - (maxY - minY) * k) / 2;
  return (p: Pt): Pt => [ox + (p[0] - minX) * k, H - (oy + (p[1] - minY) * k)];
}

const niceStep = (span: number) => {
  const raw = span / 8;
  const p = 10 ** Math.floor(Math.log10(raw));
  const m = raw / p;
  return (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * p;
};

/** Cartesian plane that contains the given points with margin, plus grid, axes and labels. */
export function Plane({ points, children, label, height = 320 }: { points: Pt[]; children: (map: (p: Pt) => Pt, view: { x0: number; x1: number; y0: number; y1: number }) => ReactNode; label: string; height?: number }) {
  const W = 560,
    H = height;
  const xs = [0, ...points.map((p) => p[0])],
    ys = [0, ...points.map((p) => p[1])];
  let x0 = Math.min(...xs),
    x1 = Math.max(...xs),
    y0 = Math.min(...ys),
    y1 = Math.max(...ys);
  const span = Math.max(x1 - x0, y1 - y0, 1e-9) || 1;
  const mx = span * 0.2;
  x0 -= mx;
  x1 += mx;
  y0 -= mx;
  y1 += mx;
  // Equal scale on both axes.
  const k = Math.min(W / (x1 - x0), H / (y1 - y0));
  const cx = (x0 + x1) / 2,
    cy = (y0 + y1) / 2;
  x0 = cx - W / k / 2;
  x1 = cx + W / k / 2;
  y0 = cy - H / k / 2;
  y1 = cy + H / k / 2;
  const map = (p: Pt): Pt => [(p[0] - x0) * k, H - (p[1] - y0) * k];
  const step = niceStep(Math.max(x1 - x0, y1 - y0));
  const lines: ReactNode[] = [];
  const lab = (v: number) => String(Number(v.toPrecision(6)));
  for (let x = Math.ceil(x0 / step) * step; x <= x1; x += step) {
    const [px] = map([x, 0]);
    lines.push(<line key={`x${x}`} x1={px} x2={px} y1={0} y2={H} className="stroke-border" strokeWidth={0.6} />);
    if (Math.abs(x) > step / 2) {
      const [, py] = map([x, 0]);
      lines.push(
        <text key={`xl${x}`} x={px} y={Math.min(H - 4, Math.max(12, py + 13))} textAnchor="middle" className="fill-text-tertiary text-[10px]">
          {lab(x)}
        </text>,
      );
    }
  }
  for (let y = Math.ceil(y0 / step) * step; y <= y1; y += step) {
    const [, py] = map([0, y]);
    lines.push(<line key={`y${y}`} x1={0} x2={W} y1={py} y2={py} className="stroke-border" strokeWidth={0.6} />);
    if (Math.abs(y) > step / 2) {
      const [px] = map([0, y]);
      lines.push(
        <text key={`yl${y}`} x={Math.min(W - 4, Math.max(4, px - 4))} y={py + 3} textAnchor="end" className="fill-text-tertiary text-[10px]">
          {lab(y)}
        </text>,
      );
    }
  }
  const [ax] = map([0, 0]);
  const [, ay] = map([0, 0]);
  return (
    <div className="panel p-2" dir="ltr">
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label={label}>
        {lines}
        {ay >= 0 && ay <= H && <line x1={0} x2={W} y1={ay} y2={ay} className="stroke-text-tertiary" strokeWidth={1.2} />}
        {ax >= 0 && ax <= W && <line x1={ax} x2={ax} y1={0} y2={H} className="stroke-text-tertiary" strokeWidth={1.2} />}
        {children(map, { x0, x1, y0, y1 })}
      </svg>
    </div>
  );
}

export function Dot({ p, label, dx = 8, dy = -8 }: { p: Pt; label?: string; dx?: number; dy?: number }) {
  return (
    <g>
      <circle cx={p[0]} cy={p[1]} r={5} className="fill-brand-primary stroke-surface-card" strokeWidth={2} />
      {label && (
        <text x={p[0] + dx} y={p[1] + dy} className="fill-text-primary text-[12px] font-medium">
          {label}
        </text>
      )}
    </g>
  );
}
