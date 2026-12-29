// Year planner: data model and the printable pages as SVG (the preview, PNG, PDF and print all use the same drawing).
// Units: CSS pixels at 96 dpi. Everything is laid out left to right and mirrored for right-to-left languages.
import { escXml, measure, num, str, wrap } from "../_tk-productivity/store";

export const AREAS = ["health", "career", "money", "love", "family", "learning", "fun", "home"] as const;
export const PAGES = ["calendar", "goals", "months", "habits", "review"] as const;
export type Area = (typeof AREAS)[number];
export type PageId = (typeof PAGES)[number];
export const PAPER = { a4: { w: 794, h: 1123, pt: [595.28, 841.89] }, letter: { w: 816, h: 1056, pt: [612, 792] } } as const;
export type PaperId = keyof typeof PAPER;
export const COLORS = [
  { id: "clay", ink: "#b4532a", soft: "#f8ede6" },
  { id: "rose", ink: "#b93763", soft: "#fbebf0" },
  { id: "sage", ink: "#3f7050", soft: "#eaf2ec" },
  { id: "ocean", ink: "#1f6f94", soft: "#e8f2f7" },
  { id: "plum", ink: "#6d4aa3", soft: "#f0ebf8" },
  { id: "ink", ink: "#262626", soft: "#f2f2f2" },
] as const;
export const FACES = {
  sans: 'system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", Arial, sans-serif',
  serif: 'Georgia, "Times New Roman", "Noto Serif", serif',
  round: '"Trebuchet MS", "Segoe UI", "Noto Sans", sans-serif',
} as const;
export type FaceId = keyof typeof FACES;

export type Goal = { text: string; done: boolean };
export type Day = { d: string; label: string };
export type YearDoc = {
  v: 1;
  year: number;
  word: string;
  goals: Record<Area, Goal[]>;
  months: string[];
  habits: string[];
  days: Day[];
  pages: PageId[];
  paper: PaperId;
  color: string;
  face: FaceId;
  weekStart: 0 | 1 | 6;
};
export const MAX_GOALS = 5;
export const MAX_HABITS = 6;
export const MAX_DAYS = 24;

export const emptyGoals = () => Object.fromEntries(AREAS.map((a) => [a, [] as Goal[]])) as Record<Area, Goal[]>;
export const newYear = (year: number): YearDoc => ({ v: 1, year, word: "", goals: emptyGoals(), months: Array(12).fill(""), habits: [], days: [], pages: [...PAGES], paper: "a4", color: "clay", face: "sans", weekStart: 1 });

/** Validate stored or imported data; null when it is not a year plan. */
export function parseYear(v: unknown): YearDoc | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const year = Math.round(num(o.year));
  if (year < 1900 || year > 2200) return null;
  const goals = emptyGoals();
  const g = (o.goals ?? {}) as Record<string, unknown>;
  for (const a of AREAS) if (Array.isArray(g[a])) goals[a] = (g[a] as Partial<Goal>[]).slice(0, MAX_GOALS).map((x) => ({ text: str(x?.text, 160), done: !!x?.done }));
  const list = (x: unknown) => (Array.isArray(x) ? x : []);
  const pages = PAGES.filter((p) => list(o.pages).includes(p));
  return {
    v: 1,
    year,
    word: str(o.word, 40),
    goals,
    months: Array.from({ length: 12 }, (_, i) => str(list(o.months)[i], 240)),
    habits: list(o.habits).slice(0, MAX_HABITS).map((x) => str(x, 40)),
    days: list(o.days)
      .slice(0, MAX_DAYS)
      .map((x) => ({ d: /^\d{2}-\d{2}$/.test(str((x as Day)?.d)) ? (x as Day).d : "", label: str((x as Day)?.label, 60) }))
      .filter((x) => x.d),
    pages: pages.length ? pages : [...PAGES],
    paper: o.paper === "letter" ? "letter" : "a4",
    color: COLORS.some((x) => x.id === o.color) ? (o.color as string) : "clay",
    face: (["sans", "serif", "round"] as const).find((f) => f === o.face) ?? "sans",
    weekStart: o.weekStart === 0 ? 0 : o.weekStart === 6 ? 6 : 1,
  };
}

/** Weeks of a month as day numbers (0 = outside the month), first column = `weekStart`. */
export function monthGrid(year: number, month: number, weekStart: number): number[][] {
  const first = (new Date(year, month, 1).getDay() - weekStart + 7) % 7;
  const n = new Date(year, month + 1, 0).getDate();
  const rows = Math.ceil((first + n) / 7);
  return Array.from({ length: rows }, (_, r) =>
    Array.from({ length: 7 }, (_, c) => {
      const d = r * 7 + c - first + 1;
      return d >= 1 && d <= n ? d : 0;
    }),
  );
}

export type Words = { title: string; goals: string; months: string; habits: string; review: string; dates: string; wordLabel: string; areas: Record<Area, string>; questions: string[] };

