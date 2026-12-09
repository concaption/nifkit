// Dates for diagrams. Timelines use loose dates ("1969", "1969-07", "1969-07-20", "-500" for 500 BC) mapped to a
// fractional year, so any span from days to millennia scales on one axis. Gantt charts use whole UTC days.
// Pure, so it runs under node --test.

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

export type LooseDate = { y: number; m: number | null; d: number | null };

function isLeap(y: number) {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}
const DIM = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
export function daysInMonth(y: number, m: number) {
  return m === 2 && isLeap(y) ? 29 : DIM[m - 1];
}

/**
 * Parse "2024", "2024-03", "2024-03-15", "2024/3/15", "15 Mar 2024", "Mar 2024", "-500", "500 BC", "1200 AD".
 * Null for free labels ("Phase 1", "Today").
 */
export function parseLoose(raw: string): LooseDate | null {
  const s = raw.trim();
  if (!s) return null;
  let m = s.match(/^(-?\d{1,6})(?:[-/.](\d{1,2})(?:[-/.](\d{1,2}))?)?$/);
  if (m) return valid(Number(m[1]), m[2] ? Number(m[2]) : null, m[3] ? Number(m[3]) : null);
  m = s.match(/^(\d{1,6})\s*(BC|BCE|AD|CE)$/i);
  if (m) return valid(/^b/i.test(m[2]) ? 1 - Number(m[1]) : Number(m[1]), null, null);
  m = s.match(/^(?:(\d{1,2})\s+)?([A-Za-z]{3,9})\.?,?\s+(\d{1,6})$/);
  if (m) {
    const mi = MONTHS.indexOf(m[2].slice(0, 3).toLowerCase());
    if (mi >= 0) return valid(Number(m[3]), mi + 1, m[1] ? Number(m[1]) : null);
  }
  m = s.match(/^([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{1,6})$/);
  if (m) {
    const mi = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase());
    if (mi >= 0) return valid(Number(m[3]), mi + 1, Number(m[2]));
  }
  return null;
}

function valid(y: number, m: number | null, d: number | null): LooseDate | null {
  if (!Number.isFinite(y)) return null;
  if (m != null && (m < 1 || m > 12)) return null;
  if (d != null && (m == null || d < 1 || d > daysInMonth(y, m))) return null;
  return { y, m, d };
}

/** Fractional year: start of the period ("2024" = 2024.0, "2024-07" = 2024.496). */
export function yearValue(ld: LooseDate): number {
  const len = isLeap(ld.y) ? 366 : 365;
  let doy = 0;
  if (ld.m) for (let i = 1; i < ld.m; i++) doy += daysInMonth(ld.y, i);
  if (ld.d) doy += ld.d - 1;
  return ld.y + doy / len;
}

/** Fractional year of the END of the period ("2024" ends at 2025.0), for ranges and eras. */
export function yearValueEnd(ld: LooseDate): number {
  if (ld.d) return yearValue(ld) + 1 / (isLeap(ld.y) ? 366 : 365);
  if (ld.m) return ld.m === 12 ? ld.y + 1 : yearValue({ y: ld.y, m: ld.m + 1, d: null });
  return ld.y + 1;
}

export function looseValue(raw: string, end = false): number | null {
  const ld = parseLoose(raw);
  return ld ? (end ? yearValueEnd(ld) : yearValue(ld)) : null;
}

/** Axis label for a year value: "1969", "500 BC". */
export function yearLabel(y: number, bc = "BC"): string {
  const r = Math.round(y);
  return r <= 0 ? `${1 - r} ${bc}` : String(r);
}

/** Short month label for a fractional year at a month start. */
export function monthLabel(v: number, names = MONTHS.map((m) => m[0].toUpperCase() + m.slice(1))): string {
  const y = Math.floor(v + 1e-9);
  const len = isLeap(y) ? 366 : 365;
  let doy = Math.round((v - y) * len);
  let m = 1;
  while (m < 12 && doy >= daysInMonth(y, m)) doy -= daysInMonth(y, m++);
  return m === 1 ? `${names[0]} ${y}` : names[m - 1];
}

/** Month starts (fractional years) between two values, every `step` months. */
export function monthTicks(a: number, b: number, step = 1): number[] {
  const out: number[] = [];
  let y = Math.floor(a),
    m = 1;
  while (yearValue({ y, m, d: null }) < a - 1e-9) {
    m++;
    if (m > 12) (m = 1), y++;
  }
  m = Math.ceil((m - 1) / step) * step + 1;
  if (m > 12) (m -= 12), y++;
  for (let i = 0; i < 400; i++) {
    const v = yearValue({ y, m, d: null });
    if (v > b + 1e-9) break;
    out.push(v);
    m += step;
    while (m > 12) (m -= 12), y++;
  }
  return out;
}

/* ---------------------------------------------------------------- whole days (gantt) */

/** "YYYY-MM-DD" to a UTC day number (days since 1970-01-01); null when invalid. */
export function dayNum(iso: string): number | null {
  const m = iso.trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!m) return null;
  const y = +m[1],
    mo = +m[2],
    d = +m[3];
  if (mo < 1 || mo > 12 || d < 1 || d > daysInMonth(y, mo)) return null;
  return Math.round(Date.UTC(y, mo - 1, d) / 86400000);
}

/** UTC day number to "YYYY-MM-DD". */
export function isoDay(n: number): string {
  const dt = new Date(n * 86400000);
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, "0")}-${String(dt.getUTCDate()).padStart(2, "0")}`;
}

/** 0 = Sunday ... 6 = Saturday. */
export function weekday(n: number): number {
  return (((n + 4) % 7) + 7) % 7;
}

/** Today as a UTC day number in the user's local calendar. */
export function today(): number {
  const d = new Date();
  return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
}

/** Add `n` working days (Mon-Fri) to `start`; n counts the start day as day 1 when it is a working day. */
export function addWorkdays(start: number, n: number): number {
  let d = start,
    left = n;
  while (left > 0) {
    if (weekday(d) !== 0 && weekday(d) !== 6) left--;
    if (left > 0) d++;
  }
  return d;
}

/** Working days from a to b inclusive. */
export function workdaysBetween(a: number, b: number): number {
  let n = 0;
  for (let d = a; d <= b; d++) if (weekday(d) !== 0 && weekday(d) !== 6) n++;
  return n;
}
