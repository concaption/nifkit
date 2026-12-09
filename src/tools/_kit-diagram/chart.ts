// Chart renderer: spec + table + theme in, one self-contained SVG string out (the same string is the live preview,
// the download and the embed code). Pure, no DOM, so it runs under node --test.
import { esc, formatNum, isNumericColumn, niceTicks, parseNum, textWidth, truncate, type NumFormat, DEFAULT_FORMAT } from "./format";
import type { Table } from "./table";
import { filledRows } from "./table";
import { inkOn, mix, seriesColor, type DiagramTheme, type FontId, type PaletteId, type Surface } from "./theme";

export type ChartType = "bar" | "line" | "area" | "pie" | "donut" | "scatter" | "bubble" | "histogram" | "radar";
export const CHART_TYPES: ChartType[] = ["bar", "line", "area", "pie", "donut", "scatter", "bubble", "histogram", "radar"];
export type BarMode = "grouped" | "stacked" | "percent";
export type LegendPos = "top" | "bottom" | "right" | "none";
export type Annotation = { kind: "line"; value: number; label: string } | { kind: "note"; at: string; label: string };

export type ChartSpec = {
  type: ChartType;
  barMode: BarMode;
  horizontal: boolean;
  smooth: boolean;
  points: boolean;
  stackArea: boolean;
  title: string;
  subtitle: string;
  xTitle: string;
  yTitle: string;
  source: string;
  legend: LegendPos;
  values: boolean;
  grid: boolean;
  zero: boolean;
  yMin: number | null;
  yMax: number | null;
  fmt: NumFormat;
  sort: "none" | "asc" | "desc";
  bins: number;
  /** Column picks for scatter, bubble and histogram; -1 = automatic. */
  xCol: number;
  yCol: number;
  sizeCol: number;
  palette: PaletteId;
  /** Colour overrides by series (or slice) name. */
  colors: Record<string, string>;
  /** Series names left out of the chart. */
  hidden: string[];
  annotations: Annotation[];
  surface: Surface;
  font: FontId;
  radius: number;
  width: number;
  height: number;
};

export const DEFAULT_SPEC: ChartSpec = {
  type: "bar",
  barMode: "grouped",
  horizontal: false,
  smooth: false,
  points: true,
  stackArea: false,
  title: "",
  subtitle: "",
  xTitle: "",
  yTitle: "",
  source: "",
  legend: "top",
  values: false,
  grid: true,
  zero: true,
  yMin: null,
  yMax: null,
  fmt: DEFAULT_FORMAT,
  sort: "none",
  bins: 0,
  xCol: -1,
  yCol: -1,
  sizeCol: -1,
  palette: "site",
  colors: {},
  hidden: [],
  annotations: [],
  surface: "auto",
  font: "sans",
  radius: 3,
  width: 800,
  height: 500,
};

export type Series = { name: string; col: number; color: string; values: (number | null)[] };
export type ChartResult = { svg: string; series: { name: string; color: string; col: number }[]; problem: null | "empty" | "needNumbers" | "needTwo" | "needThree" };

type Box = { x: number; y: number; w: number; h: number };

/* ---------------------------------------------------------------- data extraction */

/** Which columns hold numbers (most non-empty cells parse). */
export function numericCols(t: Table): boolean[] {
  const rows = filledRows(t);
  return t.cols.map((_, i) => isNumericColumn(rows.map((r) => r[i] ?? "")));
}

function pickCol(want: number, nums: boolean[], skip: number[] = []): number {
  if (want >= 0 && want < nums.length && nums[want]) return want;
  return nums.findIndex((n, i) => n && !skip.includes(i));
}

/** Resolved column choices for the point charts (so the UI can show them). */
export function pointCols(spec: ChartSpec, t: Table) {
  const nums = numericCols(t);
  const x = pickCol(spec.xCol, nums);
  const y = pickCol(spec.yCol, nums, [x]);
  const size = pickCol(spec.sizeCol, nums, [x, y]);
  const label = nums.findIndex((n) => !n);
  return { x, y, size, label, nums };
}

/* ---------------------------------------------------------------- svg helpers */

const n2 = (v: number) => (Math.round(v * 100) / 100).toString();

function text(x: number, y: number, s: string, size: number, fill: string, opts: { anchor?: "start" | "middle" | "end"; weight?: number; baseline?: string; rotate?: number; cls?: string } = {}) {
  const tr = opts.rotate ? ` transform="rotate(${opts.rotate} ${n2(x)} ${n2(y)})"` : "";
  return `<text x="${n2(x)}" y="${n2(y)}" font-size="${size}" fill="${fill}"${opts.anchor && opts.anchor !== "start" ? ` text-anchor="${opts.anchor}"` : ""}${opts.weight ? ` font-weight="${opts.weight}"` : ""}${opts.baseline ? ` dominant-baseline="${opts.baseline}"` : ""}${tr}>${esc(s)}</text>`;
}

function roundedBar(x: number, y: number, w: number, h: number, r: number, dir: "up" | "down" | "right" | "left") {
  if (w <= 0 || h <= 0) return "";
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  if (!r) return `M${n2(x)} ${n2(y)}h${n2(w)}v${n2(h)}h${n2(-w)}Z`;
  // Round only the outer end of the bar.
  if (dir === "up") return `M${n2(x)} ${n2(y + h)}V${n2(y + r)}Q${n2(x)} ${n2(y)} ${n2(x + r)} ${n2(y)}H${n2(x + w - r)}Q${n2(x + w)} ${n2(y)} ${n2(x + w)} ${n2(y + r)}V${n2(y + h)}Z`;
  if (dir === "down") return `M${n2(x)} ${n2(y)}V${n2(y + h - r)}Q${n2(x)} ${n2(y + h)} ${n2(x + r)} ${n2(y + h)}H${n2(x + w - r)}Q${n2(x + w)} ${n2(y + h)} ${n2(x + w)} ${n2(y + h - r)}V${n2(y)}Z`;
  if (dir === "right") return `M${n2(x)} ${n2(y)}H${n2(x + w - r)}Q${n2(x + w)} ${n2(y)} ${n2(x + w)} ${n2(y + r)}V${n2(y + h - r)}Q${n2(x + w)} ${n2(y + h)} ${n2(x + w - r)} ${n2(y + h)}H${n2(x)}Z`;
  return `M${n2(x + w)} ${n2(y)}H${n2(x + r)}Q${n2(x)} ${n2(y)} ${n2(x)} ${n2(y + r)}V${n2(y + h - r)}Q${n2(x)} ${n2(y + h)} ${n2(x + r)} ${n2(y + h)}H${n2(x + w)}Z`;
}

