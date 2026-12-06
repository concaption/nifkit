// Daily and weekly planner pages: data model, SVG page renderers (A4 at 96 dpi), print HTML and Markdown.
// The same SVG is printed, rasterised to PNG and wrapped in a PDF, so all three outputs look identical.
import { SVG_FONT, addDays, escHtml, escXml, str, wrap } from "./store";

export type Todo = { text: string; done: boolean };
export type PlanSettings = { start: number; end: number; half: boolean; h12: boolean; weekStart: 0 | 1 };
export type DailyPlan = { priorities: string[]; slots: Record<string, string>; todos: Todo[]; notes: string };
export type WeeklyPlan = { priorities: string[]; cells: Record<string, string>; todos: Todo[]; notes: string };

export const emptyDaily = (): DailyPlan => ({ priorities: ["", "", ""], slots: {}, todos: [], notes: "" });
export const emptyWeekly = (): WeeklyPlan => ({ priorities: ["", "", ""], cells: {}, todos: [], notes: "" });

export function slotKeys(s: PlanSettings): string[] {
  const out: string[] = [];
  const end = Math.max(s.start, s.end);
  for (let h = s.start; h <= end; h++) {
    out.push(`${String(h).padStart(2, "0")}:00`);
    if (s.half && h < end) out.push(`${String(h).padStart(2, "0")}:30`);
  }
  return out;
}

