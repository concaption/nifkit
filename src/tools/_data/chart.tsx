"use client";
// SVG chart renderer for csv-chart. Follows the dataviz method: thin marks, 4px rounded
// data-ends, 2px lines, >=8px markers with a surface ring, hairline solid grid, one y axis,
// categorical hues in a fixed order (validated reference palette, light and dark steps),
// legend for 2+ series, text in text tokens, hover tooltips.
import { useRef, useState, type ReactNode } from "react";

export const SERIES_CSS = `
.csvc{--c-surface:rgb(var(--fx-surface-card));--c-grid:var(--color-border);--c-axis:rgb(var(--fx-border-hover));--c-text:rgb(var(--fx-text-primary));--c-text2:rgb(var(--fx-text-secondary));--c-other:#a3a3a3;
--s1:#257de0;--s2:#f47230;--s3:#00b894;--s4:#f2a600;--s5:#ee7fac;--s6:#008a17;--s7:#6a4ce2;--s8:#ec4647}
.dark .csvc{--c-other:#6b6b6b;
--s1:#338ced;--s2:#e76624;--s3:#00a888;--s4:#d28e05;--s5:#e24d8b;--s6:#0aac23;--s7:#9887ef;--s8:#eb6263}`;

export const seriesColor = (i: number) => `var(--s${(i % 8) + 1})`;

export type Series = { name: string; values: (number | null)[] };
export type ChartData =
  | { kind: "bar" | "line"; labels: string[]; series: Series[]; xNumeric?: number[] }
  | { kind: "hist"; bins: { from: number; to: number; count: number }[]; name: string }
  | { kind: "scatter"; points: { x: number; y: number; label?: string }[]; xName: string; yName: string }
  | { kind: "pie"; slices: { label: string; value: number }[]; donut: boolean };

const W = 760;
const H = 380;
const M = { t: 20, r: 24, b: 56, l: 64 };

export function niceTicks(min: number, max: number, count = 5) {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return [0, 1];
  if (min === max) {
    const d = Math.abs(min) || 1;
    min -= d / 2;
    max += d / 2;
  }
  const span = max - min;
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= count) ?? 10 * mag;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const out: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) out.push(Number(v.toPrecision(12)));
  return out;
}

export function fmtNum(n: number) {
  const a = Math.abs(n);
  if (a >= 1e9) return `${Number((n / 1e9).toFixed(1))}B`;
  if (a >= 1e6) return `${Number((n / 1e6).toFixed(1))}M`;
  if (a >= 1e4) return `${Number((n / 1e3).toFixed(1))}K`;
  return Number(n.toPrecision(6)).toLocaleString(undefined, { maximumFractionDigits: 4 });
}

function truncate(s: string, n: number) {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

type Tip = { x: number; y: number; content: ReactNode } | null;

/** Rounded data-end bar path: 4px radius at the top (or bottom for negatives), square at the baseline. */
function barPath(x: number, y0: number, y1: number, w: number) {
  const h = Math.abs(y1 - y0);
  const r = Math.min(4, w / 2, h);
  if (y1 <= y0) {
    // grows up
    return `M${x},${y0}V${y1 + r}Q${x},${y1} ${x + r},${y1}H${x + w - r}Q${x + w},${y1} ${x + w},${y1 + r}V${y0}Z`;
  }
  return `M${x},${y0}V${y1 - r}Q${x},${y1} ${x + r},${y1}H${x + w - r}Q${x + w},${y1} ${x + w},${y1 - r}V${y0}Z`;
}

export function Chart({ data, title, svgRef, emptyText, otherLabel }: { data: ChartData; title: string; svgRef: React.RefObject<SVGSVGElement | null>; emptyText: string; otherLabel: string }) {
  const [tip, setTip] = useState<Tip>(null);
  const box = useRef<HTMLDivElement>(null);
  const show = (e: React.PointerEvent, content: ReactNode) => {
    const r = box.current?.getBoundingClientRect();
    if (!r) return;
    setTip({ x: e.clientX - r.left, y: e.clientY - r.top, content });
  };
  const hide = () => setTip(null);
  const body = renderBody(data, show, otherLabel);
  return (
    <div ref={box} className="csvc relative" dir="ltr">
      <style>{SERIES_CSS}</style>
      {body ? (
        <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} className="h-auto w-full select-none" role="img" aria-label={title} fontFamily="inherit" style={{ background: "var(--c-surface)" }} onPointerLeave={hide}>
          <title>{title}</title>
          {body}
        </svg>
      ) : (
        <div className="grid h-64 place-items-center text-sm text-text-tertiary">{emptyText}</div>
      )}
      {tip && (
        <div
          className="pointer-events-none absolute z-10 max-w-64 rounded-lg border border-border bg-surface-card px-2.5 py-1.5 text-xs text-text-primary shadow-elevated"
          style={{ insetInlineStart: 0, transform: `translate(${Math.min(tip.x + 12, (box.current?.clientWidth ?? 400) - 200)}px, ${tip.y + 12}px)`, top: 0 }}
          dir="ltr"
        >
          {tip.content}
        </div>
      )}
    </div>
  );
}