/** Monotone cubic path through points (no overshoot), or straight segments. */
export function linePath(pts: [number, number][], smooth: boolean): string {
  if (!pts.length) return "";
  if (!smooth || pts.length < 3) return pts.map((p, i) => `${i ? "L" : "M"}${n2(p[0])} ${n2(p[1])}`).join("");
  const n = pts.length;
  const d: number[] = [],
    m: number[] = [];
  for (let i = 0; i < n - 1; i++) d.push((pts[i + 1][1] - pts[i][1]) / (pts[i + 1][0] - pts[i][0] || 1));
  m.push(d[0]);
  for (let i = 1; i < n - 1; i++) m.push(d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2);
  m.push(d[n - 2]);
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) {
      m[i] = 0;
      m[i + 1] = 0;
      continue;
    }
    const a = m[i] / d[i],
      b = m[i + 1] / d[i];
    const s = a * a + b * b;
    if (s > 9) {
      const tau = 3 / Math.sqrt(s);
      m[i] = tau * a * d[i];
      m[i + 1] = tau * b * d[i];
    }
  }
  let out = `M${n2(pts[0][0])} ${n2(pts[0][1])}`;
  for (let i = 0; i < n - 1; i++) {
    const h = (pts[i + 1][0] - pts[i][0]) / 3;
    out += `C${n2(pts[i][0] + h)} ${n2(pts[i][1] + m[i] * h)} ${n2(pts[i + 1][0] - h)} ${n2(pts[i + 1][1] - m[i + 1] * h)} ${n2(pts[i + 1][0])} ${n2(pts[i + 1][1])}`;
  }
  return out;
}

/** Sturges' rule, bounded. */
export function autoBins(n: number) {
  return Math.max(3, Math.min(40, Math.ceil(Math.log2(Math.max(1, n)) + 1)));
}

/** Histogram bins over values: [start, end, count]. */
export function histogram(values: number[], bins: number): [number, number, number][] {
  if (!values.length) return [];
  let lo = Math.min(...values),
    hi = Math.max(...values);
  const k = bins > 0 ? bins : autoBins(values.length);
  if (lo === hi) {
    lo -= 0.5;
    hi += 0.5;
  }
  // Round the bin width so edges are readable.
  const nt = niceTicks(lo, hi, k);
  const width = (nt.max - nt.min) / k > 0 ? nt.step * Math.max(1, Math.round((hi - lo) / k / nt.step)) : (hi - lo) / k;
  const start = Math.floor(lo / width) * width;
  const count = Math.max(1, Math.ceil((hi - start) / width + 1e-9));
  const out: [number, number, number][] = Array.from({ length: count }, (_, i) => [Number((start + i * width).toPrecision(12)), Number((start + (i + 1) * width).toPrecision(12)), 0]);
  for (const v of values) {
    let i = Math.floor((v - start) / width);
    if (i >= count) i = count - 1;
    if (i < 0) i = 0;
    out[i][2]++;
  }
  return out;
}

/* ---------------------------------------------------------------- legend */

function legendItems(items: { name: string; color: string }[], th: DiagramTheme, maxW: number, size: number) {
  const rows: { name: string; color: string; x: number }[][] = [[]];
  let x = 0;
  for (const it of items) {
    const label = truncate(it.name, size, 180);
    const w = 18 + textWidth(label, size) + 18;
    if (x + w > maxW && rows[rows.length - 1].length) {
      rows.push([]);
      x = 0;
    }
    rows[rows.length - 1].push({ name: label, color: it.color, x });
    x += w;
  }
  const widths = rows.map((r) => (r.length ? r[r.length - 1].x + 18 + textWidth(r[r.length - 1].name, size) : 0));
  return { rows, widths, height: rows.length * (size + 10) };
}

function drawLegend(out: string[], items: { name: string; color: string }[], th: DiagramTheme, x: number, y: number, maxW: number, size: number, align: "center" | "start", shape: "square" | "line" | "dot" = "square") {
  const L = legendItems(items, th, maxW, size);
  L.rows.forEach((row, ri) => {
    const off = align === "center" ? (maxW - L.widths[ri]) / 2 : 0;
    const cy = y + ri * (size + 10) + size / 2 + 2;
    for (const it of row) {
      const sx = x + off + it.x;
      if (shape === "line") out.push(`<path d="M${n2(sx)} ${n2(cy)}h12" stroke="${it.color}" stroke-width="3" stroke-linecap="round"/>`);
      else if (shape === "dot") out.push(`<circle cx="${n2(sx + 6)}" cy="${n2(cy)}" r="5" fill="${it.color}"/>`);
      else out.push(`<rect x="${n2(sx)}" y="${n2(cy - 6)}" width="12" height="12" rx="3" fill="${it.color}"/>`);
      out.push(text(sx + 18, cy, it.name, size, th.sub, { baseline: "central" }));
    }
  });
  return L.height;
}

/** Vertical legend at the end side; returns its width. */
function legendColumnWidth(items: { name: string }[], size: number) {
  return Math.min(220, Math.max(0, ...items.map((i) => textWidth(truncate(i.name, size, 180), size))) + 30);
}

function drawLegendColumn(out: string[], items: { name: string; color: string }[], th: DiagramTheme, x: number, y: number, h: number, size: number, shape: "square" | "line" | "dot" = "square") {
  const step = size + 10;
  const max = Math.max(1, Math.floor(h / step));
  const shown = items.slice(0, max);
  const top = y + Math.max(0, (h - shown.length * step) / 2);
  shown.forEach((it, i) => {
    const cy = top + i * step + step / 2;
    if (shape === "line") out.push(`<path d="M${n2(x)} ${n2(cy)}h12" stroke="${it.color}" stroke-width="3" stroke-linecap="round"/>`);
    else if (shape === "dot") out.push(`<circle cx="${n2(x + 6)}" cy="${n2(cy)}" r="5" fill="${it.color}"/>`);
    else out.push(`<rect x="${n2(x)}" y="${n2(cy - 6)}" width="12" height="12" rx="3" fill="${it.color}"/>`);
    out.push(text(x + 18, cy, truncate(it.name, size, 180), size, th.sub, { baseline: "central" }));
  });
}

/* ---------------------------------------------------------------- main */

