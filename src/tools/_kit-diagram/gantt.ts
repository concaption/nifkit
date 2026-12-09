// Gantt chart model, scheduling and SVG rendering. Tasks have a start day and a duration (calendar or working
// days), finish-to-start dependencies, progress, milestones and groups. The renderer returns two SVG parts (the
// task list and the timeline) so the page can keep the list visible while the timeline scrolls, plus a combined
// SVG for export. Pure, so it runs under node --test.
import { addWorkdays, dayNum, isoDay, weekday, workdaysBetween } from "./dates";
import { esc, parseNum, textWidth, truncate } from "./format";
import { inkOn, mix, seriesColor, type DiagramTheme } from "./theme";

export type GTask = {
  id: string;
  name: string;
  /** "YYYY-MM-DD". */
  start: string;
  /** Days (calendar or working, by doc setting). 0 for a milestone. */
  dur: number;
  progress: number;
  deps: string[];
  /** Id of the group row this task sits in, or "". */
  parent: string;
  kind: "task" | "milestone" | "group";
  color: string;
  collapsed?: boolean;
};

export type Zoom = "day" | "week" | "month";
export type GanttDoc = {
  tasks: GTask[];
  title: string;
  zoom: Zoom;
  workdays: boolean;
  autoSchedule: boolean;
  showToday: boolean;
  showDates: boolean;
  showProgress: boolean;
};

export const PX: Record<Zoom, number> = { day: 34, week: 12, month: 3.6 };
export const ROW = 34;
const BAR = 20;
const HEAD = 48;

export type Span = { s: number; e: number };

/** End day (inclusive) of a task that starts on `s` and lasts `dur` days. */
export function endDay(s: number, dur: number, workdays: boolean): number {
  if (dur <= 0) return s;
  return workdays ? addWorkdays(s, dur) : s + dur - 1;
}

/** Duration from a start and an inclusive end. */
export function durFrom(s: number, e: number, workdays: boolean): number {
  if (e < s) return 1;
  return workdays ? Math.max(1, workdaysBetween(s, e)) : e - s + 1;
}

/** First working day on or after `d`. */
function nextWork(d: number) {
  while (weekday(d) === 0 || weekday(d) === 6) d++;
  return d;
}

/** Spans of every row; groups cover their children (recursively). */
export function spans(doc: GanttDoc): Map<string, Span> {
  const out = new Map<string, Span>();
  for (const t of doc.tasks) {
    if (t.kind === "group") continue;
    const s = dayNum(t.start);
    if (s == null) continue;
    out.set(t.id, { s, e: endDay(s, t.kind === "milestone" ? 0 : t.dur, doc.workdays) });
  }
  const groups = doc.tasks.filter((t) => t.kind === "group");
  const childrenOf = (id: string) => doc.tasks.filter((t) => t.parent === id);
  const visit = (g: GTask, seen: Set<string>): Span | null => {
    if (out.has(g.id)) return out.get(g.id)!;
    if (seen.has(g.id)) return null;
    seen.add(g.id);
    let s = Infinity,
      e = -Infinity;
    for (const c of childrenOf(g.id)) {
      const sp = c.kind === "group" ? visit(c, seen) : out.get(c.id);
      if (sp) (s = Math.min(s, sp.s)), (e = Math.max(e, sp.e));
    }
    if (!Number.isFinite(s)) return null;
    const r = { s, e };
    out.set(g.id, r);
    return r;
  };
  for (const g of groups) visit(g, new Set());
  return out;
}

/**
 * Push tasks later so each starts after all its predecessors end (finish to start). Never moves a task earlier.
 * Cycles are ignored. Returns a new task list (same objects where nothing moved).
 */
