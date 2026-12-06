// Pure progress maths for year-progress: period bounds in local time (DST-safe), text bars, life in weeks, and the
// SVG share card and life poster.

export type Period = "year" | "quarter" | "month" | "week" | "day";
export type Span = { start: number; end: number };

/** Local-time bounds of the period that holds `now` (ms). Week starts on `ws` (0 Sunday, 1 Monday, 6 Saturday). */
export function bounds(now: number, p: Period, ws = 1): Span {
  const d = new Date(now);
  const y = d.getFullYear();
  const m = d.getMonth();
  const mk = (yy: number, mm: number, dd: number) => {
    const x = new Date(2000, 0, 1);
    x.setFullYear(yy, mm, dd);
    x.setHours(0, 0, 0, 0);
    return x.getTime();
  };
  switch (p) {
    case "year":
      return { start: mk(y, 0, 1), end: mk(y + 1, 0, 1) };
    case "quarter": {
      const q = Math.floor(m / 3) * 3;
      return { start: mk(y, q, 1), end: mk(y, q + 3, 1) };
    }
    case "month":
      return { start: mk(y, m, 1), end: mk(y, m + 1, 1) };
    case "week": {
      const back = (d.getDay() - ws + 7) % 7;
      return { start: mk(y, m, d.getDate() - back), end: mk(y, m, d.getDate() - back + 7) };
    }
    case "day":
      return { start: mk(y, m, d.getDate()), end: mk(y, m, d.getDate() + 1) };
  }
}

export const fraction = (now: number, s: Span) => (s.end <= s.start ? 1 : Math.min(1, Math.max(0, (now - s.start) / (s.end - s.start))));

/** Whole local calendar days from a to b (DST-safe: counts dates, not 24 h blocks). */
export function calDays(a: number, b: number): number {
  const da = new Date(a);
  const db = new Date(b);
  return Math.round((Date.UTC(db.getFullYear(), db.getMonth(), db.getDate()) - Date.UTC(da.getFullYear(), da.getMonth(), da.getDate())) / 864e5);
}

/** "▓▓▓▓░░░" bar of `width` cells (the year_progress convention). */
export function textBar(f: number, width = 15): string {
  const n = Math.round(Math.min(1, Math.max(0, f)) * width);
  return "▓".repeat(n) + "░".repeat(width - n);
}

/** Percentage text with `digits` decimals, never showing 100 before the end. */
export function pct(f: number, digits: number): string {
  const p = f * 100;
  const s = p.toFixed(digits);
  return f < 1 && Number(s) >= 100 ? (100 - 10 ** -digits).toFixed(digits) : s;
}

/** Parse "YYYY-MM-DD" to local midnight ms, or null. */
export function parseDay(s: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const x = new Date(2000, 0, 1);
  x.setFullYear(+m[1], +m[2] - 1, +m[3]);
  x.setHours(0, 0, 0, 0);
  return x.getMonth() === +m[2] - 1 ? x.getTime() : null;
}

export type Life = { weeksLived: number; weeksTotal: number; daysLived: number; ageYears: number; ageDays: number; fraction: number; rows: number };
/** Life in weeks: one row per year of age, 52 weeks per row (week i of age a starts at the a-th birthday + 7i days). */
export function life(birth: number, years: number, now: number): Life {
  const b = new Date(birth);
  const n = new Date(now);
  let age = n.getFullYear() - b.getFullYear();
  const bd = new Date(birth);
  bd.setFullYear(b.getFullYear() + age);
  if (bd.getTime() > now) age--;
  const lastBd = new Date(birth);
  lastBd.setFullYear(b.getFullYear() + Math.max(0, age));
  const daysSince = Math.max(0, calDays(lastBd.getTime(), now));
  const weeksLived = now < birth ? 0 : Math.max(0, age) * 52 + Math.min(51, Math.floor(daysSince / 7));
  const weeksTotal = years * 52;
  const daysLived = Math.max(0, calDays(birth, now));
  return { weeksLived, weeksTotal, daysLived, ageYears: Math.max(0, age), ageDays: daysSince, fraction: Math.min(1, weeksLived / weeksTotal), rows: years };
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", Arial, sans-serif';

/** 1200 x 630 share card: title, big percentage, bar, sub line. */
export function cardSvg(title: string, f: number, digits: number, sub: string, accent: string, dark: boolean): { svg: string; w: number; h: number } {
  const W = 1200;
  const H = 630;
  const bg = dark ? "#0b0f19" : "#ffffff";
  const fg = dark ? "#f8fafc" : "#0f172a";
  const mute = dark ? "#94a3b8" : "#64748b";
  const track = dark ? "#1e293b" : "#e2e8f0";
  const bw = 1000;
  const fill = Math.max(0, Math.min(1, f)) * bw;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family='${FONT}'>
<rect width="${W}" height="${H}" fill="${bg}"/>
<text x="100" y="150" font-size="56" font-weight="600" fill="${mute}">${esc(title)}</text>
<text x="100" y="330" font-size="180" font-weight="800" fill="${fg}" letter-spacing="-4">${pct(f, digits)}%</text>
<rect x="100" y="390" width="${bw}" height="44" rx="22" fill="${track}"/>
<rect x="100" y="390" width="${fill.toFixed(1)}" height="44" rx="22" fill="${accent}"/>
<text x="100" y="510" font-size="40" fill="${mute}">${esc(sub)}</text>
</svg>`;
  return { svg, w: W, h: H };
}

/** Printable life-in-weeks poster on a paper size (px at 96 dpi). */
export function lifeSvg(l: Life, title: string, sub: string, accent: string, W: number, H: number): { svg: string; w: number; h: number } {
  const pad = 48;
  const top = pad + 70;
  const left = pad + 22;
  const cell = Math.min((W - left - pad) / 52, (H - top - pad) / l.rows);
  const gap = cell * 0.18;
  const s = cell - gap;
  const parts: string[] = [`<rect width="${W}" height="${H}" fill="#fff"/>`];
  parts.push(`<text x="${pad}" y="${pad + 30}" font-size="30" font-weight="700" fill="#111">${esc(title)}</text>`);
  parts.push(`<text x="${pad}" y="${pad + 56}" font-size="14" fill="#666">${esc(sub)}</text>`);
  for (let r = 0; r < l.rows; r++) {
    const yy = top + r * cell + Math.floor(r / 10) * 0;
    if (r % 5 === 0) parts.push(`<text x="${left - 6}" y="${yy + s * 0.85}" font-size="${Math.max(6, s * 0.9).toFixed(1)}" fill="#999" text-anchor="end">${r}</text>`);
    for (let c = 0; c < 52; c++) {
      const i = r * 52 + c;
      const lived = i < l.weeksLived;
      const now = i === l.weeksLived;
      parts.push(`<rect x="${(left + c * cell).toFixed(2)}" y="${yy.toFixed(2)}" width="${s.toFixed(2)}" height="${s.toFixed(2)}" rx="${(s * 0.18).toFixed(2)}" fill="${lived ? accent : now ? "#f59e0b" : "#fff"}" stroke="${lived ? accent : now ? "#f59e0b" : "#c8c8cc"}" stroke-width="${Math.max(0.4, s * 0.08).toFixed(2)}"/>`);
    }
  }
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family='${FONT}'>${parts.join("")}</svg>`, w: W, h: H };
}