export function renderChart(spec: ChartSpec, table: Table, th: DiagramTheme): ChartResult {
  const W = Math.max(200, Math.round(spec.width));
  const H = Math.max(150, Math.round(spec.height));
  const fs = Math.max(10, Math.min(16, Math.round(Math.min(W, H * 1.6) / 64)));
  const out: string[] = [];
  const rows = filledRows(table);
  const nums = numericCols(table);
  const color = (name: string, i: number) => spec.colors[name] || seriesColor(th.palette, i, th.dark);
  let problem: ChartResult["problem"] = null;
  const seriesOut: ChartResult["series"] = [];

  // Frame: title block on top, source line at the bottom.
  const pad = Math.round(fs * 1.5);
  let top = pad,
    bottom = H - pad;
  const left = pad,
    right = W - pad;
  const head: string[] = [];
  if (spec.title) {
    head.push(text(left, top + fs * 1.45, truncate(spec.title, fs * 1.5, right - left, true), fs * 1.5, th.fg, { weight: 700 }));
    top += fs * 2.1;
  }
  if (spec.subtitle) {
    head.push(text(left, top + fs * 1.05, truncate(spec.subtitle, fs * 1.05, right - left), fs * 1.05, th.sub));
    top += fs * 1.7;
  }
  if (spec.title || spec.subtitle) top += fs * 0.6;
  if (spec.source) {
    head.push(text(left, bottom, truncate(spec.source, fs * 0.85, right - left), fs * 0.85, th.muted));
    bottom -= fs * 1.6;
  }

  // Series (category charts).
  const categorical = ["bar", "line", "area", "pie", "donut", "radar"].includes(spec.type);
  let labels: string[] = [];
  let series: Series[] = [];
  if (categorical) {
    let order = rows.map((_, i) => i);
    const all = table.cols.map((name, col) => ({ name: name || `#${col + 1}`, col })).filter((s) => s.col > 0 && nums[s.col]);
    if (!all.length) problem = rows.length ? "needNumbers" : "empty";
    all.forEach((s, i) => seriesOut.push({ name: s.name, col: s.col, color: color(s.name, i) }));
    const visible = seriesOut.filter((s) => !spec.hidden.includes(s.name));
    if (spec.sort !== "none" && visible.length) {
      const key = (r: string[]) => visible.reduce((a, s) => a + (parseNum(r[s.col]) ?? 0), 0);
      order = order.sort((a, b) => (spec.sort === "asc" ? key(rows[a]) - key(rows[b]) : key(rows[b]) - key(rows[a])));
    }
    labels = order.map((i) => rows[i][0] ?? "");
    series = visible.map((s) => ({ ...s, values: order.map((i) => parseNum(rows[i][s.col])) }));
  }

  const plot: Box = { x: left, y: top, w: right - left, h: bottom - top };
  const bg = th.bg ? `<rect width="${W}" height="${H}" fill="${th.bg}"/>` : "";

  const place = (items: { name: string; color: string }[], shape: "square" | "line" | "dot") => {
    if (spec.legend === "none" || items.length === 0 || (items.length === 1 && !["pie", "donut"].includes(spec.type))) return;
    if (spec.legend === "right" && plot.w > 360) {
      const lw = legendColumnWidth(items, fs * 0.9);
      drawLegendColumn(out, items, th, right - lw + 4, plot.y, plot.h, fs * 0.9, shape);
      plot.w -= lw + fs;
      return;
    }
    const L = legendItems(items, th, plot.w, fs * 0.9);
    if (spec.legend === "bottom") {
      drawLegend(out, items, th, plot.x, bottom - L.height + 4, plot.w, fs * 0.9, "center", shape);
      plot.h -= L.height + fs * 0.6;
    } else {
      drawLegend(out, items, th, plot.x, plot.y, plot.w, fs * 0.9, "start", shape);
      plot.y += L.height + fs * 0.6;
      plot.h -= L.height + fs * 0.6;
    }
  };

  if (!problem) {
    switch (spec.type) {
      case "pie":
      case "donut":
        drawPie(out, spec, th, plot, labels, series, fs, color, place, (p) => (problem = p));
        break;
      case "radar":
        place(series.map((s) => ({ name: s.name, color: s.color })), "line");
        drawRadar(out, spec, th, plot, labels, series, fs);
        break;
      case "scatter":
      case "bubble":
        drawPoints(out, spec, th, plot, table, rows, fs, color, place, seriesOut, (p) => (problem = p));
        break;
      case "histogram":
        drawHistogram(out, spec, th, plot, table, rows, fs, color, seriesOut, (p) => (problem = p));
        break;
      default:
        place(series.map((s) => ({ name: s.name, color: s.color })), spec.type === "bar" ? "square" : "line");
        drawCartesian(out, spec, th, plot, labels, series, fs);
    }
  }

  const a11y = `<title>${esc(spec.title || "Chart")}</title>${spec.subtitle ? `<desc>${esc(spec.subtitle)}</desc>` : ""}`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" font-family="${esc(th.font)}">${a11y}${bg}${head.join("")}${out.join("")}</svg>`;
  return { svg, series: seriesOut, problem };
}

/* ---------------------------------------------------------------- bar / line / area */

function yAxisWidth(ticks: number[], f: NumFormat, size: number) {
  return Math.max(...ticks.map((v) => textWidth(formatNum(v, f), size))) + size * 0.8;
}