export function schedule(doc: GanttDoc): GTask[] {
  const byId = new Map(doc.tasks.map((t) => [t.id, t]));
  const start = new Map<string, number>();
  for (const t of doc.tasks) {
    const s = dayNum(t.start);
    if (s != null) start.set(t.id, s);
  }
  const done = new Set<string>();
  const visiting = new Set<string>();
  const endOf = (id: string): number | null => {
    const t = byId.get(id);
    if (!t) return null;
    if (t.kind === "group") {
      let e = -Infinity;
      for (const c of doc.tasks) if (c.parent === id) e = Math.max(e, endOf(c.id) ?? -Infinity);
      return Number.isFinite(e) ? e : null;
    }
    resolve(id);
    const s = start.get(id);
    return s == null ? null : endDay(s, t.kind === "milestone" ? 0 : t.dur, doc.workdays);
  };
  const resolve = (id: string) => {
    if (done.has(id) || visiting.has(id)) return;
    visiting.add(id);
    const t = byId.get(id)!;
    let s = start.get(id);
    for (const d of t.deps) {
      if (d === id) continue;
      const pe = endOf(d);
      if (pe == null || s == null) continue;
      const pred = byId.get(d);
      // A task after a milestone may start the same day; after a task, the next day.
      let min = pred?.kind === "milestone" ? pe : pe + 1;
      if (doc.workdays && t.kind !== "milestone") min = nextWork(min);
      if (s < min) s = min;
    }
    if (s != null) start.set(id, s);
    visiting.delete(id);
    done.add(id);
  };
  for (const t of doc.tasks) if (t.kind !== "group") resolve(t.id);
  return doc.tasks.map((t) => {
    const s = start.get(t.id);
    if (s == null || t.kind === "group") return t;
    const iso = isoDay(s);
    return iso === t.start ? t : { ...t, start: iso };
  });
}

/** Dependencies that are broken (successor starts before the predecessor ends). */
export function conflicts(doc: GanttDoc, sp = spans(doc)): Set<string> {
  const bad = new Set<string>();
  for (const t of doc.tasks)
    for (const d of t.deps) {
      const a = sp.get(d),
        b = sp.get(t.id);
      const pred = doc.tasks.find((x) => x.id === d);
      if (a && b && b.s < (pred?.kind === "milestone" ? a.e : a.e + 1)) bad.add(`${d}>${t.id}`);
    }
  return bad;
}

/** Rows that are visible (children of collapsed groups hidden), with their depth. */
export function visibleRows(doc: GanttDoc): { t: GTask; depth: number; index: number }[] {
  const byId = new Map(doc.tasks.map((t) => [t.id, t]));
  const depth = (t: GTask) => {
    let d = 0,
      p = t.parent;
    const seen = new Set<string>();
    while (p && byId.has(p) && !seen.has(p) && d < 8) {
      seen.add(p);
      d++;
      p = byId.get(p)!.parent;
    }
    return d;
  };
  const hidden = (t: GTask) => {
    let p = t.parent;
    const seen = new Set<string>();
    while (p && byId.has(p) && !seen.has(p)) {
      seen.add(p);
      if (byId.get(p)!.collapsed) return true;
      p = byId.get(p)!.parent;
    }
    return false;
  };
  return doc.tasks.map((t, index) => ({ t, depth: depth(t), index })).filter((r) => !hidden(r.t));
}

const n2 = (v: number) => (Math.round(v * 100) / 100).toString();
function txt(x: number, y: number, s: string, size: number, fill: string, o: { anchor?: string; weight?: number } = {}) {
  return `<text x="${n2(x)}" y="${n2(y)}" font-size="${size}" fill="${fill}" dominant-baseline="central"${o.anchor ? ` text-anchor="${o.anchor}"` : ""}${o.weight ? ` font-weight="${o.weight}"` : ""}>${esc(s)}</text>`;
}

export type GanttLabels = { task: string; start: string; days: string; today: string; months: string[]; week: string };

export type GanttRender = {
  left: string;
  right: string;
  leftW: number;
  rightW: number;
  height: number;
  /** First day shown and px per day, so the page can turn pointer moves into days. */
  day0: number;
  px: number;
  top: number;
  combined: string;
};

