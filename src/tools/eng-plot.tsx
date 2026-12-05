"use client";
// Shared plotting kit for the engineering packs: a responsive SVG chart (linear or log axes, grid, series,
// areas, markers, reference lines, custom overlays) plus a frame for hand-drawn diagrams (beams, trusses,
// circuits), both with SVG and PNG export for lab reports. Colours come from theme tokens so dark mode works.
// Read-only for builders: copy into your pack's helper folder if you need a change.
import { type ReactNode, useId, useMemo, useRef } from "react";
import { Download } from "@/components/icons";
import { Button } from "@/components/ui/Button";

/** Series colours: brand first, then hues readable on light and dark backgrounds. */
export const SERIES_COLORS = ["var(--color-brand-primary)", "#0ea5e9", "#22c55e", "#a855f7", "#f59e0b", "#ef4444", "#14b8a6", "#64748b"];

export type Pt = [number, number];
export type Series = {
  points: Pt[];
  label?: string;
  color?: string;
  dashed?: boolean;
  /** Fill between the curve and y = 0 (or `areaTo`). */
  area?: boolean;
  areaTo?: number;
  width?: number;
  /** Draw dots instead of a line. */
  dots?: boolean;
};
export type Marker = { x: number; y: number; label?: string; color?: string };
export type RefLine = { value: number; label?: string; color?: string; dashed?: boolean };
export type Scales = { x: (v: number) => number; y: (v: number) => number; inner: { left: number; top: number; width: number; height: number } };

/** Engineering number format: 4 significant digits, SI-style exponent for very large or small values. */
export function fmtEng(v: number, digits = 4): string {
  if (!Number.isFinite(v)) return v > 0 ? "∞" : v < 0 ? "-∞" : "-";
  if (v === 0) return "0";
  const a = Math.abs(v);
  if (a >= 1e6 || a < 1e-3) {
    const e = Math.floor(Math.log10(a) / 3) * 3;
    const m = v / 10 ** e;
    return `${+m.toPrecision(digits)}e${e}`;
  }
  return String(+v.toPrecision(digits));
}

/** "Nice" tick values for a linear axis. */
export function niceTicks(min: number, max: number, count = 6): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [];
  if (min === max) return [min];
  const span = max - min;
  const step0 = span / Math.max(1, count);
  const mag = 10 ** Math.floor(Math.log10(step0));
  const err = step0 / mag;
  const step = (err >= 7.5 ? 10 : err >= 3.5 ? 5 : err >= 1.5 ? 2 : 1) * mag;
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-9; v += step) out.push(Math.abs(v) < step * 1e-9 ? 0 : +v.toPrecision(12));
  return out;
}
function logTicks(min: number, max: number): number[] {
  const out: number[] = [];
  for (let e = Math.floor(Math.log10(min)); e <= Math.ceil(Math.log10(max)); e++) {
    const v = 10 ** e;
    if (v >= min * 0.999 && v <= max * 1.001) out.push(v);
  }
  return out;
}
function extent(vals: number[], log: boolean): [number, number] {
  const f = vals.filter((v) => Number.isFinite(v) && (!log || v > 0));
  if (!f.length) return log ? [1, 10] : [0, 1];
  let lo = Math.min(...f), hi = Math.max(...f);
  if (lo === hi) {
    if (log) return [lo / 10, hi * 10];
    const d = Math.abs(lo) || 1;
    lo -= d * 0.5;
    hi += d * 0.5;
  } else if (!log) {
    const pad = (hi - lo) * 0.06;
    lo -= pad;
    hi += pad;
  }
  return [lo, hi];
}