function drawCartesian(out: string[], spec: ChartSpec, th: DiagramTheme, plot: Box, labels: string[], series: Series[], fs: number) {
  const n = labels.length;
  if (!n || !series.length) return;
  const bar = spec.type === "bar";
  const stacked = (bar && spec.barMode !== "grouped") || (spec.type === "area" && spec.stackArea);
  const percent = bar && spec.barMode === "percent";
  const horiz = bar && spec.horizontal;
  const f: NumFormat = percent ? { ...spec.fmt, style: "percent", prefix: "", suffix: "" } : spec.fmt;
  const tick = fs * 0.85;

  // Values (normalised for percent mode).
  const totals = labels.map((_, i) => series.reduce((a, s) => a + Math.abs(s.values[i] ?? 0), 0));
  const val = (s: Series, i: number) => {
    const v = s.values[i];
    if (v == null) return null;
    return percent ? (totals[i] ? v / totals[i] : 0) : v;
  };

  // Domain.
  let lo = Infinity,
    hi = -Infinity;
  for (let i = 0; i < n; i++) {
    if (stacked) {
      let pos = 0,
        neg = 0;
      for (const s of series) {
        const v = val(s, i) ?? 0;
        if (v >= 0) pos += v;
        else neg += v;
      }
      lo = Math.min(lo, neg);
      hi = Math.max(hi, pos);
    } else
      for (const s of series) {
        const v = val(s, i);
        if (v == null) continue;
        lo = Math.min(lo, v);
        hi = Math.max(hi, v);
      }
  }
  for (const a of spec.annotations) if (a.kind === "line" && Number.isFinite(a.value)) (lo = Math.min(lo, a.value)), (hi = Math.max(hi, a.value));
  if (!Number.isFinite(lo)) (lo = 0), (hi = 1);
  if (bar || spec.type === "area" || spec.zero) (lo = Math.min(0, lo)), (hi = Math.max(0, hi));
  if (percent) (lo = Math.min(0, lo)), (hi = Math.max(1, hi));
  if (spec.yMin != null) lo = spec.yMin;
  if (spec.yMax != null) hi = spec.yMax;
  const nt = niceTicks(lo, hi, Math.max(3, Math.round((horiz ? plot.w : plot.h) / (fs * 5))));
  const dLo = spec.yMin ?? nt.min,
    dHi = spec.yMax ?? nt.max;
  const ticks = nt.ticks.filter((t) => t >= dLo - 1e-9 && t <= dHi + 1e-9);

  // Axis titles.
  if (spec.yTitle) {
    if (horiz) {
      out.push(text(plot.x + plot.w / 2, plot.y + plot.h, spec.yTitle, fs * 0.9, th.sub, { anchor: "middle" }));
      plot.h -= fs * 1.6;
    } else {
      out.push(text(plot.x + fs * 0.7, plot.y + plot.h / 2, truncate(spec.yTitle, fs * 0.9, plot.h), fs * 0.9, th.sub, { anchor: "middle", rotate: -90 }));
      plot.x += fs * 1.6;
      plot.w -= fs * 1.6;
    }
  }
  if (spec.xTitle) {
    if (horiz) {
      out.push(text(plot.x + fs * 0.7, plot.y + plot.h / 2, truncate(spec.xTitle, fs * 0.9, plot.h), fs * 0.9, th.sub, { anchor: "middle", rotate: -90 }));
      plot.x += fs * 1.6;
      plot.w -= fs * 1.6;
    } else {
      out.push(text(plot.x + plot.w / 2, plot.y + plot.h, spec.xTitle, fs * 0.9, th.sub, { anchor: "middle" }));
      plot.h -= fs * 1.6;
    }
  }

  // Category labels and the value axis space.
  const maxLabel = Math.max(...labels.map((l) => textWidth(l, tick)));
  let rotate = 0;
  let catSpace: number;
  const valW = yAxisWidth(ticks, f, tick);
  if (horiz) {
    catSpace = Math.min(maxLabel + tick, plot.w * 0.35);
    plot.x += catSpace;
    plot.w -= catSpace;
    plot.h -= tick * 1.8;
  } else {
    plot.x += valW;
    plot.w -= valW;
    const band = plot.w / n;
    if (maxLabel > band * 0.92) rotate = -40;
    catSpace = rotate ? Math.min(plot.h * 0.35, maxLabel * 0.66 + tick) + tick : tick * 1.8;
    plot.h -= catSpace;
  }
  if (plot.w < 20 || plot.h < 20) return;

  const span = dHi - dLo || 1;
  const vPos = (v: number) => (horiz ? plot.x + ((v - dLo) / span) * plot.w : plot.y + plot.h - ((v - dLo) / span) * plot.h);
  const band = (horiz ? plot.h : plot.w) / n;
  const cPos = (i: number) => (horiz ? plot.y + band * (i + 0.5) : plot.x + band * (i + 0.5));
  const zero = vPos(Math.max(dLo, Math.min(dHi, 0)));

  // Grid and value ticks.
  out.push(`<g>`);
  for (const t of ticks) {
    const p = vPos(t);
    if (spec.grid) out.push(horiz ? `<path d="M${n2(p)} ${n2(plot.y)}V${n2(plot.y + plot.h)}" stroke="${th.grid}"/>` : `<path d="M${n2(plot.x)} ${n2(p)}H${n2(plot.x + plot.w)}" stroke="${th.grid}"/>`);
    const s = formatNum(t, f);
    if (horiz) out.push(text(p, plot.y + plot.h + tick * 1.3, s, tick, th.muted, { anchor: "middle" }));
    else out.push(text(plot.x - tick * 0.5, p, s, tick, th.muted, { anchor: "end", baseline: "central" }));
  }
  out.push(`</g>`);

  // Category labels (thinned when crowded).
  const step = horiz ? Math.max(1, Math.ceil((tick * 1.3) / band)) : rotate ? Math.max(1, Math.ceil((tick * 1.4) / band)) : 1;
  labels.forEach((l, i) => {
    if (i % step) return;
    if (horiz) out.push(text(plot.x - tick * 0.6, cPos(i), truncate(l, tick, catSpace - tick), tick, th.sub, { anchor: "end", baseline: "central" }));
    else if (rotate) out.push(text(cPos(i), plot.y + plot.h + tick * 1.1, truncate(l, tick, (catSpace - tick) / 0.66), tick, th.sub, { anchor: "end", rotate }));
    else out.push(text(cPos(i), plot.y + plot.h + tick * 1.35, truncate(l, tick, band * step - 4), tick, th.sub, { anchor: "middle" }));
  });

  // Marks.
  const tip = (s: Series, i: number, v: number | null) => `<title>${esc(`${s.name} - ${labels[i]}: ${v == null ? "" : formatNum(v, spec.fmt)}${percent && v != null && totals[i] ? ` (${formatNum(v / totals[i], { ...spec.fmt, style: "percent", prefix: "", suffix: "" })})` : ""}`)}</title>`;
  const vlabel: string[] = [];
  if (bar) {
    const groupW = band * (series.length > 1 && !stacked ? 0.8 : 0.66);
    const bw = stacked ? groupW : groupW / series.length;
    const posAcc = new Array(n).fill(0),
      negAcc = new Array(n).fill(0);
    series.forEach((s, si) => {
      out.push(`<g fill="${s.color}">`);
      for (let i = 0; i < n; i++) {
        const raw = s.values[i];
        const v = val(s, i);
        if (v == null) continue;
        let a: number, b: number;
        if (stacked) {
          if (v >= 0) {
            a = posAcc[i];
            b = posAcc[i] += v;
          } else {
            a = negAcc[i];
            b = negAcc[i] += v;
          }
        } else {
          a = 0;
          b = v;
        }
        const p1 = vPos(Math.max(dLo, Math.min(dHi, a))),
          p2 = vPos(Math.max(dLo, Math.min(dHi, b)));
        const c0 = cPos(i) - groupW / 2 + (stacked ? 0 : si * bw);
        const gap = stacked || series.length === 1 ? 0 : Math.min(2, bw * 0.1);
        const isTop = !stacked || si === lastNonNull(series, i, v >= 0, val);
        const r = isTop ? spec.radius : 0;
        let d: string;
        if (horiz) d = roundedBar(Math.min(p1, p2), c0 + gap / 2, Math.abs(p2 - p1), bw - gap, r, b >= a ? "right" : "left");
        else d = roundedBar(c0 + gap / 2, Math.min(p1, p2), bw - gap, Math.abs(p2 - p1), r, b >= a ? "up" : "down");
        if (d) out.push(`<path d="${d}">${tip(s, i, raw)}</path>`);
        if (spec.values) {
          const label = percent ? formatNum(v, f) : formatNum(raw!, spec.fmt);
          const lw = textWidth(label, tick * 0.95);
          const len = Math.abs(p2 - p1);
          if (stacked) {
            const thick = horiz ? bw - gap : len;
            const fits = horiz ? len > lw + 6 && bw > tick : len > tick * 1.2 && bw - gap > lw + 4;
            if (fits && thick > 0) {
              const cx = horiz ? (p1 + p2) / 2 : c0 + bw / 2;
              const cy = horiz ? c0 + bw / 2 : (p1 + p2) / 2;
              vlabel.push(text(cx, cy, label, tick * 0.95, inkOn(s.color), { anchor: "middle", baseline: "central", weight: 600 }));
            }
          } else if (horiz) vlabel.push(text(p2 + (b >= 0 ? 4 : -4), c0 + bw / 2, label, tick * 0.95, th.sub, { anchor: b >= 0 ? "start" : "end", baseline: "central" }));
          else if (bw > lw * 0.6 || series.length === 1) vlabel.push(text(c0 + bw / 2, p2 + (b >= 0 ? -5 : tick + 3), label, tick * 0.95, th.sub, { anchor: "middle" }));
        }
      }
      out.push(`</g>`);
    });
  } else {
    const acc = new Array(n).fill(0);
    const isArea = spec.type === "area";
    const drawn: string[] = [];
    series.forEach((s) => {
      const pts: [number, number][] = [];
      const base: [number, number][] = [];
      const segs: [number, number][][] = [[]];
      for (let i = 0; i < n; i++) {
        const v = s.values[i];
        if (v == null) {
          if (segs[segs.length - 1].length) segs.push([]);
          continue;
        }
        const b0 = isArea && spec.stackArea ? acc[i] : 0;
        const y = vPos(b0 + v);
        segs[segs.length - 1].push([cPos(i), y]);
        pts.push([cPos(i), y]);
        base.push([cPos(i), isArea && spec.stackArea ? vPos(b0) : zero]);
        if (isArea && spec.stackArea) acc[i] += v;
      }
      if (isArea && pts.length > 1) {
        const upper = linePath(pts, spec.smooth);
        const lower = linePath([...base].reverse(), spec.smooth).replace(/^M/, "L");
        drawn.push(`<path d="${upper}${lower}Z" fill="${s.color}" fill-opacity="${spec.stackArea ? 0.75 : 0.22}"/>`);
      }
      for (const seg of segs) if (seg.length > 1) drawn.push(`<path d="${linePath(seg, spec.smooth)}" fill="none" stroke="${s.color}" stroke-width="${isArea && spec.stackArea ? 1.5 : 2.5}" stroke-linejoin="round" stroke-linecap="round"/>`);
      let pi = 0;
      for (let i = 0; i < n; i++) {
        const v = s.values[i];
        if (v == null) continue;
        const [x, y] = pts[pi++];
        const r = spec.points || segs.every((g) => g.length < 2) ? 3.5 : 0;
        drawn.push(`<circle cx="${n2(x)}" cy="${n2(y)}" r="${r || 6}" fill="${r ? s.color : "transparent"}"${r && th.bg ? ` stroke="${th.bg}" stroke-width="1.5"` : ""}>${tip(s, i, v)}</circle>`);
        if (spec.values) vlabel.push(text(x, y - 8, formatNum(v, spec.fmt), tick * 0.95, th.sub, { anchor: "middle" }));
      }
    });
    out.push(drawn.join(""));
  }

  // Baseline axis.
  out.push(horiz ? `<path d="M${n2(zero)} ${n2(plot.y)}V${n2(plot.y + plot.h)}" stroke="${th.axis}"/>` : `<path d="M${n2(plot.x)} ${n2(zero)}H${n2(plot.x + plot.w)}" stroke="${th.axis}"/>`);
  out.push(vlabel.join(""));

  // Annotations.
  for (const a of spec.annotations) {
    if (a.kind === "line") {
      if (!Number.isFinite(a.value) || a.value < dLo || a.value > dHi) continue;
      const p = vPos(a.value);
      out.push(horiz ? `<path d="M${n2(p)} ${n2(plot.y)}V${n2(plot.y + plot.h)}" stroke="${th.fg}" stroke-dasharray="5 4" stroke-width="1.5"/>` : `<path d="M${n2(plot.x)} ${n2(p)}H${n2(plot.x + plot.w)}" stroke="${th.fg}" stroke-dasharray="5 4" stroke-width="1.5"/>`);
      const lab = a.label ? `${a.label} (${formatNum(a.value, f)})` : formatNum(a.value, f);
      if (horiz) out.push(text(p + 4, plot.y + tick, lab, tick, th.fg, { weight: 600 }));
      else out.push(text(plot.x + plot.w - 2, p - 5, lab, tick, th.fg, { anchor: "end", weight: 600 }));
    } else {
      const i = labels.findIndex((l) => l.trim().toLowerCase() === a.at.trim().toLowerCase());
      if (i < 0) continue;
      const peak = Math.max(...series.map((s) => (stacked ? series.reduce((acc, x) => acc + Math.max(0, val(x, i) ?? 0), 0) : (val(s, i) ?? -Infinity))));
      const pv = vPos(Number.isFinite(peak) ? Math.min(dHi, peak) : dHi);
      const label = truncate(a.label, tick, Math.max(80, band * 2.5));
      const lw = textWidth(label, tick) + 14;
      if (horiz) {
        const cy = cPos(i);
        const x0 = Math.min(plot.x + plot.w - lw, pv + 12);
        out.push(`<path d="M${n2(pv + 2)} ${n2(cy)}H${n2(x0)}" stroke="${th.accent}" stroke-width="1.5"/>`);
        out.push(`<rect x="${n2(x0)}" y="${n2(cy - tick)}" width="${n2(lw)}" height="${n2(tick * 2)}" rx="6" fill="${th.accent}"/>`);
        out.push(text(x0 + 7, cy, label, tick, inkOn(th.accent), { baseline: "central", weight: 600 }));
      } else {
        const cx = cPos(i);
        const y0 = Math.max(plot.y + tick, pv - tick * 3.2);
        const bx = Math.max(plot.x, Math.min(plot.x + plot.w - lw, cx - lw / 2));
        out.push(`<path d="M${n2(cx)} ${n2(y0 + tick)}V${n2(pv - 3)}" stroke="${th.accent}" stroke-width="1.5"/>`);
        out.push(`<rect x="${n2(bx)}" y="${n2(y0 - tick)}" width="${n2(lw)}" height="${n2(tick * 2)}" rx="6" fill="${th.accent}"/>`);
        out.push(text(bx + lw / 2, y0, label, tick, inkOn(th.accent), { anchor: "middle", baseline: "central", weight: 600 }));
      }
    }
  }
}