function Swatch({ color, line }: { color: string; line?: boolean }) {
  return line ? <span className="inline-block h-0.5 w-3 rounded-full align-middle" style={{ background: color }} /> : <span className="inline-block h-2.5 w-2.5 rounded-sm align-middle" style={{ background: color }} />;
}

function TipRow({ color, name, value, line }: { color?: string; name: string; value: string; line?: boolean }) {
  return (
    <div className="flex items-center gap-2">
      {color && <Swatch color={color} line={line} />}
      <span className="text-text-secondary">{name}</span>
      <span className="ms-auto ps-3 font-medium tabular-nums">{value}</span>
    </div>
  );
}

function YAxis({ ticks, y, x0, x1 }: { ticks: number[]; y: (v: number) => number; x0: number; x1: number }) {
  return (
    <g>
      {ticks.map((v) => (
        <g key={v}>
          <line x1={x0} x2={x1} y1={y(v)} y2={y(v)} stroke={v === 0 ? "var(--c-axis)" : "var(--c-grid)"} strokeWidth={1} shapeRendering="crispEdges" />
          <text x={x0 - 8} y={y(v)} dy="0.32em" textAnchor="end" fontSize={11} fill="var(--c-text2)">
            {fmtNum(v)}
          </text>
        </g>
      ))}
    </g>
  );
}

function XLabels({ labels, x, y, bandW }: { labels: string[]; x: (i: number) => number; y: number; bandW: number }) {
  const every = Math.max(1, Math.ceil(labels.length / Math.max(1, Math.floor((W - M.l - M.r) / 70))));
  const rotate = bandW < 44 && labels.some((l) => l.length > 4);
  return (
    <g>
      {labels.map((l, i) =>
        i % every ? null : (
          <text key={i} x={x(i)} y={y + 16} textAnchor={rotate ? "end" : "middle"} fontSize={11} fill="var(--c-text2)" transform={rotate ? `rotate(-35 ${x(i)} ${y + 16})` : undefined}>
            {truncate(l, rotate ? 14 : Math.max(4, Math.floor((bandW * every) / 6.5)))}
          </text>
        ),
      )}
    </g>
  );
}

