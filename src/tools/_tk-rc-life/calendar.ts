// Pure calendar maths and printable SVG pages for printable-calendar (and year-progress).
// Dates are plain {y, m, d} (m 0-11) handled in UTC, so time zones and DST never shift a day. Years 1-9999.

export type Ymd = { y: number; m: number; d: number };
export type WeekStart = 0 | 1 | 6; // Sunday, Monday, Saturday

const DAY = 864e5;
export const utc = (y: number, m: number, d: number) => {
  const t = new Date(Date.UTC(2000, 0, 1));
  return t.setUTCFullYear(y, m, d); // not Date.UTC: it maps years 0-99 to 1900-1999
};
export const fromUtc = (ms: number): Ymd => {
  const t = new Date(ms);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth(), d: t.getUTCDate() };
};
export const key = ({ y, m, d }: Ymd) => `${String(y).padStart(4, "0")}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
export const weekday = (y: number, m: number, d: number) => new Date(utc(y, m, d)).getUTCDay();
export const daysInMonth = (y: number, m: number) => fromUtc(utc(y, m + 1, 0)).d;
export const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
export const daysInYear = (y: number) => (isLeap(y) ? 366 : 365);
export const dayOfYear = (y: number, m: number, d: number) => Math.round((utc(y, m, d) - utc(y, 0, 1)) / DAY) + 1;

/** ISO 8601 week number and week-year (weeks start Monday; week 1 holds the first Thursday). */
export function isoWeek(y: number, m: number, d: number): { week: number; year: number } {
  const t = utc(y, m, d);
  const wd = (new Date(t).getUTCDay() + 6) % 7; // Monday 0
  const thu = fromUtc(t - wd * DAY + 3 * DAY);
  const jan1 = utc(thu.y, 0, 1);
  return { week: Math.floor((utc(thu.y, thu.m, thu.d) - jan1) / DAY / 7) + 1, year: thu.y };
}

/** Week number for a week start: ISO for Monday; otherwise the week holding 1 January is week 1 (US style). */
export function weekNumber(y: number, m: number, d: number, ws: WeekStart): number {
  if (ws === 1) return isoWeek(y, m, d).week;
  const jan1 = utc(y, 0, 1);
  const off = (new Date(jan1).getUTCDay() - ws + 7) % 7;
  return Math.floor((Math.round((utc(y, m, d) - jan1) / DAY) + off) / 7) + 1;
}

export type Cell = Ymd & { inMonth: boolean; dow: number };
/** Weeks (rows of 7) covering a month, starting on `ws`. Always 6 rows when `fixed`, else 4-6. */
export function monthGrid(y: number, m: number, ws: WeekStart, fixed = false): Cell[][] {
  const first = utc(y, m, 1);
  const lead = (new Date(first).getUTCDay() - ws + 7) % 7;
  const count = lead + daysInMonth(y, m);
  const rows = fixed ? 6 : Math.ceil(count / 7);
  const out: Cell[][] = [];
  for (let r = 0; r < rows; r++) {
    const row: Cell[] = [];
    for (let c = 0; c < 7; c++) {
      const ms = first + (r * 7 + c - lead) * DAY;
      const x = fromUtc(ms);
      row.push({ ...x, inMonth: x.m === m && x.y === y, dow: new Date(ms).getUTCDay() });
    }
    out.push(row);
  }
  return out;
}

/** Weekday indexes (0 = Sunday) in display order for a week start. */
export const weekOrder = (ws: WeekStart) => Array.from({ length: 7 }, (_, i) => (ws + i) % 7);

/** The locale's first day of the week when the browser knows it (Intl weekInfo), else Monday. */
export function localeWeekStart(locale: string): WeekStart {
  try {
    const L = new Intl.Locale(locale) as Intl.Locale & { getWeekInfo?: () => { firstDay: number }; weekInfo?: { firstDay: number } };
    const fd = (L.getWeekInfo?.() ?? L.weekInfo)?.firstDay;
    if (fd === 7) return 0;
    if (fd === 6) return 6;
    if (fd === 1) return 1;
  } catch {}
  return 1;
}

/** Month and weekday names from Intl for a locale (dates built in UTC and formatted in UTC). */
export function names(locale: string) {
  const mk = (o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { ...o, timeZone: "UTC" });
  const month = mk({ month: "long" });
  const wdShort = mk({ weekday: "short" });
  const wdNarrow = mk({ weekday: "narrow" });
  // 2023-01-01 was a Sunday.
  return {
    months: Array.from({ length: 12 }, (_, i) => month.format(new Date(Date.UTC(2023, i, 1)))),
    wdShort: Array.from({ length: 7 }, (_, i) => wdShort.format(new Date(Date.UTC(2023, 0, 1 + i)))),
    wdNarrow: Array.from({ length: 7 }, (_, i) => wdNarrow.format(new Date(Date.UTC(2023, 0, 1 + i)))),
  };
}

/* ------------------------------------------------------------------ SVG pages */

export type Paper = "a4" | "letter";
export type PageOpts = {
  paper: Paper;
  landscape: boolean;
  ws: WeekStart;
  weekNums: boolean;
  accent: string;
  /** Holiday names by YYYY-MM-DD. */
  holidays: Record<string, string[]>;
  /** Your own notes by YYYY-MM-DD. */
  notes: Record<string, string>;
  locale: string;
  weekLabel: string;
  font?: string;
};

const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", Arial, sans-serif';
const PX: Record<Paper, [number, number]> = { a4: [794, 1123], letter: [816, 1056] };
export const pageSize = (p: Paper, landscape: boolean): [number, number] => (landscape ? [PX[p][1], PX[p][0]] : PX[p]);
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const isWeekend = (dow: number) => dow === 0 || dow === 6;

/** Greedy word wrap by an estimated glyph width; at most `max` lines, the last one ellipsised. */
export function wrap(text: string, width: number, size: number, max: number): string[] {
  const per = Math.max(3, Math.floor(width / (size * 0.56)));
  const words = text.replace(/\s+/g, " ").trim().split(" ");
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (next.length <= per) cur = next;
    else {
      if (cur) lines.push(cur);
      cur = w.length > per ? w.slice(0, per - 1) + "…" : w;
    }
    if (lines.length >= max) break;
  }
  if (cur && lines.length < max) lines.push(cur);
  if (lines.length === max && words.join(" ").length > lines.join(" ").length + 1) lines[max - 1] = lines[max - 1].slice(0, per - 1).replace(/\s*$/, "") + "…";
  return lines;
}

/** One printable month page. */
export function monthSvg(y: number, m: number, o: PageOpts): { svg: string; w: number; h: number } {
  const [W, H] = pageSize(o.paper, o.landscape);
  const font = o.font ?? FONT;
  const N = names(o.locale);
  const pad = 40;
  const grid = monthGrid(y, m, o.ws);
  const wn = o.weekNums ? 30 : 0;
  const top = pad + 74;
  const headH = 26;
  const cw = (W - pad * 2 - wn) / 7;
  const ch = (H - top - headH - pad) / grid.length;
  const order = weekOrder(o.ws);
  const p: string[] = [];
  p.push(`<rect width="${W}" height="${H}" fill="#fff"/>`);
  p.push(`<text x="${pad}" y="${pad + 44}" font-size="44" font-weight="700" fill="#111">${esc(N.months[m])}</text>`);
  p.push(`<text x="${W - pad}" y="${pad + 44}" font-size="44" font-weight="300" fill="${o.accent}" text-anchor="end">${y}</text>`);
  order.forEach((dow, i) => {
    p.push(`<text x="${pad + wn + cw * i + cw / 2}" y="${top + 17}" font-size="13" font-weight="600" fill="${isWeekend(dow) ? o.accent : "#555"}" text-anchor="middle">${esc(N.wdShort[dow])}</text>`);
  });
  if (wn) p.push(`<text x="${pad + wn / 2}" y="${top + 17}" font-size="10" fill="#999" text-anchor="middle">${esc(o.weekLabel)}</text>`);
  const gy = top + headH;
  grid.forEach((row, r) => {
    const yy = gy + r * ch;
    if (wn) {
      const ref = row.find((c) => c.inMonth) ?? row[0];
      const thu = o.ws === 1 ? row[3] : ref;
      p.push(`<text x="${pad + wn / 2}" y="${yy + 20}" font-size="11" fill="#999" text-anchor="middle">${weekNumber(thu.y, thu.m, thu.d, o.ws)}</text>`);
    }
    row.forEach((c, i) => {
      const x = pad + wn + i * cw;
      const k = key(c);
      const hol = c.inMonth ? o.holidays[k] : undefined;
      const fill = !c.inMonth ? "#fafafa" : hol ? "#fdf2f2" : isWeekend(c.dow) ? "#f6f7f9" : "#fff";
      p.push(`<rect x="${x}" y="${yy}" width="${cw}" height="${ch}" fill="${fill}" stroke="#d4d4d8" stroke-width="1"/>`);
      p.push(`<text x="${x + 8}" y="${yy + 22}" font-size="18" font-weight="${c.inMonth ? 600 : 400}" fill="${!c.inMonth ? "#c4c4c8" : hol ? "#c2410c" : "#111"}">${c.d}</text>`);
      if (!c.inMonth) return;
      let ly = yy + 38;
      const room = Math.max(0, Math.floor((ch - 42) / 12));
      for (const name of (hol ?? []).slice(0, 2)) {
        for (const line of wrap(name, cw - 14, 10, Math.min(2, room))) {
          if (ly > yy + ch - 6) break;
          p.push(`<text x="${x + 8}" y="${ly}" font-size="10" fill="#c2410c">${esc(line)}</text>`);
          ly += 12;
        }
      }
      const note = o.notes[k];
      if (note) {
        const left = Math.max(0, Math.floor((yy + ch - 6 - ly + 12) / 12));
        for (const line of wrap(note, cw - 14, 10, left)) {
          p.push(`<text x="${x + 8}" y="${ly}" font-size="10" fill="#1f2937">${esc(line)}</text>`);
          ly += 12;
        }
      }
    });
  });
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family='${font}'>${p.join("")}</svg>`, w: W, h: H };
}

/** One printable year page: 12 small months, holidays in the accent-red, and a holiday list when there is room. */
export function yearSvg(y: number, o: PageOpts): { svg: string; w: number; h: number } {
  const [W, H] = pageSize(o.paper, o.landscape);
  const font = o.font ?? FONT;
  const N = names(o.locale);
  const pad = 36;
  const cols = o.landscape ? 4 : 3;
  const rows = 12 / cols;
  const top = pad + 64;
  const hol = Object.entries(o.holidays)
    .filter(([k]) => k.startsWith(`${String(y).padStart(4, "0")}-`))
    .sort(([a], [b]) => a.localeCompare(b));
  const listCols = o.landscape ? 4 : 3;
  const listRows = hol.length ? Math.ceil(hol.length / listCols) : 0;
  const listH = hol.length ? Math.min(listRows * 13 + 18, (H - top - pad) * 0.3) : 0;
  const gw = (W - pad * 2) / cols;
  const gh = (H - top - pad - listH) / rows;
  const order = weekOrder(o.ws);
  const p: string[] = [`<rect width="${W}" height="${H}" fill="#fff"/>`];
  p.push(`<text x="${W / 2}" y="${pad + 42}" font-size="46" font-weight="700" fill="#111" text-anchor="middle">${y}</text>`);
  for (let m = 0; m < 12; m++) {
    const ox = pad + (m % cols) * gw + 8;
    const oy = top + Math.floor(m / cols) * gh;
    const wn = o.weekNums ? 18 : 0;
    const cw = (gw - 16 - wn) / 7;
    const g = monthGrid(y, m, o.ws, true);
    const rh = Math.min(28, (gh - 44) / 6);
    const fs = Math.max(9, Math.min(13, rh * 0.52));
    p.push(`<text x="${ox}" y="${oy + 16}" font-size="15" font-weight="700" fill="${o.accent}">${esc(N.months[m])}</text>`);
    order.forEach((dow, i) => p.push(`<text x="${ox + wn + cw * i + cw / 2}" y="${oy + 34}" font-size="9" font-weight="600" fill="${isWeekend(dow) ? o.accent : "#777"}" text-anchor="middle">${esc(N.wdNarrow[dow])}</text>`));
    g.forEach((row, r) => {
      const yy = oy + 34 + rh * (r + 1);
      if (wn && row.some((c) => c.inMonth)) {
        const ref = o.ws === 1 ? row[3] : row.find((c) => c.inMonth)!;
        p.push(`<text x="${ox + wn / 2 - 2}" y="${yy}" font-size="8" fill="#aaa" text-anchor="middle">${weekNumber(ref.y, ref.m, ref.d, o.ws)}</text>`);
      }
      row.forEach((c, i) => {
        if (!c.inMonth) return;
        const h = o.holidays[key(c)];
        const cx = ox + wn + cw * i + cw / 2;
        if (h) p.push(`<circle cx="${cx}" cy="${yy - fs * 0.36}" r="${Math.min(fs * 0.85, rh / 2 - 1).toFixed(1)}" fill="#fde2d8"/>`);
        p.push(`<text x="${cx}" y="${yy}" font-size="${fs.toFixed(1)}" fill="${h ? "#c2410c" : isWeekend(c.dow) ? "#555" : "#111"}" font-weight="${h ? 700 : 400}" text-anchor="middle">${c.d}</text>`);
      });
    });
  }
  if (hol.length) {
    const ly = H - pad - listH + 14;
    const lw = (W - pad * 2) / listCols;
    const fit = Math.floor((listH - 14) / 13) * listCols;
    const fmtDay = new Intl.DateTimeFormat(o.locale, { day: "numeric", month: "short", timeZone: "UTC" });
    hol.slice(0, fit).forEach(([k, ns], i) => {
      const [yy, mm, dd] = k.split("-").map(Number);
      const label = `${fmtDay.format(new Date(Date.UTC(2000, mm - 1, dd)))}  ${ns.join(", ")}`;
      const x = pad + Math.floor(i / Math.ceil(Math.min(hol.length, fit) / listCols)) * lw;
      const yy2 = ly + (i % Math.ceil(Math.min(hol.length, fit) / listCols)) * 13;
      void yy;
      p.push(`<text x="${x + 8}" y="${yy2}" font-size="9.5" fill="#444">${esc(wrap(label, lw - 14, 9.5, 1)[0] ?? "")}</text>`);
    });
  }
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family='${font}'>${p.join("")}</svg>`, w: W, h: H };
}