function lastNonNull(series: Series[], i: number, positive: boolean, val: (s: Series, i: number) => number | null) {
  for (let k = series.length - 1; k >= 0; k--) {
    const v = val(series[k], i);
    if (v != null && v !== 0 && v >= 0 === positive) return k;
  }
  return -1;
}

/* ---------------------------------------------------------------- pie / donut */

function drawPie(
  out: string[],
  spec: ChartSpec,
  th: DiagramTheme,
  plot: Box,
  labels: string[],
  series: Series[],
  fs: number,
  color: (n: string, i: number) => string,
  place: (items: { name: string; color: string }[], shape: "square" | "line" | "dot") => void,
  fail: (p: ChartResult["problem"]) => void,
) {
  const s = series[0];
  if (!s) return fail("needNumbers");
  const slices = labels.map((l, i) => ({ label: l || `#${i + 1}`, v: Math.max(0, s.values[i] ?? 0), i })).filter((x) => x.v > 0);
  const total = slices.reduce((a, x) => a + x.v, 0);
  if (!total) return fail("needNumbers");
  const cols = slices.map((x, k) => color(x.label, k));
  place(slices.map((x, k) => ({ name: x.label, color: cols[k] })), "square");
  const tick = fs * 0.85;
  const outside = spec.values || spec.legend === "none";
  const labelRoom = outside ? Math.min(plot.w * 0.28, Math.max(...slices.map((x) => textWidth(x.label, tick))) + tick * 2) : 0;
  const r = Math.max(10, Math.min((plot.w - labelRoom * 2) / 2, plot.h / 2 - (outside ? tick * 1.5 : 0)) - 4);
  const cx = plot.x + plot.w / 2,
    cy = plot.y + plot.h / 2;
  const inner = spec.type === "donut" ? r * 0.58 : 0;
  let a0 = -Math.PI / 2;
  const pct: NumFormat = { ...spec.fmt, style: "percent", prefix: "", suffix: "", decimals: spec.fmt.decimals };
  const ann = new Set(spec.annotations.filter((a) => a.kind === "note").map((a) => (a as { at: string }).at.trim().toLowerCase()));
  slices.forEach((x, k) => {
    const a1 = a0 + (x.v / total) * Math.PI * 2;
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const explode = ann.has(x.label.trim().toLowerCase()) ? r * 0.06 : 0;
    const mid = (a0 + a1) / 2;
    const ox = Math.cos(mid) * explode,
      oy = Math.sin(mid) * explode;
    const p = (ang: number, rad: number) => `${n2(cx + ox + Math.cos(ang) * rad)} ${n2(cy + oy + Math.sin(ang) * rad)}`;
    let d: string;
    if (slices.length === 1) {
      d = `M${n2(cx - r)} ${n2(cy)}a${n2(r)} ${n2(r)} 0 1 0 ${n2(r * 2)} 0a${n2(r)} ${n2(r)} 0 1 0 ${n2(-r * 2)} 0Z` + (inner ? `M${n2(cx - inner)} ${n2(cy)}a${n2(inner)} ${n2(inner)} 0 1 1 ${n2(inner * 2)} 0a${n2(inner)} ${n2(inner)} 0 1 1 ${n2(-inner * 2)} 0Z` : "");
    } else if (inner) d = `M${p(a0, r)}A${n2(r)} ${n2(r)} 0 ${large} 1 ${p(a1, r)}L${p(a1, inner)}A${n2(inner)} ${n2(inner)} 0 ${large} 0 ${p(a0, inner)}Z`;
    else d = `M${n2(cx + ox)} ${n2(cy + oy)}L${p(a0, r)}A${n2(r)} ${n2(r)} 0 ${large} 1 ${p(a1, r)}Z`;
    out.push(`<path d="${d}" fill="${cols[k]}" fill-rule="evenodd" stroke="${th.bg ?? th.card}" stroke-width="${th.bg ? 1.5 : 0}"><title>${esc(`${x.label}: ${formatNum(x.v, spec.fmt)} (${formatNum(x.v / total, pct)})`)}</title></path>`);
    const share = x.v / total;
    if (outside) {
      const ex = cx + ox + Math.cos(mid) * (r + tick * 0.8);
      const ey = cy + oy + Math.sin(mid) * (r + tick * 0.8);
      const anchor = Math.cos(mid) >= 0 ? "start" : "end";
      if (share > 0.025) {
        out.push(`<path d="M${p(mid, r * 0.98)}L${n2(ex)} ${n2(ey)}" stroke="${th.axis}"/>`);
        out.push(text(ex + (anchor === "start" ? 3 : -3), ey, truncate(x.label, tick, labelRoom), tick, th.sub, { anchor, baseline: "central" }));
        out.push(text(ex + (anchor === "start" ? 3 : -3), ey + tick * 1.2, spec.values ? `${formatNum(x.v, spec.fmt)} - ${formatNum(share, pct)}` : formatNum(share, pct), tick * 0.9, th.muted, { anchor, baseline: "central" }));
      }
    } else if (share > 0.05) {
      const rr = inner ? (r + inner) / 2 : r * 0.64;
      out.push(text(cx + ox + Math.cos(mid) * rr, cy + oy + Math.sin(mid) * rr, formatNum(share, pct), tick, inkOn(cols[k]), { anchor: "middle", baseline: "central", weight: 600 }));
    }
    a0 = a1;
  });
  if (inner) {
    out.push(text(cx, cy - fs * 0.15, formatNum(total, spec.fmt), fs * 1.4, th.fg, { anchor: "middle", weight: 700 }));
    out.push(text(cx, cy + fs * 1.1, truncate(s.name, tick, inner * 1.6), tick, th.muted, { anchor: "middle" }));
  }
}

