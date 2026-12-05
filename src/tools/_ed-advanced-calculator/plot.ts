// Graph sampling, canvas drawing and SVG export. All coordinates in data units until drawn.
import { fmtNum } from "./format";
import { findExtrema, findRoots, type F1 } from "./numeric";

export type FnKind = "fx" | "param" | "polar";
export type PlotFn = { id: string; kind: FnKind; expr: string; expr2: string; color: string; visible: boolean; tMin: number; tMax: number };
export type View = { cx: number; cy: number; ppu: number };
export type Theme = { bg: string; grid: string; minor: string; axis: string; text: string; muted: string; accent: string };
export type Seg = [number, number][];
export type Curve = { id: string; color: string; segs: Seg[] };
export type KeyPoint = { x: number; y: number; kind: "root" | "max" | "min" | "intersect" | "yint"; color: string };

export const PALETTE = ["#2563eb", "#dc2626", "#16a34a", "#9333ea", "#ea580c", "#0891b2", "#db2777", "#65a30d"];

export function bounds(v: View, w: number, h: number) {
  return { xmin: v.cx - w / 2 / v.ppu, xmax: v.cx + w / 2 / v.ppu, ymin: v.cy - h / 2 / v.ppu, ymax: v.cy + h / 2 / v.ppu };
}
export const toPx = (v: View, w: number, h: number, x: number, y: number): [number, number] => [w / 2 + (x - v.cx) * v.ppu, h / 2 - (y - v.cy) * v.ppu];
export const toData = (v: View, w: number, h: number, px: number, py: number): [number, number] => [v.cx + (px - w / 2) / v.ppu, v.cy - (py - h / 2) / v.ppu];

/** Grid step: 1, 2 or 5 times a power of ten, so lines are at least `minPx` apart. */
export function niceStep(ppu: number, minPx = 70) {
  const raw = minPx / ppu;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  for (const k of [1, 2, 5, 10]) if (k * p >= raw) return k * p;
  return 10 * p;
}

export function sampleFx(f: F1, xmin: number, xmax: number, ymin: number, ymax: number, n: number): Seg[] {
  const segs: Seg[] = [];
  let cur: Seg = [];
  const H = ymax - ymin;
  const lo = ymin - 20 * H;
  const hi = ymax + 20 * H;
  let py = NaN;
  for (let i = 0; i <= n; i++) {
    const x = xmin + ((xmax - xmin) * i) / n;
    const y = f(x);
    if (!isFinite(y)) {
      if (cur.length) segs.push(cur);
      cur = [];
      py = NaN;
      continue;
    }
    // Break at vertical asymptotes: a big jump that crosses the view.
    if (cur.length && Math.abs(y - py) > 2 * H && (Math.sign(y - (ymin + ymax) / 2) !== Math.sign(py - (ymin + ymax) / 2) || Math.abs(y - py) > 50 * H)) {
      segs.push(cur);
      cur = [];
    }
    cur.push([x, Math.max(lo, Math.min(hi, y))]);
    py = y;
  }
  if (cur.length) segs.push(cur);
  return segs;
}

export function sampleParam(fx: F1, fy: F1, t0: number, t1: number, n: number, span: number): Seg[] {
  const segs: Seg[] = [];
  let cur: Seg = [];
  let prev: [number, number] | null = null;
  for (let i = 0; i <= n; i++) {
    const t = t0 + ((t1 - t0) * i) / n;
    const x = fx(t);
    const y = fy(t);
    if (!isFinite(x) || !isFinite(y)) {
      if (cur.length) segs.push(cur);
      cur = [];
      prev = null;
      continue;
    }
    if (prev && Math.hypot(x - prev[0], y - prev[1]) > 5 * span) {
      segs.push(cur);
      cur = [];
    }
    cur.push([x, y]);
    prev = [x, y];
  }
  if (cur.length) segs.push(cur);
  return segs;
}

/** Roots, extrema, y-intercepts and pairwise intersections of the y = f(x) curves in view. */
export function keyPoints(fns: { f: F1; color: string }[], xmin: number, xmax: number): KeyPoint[] {
  const out: KeyPoint[] = [];
  for (const { f, color } of fns) {
    for (const x of findRoots(f, xmin, xmax, 800).slice(0, 25)) out.push({ x, y: 0, kind: "root", color });
    for (const e of findExtrema(f, xmin, xmax, 600).slice(0, 25)) out.push({ x: e.x, y: e.y, kind: e.max ? "max" : "min", color });
    if (xmin < 0 && xmax > 0) {
      const y = f(0);
      if (isFinite(y)) out.push({ x: 0, y, kind: "yint", color });
    }
  }
  for (let i = 0; i < fns.length; i++)
    for (let j = i + 1; j < fns.length; j++) {
      const a = fns[i].f;
      const b = fns[j].f;
      const d: F1 = (x) => a(x) - b(x);
      for (const x of findRoots(d, xmin, xmax, 800).slice(0, 25)) {
        const y = a(x);
        if (isFinite(y)) out.push({ x, y, kind: "intersect", color: fns[i].color });
      }
    }
  return out;
}