/** One printable page. `blank` leaves out what was typed, for filling in by hand. */
export function yearPage(id: PageId, full: YearDoc, w: Words, locale: string, rtl: boolean, blank: boolean): { svg: string; w: number; h: number } {
  const b: YearDoc = blank ? { ...full, word: "", goals: emptyGoals(), months: Array(12).fill(""), habits: [], days: [] } : full;
  const { w: W, h: H } = PAPER[b.paper];
  const { ink, soft } = COLORS.find((x) => x.id === b.color) ?? COLORS[0];
  const M = 48;
  const CW = W - 2 * M;
  const out: string[] = [];
  const X = (x: number, width = 0) => (rtl ? W - x - width : x);
  const box = (x: number, y: number, bw: number, bh: number, fill: string, stroke = "none", r = 8) => out.push(`<rect x="${X(x, bw)}" y="${y}" width="${bw}" height="${bh}" rx="${r}" fill="${fill}" stroke="${stroke}"/>`);
  const line = (x1: number, y: number, x2: number, color = "#cfcac4") => out.push(`<line x1="${X(x1)}" y1="${y}" x2="${X(x2)}" y2="${y}" stroke="${color}" stroke-width="1"/>`);
  const text = (x: number, y: number, s: string, size: number, o: { bold?: boolean; color?: string; mid?: boolean; end?: boolean } = {}) =>
    s && out.push(`<text x="${X(x)}" y="${y}" font-size="${size}" font-weight="${o.bold ? 700 : 400}" fill="${o.color ?? "#262626"}" text-anchor="${o.mid ? "middle" : o.end ? "end" : "start"}"${rtl ? ' direction="rtl"' : ""}>${escXml(s)}</text>`);
  /** Largest size up to `size` at which `s` fits in `width`. */
  const fit = (s: string, size: number, width: number, weight = 700) => Math.min(size, (size * width) / Math.max(1, measure(s, size, weight) * 1.06));
  const mName = (m: number, style: "long" | "short" = "long") => new Date(b.year, m, 1).toLocaleDateString(locale, { month: style });
  const tick = (x: number, y: number, done: boolean) => {
    box(x, y, 14, 14, done ? ink : "#fff", ink, 3);
    if (done) out.push(`<path d="M${X(x, 14) + 3.5} ${y + 7.5}l2.6 2.7 4.6-5.6" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`);
  };
  const head = (title: string) => {
    box(0, 0, W, 10, ink, "none", 0);
    text(M, 74, title, fit(title, 32, CW - 130), { bold: true, color: ink });
    text(W - M, 74, String(b.year), 22, { bold: true, color: "#8a847d", end: true });
    return 104;
  };

  if (id === "calendar") {
    box(0, 0, W, 150, soft, "none", 0);
    box(0, 0, W, 10, ink, "none", 0);
    text(M, 104, String(b.year), 76, { bold: true, color: ink });
    text(W - M, 66, w.wordLabel, 12, { color: "#6b655f", end: true });
    if (b.word) text(W - M, 104, b.word, fit(b.word, 34, CW - 230), { bold: true, end: true });
    else line(W - M - 260, 106, W - M, ink);
    const marks = new Set(b.days.map((d) => d.d));
    const gap = 26;
    const cw = (CW - 2 * gap) / 3;
    const dates = b.days.length || blank;
    const gh = (H - 176 - (dates ? 178 : 40)) / 4;
    const rowH = Math.min(21, (gh - 48) / 6);
    const wd = Array.from({ length: 7 }, (_, i) => new Date(2023, 0, 1 + ((b.weekStart + i) % 7)).toLocaleDateString(locale, { weekday: "narrow" }));
    for (let m = 0; m < 12; m++) {
      const x = M + (m % 3) * (cw + gap);
      const y = 184 + Math.floor(m / 3) * gh;
      text(x, y, mName(m), 14, { bold: true, color: ink });
      const c = cw / 7;
      wd.forEach((d, i) => text(x + c * i + c / 2, y + 20, d, 9.5, { mid: true, color: "#8a847d" }));
      monthGrid(b.year, m, b.weekStart).forEach((r, ri) =>
        r.forEach((d, i) => {
          if (!d) return;
          const cx = x + c * i + c / 2;
          const cy = y + 38 + ri * rowH;
          const on = marks.has(`${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`);
          if (on) out.push(`<circle cx="${X(cx)}" cy="${cy - 4}" r="${Math.min(9.5, rowH / 2)}" fill="${ink}"/>`);
          text(cx, cy, d.toLocaleString(locale), 11.5, { mid: true, color: on ? "#fff" : (b.weekStart + i) % 7 === 0 ? ink : "#262626", bold: on });
        }),
      );
    }
    if (dates) {
      const y = H - 182;
      text(M, y, w.dates, 13, { bold: true, color: ink });
      line(M, y + 8, W - M, ink);
      const rows = [...b.days].sort((p, q) => p.d.localeCompare(q.d));
      for (let i = 0; i < 24; i++) {
        const x = M + Math.floor(i / 8) * (cw + gap);
        const yy = y + 28 + (i % 8) * 17;
        const r = rows[i];
        if (r) {
          const [mm, dd] = r.d.split("-").map(Number);
          const when = new Date(b.year, mm - 1, dd).toLocaleDateString(locale, { month: "short", day: "numeric" });
          text(x, yy, when, 11, { bold: true });
          text(x + 58, yy, wrap(r.label, cw - 58, 11, 1)[0] ?? "", 11);
        } else if (blank) line(x, yy + 2, x + cw);
      }
    }
  } else if (id === "goals") {
    const y0 = head(w.goals);
    const gap = 18;
    const cw = (CW - gap) / 2;
    const ch = (H - y0 - M - 3 * gap) / 4;
    AREAS.forEach((a, i) => {
      const x = M + (i % 2) * (cw + gap);
      const y = y0 + Math.floor(i / 2) * (ch + gap);
      box(x, y, cw, ch, soft);
      text(x + 16, y + 28, w.areas[a], fit(w.areas[a], 16, cw - 32), { bold: true, color: ink });
      const step = (ch - 44) / MAX_GOALS;
      for (let k = 0; k < MAX_GOALS; k++) {
        const g = b.goals[a][k];
        const yy = y + 42 + k * step;
        tick(x + 16, yy + 4, !!g?.done);
        if (g?.text) wrap(g.text, cw - 58, 12.5, 2).forEach((l, n) => text(x + 40, yy + 15.5 + n * 14.5, l, 12.5));
        else line(x + 40, yy + 18, x + cw - 16);
      }
    });
  } else if (id === "months") {
    const y0 = head(w.months);
    const gap = 16;
    const cw = (CW - 2 * gap) / 3;
    const ch = (H - y0 - M - 3 * gap) / 4;
    for (let m = 0; m < 12; m++) {
      const x = M + (m % 3) * (cw + gap);
      const y = y0 + Math.floor(m / 3) * (ch + gap);
      box(x, y, cw, ch, "#fff", "#d9d3cc");
      box(x, y, cw, 32, soft);
      text(x + 12, y + 21.5, mName(m), 14, { bold: true, color: ink });
      const rows = Math.floor((ch - 48) / 22);
      const lines = b.months[m] ? wrap(b.months[m], cw - 24, 12.5, rows) : [];
      for (let k = 0; k < rows; k++) {
        if (lines[k]) text(x + 12, y + 53 + k * 22, lines[k], 12.5);
        line(x + 12, y + 58 + k * 22, x + cw - 12, "#e6e1db");
      }
    }
  } else if (id === "habits") {
    const y0 = head(w.habits);
    const list = b.habits.filter((x) => x.trim());
    const n = Math.max(list.length, 3);
    const cols = n > 3 ? 2 : 1;
    const rows = Math.ceil(n / cols);
    const gap = 20;
    const cw = (CW - gap * (cols - 1)) / cols;
    const ch = (H - y0 - M - gap * (rows - 1)) / rows;
    for (let i = 0; i < n; i++) {
      const x = M + (i % cols) * (cw + gap);
      const y = y0 + Math.floor(i / cols) * (ch + gap);
      if (list[i]) text(x, y + 16, list[i], fit(list[i], 16, cw), { bold: true, color: ink });
      else line(x, y + 18, x + cw * 0.6, ink);
      // One row per month, one box per day.
      const lab = 34;
      const c = (cw - lab) / 31;
      const r = (ch - 42) / 12;
      const s = Math.min(c, r) - 2;
      for (let d = 1; d <= 31; d++) if (d === 1 || d % 5 === 0) text(x + lab + c * (d - 0.5), y + 34, d.toLocaleString(locale), Math.min(9, c * 0.9), { mid: true, color: "#8a847d" });
      for (let m = 0; m < 12; m++) {
        const cy = y + 40 + r * m + r / 2;
        text(x, cy + 3.5, mName(m, "short"), 10, { color: "#6b655f" });
        for (let d = 1; d <= new Date(b.year, m + 1, 0).getDate(); d++) box(x + lab + c * (d - 1) + (c - s) / 2, cy - s / 2, s, s, "#fff", "#bdb6ae", Math.min(3, s / 4));
      }
    }
  } else {
    const y0 = head(w.review);
    const n = w.questions.length;
    const ch = (H - y0 - M) / n;
    w.questions.forEach((q, i) => {
      const y = y0 + i * ch;
      text(M, y + 18, q, fit(q, 16, CW), { bold: true, color: ink });
      for (let yy = y + 48; yy < y + ch - 10; yy += 26) line(M, yy, W - M);
    });
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${escXml(FACES[b.face])}"><rect width="${W}" height="${H}" fill="#fff"/>${out.join("")}</svg>`;
  return { svg, w: W, h: H };
}
