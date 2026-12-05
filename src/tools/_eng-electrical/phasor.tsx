"use client";
// Phasor diagram and power triangle, drawn with eng-plot.
import { Diagram, Plot, SERIES_COLORS, type Scales } from "../eng-plot";
import { type C, cabs } from "./num";
import { ACC, INK, SUB } from "./draw";

export type Phasor = { z: C; label: string; color?: string; from?: C };

function arrow(s: Scales, from: C, to: C, color: string, label: string) {
  const x0 = s.x(from.re),
    y0 = s.y(from.im),
    x1 = s.x(to.re),
    y1 = s.y(to.im);
  const len = Math.hypot(x1 - x0, y1 - y0);
  if (len < 1) return null;
  const ux = (x1 - x0) / len,
    uy = (y1 - y0) / len;
  const h = Math.min(10, len * 0.4);
  const p1 = [x1 - ux * h - uy * h * 0.45, y1 - uy * h + ux * h * 0.45];
  const p2 = [x1 - ux * h + uy * h * 0.45, y1 - uy * h - ux * h * 0.45];
  return (
    <g key={label}>
      <line x1={x0} y1={y0} x2={x1 - ux * h * 0.6} y2={y1 - uy * h * 0.6} stroke={color} strokeWidth={2.5} />
      <path d={`M${x1},${y1} L${p1[0]},${p1[1]} L${p2[0]},${p2[1]} Z`} fill={color} />
      <text x={x1 + ux * 12} y={y1 + uy * 12} fontSize={12} fill={color} textAnchor={ux > 0.3 ? "start" : ux < -0.3 ? "end" : "middle"} dominantBaseline="middle" fontWeight={600}>
        {label}
      </text>
    </g>
  );
}

/** Phasors drawn as arrows from the origin (or from `from`), equal aspect. */
export function PhasorPlot({ phasors, aria, exportName, height = 360 }: { phasors: Phasor[]; aria: string; exportName: string; height?: number }) {
  const pts = phasors.flatMap((p) => [p.z, p.from ? { re: p.from.re + p.z.re, im: p.from.im + p.z.im } : p.z]);
  const m = Math.max(1e-12, ...pts.map(cabs)) * 1.25;
  return (
    <Plot
      equalAspect
      xDomain={[-m, m]}
      yDomain={[-m, m]}
      height={height}
      legend={false}
      xTickFormat={() => ""}
      yTickFormat={() => ""}
      hLines={[{ value: 0, dashed: false, color: "var(--color-border)" }]}
      vLines={[{ value: 0, dashed: false, color: "var(--color-border)" }]}
      exportName={exportName}
      ariaLabel={aria}
      overlay={(s) => (
        <g>
          {phasors.map((p, i) => {
            const from = p.from ?? { re: 0, im: 0 };
            return arrow(s, from, { re: from.re + p.z.re, im: from.im + p.z.im }, p.color ?? SERIES_COLORS[i % SERIES_COLORS.length], p.label);
          })}
        </g>
      )}
    />
  );
}

/** Power triangle: P along x, Q up (inductive) or down (capacitive), S hypotenuse. */
export function PowerTriangle({ P, Q, labels, aria, exportName }: { P: number; Q: number; labels: { P: string; Q: string; S: string; phi: string }; aria: string; exportName: string }) {
  const W = 420,
    H = 260;
  const S = Math.hypot(P, Q) || 1;
  const k = Math.min(300 / Math.max(Math.abs(P), 1e-12), 170 / Math.max(Math.abs(Q), 1e-12), 300 / S);
  const px = Math.abs(P) * k,
    qy = Q * k;
  const x0 = 60,
    y0 = Q >= 0 ? 210 : 40;
  const x1 = x0 + px,
    y1 = y0 - qy;
  return (
    <Diagram width={W} height={H} ariaLabel={aria} exportName={exportName}>
      <line x1={x0} y1={y0} x2={x1} y2={y0} stroke={ACC} strokeWidth={3} />
      <line x1={x1} y1={y0} x2={x1} y2={y1} stroke="#0ea5e9" strokeWidth={3} />
      <line x1={x0} y1={y0} x2={x1} y2={y1} stroke={INK} strokeWidth={3} />
      <text x={(x0 + x1) / 2} y={y0 + (Q >= 0 ? 20 : -12)} textAnchor="middle" fontSize={13} fill={INK}>
        {labels.P}
      </text>
      <text x={x1 + 8} y={(y0 + y1) / 2} fontSize={13} fill={INK} dominantBaseline="middle">
        {labels.Q}
      </text>
      <text x={(x0 + x1) / 2 - 10} y={(y0 + y1) / 2 + (Q >= 0 ? -10 : 14)} textAnchor="end" fontSize={13} fill={INK}>
        {labels.S}
      </text>
      <text x={x0 + 34} y={y0 + (Q >= 0 ? -8 : 14)} fontSize={12} fill={SUB}>
        {labels.phi}
      </text>
    </Diagram>
  );
}