/** Render the chart. `today` is a day number (pass null to hide). `selected` highlights one row. */
export function renderGantt(doc: GanttDoc, th: DiagramTheme, L: GanttLabels, today: number | null, selected?: string | null): GanttRender {
  const rows = visibleRows(doc);
  const sp = spans(doc);
  const bad = conflicts(doc, sp);
  const px = PX[doc.zoom];
  const titleH = doc.title ? 44 : 0;
  const top = titleH + HEAD;
  const H = top + Math.max(1, rows.length) * ROW + 12;

  // Day range, padded and aligned to the header unit.
  let lo = Infinity,
    hi = -Infinity;
  for (const s of sp.values()) (lo = Math.min(lo, s.s)), (hi = Math.max(hi, s.e));
  if (!Number.isFinite(lo)) lo = hi = today ?? dayNum("2026-01-01")!;
  if (doc.showToday && today != null && today >= lo - 30 && today <= hi + 30) (lo = Math.min(lo, today)), (hi = Math.max(hi, today));
  const padDays = doc.zoom === "day" ? 2 : doc.zoom === "week" ? 7 : 20;
  lo -= padDays;
  hi += padDays * 2;
  if (doc.zoom === "week") lo -= (weekday(lo) + 6) % 7; // Monday
  if (doc.zoom === "month") lo = dayNum(isoDay(lo).slice(0, 8) + "01")!;
  const minDays = doc.zoom === "day" ? 21 : doc.zoom === "week" ? 70 : 240;
  if (hi - lo < minDays) hi = lo + minDays;
  const X = (d: number) => (d - lo) * px;
  const rightW = Math.ceil((hi - lo + 1) * px);

  // Left table.
  const showDates = doc.showDates;
  const nameW = 210;
  const cols = showDates ? [nameW, 86, 52] : [nameW];
  const leftW = 30 + cols.reduce((a, b) => a + b, 0) + 8;
  const l: string[] = [];
  const r: string[] = [];
  l.push(`<rect width="${leftW}" height="${H}" fill="${th.bg ?? th.card}"/>`);
  r.push(`<rect width="${rightW}" height="${H}" fill="${th.bg ?? th.card}"/>`);
  if (doc.title) l.push(`<text x="16" y="28" font-size="20" font-weight="700" fill="${th.fg}">${esc(truncate(doc.title, 20, leftW + rightW - 32, true))}</text>`);

  // Header rows.
  const hy = titleH;
  l.push(`<path d="M0 ${hy + HEAD}H${leftW}" stroke="${th.axis}"/>`);
  l.push(txt(30, hy + HEAD - 14, L.task, 12, th.muted, { weight: 600 }));
  if (showDates) {
    l.push(txt(30 + nameW + 4, hy + HEAD - 14, L.start, 12, th.muted, { weight: 600 }));
    l.push(txt(leftW - 12, hy + HEAD - 14, L.days, 12, th.muted, { weight: 600, anchor: "end" }));
  }
  r.push(`<path d="M0 ${hy + HEAD}H${rightW}M0 ${hy + HEAD / 2}H${rightW}" stroke="${th.grid}"/>`);
  r.push(`<path d="M0 ${hy + HEAD}H${rightW}" stroke="${th.axis}"/>`);

  // Weekend shading and grid.
  const grid: string[] = [];
  const shade: string[] = [];
  // The label at the very start is skipped when the next month (or year) label is too close to it.
  const daysToNext = (d: number, unit: "m" | "y") => {
    let k = 0;
    for (; k < 400; k++) {
      const x = isoDay(d + k + 1);
      if (x.slice(8) === "01" && (unit === "m" || x.slice(5, 7) === "01")) break;
    }
    return k + 1;
  };
  const startRoom = (unit: "m" | "y") => daysToNext(lo, unit) * px > 84;
  for (let d = lo; d <= hi; d++) {
    const dt = isoDay(d);
    const wd = weekday(d);
    const x = X(d);
    if (doc.zoom !== "month" && (wd === 0 || wd === 6)) shade.push(`M${n2(x)} ${top}h${n2(px)}V${H}h${n2(-px)}Z`);
    const dom = Number(dt.slice(8, 10));
    const month = Number(dt.slice(5, 7));
    if (doc.zoom === "day") {
      grid.push(`M${n2(x)} ${top}V${H}`);
      r.push(txt(x + px / 2, hy + HEAD * 0.75, String(dom), 11, wd === 0 || wd === 6 ? th.muted : th.sub, { anchor: "middle" }));
      if (dom === 1 || (d === lo && startRoom("m"))) r.push(txt(x + 6, hy + HEAD * 0.25, `${L.months[month - 1]} ${dt.slice(0, 4)}`, 12, th.fg, { weight: 600 }));
      if (dom === 1) r.push(`<path d="M${n2(x)} ${hy}V${hy + HEAD}" stroke="${th.grid}"/>`);
    } else if (doc.zoom === "week") {
      if (wd === 1) {
        grid.push(`M${n2(x)} ${top}V${H}`);
        r.push(txt(x + 4, hy + HEAD * 0.75, String(dom), 11, th.sub));
      }
      if (dom === 1 || (d === lo && startRoom("m"))) {
        r.push(txt(x + 6, hy + HEAD * 0.25, `${L.months[month - 1]} ${dt.slice(0, 4)}`, 12, th.fg, { weight: 600 }));
        if (dom === 1) r.push(`<path d="M${n2(x)} ${hy}V${hy + HEAD / 2}" stroke="${th.grid}"/>`);
      }
    } else {
      if (dom === 1) {
        grid.push(`M${n2(x)} ${top}V${H}`);
        r.push(`<path d="M${n2(x)} ${hy + HEAD / 2}V${hy + HEAD}" stroke="${th.grid}"/>`);
        r.push(txt(x + 4, hy + HEAD * 0.75, L.months[month - 1], 11, th.sub));
        if (month === 1 || (d === lo && startRoom("y"))) r.push(txt(x + 6, hy + HEAD * 0.25, dt.slice(0, 4), 12, th.fg, { weight: 600 }));
      } else if (d === lo && startRoom("y")) r.push(txt(x + 6, hy + HEAD * 0.25, dt.slice(0, 4), 12, th.fg, { weight: 600 }));
    }
  }
  if (shade.length) r.push(`<path d="${shade.join("")}" fill="${th.fg}" fill-opacity="${th.dark ? 0.05 : 0.035}"/>`);
  if (grid.length) r.push(`<path d="${grid.join("")}" stroke="${th.grid}"/>`);

  // Rows.
  const rowY = new Map<string, number>();
  rows.forEach((row, i) => rowY.set(row.t.id, top + i * ROW));
  const colorOf = (t: GTask, i: number) => t.color || seriesColor(th.palette, i, th.dark);
  const groupIndex = new Map<string, number>();
  doc.tasks.filter((t) => !t.parent || t.kind === "group").forEach((t, i) => groupIndex.set(t.id, i));
  const topAncestor = (t: GTask) => {
    let cur = t;
    const seen = new Set<string>();
    while (cur.parent && !seen.has(cur.parent)) {
      seen.add(cur.parent);
      const p = doc.tasks.find((x) => x.id === cur.parent);
      if (!p) break;
      cur = p;
    }
    return cur;
  };
  rows.forEach((row, i) => {
    const y = top + i * ROW;
    const t = row.t;
    const sel = selected === t.id;
    if (sel) {
      l.push(`<rect x="0" y="${y}" width="${leftW}" height="${ROW}" fill="${th.accent}" fill-opacity="0.1"/>`);
      r.push(`<rect x="0" y="${y}" width="${rightW}" height="${ROW}" fill="${th.accent}" fill-opacity="0.07"/>`);
    }
    l.push(`<path d="M0 ${y + ROW}H${leftW}" stroke="${th.grid}"/>`);
    r.push(`<path d="M0 ${y + ROW}H${rightW}" stroke="${th.grid}" stroke-opacity="0.6"/>`);
    const cy = y + ROW / 2;
    l.push(`<g data-task="${esc(t.id)}" data-handle="row" style="cursor:pointer"><rect x="0" y="${y}" width="${leftW}" height="${ROW}" fill="transparent"/>`);
    l.push(txt(22, cy, String(row.index + 1), 11, th.muted, { anchor: "end" }));
    const indent = 30 + row.depth * 14;
    const isGroup = t.kind === "group";
    if (isGroup) l.push(`<path d="${t.collapsed ? `M${indent + 1} ${cy - 4}l5 4-5 4z` : `M${indent} ${cy - 3}l4.5 5 4.5-5z`}" fill="${th.sub}"/>`);
    const nx = indent + (isGroup ? 14 : t.kind === "milestone" ? 14 : 0);
    if (t.kind === "milestone") l.push(`<path d="M${indent + 5} ${cy - 5}l5 5-5 5-5-5z" fill="${colorOf(t, groupIndex.get(topAncestor(t).id) ?? i)}"/>`);
    l.push(txt(nx, cy, truncate(t.name || "-", 13, 30 + nameW - nx - 6, isGroup), 13, th.fg, isGroup ? { weight: 650 } : {}));
    const s = sp.get(t.id);
    if (showDates && s) {
      l.push(txt(30 + nameW + 4, cy, isoDay(s.s).slice(2), 12, th.sub));
      const d = isGroup ? durFrom(s.s, s.e, doc.workdays) : t.kind === "milestone" ? 0 : t.dur;
      l.push(txt(leftW - 12, cy, String(d), 12, th.sub, { anchor: "end" }));
    }
    l.push(`</g>`);
    if (!s) return;
    const color = colorOf(t, groupIndex.get(topAncestor(t).id) ?? i);
    const x0 = X(s.s),
      x1 = X(s.e + 1);
    const tip = `<title>${esc(`${t.name}: ${isoDay(s.s)}${t.kind === "milestone" ? "" : ` to ${isoDay(s.e)}`}${t.kind === "task" && doc.showProgress ? `, ${Math.round(t.progress)}%` : ""}`)}</title>`;
    if (t.kind === "milestone") {
      const mx = X(s.s) + px / 2;
      r.push(`<g data-task="${esc(t.id)}" data-handle="move" style="cursor:grab"><path d="M${n2(mx)} ${n2(cy - 9)}l9 9-9 9-9-9z" fill="${color}" stroke="${sel ? th.fg : th.bg ?? th.card}" stroke-width="1.5"/>${tip}</g>`);
      r.push(txt(mx + 14, cy, truncate(t.name, 12, 220), 12, th.sub));
      return;
    }
    if (isGroup) {
      const gy = cy - 5;
      r.push(`<g data-task="${esc(t.id)}" data-handle="row"><path d="M${n2(x0)} ${n2(gy)}H${n2(x1)}V${n2(gy + 10)}l-6 -4H${n2(x0 + 6)}l-6 4Z" fill="${th.fg}" fill-opacity="0.75"/>${tip}</g>`);
      return;
    }
    const w = Math.max(px * 0.6, x1 - x0);
    const by = cy - BAR / 2;
    const base = mix(color, th.bg ?? th.card, 0.55);
    const prog = Math.max(0, Math.min(100, t.progress)) / 100;
    r.push(`<g data-task="${esc(t.id)}" data-handle="move" style="cursor:grab">`);
    r.push(`<rect x="${n2(x0)}" y="${n2(by)}" width="${n2(w)}" height="${BAR}" rx="5" fill="${doc.showProgress ? base : color}"${sel ? ` stroke="${th.fg}" stroke-width="1.5"` : ""}/>`);
    if (doc.showProgress && prog > 0) r.push(`<rect x="${n2(x0)}" y="${n2(by)}" width="${n2(w * prog)}" height="${BAR}" rx="5" fill="${color}"/>${prog < 1 ? `<rect x="${n2(x0 + Math.max(0, w * prog - 5))}" y="${n2(by)}" width="${n2(Math.min(5, w * prog))}" height="${BAR}" fill="${color}"/>` : ""}`);
    r.push(tip);
    r.push(`</g>`);
    // Label: inside when it fits, else after the bar.
    const label = doc.showProgress && t.progress > 0 ? `${t.name} ${Math.round(t.progress)}%` : t.name;
    const lw = textWidth(label, 12, true);
    if (lw + 18 < w) r.push(txt(x0 + 7, cy, label, 12, inkOn(doc.showProgress && prog >= 0.5 ? color : doc.showProgress ? base : color), { weight: 600 }));
    else r.push(txt(x0 + w + 8, cy, truncate(label, 12, 260), 12, th.sub));
    // Handles (only meaningful on screen; invisible in exports).
    r.push(`<rect data-task="${esc(t.id)}" data-handle="end" x="${n2(x0 + w - 7)}" y="${n2(by)}" width="10" height="${BAR}" fill="transparent" style="cursor:ew-resize"/>`);
    r.push(`<circle data-task="${esc(t.id)}" data-handle="link" cx="${n2(x0 + w + 4)}" cy="${n2(cy)}" r="8" fill="transparent" style="cursor:crosshair"/>`);
  });

  // Dependency arrows.
  const arrows: string[] = [];
  for (const t of doc.tasks)
    for (const d of t.deps) {
      const a = sp.get(d),
        b = sp.get(t.id);
      const ya = rowY.get(d),
        yb = rowY.get(t.id);
      if (!a || !b || ya == null || yb == null) continue;
      const pred = doc.tasks.find((x) => x.id === d);
      const sx = pred?.kind === "milestone" ? X(a.s) + px / 2 + 9 : X(a.e + 1);
      const ex = t.kind === "milestone" ? X(b.s) + px / 2 - 9 : X(b.s);
      const sy = ya + ROW / 2,
        ey = yb + ROW / 2;
      const isBad = bad.has(`${d}>${t.id}`);
      const col = isBad ? "#dc2626" : th.muted;
      let path: string;
      if (ex - sx >= 14) path = `M${n2(sx)} ${n2(sy)}H${n2(sx + 6)}V${n2(ey)}H${n2(ex - 2)}`;
      else {
        const mid = ey > sy ? yb + 2 : yb + ROW - 2;
        path = `M${n2(sx)} ${n2(sy)}H${n2(sx + 8)}V${n2(mid)}H${n2(ex - 10)}V${n2(ey)}H${n2(ex - 2)}`;
      }
      arrows.push(`<path d="${path}" fill="none" stroke="${col}" stroke-width="1.4"${isBad ? ' stroke-dasharray="4 3"' : ""}/><path d="M${n2(ex - 1)} ${n2(ey)}l-6 -4v8z" fill="${col}"/>`);
    }
  r.push(arrows.join(""));

  // Today line.
  if (doc.showToday && today != null && today >= lo && today <= hi) {
    const tx = X(today) + px / 2;
    r.push(`<path d="M${n2(tx)} ${hy + HEAD - 6}V${H}" stroke="#e11d48" stroke-width="1.5"/>`);
    r.push(`<rect x="${n2(tx - 22)}" y="${hy + HEAD - 18}" width="44" height="14" rx="7" fill="#e11d48"/>`);
    r.push(txt(tx, hy + HEAD - 11, L.today, 10, "#ffffff", { anchor: "middle", weight: 600 }));
  }

  const wrap = (w: number, body: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${H}" viewBox="0 0 ${w} ${H}" font-family="${esc(th.font)}">${body}</svg>`;
  const left = wrap(leftW, l.join(""));
  const right = wrap(rightW, r.join(""));
  const totalW = leftW + rightW;
  const combined = `<svg xmlns="http://www.w3.org/2000/svg" width="${totalW}" height="${H}" viewBox="0 0 ${totalW} ${H}" role="img" font-family="${esc(th.font)}"><title>${esc(doc.title || "Gantt chart")}</title><g transform="translate(${leftW} 0)">${r.join("")}</g>${l.join("")}<path d="M${leftW} ${titleH}V${H}" stroke="${th.axis}"/></svg>`;
  return { left, right, leftW, rightW, height: H, day0: lo, px, top, combined };
}

/* ---------------------------------------------------------------- CSV */

export const GANTT_COLS = ["#", "name", "start", "end", "days", "progress", "depends", "group", "type", "color"];

/** Tasks to CSV rows. Dependencies and group are row numbers, like in spreadsheet planners. */
export function tasksToRows(doc: GanttDoc): string[][] {
  const sp = spans(doc);
  const num = new Map(doc.tasks.map((t, i) => [t.id, String(i + 1)]));
  return doc.tasks.map((t, i) => {
    const s = sp.get(t.id);
    return [String(i + 1), t.name, s ? isoDay(s.s) : t.start, s ? isoDay(s.e) : "", t.kind === "group" ? "" : String(t.kind === "milestone" ? 0 : t.dur), t.kind === "task" ? String(Math.round(t.progress)) : "", t.deps.map((d) => num.get(d)).filter(Boolean).join(" "), t.parent ? (num.get(t.parent) ?? "") : "", t.kind, t.color];
  });
}

/** CSV table back to tasks. Header names are matched loosely; dates and numbers are lenient. */
export function rowsToTasks(t: { cols: string[]; rows: string[][] }, workdays: boolean, newId: () => string): GTask[] {
  const lc = t.cols.map((c) => c.trim().toLowerCase());
  const col = (names: string[]) => lc.findIndex((c) => names.includes(c));
  const ci = {
    num: col(["#", "id", "no", "row"]),
    name: col(["name", "task", "title", "activity"]),
    start: col(["start", "start date", "begin", "from"]),
    end: col(["end", "end date", "finish", "due", "to"]),
    dur: col(["days", "duration", "dur", "length"]),
    progress: col(["progress", "done", "%", "complete", "% complete"]),
    deps: col(["depends", "dependencies", "predecessors", "after", "deps"]),
    group: col(["group", "parent", "phase"]),
    kind: col(["type", "kind"]),
    color: col(["color", "colour"]),
  };
  if (ci.name < 0) ci.name = 0;
  const rows = t.rows.filter((r) => r.some((c) => c.trim()));
  const ids = rows.map(() => newId());
  const keyToId = new Map<string, string>();
  rows.forEach((r, i) => {
    keyToId.set(String(i + 1), ids[i]);
    if (ci.num >= 0 && r[ci.num]?.trim()) keyToId.set(r[ci.num].trim(), ids[i]);
  });
  // Group named by text (not a number): make one group row per distinct name.
  const g = (r: string[], i: number) => (i >= 0 ? (r[i] ?? "").trim() : "");
  const out: GTask[] = [];
  const namedGroups = new Map<string, string>();
  rows.forEach((r, i) => {
    const kindRaw = g(r, ci.kind).toLowerCase();
    const startD = dayNum(g(r, ci.start)) ?? dayNum(normDate(g(r, ci.start)));
    const endD = dayNum(g(r, ci.end)) ?? dayNum(normDate(g(r, ci.end)));
    let dur = parseNum(g(r, ci.dur));
    if (dur == null && startD != null && endD != null) dur = durFrom(startD, endD, workdays);
    const kind: GTask["kind"] = kindRaw.startsWith("group") || kindRaw === "phase" ? "group" : kindRaw.startsWith("mile") || dur === 0 ? "milestone" : "task";
    const groupRaw = g(r, ci.group);
    let parent = keyToId.get(groupRaw) ?? "";
    if (!parent && groupRaw && !/^\d+$/.test(groupRaw)) {
      if (!namedGroups.has(groupRaw)) {
        const gid = newId();
        namedGroups.set(groupRaw, gid);
        out.push({ id: gid, name: groupRaw, start: "", dur: 0, progress: 0, deps: [], parent: "", kind: "group", color: "" });
      }
      parent = namedGroups.get(groupRaw)!;
    }
    const color = g(r, ci.color);
    out.push({
      id: ids[i],
      name: g(r, ci.name),
      start: startD != null ? isoDay(startD) : "",
      dur: kind === "milestone" ? 0 : Math.max(1, Math.round(dur ?? 1)),
      progress: Math.max(0, Math.min(100, parseNum(g(r, ci.progress)) ?? 0)),
      deps: g(r, ci.deps)
        .split(/[\s,;]+/)
        .map((x) => keyToId.get(x.replace(/(FS|fs)$/, "")))
        .filter((x): x is string => !!x && x !== ids[i]),
      parent: parent === ids[i] ? "" : parent,
      kind,
      color: /^#[0-9a-f]{6}$/i.test(color) ? color : "",
    });
  });
  return out;
}

/** "3/15/2026", "15.03.2026" or "2026/3/15" to ISO when unambiguous enough (year last = month/day order of US unless day > 12). */
function normDate(s: string): string {
  let m = s.match(/^(\d{4})[/.](\d{1,2})[/.](\d{1,2})$/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = s.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})$/);
  if (m) {
    let [a, b] = [Number(m[1]), Number(m[2])];
    if (s.includes(".") || a > 12) [a, b] = [b, a];
    return `${m[3]}-${String(a).padStart(2, "0")}-${String(b).padStart(2, "0")}`;
  }
  return s;
}