export function clockLabel(key: string, h12: boolean) {
  const [h, m] = key.split(":").map(Number);
  if (!h12) return key;
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`;
}

export function weekStartOf(iso: string, weekStart: 0 | 1) {
  const [y, m, d] = iso.split("-").map(Number);
  const dow = new Date(y, m - 1, d).getDay();
  return addDays(iso, -((dow - weekStart + 7) % 7));
}

export type Labels = {
  title: string;
  schedule: string;
  priorities: string;
  todos: string;
  notes: string;
  dateLine: string;
  /** Long date for a daily page / range for a weekly page. Empty for a blank template. */
  heading: string;
  /** Weekly: 7 column headers ("Mon 8"). */
  days?: string[];
};

const INK = "#111827";
const MUTED = "#6b7280";
const LINE = "#d1d5db";
const SOFT = "#f3f4f6";

const text = (x: number, y: number, s: string, size: number, opts: { weight?: number; fill?: string; anchor?: "start" | "middle" | "end" } = {}) =>
  `<text x="${x}" y="${y}" font-size="${size}"${opts.weight ? ` font-weight="${opts.weight}"` : ""} fill="${opts.fill ?? INK}"${opts.anchor && opts.anchor !== "start" ? ` text-anchor="${opts.anchor}"` : ""}>${escXml(s)}</text>`;
const line = (x1: number, y1: number, x2: number, y2: number, stroke = LINE, w = 1) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${w}"/>`;
const sectionTitle = (x: number, y: number, s: string) => text(x, y, s.toUpperCase(), 11, { weight: 700, fill: MUTED });
const wrapSvg = (x: number, y: number, s: string, width: number, size: number, maxLines: number, lh: number, fill = INK) =>
  wrap(s, width, size, maxLines)
    .map((ln, i) => text(x, y + i * lh, ln, size, { fill }))
    .join("");

function priorityBox(x: number, y: number, w: number, label: string, items: string[]) {
  let s = sectionTitle(x, y, label);
  for (let i = 0; i < 3; i++) {
    const yy = y + 30 + i * 34;
    s += `<circle cx="${x + 10}" cy="${yy - 5}" r="10" fill="none" stroke="${INK}" stroke-width="1.2"/>` + text(x + 10, yy - 1, String(i + 1), 11, { weight: 700, anchor: "middle" });
    s += line(x + 28, yy + 6, x + w, yy + 6);
    s += wrapSvg(x + 30, yy, items[i] ?? "", w - 32, 13, 1, 16);
  }
  return s;
}

function todoBox(x: number, y: number, w: number, h: number, label: string, todos: Todo[]) {
  let s = sectionTitle(x, y, label);
  const rows = Math.max(1, Math.floor((h - 18) / 26));
  for (let i = 0; i < rows; i++) {
    const yy = y + 26 + i * 26;
    const t = todos[i];
    s += `<rect x="${x}" y="${yy - 11}" width="13" height="13" rx="2.5" fill="none" stroke="${INK}" stroke-width="1.2"/>`;
    if (t?.done) s += `<path d="M${x + 3} ${yy - 4.5}l3 3l5 -6" fill="none" stroke="${INK}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`;
    s += line(x + 20, yy + 4, x + w, yy + 4);
    if (t?.text) s += wrapSvg(x + 22, yy, t.text, w - 24, 12.5, 1, 15, t.done ? MUTED : INK);
  }
  return s;
}

function notesBox(x: number, y: number, w: number, h: number, label: string, notes: string) {
  let s = sectionTitle(x, y, label);
  const rows = Math.max(1, Math.floor((h - 18) / 24));
  for (let i = 0; i < rows; i++) s += line(x, y + 26 + i * 24 + 4, x + w, y + 26 + i * 24 + 4);
  if (notes.trim()) s += wrapSvg(x + 2, y + 26, notes, w - 4, 12.5, rows, 24);
  return s;
}

/** Daily page, A4 portrait (794 x 1123). */
export function dailySvg(plan: DailyPlan, set: PlanSettings, L: Labels): { svg: string; w: number; h: number } {
  const W = 794;
  const H = 1123;
  const M = 44;
  let s = `<rect width="${W}" height="${H}" fill="#fff"/>`;
  s += text(M, M + 8, L.title.toUpperCase(), 11, { weight: 700, fill: MUTED });
  if (L.heading) s += text(M, M + 40, L.heading, 26, { weight: 700 });
  else s += text(M, M + 40, L.dateLine, 14, { fill: MUTED }) + line(M + 50, M + 42, M + 330, M + 42, INK);
  s += line(M, M + 62, W - M, M + 62, INK, 1.5);

  // Schedule column
  const top = M + 96;
  const colW = 420;
  const keys = slotKeys(set);
  s += sectionTitle(M, top - 10, L.schedule);
  const avail = H - M - top;
  const rh = Math.min(64, avail / keys.length);
  const size = rh < 22 ? 10.5 : 12.5;
  keys.forEach((k, i) => {
    const y = top + i * rh;
    const isHalf = k.endsWith(":30");
    if (!isHalf && i % 2 === 0 && !set.half) s += `<rect x="${M}" y="${y}" width="${colW}" height="${rh}" fill="${SOFT}"/>`;
    s += line(M, y, M + colW, y, isHalf ? "#e5e7eb" : LINE);
    s += text(M + 6, y + Math.min(rh - 6, 16), clockLabel(k, set.h12), isHalf ? 10 : 11.5, { weight: isHalf ? 400 : 600, fill: isHalf ? MUTED : INK });
    const v = plan.slots[k];
    if (v) s += wrapSvg(M + 68, y + Math.min(rh - 6, 16), v, colW - 76, size, Math.max(1, Math.floor((rh - 4) / (size + 3))), size + 3);
  });
  s += line(M, top + keys.length * rh, M + colW, top + keys.length * rh);
  s += line(M + 60, top, M + 60, top + keys.length * rh, LINE);

  // Right column
  const rx = M + colW + 36;
  const rw = W - M - rx;
  s += priorityBox(rx, top - 10, rw, L.priorities, plan.priorities);
  const todoTop = top + 140;
  const todoH = Math.max(260, plan.todos.length * 26 + 30);
  s += todoBox(rx, todoTop, rw, Math.min(todoH, 420), L.todos, plan.todos);
  const notesTop = todoTop + Math.min(todoH, 420) + 30;
  s += notesBox(rx, notesTop, rw, H - M - notesTop, L.notes, plan.notes);

  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family='${SVG_FONT}'>${s}</svg>`, w: W, h: H };
}

/** Weekly page, A4 landscape (1123 x 794). Hour rows x 7 day columns, priorities, to-dos, notes. */
export function weeklySvg(plan: WeeklyPlan, set: PlanSettings, L: Labels, dayKeys: string[]): { svg: string; w: number; h: number } {
  const W = 1123;
  const H = 794;
  const M = 36;
  let s = `<rect width="${W}" height="${H}" fill="#fff"/>`;
  s += text(M, M + 8, L.title.toUpperCase(), 11, { weight: 700, fill: MUTED });
  if (L.heading) s += text(M, M + 38, L.heading, 22, { weight: 700 });
  else s += text(M, M + 38, L.dateLine, 13, { fill: MUTED }) + line(M + 50, M + 40, M + 330, M + 40, INK);
  s += line(M, M + 56, W - M, M + 56, INK, 1.5);

  const rightW = 230;
  const gx = M;
  const gw = W - M * 2 - rightW - 24;
  const gTop = M + 80;
  const timeW = 48;
  const dayW = (gw - timeW) / 7;
  const keys = slotKeys({ ...set, half: false });
  const headH = 26;
  const rh = Math.min(44, (H - M - gTop - headH) / keys.length);
  (L.days ?? []).forEach((d, i) => {
    const x = gx + timeW + i * dayW;
    s += `<rect x="${x}" y="${gTop}" width="${dayW}" height="${headH}" fill="${SOFT}"/>` + text(x + dayW / 2, gTop + 17, d, 11.5, { weight: 700, anchor: "middle" });
  });
  keys.forEach((k, r) => {
    const y = gTop + headH + r * rh;
    s += line(gx, y, gx + gw, y);
    s += text(gx + 4, y + Math.min(rh - 4, 14), clockLabel(k, set.h12), 10, { weight: 600, fill: MUTED });
    dayKeys.forEach((dk, i) => {
      const v = plan.cells[`${dk} ${k}`];
      if (v) s += wrapSvg(gx + timeW + i * dayW + 4, y + Math.min(rh - 4, 13), v, dayW - 8, 9.5, Math.max(1, Math.floor((rh - 2) / 12)), 12);
    });
  });
  const gBottom = gTop + headH + keys.length * rh;
  s += line(gx, gBottom, gx + gw, gBottom);
  for (let i = 0; i <= 7; i++) s += line(gx + timeW + i * dayW, gTop, gx + timeW + i * dayW, gBottom, LINE);

  const rx = W - M - rightW;
  s += priorityBox(rx, gTop + 4, rightW, L.priorities, plan.priorities);
  const todoTop = gTop + 150;
  const todoH = 250;
  s += todoBox(rx, todoTop, rightW, todoH, L.todos, plan.todos);
  const notesTop = todoTop + todoH + 28;
  s += notesBox(rx, notesTop, rightW, H - M - notesTop, L.notes, plan.notes);
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family='${SVG_FONT}'>${s}</svg>`, w: W, h: H };
}