/* ---------------------------------------------------------------- radar */

function drawRadar(out: string[], spec: ChartSpec, th: DiagramTheme, plot: Box, labels: string[], series: Series[], fs: number) {
  const n = labels.length;
  if (n < 3 || !series.length) return;
  const tick = fs * 0.85;
  const maxLabel = Math.min(140, Math.max(...labels.map((l) => textWidth(l, tick))));
  const r = Math.max(20, Math.min(plot.w / 2 - maxLabel - tick, plot.h / 2 - tick * 2));
  const cx = plot.x + plot.w / 2,
    cy = plot.y + plot.h / 2;
  let hi = -Infinity,
    lo = Infinity;
  for (const s of series) for (const v of s.values) if (v != null) (hi = Math.max(hi, v)), (lo = Math.min(lo, v));
  if (!Number.isFinite(hi)) return;
  lo = spec.yMin ?? Math.min(0, lo);
  hi = spec.yMax ?? hi;
  const nt = niceTicks(lo, hi, 4);
  const max = spec.yMax ?? nt.max,
    min = spec.yMin ?? nt.min;
  const ang = (i: number) => -Math.PI / 2 + (i / n) * Math.PI * 2;
  const pt = (i: number, v: number) => {
    const rr = ((v - min) / (max - min || 1)) * r;
    return [cx + Math.cos(ang(i)) * rr, cy + Math.sin(ang(i)) * rr] as [number, number];
  };
  for (const t of nt.ticks) {
    if (t < min || t > max) continue;
    const ring = labels.map((_, i) => pt(i, t));
    out.push(`<path d="${ring.map((p, i) => `${i ? "L" : "M"}${n2(p[0])} ${n2(p[1])}`).join("")}Z" fill="none" stroke="${th.grid}"/>`);
    const [tx, ty] = pt(0, t);
    if (t !== min) out.push(text(tx + 4, ty, formatNum(t, spec.fmt), tick * 0.85, th.muted, { baseline: "central" }));
  }
  labels.forEach((l, i) => {
    const [x, y] = pt(i, max);
    out.push(`<path d="M${n2(cx)} ${n2(cy)}L${n2(x)} ${n2(y)}" stroke="${th.grid}"/>`);
    const c = Math.cos(ang(i));
    const lx = cx + Math.cos(ang(i)) * (r + tick * 0.9),
      ly = cy + Math.sin(ang(i)) * (r + tick * 0.9);
    out.push(text(lx, ly, truncate(l, tick, maxLabel), tick, th.sub, { anchor: Math.abs(c) < 0.2 ? "middle" : c > 0 ? "start" : "end", baseline: "central" }));
  });
  for (const s of series) {
    const pts = labels.map((_, i) => pt(i, s.values[i] ?? min));
    out.push(`<path d="${pts.map((p, i) => `${i ? "L" : "M"}${n2(p[0])} ${n2(p[1])}`).join("")}Z" fill="${s.color}" fill-opacity="0.16" stroke="${s.color}" stroke-width="2" stroke-linejoin="round"/>`);
    pts.forEach((p, i) => {
      if (spec.points) out.push(`<circle cx="${n2(p[0])}" cy="${n2(p[1])}" r="3" fill="${s.color}"><title>${esc(`${s.name} - ${labels[i]}: ${formatNum(s.values[i] ?? 0, spec.fmt)}`)}</title></circle>`);
      if (spec.values && s.values[i] != null) out.push(text(p[0], p[1] - 7, formatNum(s.values[i]!, spec.fmt), tick * 0.85, th.sub, { anchor: "middle" }));
    });
  }
}