export function draw(ctx: CanvasRenderingContext2D, w: number, h: number, v: View, curves: Curve[], th: Theme, pts: KeyPoint[], trace: { x: number; y: number; color: string; label: string } | null) {
  ctx.save();
  ctx.fillStyle = th.bg;
  ctx.fillRect(0, 0, w, h);
  const { xmin, xmax, ymin, ymax } = bounds(v, w, h);
  const step = niceStep(v.ppu);
  const minor = step / 5;
  ctx.lineWidth = 1;
  // Minor grid.
  ctx.strokeStyle = th.minor;
  ctx.beginPath();
  for (let x = Math.ceil(xmin / minor) * minor; x <= xmax; x += minor) {
    const [px] = toPx(v, w, h, x, 0);
    ctx.moveTo(Math.round(px) + 0.5, 0);
    ctx.lineTo(Math.round(px) + 0.5, h);
  }
  for (let y = Math.ceil(ymin / minor) * minor; y <= ymax; y += minor) {
    const [, py] = toPx(v, w, h, 0, y);
    ctx.moveTo(0, Math.round(py) + 0.5);
    ctx.lineTo(w, Math.round(py) + 0.5);
  }
  ctx.stroke();
  // Major grid.
  ctx.strokeStyle = th.grid;
  ctx.beginPath();
  for (let x = Math.ceil(xmin / step) * step; x <= xmax; x += step) {
    const [px] = toPx(v, w, h, x, 0);
    ctx.moveTo(Math.round(px) + 0.5, 0);
    ctx.lineTo(Math.round(px) + 0.5, h);
  }
  for (let y = Math.ceil(ymin / step) * step; y <= ymax; y += step) {
    const [, py] = toPx(v, w, h, 0, y);
    ctx.moveTo(0, Math.round(py) + 0.5);
    ctx.lineTo(w, Math.round(py) + 0.5);
  }
  ctx.stroke();
  // Axes.
  const [ox, oy] = toPx(v, w, h, 0, 0);
  ctx.strokeStyle = th.axis;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  if (oy >= 0 && oy <= h) {
    ctx.moveTo(0, oy);
    ctx.lineTo(w, oy);
  }
  if (ox >= 0 && ox <= w) {
    ctx.moveTo(ox, 0);
    ctx.lineTo(ox, h);
  }
  ctx.stroke();
  // Labels, pinned to the edge when the axis is off screen.
  ctx.fillStyle = th.muted;
  ctx.font = "11px ui-sans-serif, system-ui, sans-serif";
  const ly = Math.min(h - 4, Math.max(14, oy + 14));
  ctx.textAlign = "center";
  for (let x = Math.ceil(xmin / step) * step; x <= xmax; x += step) {
    if (Math.abs(x) < step / 2) continue;
    const [px] = toPx(v, w, h, x, 0);
    ctx.fillText(fmtNum(x, 4), px, ly);
  }
  const lx = Math.min(w - 4, Math.max(4, ox - 6));
  ctx.textAlign = ox - 6 < 30 ? "left" : "right";
  for (let y = Math.ceil(ymin / step) * step; y <= ymax; y += step) {
    if (Math.abs(y) < step / 2) continue;
    const [, py] = toPx(v, w, h, 0, y);
    ctx.fillText(fmtNum(y, 4), ox - 6 < 30 ? Math.max(4, ox + 6) : lx, py + 4);
  }
  // Curves.
  ctx.lineWidth = 2.25;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  for (const c of curves) {
    ctx.strokeStyle = c.color;
    ctx.beginPath();
    for (const s of c.segs) {
      s.forEach(([x, y], i) => {
        const [px, py] = toPx(v, w, h, x, y);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
    }
    ctx.stroke();
  }
  // Key points.
  for (const p of pts) {
    const [px, py] = toPx(v, w, h, p.x, p.y);
    if (px < -5 || px > w + 5 || py < -5 || py > h + 5) continue;
    ctx.beginPath();
    ctx.arc(px, py, 4, 0, Math.PI * 2);
    ctx.fillStyle = th.bg;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = p.kind === "intersect" ? th.text : p.color;
    ctx.stroke();
  }
  // Trace.
  if (trace) {
    const [px, py] = toPx(v, w, h, trace.x, trace.y);
    ctx.strokeStyle = th.muted;
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(px, 0);
    ctx.lineTo(px, h);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(px, py, 5, 0, Math.PI * 2);
    ctx.fillStyle = trace.color;
    ctx.fill();
    ctx.font = "600 12px ui-monospace, monospace";
    const tw = ctx.measureText(trace.label).width + 12;
    let bx = px + 10;
    let by = py - 30;
    if (bx + tw > w) bx = px - 10 - tw;
    if (by < 2) by = py + 10;
    ctx.fillStyle = th.bg;
    ctx.strokeStyle = th.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.rect(bx, by, tw, 22);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = th.text;
    ctx.textAlign = "left";
    ctx.fillText(trace.label, bx + 6, by + 15);
  }
  ctx.restore();
}

export function toSvg(w: number, h: number, v: View, curves: Curve[], th: Theme, pts: KeyPoint[]): string {
  const { xmin, xmax, ymin, ymax } = bounds(v, w, h);
  const step = niceStep(v.ppu);
  const r = (n: number) => Math.round(n * 100) / 100;
  const parts: string[] = [];
  parts.push(`<rect width="${w}" height="${h}" fill="${th.bg}"/>`);
  const grid: string[] = [];
  for (let x = Math.ceil(xmin / step) * step; x <= xmax; x += step) grid.push(`M${r(toPx(v, w, h, x, 0)[0])} 0V${h}`);
  for (let y = Math.ceil(ymin / step) * step; y <= ymax; y += step) grid.push(`M0 ${r(toPx(v, w, h, 0, y)[1])}H${w}`);
  parts.push(`<path d="${grid.join("")}" stroke="${th.grid}" stroke-width="1" fill="none"/>`);
  const [ox, oy] = toPx(v, w, h, 0, 0);
  let axes = "";
  if (oy >= 0 && oy <= h) axes += `M0 ${r(oy)}H${w}`;
  if (ox >= 0 && ox <= w) axes += `M${r(ox)} 0V${h}`;
  if (axes) parts.push(`<path d="${axes}" stroke="${th.axis}" stroke-width="1.5" fill="none"/>`);
  const labels: string[] = [];
  const ly = Math.min(h - 4, Math.max(14, oy + 14));
  for (let x = Math.ceil(xmin / step) * step; x <= xmax; x += step) {
    if (Math.abs(x) < step / 2) continue;
    labels.push(`<text x="${r(toPx(v, w, h, x, 0)[0])}" y="${r(ly)}" text-anchor="middle">${fmtNum(x, 4)}</text>`);
  }
  const lx = Math.max(4, ox - 6);
  for (let y = Math.ceil(ymin / step) * step; y <= ymax; y += step) {
    if (Math.abs(y) < step / 2) continue;
    labels.push(`<text x="${r(lx)}" y="${r(toPx(v, w, h, 0, y)[1] + 4)}" text-anchor="end">${fmtNum(y, 4)}</text>`);
  }
  parts.push(`<g fill="${th.muted}" font-family="system-ui, sans-serif" font-size="11">${labels.join("")}</g>`);
  for (const c of curves) {
    const d = c.segs.map((s) => s.map(([x, y], i) => `${i ? "L" : "M"}${r(toPx(v, w, h, x, y)[0])} ${r(toPx(v, w, h, x, y)[1])}`).join("")).join("");
    if (d) parts.push(`<path d="${d}" stroke="${c.color}" stroke-width="2.25" fill="none" stroke-linejoin="round" stroke-linecap="round"/>`);
  }
  for (const p of pts) {
    const [px, py] = toPx(v, w, h, p.x, p.y);
    if (px < 0 || px > w || py < 0 || py > h) continue;
    parts.push(`<circle cx="${r(px)}" cy="${r(py)}" r="4" fill="${th.bg}" stroke="${p.kind === "intersect" ? th.text : p.color}" stroke-width="2"/>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><defs><clipPath id="c"><rect width="${w}" height="${h}"/></clipPath></defs><g clip-path="url(#c)">${parts.join("")}</g></svg>`;
}

/** Theme colours from the CSS tokens, so the canvas follows light/dark mode and the brand palette. */
export function readTheme(el: Element): Theme {
  const cs = getComputedStyle(el);
  const v = (name: string, fb: string) => {
    const raw = cs.getPropertyValue(name).trim();
    return raw ? `rgb(${raw.split(/\s+/).join(" ")})` : fb;
  };
  const alpha = (name: string, a: number, fb: string) => {
    const raw = cs.getPropertyValue(name).trim();
    return raw ? `rgb(${raw.split(/\s+/).join(" ")} / ${a})` : fb;
  };
  return {
    bg: v("--fx-surface-card", "#ffffff"),
    grid: alpha("--fx-text-tertiary", 0.22, "#e5e5e5"),
    minor: alpha("--fx-text-tertiary", 0.09, "#f3f3f3"),
    axis: alpha("--fx-text-primary", 0.75, "#444"),
    text: v("--fx-text-primary", "#111"),
    muted: v("--fx-text-tertiary", "#777"),
    accent: v("--fx-brand-primary", "#ea580c"),
  };
}