function renderBody(data: ChartData, show: (e: React.PointerEvent, c: ReactNode) => void, otherLabel: string): ReactNode | null {
  const x0 = M.l;
  const x1 = W - M.r;
  const y0 = M.t;
  const y1 = H - M.b;

  if (data.kind === "bar" || data.kind === "line") {
    const { labels, series } = data;
    if (!labels.length || !series.length) return null;
    const all = series.flatMap((s) => s.values.filter((v): v is number => v !== null));
    if (!all.length) return null;
    const lo = data.kind === "bar" ? Math.min(0, ...all) : Math.min(...all);
    const hi = data.kind === "bar" ? Math.max(0, ...all) : Math.max(...all);
    const ticks = niceTicks(lo, hi);
    const tMin = ticks[0];
    const tMax = ticks[ticks.length - 1];
    const yTop = series.length > 1 ? y0 + 24 : y0;
    const y = (v: number) => y1 - ((v - tMin) / (tMax - tMin || 1)) * (y1 - yTop);
    const n = labels.length;
    const band = (x1 - x0) / n;
    const single = series.length === 1;
    const color = (si: number) => (single ? "rgb(var(--fx-brand-primary))" : seriesColor(si));
    const legend =
      series.length > 1 ? (
        <g transform={`translate(${x0}, 10)`}>
          {series.map((s, si) => {
            const off = series.slice(0, si).reduce((w, p) => w + Math.min(22, p.name.length) * 6.6 + 34, 0);
            return (
              <g key={si} transform={`translate(${off}, 0)`}>
                {data.kind === "line" ? <rect y={5} width={14} height={2} rx={1} fill={color(si)} /> : <rect width={12} height={12} rx={3} fill={color(si)} />}
                <text x={data.kind === "line" ? 20 : 18} y={6} dy="0.32em" fontSize={12} fill="var(--c-text)">
                  {truncate(s.name, 22)}
                </text>
              </g>
            );
          })}
        </g>
      ) : null;
    if (data.kind === "bar") {
      const groupW = Math.min(band * 0.8, 24 * series.length + 2 * (series.length - 1));
      const bw = (groupW - 2 * (series.length - 1)) / series.length;
      const base = y(Math.max(tMin, Math.min(0, tMax)));
      return (
        <g>
          {legend}
          <YAxis ticks={ticks} y={y} x0={x0} x1={x1} />
          {labels.map((l, i) => {
            const gx = x0 + i * band + (band - groupW) / 2;
            return (
              <g key={i}>
                {series.map((s, si) => {
                  const v = s.values[i];
                  if (v === null) return null;
                  return <path key={si} d={barPath(gx + si * (bw + 2), base, y(v), bw)} fill={color(si)} />;
                })}
                <rect
                  x={x0 + i * band}
                  y={yTop}
                  width={band}
                  height={y1 - yTop}
                  fill="transparent"
                  onPointerMove={(e) =>
                    show(
                      e,
                      <div className="space-y-0.5">
                        <div className="font-medium">{l}</div>
                        {series.map((s, si) => (
                          <TipRow key={si} color={color(si)} name={s.name} value={s.values[i] === null ? "-" : fmtNum(s.values[i]!)} />
                        ))}
                      </div>,
                    )
                  }
                />
              </g>
            );
          })}
          {single && n <= 16 &&
            series[0].values.map((v, i) =>
              v === null ? null : (
                <text key={i} x={x0 + i * band + band / 2} y={v >= 0 ? y(v) - 6 : y(v) + 14} textAnchor="middle" fontSize={11} fill="var(--c-text)" pointerEvents="none">
                  {fmtNum(v)}
                </text>
              ),
            )}
          <XLabels labels={labels} x={(i) => x0 + i * band + band / 2} y={y1} bandW={band} />
        </g>
      );
    }
    // line
    const xs = data.xNumeric;
    let xPos: (i: number) => number;
    if (xs && xs.length === n && n > 1) {
      const a = Math.min(...xs);
      const b = Math.max(...xs);
      xPos = (i) => x0 + ((xs[i] - a) / (b - a || 1)) * (x1 - x0);
    } else xPos = (i) => (n === 1 ? (x0 + x1) / 2 : x0 + (i / (n - 1)) * (x1 - x0));
    const showDots = n <= 40;
    return (
      <g>
        {legend}
          <YAxis ticks={ticks} y={y} x0={x0} x1={x1} />
        {series.map((s, si) => {
          let d = "";
          let pen = false;
          s.values.forEach((v, i) => {
            if (v === null) {
              pen = false;
              return;
            }
            d += `${pen ? "L" : "M"}${xPos(i).toFixed(1)},${y(v).toFixed(1)}`;
            pen = true;
          });
          return (
            <g key={si}>
              <path d={d} fill="none" stroke={color(si)} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
              {showDots &&
                s.values.map((v, i) => (v === null ? null : <circle key={i} cx={xPos(i)} cy={y(v)} r={4} fill={color(si)} stroke="var(--c-surface)" strokeWidth={2} />))}
            </g>
          );
        })}
        {labels.map((l, i) => {
          const left = i === 0 ? x0 : (xPos(i - 1) + xPos(i)) / 2;
          const right = i === n - 1 ? x1 : (xPos(i) + xPos(i + 1)) / 2;
          return (
            <rect
              key={i}
              x={left}
              y={yTop}
              width={Math.max(1, right - left)}
              height={y1 - yTop}
              fill="transparent"
              onPointerMove={(e) =>
                show(
                  e,
                  <div className="space-y-0.5">
                    <div className="font-medium">{l}</div>
                    {series.map((s, si) => (
                      <TipRow key={si} line color={color(si)} name={s.name} value={s.values[i] === null ? "-" : fmtNum(s.values[i]!)} />
                    ))}
                  </div>,
                )
              }
            />
          );
        })}
        <XLabels labels={labels} x={xPos} y={y1} bandW={(x1 - x0) / Math.max(1, n)} />
      </g>
    );
  }

  if (data.kind === "hist") {
    const { bins } = data;
    if (!bins.length) return null;
    const maxC = Math.max(...bins.map((b) => b.count));
    const ticks = niceTicks(0, maxC);
    const tMax = ticks[ticks.length - 1];
    const y = (v: number) => y1 - (v / (tMax || 1)) * (y1 - y0);
    const band = (x1 - x0) / bins.length;
    const xt = niceTicks(bins[0].from, bins[bins.length - 1].to, 6).filter((v) => v >= bins[0].from && v <= bins[bins.length - 1].to);
    const span = bins[bins.length - 1].to - bins[0].from || 1;
    const xv = (v: number) => x0 + ((v - bins[0].from) / span) * (x1 - x0);
    return (
      <g>
        <YAxis ticks={ticks} y={y} x0={x0} x1={x1} />
        {bins.map((b, i) => (
          <g key={i}>
            {b.count > 0 && <path d={barPath(x0 + i * band + 1, y1, y(b.count), Math.max(1, band - 2))} fill="rgb(var(--fx-brand-primary))" />}
            <rect
              x={x0 + i * band}
              y={y0}
              width={band}
              height={y1 - y0}
              fill="transparent"
              onPointerMove={(e) => show(e, <TipRow name={`${fmtNum(b.from)} - ${fmtNum(b.to)}`} value={String(b.count)} />)}
            />
          </g>
        ))}
        {xt.map((v) => (
          <text key={v} x={xv(v)} y={y1 + 16} textAnchor="middle" fontSize={11} fill="var(--c-text2)">
            {fmtNum(v)}
          </text>
        ))}
      </g>
    );
  }

  if (data.kind === "scatter") {
    const { points } = data;
    if (!points.length) return null;
    const xt = niceTicks(Math.min(...points.map((p) => p.x)), Math.max(...points.map((p) => p.x)), 6);
    const yt = niceTicks(Math.min(...points.map((p) => p.y)), Math.max(...points.map((p) => p.y)));
    const x = (v: number) => x0 + ((v - xt[0]) / (xt[xt.length - 1] - xt[0] || 1)) * (x1 - x0);
    const y = (v: number) => y1 - ((v - yt[0]) / (yt[yt.length - 1] - yt[0] || 1)) * (y1 - y0);
    const r = points.length > 500 ? 3 : 4;
    return (
      <g>
        <YAxis ticks={yt} y={y} x0={x0} x1={x1} />
        {xt.map((v) => (
          <g key={v}>
            <line x1={x(v)} x2={x(v)} y1={y0} y2={y1} stroke="var(--c-grid)" strokeWidth={1} shapeRendering="crispEdges" />
            <text x={x(v)} y={y1 + 16} textAnchor="middle" fontSize={11} fill="var(--c-text2)">
              {fmtNum(v)}
            </text>
          </g>
        ))}
        {points.map((p, i) => (
          <circle
            key={i}
            cx={x(p.x)}
            cy={y(p.y)}
            r={r}
            fill="rgb(var(--fx-brand-primary))"
            fillOpacity={points.length > 200 ? 0.7 : 1}
            stroke="var(--c-surface)"
            strokeWidth={points.length > 500 ? 1 : 2}
            onPointerMove={(e) =>
              show(
                e,
                <div className="space-y-0.5">
                  {p.label && <div className="font-medium">{p.label}</div>}
                  <TipRow name={data.xName} value={fmtNum(p.x)} />
                  <TipRow name={data.yName} value={fmtNum(p.y)} />
                </div>,
              )
            }
          />
        ))}
        <text x={(x0 + x1) / 2} y={H - 10} textAnchor="middle" fontSize={12} fill="var(--c-text2)">
          {data.xName}
        </text>
        <text x={16} y={(y0 + y1) / 2} textAnchor="middle" fontSize={12} fill="var(--c-text2)" transform={`rotate(-90 16 ${(y0 + y1) / 2})`}>
          {data.yName}
        </text>
      </g>
    );
  }

  if (data.kind !== "pie") return null;
  const slices = data.slices.filter((s) => s.value > 0);
  const total = slices.reduce((s, x) => s + x.value, 0);
  if (!total) return null;
  const cx = W / 2 - 110;
  const cy = H / 2;
  const R = 150;
  const r0 = data.donut ? 88 : 0;
  let a = -Math.PI / 2;
  const arcs = slices.map((s, i) => {
    const sweep = (s.value / total) * Math.PI * 2;
    const a0 = a;
    const a1 = a + sweep;
    a = a1;
    const large = sweep > Math.PI ? 1 : 0;
    const p = (rad: number, ang: number) => `${(cx + rad * Math.cos(ang)).toFixed(2)},${(cy + rad * Math.sin(ang)).toFixed(2)}`;
    const full = sweep >= Math.PI * 2 - 1e-6;
    const d = full
      ? r0
        ? `M${p(R, 0)}A${R},${R} 0 1 1 ${p(R, Math.PI)}A${R},${R} 0 1 1 ${p(R, 0)}M${p(r0, 0)}A${r0},${r0} 0 1 0 ${p(r0, Math.PI)}A${r0},${r0} 0 1 0 ${p(r0, 0)}Z`
        : `M${p(R, 0)}A${R},${R} 0 1 1 ${p(R, Math.PI)}A${R},${R} 0 1 1 ${p(R, 0)}Z`
      : r0
        ? `M${p(R, a0)}A${R},${R} 0 ${large} 1 ${p(R, a1)}L${p(r0, a1)}A${r0},${r0} 0 ${large} 0 ${p(r0, a0)}Z`
        : `M${cx},${cy}L${p(R, a0)}A${R},${R} 0 ${large} 1 ${p(R, a1)}Z`;
    const isOther = s.label === "\u0000other";
    return { d, color: isOther ? "var(--c-other)" : seriesColor(i), s, pct: (s.value / total) * 100, mid: (a0 + a1) / 2 };
  });
  return (
    <g>
      {arcs.map((x, i) => (
        <path key={i} d={x.d} fill={x.color} stroke="var(--c-surface)" strokeWidth={2} strokeLinejoin="round" fillRule="evenodd" onPointerMove={(e) => show(e, <TipRow color={x.color} name={x.s.label === "\u0000other" ? otherLabel : x.s.label} value={`${fmtNum(x.s.value)} (${x.pct.toFixed(1)}%)`} />)} />
      ))}
      {data.donut && (
        <text x={cx} y={cy} textAnchor="middle" dy="0.35em" fontSize={22} fontWeight={600} fill="var(--c-text)">
          {fmtNum(total)}
        </text>
      )}
      {arcs.map((x, i) => (
        <g key={i} transform={`translate(${W / 2 + 70}, ${cy - (arcs.length * 24) / 2 + i * 24 + 12})`}>
          <rect width={12} height={12} y={-6} rx={3} fill={x.color} />
          <text x={20} dy="0.32em" fontSize={12} fill="var(--c-text)">
            {truncate(x.s.label === "\u0000other" ? otherLabel : x.s.label, 22)}
          </text>
          <text x={250} dy="0.32em" textAnchor="end" fontSize={12} fill="var(--c-text2)">
            {x.pct.toFixed(1)}%
          </text>
        </g>
      ))}
    </g>
  );
}

