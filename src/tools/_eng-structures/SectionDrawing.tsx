"use client";
// Draws a section built from parts (solids then holes), with centroid axes and optional principal axes / PNA.
import { Diagram, fmtEng } from "../eng-plot";
import { type Part, partOutline } from "./sections";

export function SectionDrawing({
  parts,
  cx,
  cy,
  thetaP,
  ariaLabel,
  exportName,
  pnaY,
  dims,
  highlight,
}: {
  parts: Part[];
  cx: number;
  cy: number;
  thetaP?: number;
  ariaLabel: string;
  exportName: string;
  pnaY?: number;
  dims?: boolean;
  highlight?: number | null;
}) {
  const W = 480, H = 360, pad = 46;
  const pts = parts.flatMap((p) => partOutline(p));
  if (!pts.length) return null;
  const xs = pts.map((p) => p[0]).concat(cx), ys = pts.map((p) => p[1]).concat(cy);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const s = Math.min((W - 2 * pad) / Math.max(x1 - x0, 1e-12), (H - 2 * pad) / Math.max(y1 - y0, 1e-12));
  const ox = (W - (x1 - x0) * s) / 2, oy = (H - (y1 - y0) * s) / 2;
  const X = (x: number) => ox + (x - x0) * s;
  const Y = (y: number) => H - oy - (y - y0) * s;
  const path = (p: Part) => partOutline(p).map(([x, y], i) => `${i ? "L" : "M"}${X(x).toFixed(2)},${Y(y).toFixed(2)}`).join("") + "Z";
  const L = Math.max(W, H);
  const ca = Math.cos(thetaP ?? 0), sa = Math.sin(thetaP ?? 0);
  return (
    <Diagram width={W} height={H} ariaLabel={ariaLabel} exportName={exportName}>
      {parts.map((p, i) =>
        p.hole ? null : <path key={"s" + i} d={path(p)} fill="var(--color-brand-primary)" fillOpacity={highlight === i ? 0.4 : 0.18} stroke="var(--color-brand-primary)" strokeWidth={1.4} />,
      )}
      {parts.map((p, i) => (p.hole ? <path key={"h" + i} d={path(p)} fill="var(--color-surface-card)" stroke="var(--color-text-secondary)" strokeWidth={1.2} strokeDasharray={highlight === i ? undefined : "4 3"} /> : null))}
      <line x1={0} x2={W} y1={Y(cy)} y2={Y(cy)} stroke="var(--color-text-tertiary)" strokeDasharray="6 4" />
      <line x1={X(cx)} x2={X(cx)} y1={0} y2={H} stroke="var(--color-text-tertiary)" strokeDasharray="6 4" />
      {thetaP !== undefined && Math.abs(Math.sin(2 * thetaP)) > 1e-6 && (
        <g stroke="#a855f7" strokeWidth={1.2}>
          <line x1={X(cx) - L * ca} y1={Y(cy) + L * sa} x2={X(cx) + L * ca} y2={Y(cy) - L * sa} />
          <line x1={X(cx) + L * sa} y1={Y(cy) + L * ca} x2={X(cx) - L * sa} y2={Y(cy) - L * ca} />
        </g>
      )}
      {pnaY !== undefined && Math.abs(pnaY - cy) > (y1 - y0) * 1e-4 && <line x1={0} x2={W} y1={Y(pnaY)} y2={Y(pnaY)} stroke="#0ea5e9" strokeDasharray="2 3" strokeWidth={1.4} />}
      <circle cx={X(cx)} cy={Y(cy)} r={4.5} fill="var(--color-brand-primary)" stroke="var(--color-surface-card)" strokeWidth={1.5} />
      <text x={X(cx) + 7} y={Y(cy) - 7} fontSize="12" fill="var(--color-text-primary)">
        C
      </text>
      {dims && (
        <g fontSize="10.5" fill="var(--color-text-tertiary)">
          <line x1={X(x0)} x2={X(x1)} y1={H - 14} y2={H - 14} stroke="var(--color-border)" />
          <text x={(X(x0) + X(x1)) / 2} y={H - 3} textAnchor="middle">
            {fmtEng(x1 - x0)}
          </text>
          <line x1={14} x2={14} y1={Y(y0)} y2={Y(y1)} stroke="var(--color-border)" />
          <text transform={`translate(10 ${(Y(y0) + Y(y1)) / 2}) rotate(-90)`} textAnchor="middle">
            {fmtEng(y1 - y0)}
          </text>
        </g>
      )}
    </Diagram>
  );
}