/* ---------------------------------------------------------------- scatter / bubble */

function numAxis(out: string[], th: DiagramTheme, plot: Box, xs: number[], ys: number[], spec: ChartSpec, fs: number, xf: NumFormat) {
  const tick = fs * 0.85;
  let ylo = Math.min(...ys),
    yhi = Math.max(...ys);
  if (spec.zero) (ylo = Math.min(0, ylo)), (yhi = Math.max(0, yhi));
  for (const a of spec.annotations) if (a.kind === "line" && Number.isFinite(a.value)) (ylo = Math.min(ylo, a.value)), (yhi = Math.max(yhi, a.value));
  const yt = niceTicks(spec.yMin ?? ylo, spec.yMax ?? yhi, Math.max(3, Math.round(plot.h / (fs * 5))));
  const ymin = spec.yMin ?? yt.min,
    ymax = spec.yMax ?? yt.max;
  if (spec.yTitle) {
    out.push(text(plot.x + fs * 0.7, plot.y + plot.h / 2, truncate(spec.yTitle, fs * 0.9, plot.h), fs * 0.9, th.sub, { anchor: "middle", rotate: -90 }));
    plot.x += fs * 1.6;
    plot.w -= fs * 1.6;
  }
  if (spec.xTitle) {
    out.push(text(plot.x + plot.w / 2, plot.y + plot.h, spec.xTitle, fs * 0.9, th.sub, { anchor: "middle" }));
    plot.h -= fs * 1.6;
  }
  const yw = yAxisWidth(yt.ticks, spec.fmt, tick);
  plot.x += yw;
  plot.w -= yw;
  plot.h -= tick * 1.8;
  const xspan = Math.max(...xs) - Math.min(...xs) || 1;
  const xpad = spec.type === "bubble" ? xspan * 0.06 : 0;
  const xt = niceTicks(Math.min(...xs) - xpad, Math.max(...xs) + xpad, Math.max(3, Math.round(plot.w / (fs * 7))));
  const X = (v: number) => plot.x + ((v - xt.min) / (xt.max - xt.min || 1)) * plot.w;
  const Y = (v: number) => plot.y + plot.h - ((v - ymin) / (ymax - ymin || 1)) * plot.h;
  for (const t of yt.ticks) {
    if (t < ymin - 1e-9 || t > ymax + 1e-9) continue;
    if (spec.grid) out.push(`<path d="M${n2(plot.x)} ${n2(Y(t))}H${n2(plot.x + plot.w)}" stroke="${th.grid}"/>`);
    out.push(text(plot.x - tick * 0.5, Y(t), formatNum(t, spec.fmt), tick, th.muted, { anchor: "end", baseline: "central" }));
  }
  for (const t of xt.ticks) {
    if (spec.grid) out.push(`<path d="M${n2(X(t))} ${n2(plot.y)}V${n2(plot.y + plot.h)}" stroke="${th.grid}"/>`);
    out.push(text(X(t), plot.y + plot.h + tick * 1.35, formatNum(t, xf), tick, th.muted, { anchor: "middle" }));
  }
  out.push(`<path d="M${n2(plot.x)} ${n2(plot.y + plot.h)}H${n2(plot.x + plot.w)}" stroke="${th.axis}"/>`);
  for (const a of spec.annotations) {
    if (a.kind !== "line" || !Number.isFinite(a.value) || a.value < ymin || a.value > ymax) continue;
    out.push(`<path d="M${n2(plot.x)} ${n2(Y(a.value))}H${n2(plot.x + plot.w)}" stroke="${th.fg}" stroke-dasharray="5 4" stroke-width="1.5"/>`);
    out.push(text(plot.x + plot.w - 2, Y(a.value) - 5, a.label ? `${a.label} (${formatNum(a.value, spec.fmt)})` : formatNum(a.value, spec.fmt), tick, th.fg, { anchor: "end", weight: 600 }));
  }
  return { X, Y };
}