/** Print HTML holding one SVG page, sized to A4 portrait or landscape. */
export function printPage(svg: string, landscape: boolean, title: string) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escHtml(title)}</title><style>@page{size:A4 ${landscape ? "landscape" : "portrait"};margin:0}html,body{margin:0;padding:0}svg{display:block;width:100vw;height:auto;max-height:100vh}</style></head><body>${svg}</body></html>`;
}

export function todosMd(todos: Todo[]) {
  return todos.filter((x) => x.text.trim()).map((x) => `- [${x.done ? "x" : " "}] ${x.text}`);
}

export const parseTodos = (v: unknown): Todo[] => (Array.isArray(v) ? v.filter((x) => x && typeof x.text === "string").map((x) => ({ text: str(x.text, 200), done: !!x.done })).slice(0, 40) : []);

export function parseSettings(v: unknown, fallback: PlanSettings): PlanSettings {
  if (!v || typeof v !== "object") return fallback;
  const o = v as Record<string, unknown>;
  const h = (x: unknown, d: number) => (typeof x === "number" && x >= 0 && x <= 23 ? Math.round(x) : d);
  return { start: h(o.start, fallback.start), end: h(o.end, fallback.end), half: !!o.half, h12: typeof o.h12 === "boolean" ? o.h12 : fallback.h12, weekStart: o.weekStart === 0 ? 0 : 1 };
}

export const defaultSettings = (): PlanSettings => {
  let h12 = false;
  try {
    h12 = new Intl.DateTimeFormat(undefined, { hour: "numeric" }).resolvedOptions().hour12 ?? false;
  } catch {}
  return { start: 7, end: 21, half: false, h12, weekStart: 1 };
};

