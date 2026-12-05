"use client";
// Small SVG charts drawn with theme tokens: line/step series and point or bar series on a numeric x axis.
import { useMemo, useRef, useState } from "react";

export type Series = { name: string; points: [number, number][]; kind: "line" | "bar" | "dot" | "area"; tone: "brand" | "error" | "warning" | "success" | "info" | "muted" };

const STROKE: Record<Series["tone"], string> = { brand: "stroke-brand-primary", error: "stroke-semantic-error", warning: "stroke-semantic-warning", success: "stroke-semantic-success", info: "stroke-semantic-info", muted: "stroke-text-tertiary" };
const FILL: Record<Series["tone"], string> = { brand: "fill-brand-primary", error: "fill-semantic-error", warning: "fill-semantic-warning", success: "fill-semantic-success", info: "fill-semantic-info", muted: "fill-text-tertiary" };
export const SWATCH: Record<Series["tone"], string> = { brand: "bg-brand-primary", error: "bg-semantic-error", warning: "bg-semantic-warning", success: "bg-semantic-success", info: "bg-semantic-info", muted: "bg-text-tertiary" };

function niceTicks(min: number, max: number, n = 5) {
  if (!(max > min)) return [min];
  const raw = (max - min) / n;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) out.push(Number(v.toFixed(10)));
  return out;
}

export function Chart({ series, height = 220, xFmt, yFmt, yLabel, label }: { series: Series[]; height?: number; xFmt: (x: number) => string; yFmt: (y: number) => string; yLabel?: string; label: string }) {
  const W = 800;
  const H = height;
  const P = { l: 56, r: 12, t: 10, b: 24 };
  const ref = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const { xmin, xmax, ymax } = useMemo(() => {
    let xmin = Infinity;
    let xmax = -Infinity;
    let ymax = 0;
    for (const s of series)
      for (const [x, y] of s.points) {
        if (x < xmin) xmin = x;
        if (x > xmax) xmax = x;
        if (y > ymax) ymax = y;
      }
    if (!(xmax > xmin)) xmax = xmin + 1;
    return { xmin, xmax, ymax: ymax || 1 };
  }, [series]);
  const yt = niceTicks(0, ymax * 1.05);
  const ytop = Math.max(ymax * 1.05, yt[yt.length - 1]);
  const xt = niceTicks(xmin, xmax, 6);
  const sx = (x: number) => P.l + ((x - xmin) / (xmax - xmin)) * (W - P.l - P.r);
  const sy = (y: number) => H - P.b - (y / ytop) * (H - P.t - P.b);
  const bw = Math.max(1.5, Math.min(8, (W - P.l - P.r) / Math.max(1, Math.max(...series.filter((s) => s.kind === "bar").map((s) => s.points.length), 1)) - 1));

  const near = useMemo(() => {
    if (hover === null) return null;
    const x = xmin + ((hover - P.l) / (W - P.l - P.r)) * (xmax - xmin);
    const rows = series.map((s) => {
      let best: [number, number] | null = null;
      for (const p of s.points) if (!best || Math.abs(p[0] - x) < Math.abs(best[0] - x)) best = p;
      return { s, p: best };
    });
    return { x, rows };
  }, [hover, series, xmin, xmax, P.l]);

  return (
    <div className="space-y-1">
      <svg
        ref={ref}
        viewBox={`0 0 ${W} ${H}`}
        className="w-full touch-none select-none"
        role="img"
        aria-label={label}
        onPointerMove={(e) => {
          const r = ref.current!.getBoundingClientRect();
          setHover(((e.clientX - r.left) / r.width) * W);
        }}
        onPointerLeave={() => setHover(null)}
      >
        {yt.map((v) => (
          <g key={v}>
            <line x1={P.l} x2={W - P.r} y1={sy(v)} y2={sy(v)} className="stroke-border" strokeWidth={1} />
            <text x={P.l - 6} y={sy(v) + 4} textAnchor="end" className="fill-text-tertiary text-[11px]">
              {yFmt(v)}
            </text>
          </g>
        ))}
        {xt.map((v) => (
          <text key={v} x={sx(v)} y={H - 6} textAnchor="middle" className="fill-text-tertiary text-[11px]">
            {xFmt(v)}
          </text>
        ))}
        {yLabel && (
          <text x={4} y={P.t + 4} className="fill-text-tertiary text-[10px]">
            {yLabel}
          </text>
        )}
        {series.map((s) => {
          if (s.kind === "line" || s.kind === "area") {
            const d = s.points.map((p, i) => `${i ? "L" : "M"}${sx(p[0]).toFixed(1)},${sy(p[1]).toFixed(1)}`).join("");
            return (
              <g key={s.name}>
                {s.kind === "area" && s.points.length > 1 && <path d={`${d}L${sx(s.points[s.points.length - 1][0])},${sy(0)}L${sx(s.points[0][0])},${sy(0)}Z`} className={FILL[s.tone]} opacity={0.15} />}
                <path d={d} fill="none" className={STROKE[s.tone]} strokeWidth={1.75} strokeLinejoin="round" />
              </g>
            );
          }
          if (s.kind === "bar")
            return (
              <g key={s.name}>
                {s.points.map((p, i) => (
                  <rect key={i} x={sx(p[0]) - bw / 2} y={sy(p[1])} width={bw} height={Math.max(0.5, sy(0) - sy(p[1]))} className={FILL[s.tone]} />
                ))}
              </g>
            );
          return (
            <g key={s.name}>
              {s.points.map((p, i) => (
                <circle key={i} cx={sx(p[0])} cy={sy(p[1])} r={3} className={FILL[s.tone]} />
              ))}
            </g>
          );
        })}
        {near && hover !== null && hover >= P.l && (
          <line x1={hover} x2={hover} y1={P.t} y2={H - P.b} className="stroke-text-tertiary" strokeDasharray="3 3" />
        )}
      </svg>
      <div className="flex min-h-5 flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-text-secondary">
        {near ? (
          <>
            <span dir="ltr" className="font-mono text-text-primary">
              {xFmt(near.x)}
            </span>
            {near.rows.map(({ s, p }) => (
              <span key={s.name} className="flex items-center gap-1.5">
                <span className={`inline-block size-2.5 rounded-sm ${SWATCH[s.tone]}`} />
                {s.name}: <span dir="ltr" className="font-mono text-text-primary">{p ? yFmt(p[1]) : "-"}</span>
              </span>
            ))}
          </>
        ) : (
          series.map((s) => (
            <span key={s.name} className="flex items-center gap-1.5">
              <span className={`inline-block size-2.5 rounded-sm ${SWATCH[s.tone]}`} />
              {s.name}
            </span>
          ))
        )}
      </div>
    </div>
  );
}