function drawPoints(
  out: string[],
  spec: ChartSpec,
  th: DiagramTheme,
  plot: Box,
  table: Table,
  rows: string[][],
  fs: number,
  color: (n: string, i: number) => string,
  place: (items: { name: string; color: string }[], shape: "square" | "line" | "dot") => void,
  seriesOut: ChartResult["series"],
  fail: (p: ChartResult["problem"]) => void,
) {
  const pc = pointCols(spec, table);
  const bubble = spec.type === "bubble";
  if (pc.x < 0 || pc.y < 0) return fail("needTwo");
  if (bubble && pc.size < 0) return fail("needThree");
  const ycols = bubble ? [pc.y] : table.cols.map((_, i) => i).filter((i) => pc.nums[i] && i !== pc.x);
  ycols.forEach((c, k) => seriesOut.push({ name: table.cols[c] || `#${c + 1}`, col: c, color: color(table.cols[c] || `#${c + 1}`, k) }));
  const visible = seriesOut.filter((s) => !spec.hidden.includes(s.name));
  const pts: { x: number; y: number; s: number; label: string; color: string; name: string }[] = [];
  for (const r of rows) {
    const x = parseNum(r[pc.x]);
    if (x == null) continue;
    for (const s of visible) {
      const y = parseNum(r[s.col]);
      if (y == null) continue;
      pts.push({ x, y, s: bubble ? Math.max(0, parseNum(r[pc.size]) ?? 0) : 1, label: pc.label >= 0 ? r[pc.label] : "", color: s.color, name: s.name });
    }
  }
  if (!pts.length) return fail("needTwo");
  // Bubbles: a label column colours each bubble when there are few, else one colour.
  if (bubble && pc.label >= 0) {
    const names = [...new Set(pts.map((p) => p.label))];
    if (names.length <= 12) {
      pts.forEach((p) => (p.color = color(p.label, names.indexOf(p.label))));
      place(names.map((n, i) => ({ name: n, color: color(n, i) })), "dot");
    }
  } else place(visible.map((s) => ({ name: s.name, color: s.color })), "dot");
  const { X, Y } = numAxis(
    out,
    th,
    plot,
    pts.map((p) => p.x),
    pts.map((p) => p.y),
    spec,
    fs,
    { ...spec.fmt, prefix: "", suffix: "" },
  );
  const smax = Math.max(...pts.map((p) => p.s)) || 1;
  const rmax = Math.max(8, Math.min(plot.w, plot.h) / 10);
  const sorted = bubble ? [...pts].sort((a, b) => b.s - a.s) : pts;
  const xName = table.cols[pc.x] || "x";
  for (const p of sorted) {
    const r = bubble ? Math.max(2.5, Math.sqrt(p.s / smax) * rmax) : 4.5;
    const tip = `${p.label ? p.label + " - " : ""}${xName}: ${formatNum(p.x, { ...spec.fmt, prefix: "", suffix: "" })}, ${p.name}: ${formatNum(p.y, spec.fmt)}${bubble ? `, ${table.cols[pc.size] || "size"}: ${formatNum(p.s, { ...spec.fmt, prefix: "", suffix: "" })}` : ""}`;
    out.push(`<circle cx="${n2(X(p.x))}" cy="${n2(Y(p.y))}" r="${n2(r)}" fill="${p.color}" fill-opacity="${bubble ? 0.6 : 0.85}" stroke="${bubble ? p.color : th.bg ?? "none"}" stroke-width="${bubble ? 1.2 : 1}"><title>${esc(tip)}</title></circle>`);
    if (spec.values && p.label) out.push(text(X(p.x) + (bubble ? 0 : r + 3), Y(p.y) + (bubble ? 0 : 0), truncate(p.label, fs * 0.75, 100), fs * 0.75, bubble && r > 14 ? inkOn(mix(p.color, th.bg ?? "#ffffff", 0.4)) : th.sub, { anchor: bubble ? "middle" : "start", baseline: "central" }));
  }
}

/* ---------------------------------------------------------------- histogram */

function drawHistogram(
  out: string[],
  spec: ChartSpec,
  th: DiagramTheme,
  plot: Box,
  table: Table,
  rows: string[][],
  fs: number,
  color: (n: string, i: number) => string,
  seriesOut: ChartResult["series"],
  fail: (p: ChartResult["problem"]) => void,
) {
  const nums = numericCols(table);
  const col = spec.yCol >= 0 && nums[spec.yCol] ? spec.yCol : nums.findIndex((n) => n);
  if (col < 0) return fail("needNumbers");
  const name = table.cols[col] || `#${col + 1}`;
  const c = color(name, 0);
  seriesOut.push({ name, col, color: c });
  const values = rows.map((r) => parseNum(r[col])).filter((v): v is number => v != null);
  if (!values.length) return fail("needNumbers");
  const bins = histogram(values, spec.bins);
  const tick = fs * 0.85;
  const counts = bins.map((b) => b[2]);
  const yt = niceTicks(0, Math.max(...counts), Math.max(3, Math.round(plot.h / (fs * 5))));
  const yf: NumFormat = { style: "thousands", decimals: 0, prefix: "", suffix: "", sep: spec.fmt.sep };
  if (spec.yTitle) {
    out.push(text(plot.x + fs * 0.7, plot.y + plot.h / 2, truncate(spec.yTitle, fs * 0.9, plot.h), fs * 0.9, th.sub, { anchor: "middle", rotate: -90 }));
    plot.x += fs * 1.6;
    plot.w -= fs * 1.6;
  }
  const xt = spec.xTitle || name;
  out.push(text(plot.x + plot.w / 2, plot.y + plot.h, xt, fs * 0.9, th.sub, { anchor: "middle" }));
  plot.h -= fs * 1.6;
  const yw = yAxisWidth(yt.ticks, yf, tick);
  plot.x += yw;
  plot.w -= yw;
  plot.h -= tick * 1.8;
  const lo = bins[0][0],
    hi = bins[bins.length - 1][1];
  const X = (v: number) => plot.x + ((v - lo) / (hi - lo || 1)) * plot.w;
  const Y = (v: number) => plot.y + plot.h - (v / (yt.max || 1)) * plot.h;
  for (const t of yt.ticks) {
    if (spec.grid) out.push(`<path d="M${n2(plot.x)} ${n2(Y(t))}H${n2(plot.x + plot.w)}" stroke="${th.grid}"/>`);
    out.push(text(plot.x - tick * 0.5, Y(t), formatNum(t, yf), tick, th.muted, { anchor: "end", baseline: "central" }));
  }
  const every = Math.max(1, Math.ceil((textWidth(formatNum(hi, spec.fmt), tick) + tick) / (plot.w / bins.length)));
  bins.forEach((b, i) => {
    const x0 = X(b[0]),
      x1 = X(b[1]);
    const d = roundedBar(x0 + 0.5, Y(b[2]), Math.max(0, x1 - x0 - 1), plot.y + plot.h - Y(b[2]), Math.min(spec.radius, 2), "up");
    if (d) out.push(`<path d="${d}" fill="${c}"><title>${esc(`${formatNum(b[0], spec.fmt)} to ${formatNum(b[1], spec.fmt)}: ${b[2]}`)}</title></path>`);
    if (spec.values && b[2]) out.push(text((x0 + x1) / 2, Y(b[2]) - 5, String(b[2]), tick * 0.9, th.sub, { anchor: "middle" }));
    if (i % every === 0) out.push(text(x0, plot.y + plot.h + tick * 1.35, formatNum(b[0], spec.fmt), tick, th.muted, { anchor: "middle" }));
  });
  if (bins.length % every === 0) out.push(text(X(hi), plot.y + plot.h + tick * 1.35, formatNum(hi, spec.fmt), tick, th.muted, { anchor: "middle" }));
  out.push(`<path d="M${n2(plot.x)} ${n2(plot.y + plot.h)}H${n2(plot.x + plot.w)}" stroke="${th.axis}"/>`);
  for (const a of spec.annotations) {
    if (a.kind !== "line" || !Number.isFinite(a.value) || a.value < lo || a.value > hi) continue;
    out.push(`<path d="M${n2(X(a.value))} ${n2(plot.y)}V${n2(plot.y + plot.h)}" stroke="${th.fg}" stroke-dasharray="5 4" stroke-width="1.5"/>`);
    out.push(text(X(a.value) + 4, plot.y + tick, a.label ? `${a.label} (${formatNum(a.value, spec.fmt)})` : formatNum(a.value, spec.fmt), tick, th.fg, { weight: 600 }));
  }
}