/** Serialize the chart SVG with resolved colors so it renders outside the page. */
export function exportSvg(svg: SVGSVGElement): string {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  const src = svg.querySelectorAll("*");
  const dst = clone.querySelectorAll("*");
  src.forEach((el, i) => {
    const cs = getComputedStyle(el);
    const d = dst[i] as SVGElement;
    for (const prop of ["fill", "stroke"] as const) {
      const v = el.getAttribute(prop);
      if (v && v.includes("var(")) d.setAttribute(prop, cs[prop]);
    }
    if (el.tagName === "text") d.setAttribute("font-family", cs.fontFamily);
  });
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("width", String(W));
  clone.setAttribute("height", String(H));
  clone.style.background = getComputedStyle(svg).backgroundColor;
  const bg = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  bg.setAttribute("width", "100%");
  bg.setAttribute("height", "100%");
  bg.setAttribute("fill", getComputedStyle(svg).backgroundColor);
  clone.insertBefore(bg, clone.firstChild);
  return new XMLSerializer().serializeToString(clone);
}

export async function svgToPng(svgText: string, scale = 2): Promise<Blob> {
  const url = URL.createObjectURL(new Blob([svgText], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const img = new Image();
    img.decoding = "async";
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej(new Error("render failed"));
      img.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = W * scale;
    canvas.height = H * scale;
    const ctx = canvas.getContext("2d")!;
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0, W, H);
    return await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("png failed"))), "image/png"));
  } finally {
    URL.revokeObjectURL(url);
  }
}