/** Serialize an SVG element (computed token colours inlined) and download it as .svg or .png. */
export async function exportSvg(svg: SVGSVGElement | null, name: string, as: "svg" | "png") {
  if (!svg) return;
  const clone = svg.cloneNode(true) as SVGSVGElement;
  const cs = getComputedStyle(svg);
  const vars = ["--color-brand-primary", "--color-text-primary", "--color-text-secondary", "--color-text-tertiary", "--color-border", "--color-surface-card", "--color-surface-section"];
  const style = vars.map((v) => `${v}:${cs.getPropertyValue(v).trim()}`).join(";");
  clone.setAttribute("style", `${style};font-family:system-ui,sans-serif;background:${cs.getPropertyValue("--color-surface-card").trim() || "#fff"}`);
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  const { width, height } = svg.viewBox.baseVal;
  const text = new XMLSerializer().serializeToString(clone);
  const a = document.createElement("a");
  if (as === "svg") {
    const url = URL.createObjectURL(new Blob([text], { type: "image/svg+xml" }));
    a.href = url;
    a.download = `${name}.svg`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }
  const img = new Image();
  const src = URL.createObjectURL(new Blob([text], { type: "image/svg+xml" }));
  await new Promise<void>((res, rej) => {
    img.onload = () => res();
    img.onerror = () => rej(new Error("render failed"));
    img.src = src;
  });
  const scale = 2;
  const canvas = document.createElement("canvas");
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = cs.getPropertyValue("--color-surface-card").trim() || "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  URL.revokeObjectURL(src);
  canvas.toBlob((b) => {
    if (!b) return;
    const url = URL.createObjectURL(b);
    a.href = url;
    a.download = `${name}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, "image/png");
}

/** Small SVG / PNG export buttons for a chart or diagram. */
export function ExportButtons({ target, name }: { target: React.RefObject<SVGSVGElement | null>; name: string }) {
  return (
    <div className="flex gap-2">
      <Button size="sm" variant="secondary" onClick={() => exportSvg(target.current, name, "png")}>
        <Download size={14} aria-hidden="true" />
        PNG
      </Button>
      <Button size="sm" variant="secondary" onClick={() => exportSvg(target.current, name, "svg")}>
        <Download size={14} aria-hidden="true" />
        SVG
      </Button>
    </div>
  );
}

/**
 * Responsive chart. Width fills the container (viewBox scaling); `height` is in viewBox units at width 640.
 * `overlay` receives the scales to draw anything extra (arrows, shaded regions, labels) in data coordinates.
 */
export function Plot({
  series = [],
  xLabel,
  yLabel,
  xLog = false,
  yLog = false,
  xDomain,
  yDomain,
  height = 360,
  markers = [],
  hLines = [],
  vLines = [],
  equalAspect = false,
  legend = true,
  overlay,
  exportName,
  ariaLabel,
  xTickFormat = fmtEng,
  yTickFormat = fmtEng,
}: {
  series?: Series[];
  xLabel?: string;
  yLabel?: string;
  xLog?: boolean;
  yLog?: boolean;
  xDomain?: [number, number];
  yDomain?: [number, number];
  height?: number;
  markers?: Marker[];
  hLines?: RefLine[];
  vLines?: RefLine[];
  /** Same units per pixel on both axes (Mohr's circle, Smith chart, geometry). */
  equalAspect?: boolean;
  legend?: boolean;
  overlay?: (s: Scales) => ReactNode;
  /** When set, PNG/SVG export buttons appear under the chart. */
  exportName?: string;
  ariaLabel?: string;
  xTickFormat?: (v: number) => string;
  yTickFormat?: (v: number) => string;
}) {
  const ref = useRef<SVGSVGElement>(null);
  const clip = useId().replace(/:/g, "");
  const W = 640;
  const H = height;
  const m = { left: 58, right: 16, top: 14, bottom: xLabel ? 46 : 30 };
  if (yLabel) m.left += 14;
  const inner = { left: m.left, top: m.top, width: W - m.left - m.right, height: H - m.top - m.bottom };

  const { xd, yd } = useMemo(() => {
    const xs = series.flatMap((s) => s.points.map((p) => p[0])).concat(markers.map((p) => p.x), vLines.map((l) => l.value));
    const ys = series.flatMap((s) => s.points.map((p) => p[1])).concat(markers.map((p) => p.y), hLines.map((l) => l.value), series.filter((s) => s.area).map((s) => s.areaTo ?? 0));
    let xd = xDomain ?? extent(xs, xLog);
    let yd = yDomain ?? extent(ys, yLog);
    if (equalAspect && !xLog && !yLog) {
      const ux = (xd[1] - xd[0]) / inner.width, uy = (yd[1] - yd[0]) / inner.height;
      if (ux > uy) {
        const c = (yd[0] + yd[1]) / 2, h = (ux * inner.height) / 2;
        yd = [c - h, c + h];
      } else {
        const c = (xd[0] + xd[1]) / 2, w = (uy * inner.width) / 2;
        xd = [c - w, c + w];
      }
    }
    return { xd, yd };
  }, [series, markers, hLines, vLines, xDomain, yDomain, xLog, yLog, equalAspect, inner.width, inner.height]);

  const tx = (v: number) => (xLog ? (Math.log10(v) - Math.log10(xd[0])) / (Math.log10(xd[1]) - Math.log10(xd[0])) : (v - xd[0]) / (xd[1] - xd[0]));
  const ty = (v: number) => (yLog ? (Math.log10(v) - Math.log10(yd[0])) / (Math.log10(yd[1]) - Math.log10(yd[0])) : (v - yd[0]) / (yd[1] - yd[0]));
  const sx = (v: number) => inner.left + tx(v) * inner.width;
  const sy = (v: number) => inner.top + (1 - ty(v)) * inner.height;
  const xt = xLog ? logTicks(xd[0], xd[1]) : niceTicks(xd[0], xd[1], 7);
  const yt = yLog ? logTicks(yd[0], yd[1]) : niceTicks(yd[0], yd[1], 6);
  const ok = (p: Pt) => Number.isFinite(p[0]) && Number.isFinite(p[1]) && (!xLog || p[0] > 0) && (!yLog || p[1] > 0);
  const path = (pts: Pt[]) => {
    let d = "";
    let pen = false;
    for (const p of pts) {
      if (!ok(p)) {
        pen = false;
        continue;
      }
      d += `${pen ? "L" : "M"}${sx(p[0]).toFixed(2)},${sy(p[1]).toFixed(2)}`;
      pen = true;
    }
    return d;
  };
  const named = series.filter((s) => s.label);

  return (
    <div className="space-y-2" dir="ltr">
      <svg ref={ref} viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full select-none" role="img" aria-label={ariaLabel ?? [yLabel, xLabel].filter(Boolean).join(" vs ")}>
        <defs>
          <clipPath id={clip}>
            <rect x={inner.left} y={inner.top} width={inner.width} height={inner.height} />
          </clipPath>
        </defs>
        {xt.map((v) => (
          <g key={"x" + v}>
            <line x1={sx(v)} x2={sx(v)} y1={inner.top} y2={inner.top + inner.height} stroke="var(--color-border)" strokeWidth={v === 0 && !xLog ? 1.2 : 0.6} />
            <text x={sx(v)} y={inner.top + inner.height + 16} textAnchor="middle" fontSize="11" fill="var(--color-text-tertiary)">
              {xTickFormat(v)}
            </text>
          </g>
        ))}
        {yt.map((v) => (
          <g key={"y" + v}>
            <line x1={inner.left} x2={inner.left + inner.width} y1={sy(v)} y2={sy(v)} stroke="var(--color-border)" strokeWidth={v === 0 && !yLog ? 1.2 : 0.6} />
            <text x={inner.left - 6} y={sy(v) + 4} textAnchor="end" fontSize="11" fill="var(--color-text-tertiary)">
              {yTickFormat(v)}
            </text>
          </g>
        ))}
        <rect x={inner.left} y={inner.top} width={inner.width} height={inner.height} fill="none" stroke="var(--color-border)" />
        {xLabel && (
          <text x={inner.left + inner.width / 2} y={H - 8} textAnchor="middle" fontSize="12" fill="var(--color-text-secondary)">
            {xLabel}
          </text>
        )}
        {yLabel && (
          <text transform={`translate(14 ${inner.top + inner.height / 2}) rotate(-90)`} textAnchor="middle" fontSize="12" fill="var(--color-text-secondary)">
            {yLabel}
          </text>
        )}
        <g clipPath={`url(#${clip})`}>
          {series.map((s, i) => {
            const color = s.color ?? SERIES_COLORS[i % SERIES_COLORS.length];
            const d = path(s.points);
            const good = s.points.filter(ok);
            const base = sy(Math.max(yLog ? yd[0] : -Infinity, s.areaTo ?? (yLog ? yd[0] : 0)));
            return (
              <g key={i}>
                {s.area && good.length > 1 && <path d={`${d}L${sx(good[good.length - 1][0])},${base}L${sx(good[0][0])},${base}Z`} fill={color} opacity={0.16} />}
                {s.dots ? good.map((p, k) => <circle key={k} cx={sx(p[0])} cy={sy(p[1])} r={3} fill={color} />) : <path d={d} fill="none" stroke={color} strokeWidth={s.width ?? 2} strokeDasharray={s.dashed ? "6 4" : undefined} strokeLinejoin="round" />}
              </g>
            );
          })}
          {hLines.map((l, i) => (
            <g key={"h" + i}>
              <line x1={inner.left} x2={inner.left + inner.width} y1={sy(l.value)} y2={sy(l.value)} stroke={l.color ?? "var(--color-text-tertiary)"} strokeDasharray={l.dashed === false ? undefined : "4 4"} />
              {l.label && (
                <text x={inner.left + inner.width - 4} y={sy(l.value) - 4} textAnchor="end" fontSize="11" fill={l.color ?? "var(--color-text-secondary)"}>
                  {l.label}
                </text>
              )}
            </g>
          ))}
          {vLines.map((l, i) => (
            <g key={"v" + i}>
              <line x1={sx(l.value)} x2={sx(l.value)} y1={inner.top} y2={inner.top + inner.height} stroke={l.color ?? "var(--color-text-tertiary)"} strokeDasharray={l.dashed === false ? undefined : "4 4"} />
              {l.label && (
                <text x={sx(l.value) + 4} y={inner.top + 12} fontSize="11" fill={l.color ?? "var(--color-text-secondary)"}>
                  {l.label}
                </text>
              )}
            </g>
          ))}
          {overlay?.({ x: sx, y: sy, inner })}
          {markers.map((p, i) => (
            <g key={"m" + i}>
              <circle cx={sx(p.x)} cy={sy(p.y)} r={4} fill={p.color ?? "var(--color-brand-primary)"} stroke="var(--color-surface-card)" strokeWidth={1.5} />
              {p.label && (
                <text x={sx(p.x) + 7} y={sy(p.y) - 7} fontSize="11" fill="var(--color-text-primary)">
                  {p.label}
                </text>
              )}
            </g>
          ))}
        </g>
      </svg>
      {(legend && named.length > 1) || exportName ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {legend &&
            named.length > 1 &&
            named.map((s) => {
              const i = series.indexOf(s);
              return (
                <span key={i} className="inline-flex items-center gap-1.5 text-xs text-text-secondary">
                  <span className="h-0.5 w-4 rounded" style={{ background: s.color ?? SERIES_COLORS[i % SERIES_COLORS.length] }} aria-hidden="true" />
                  {s.label}
                </span>
              );
            })}
          {exportName && (
            <div className="ms-auto">
              <ExportButtons target={ref} name={exportName} />
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}

/** Frame for custom diagrams drawn in your own viewBox units (beam, truss, circuit, gear). Adds export buttons. */
export function Diagram({ width, height, children, exportName, ariaLabel }: { width: number; height: number; children: ReactNode; exportName?: string; ariaLabel: string }) {
  const ref = useRef<SVGSVGElement>(null);
  return (
    <div className="space-y-2" dir="ltr">
      <svg ref={ref} viewBox={`0 0 ${width} ${height}`} className="block h-auto w-full select-none" role="img" aria-label={ariaLabel}>
        {children}
      </svg>
      {exportName && (
        <div className="flex justify-end">
          <ExportButtons target={ref} name={exportName} />
        </div>
      )}
    </div>
  );
}

/** Sample a function on [a, b] (n points), skipping non-finite values so poles break the line. */
export function sample(f: (x: number) => number, a: number, b: number, n = 400, log = false): Pt[] {
  const out: Pt[] = [];
  for (let i = 0; i <= n; i++) {
    const x = log ? 10 ** (Math.log10(a) + ((Math.log10(b) - Math.log10(a)) * i) / n) : a + ((b - a) * i) / n;
    out.push([x, f(x)]);
  }
  return out;
}
