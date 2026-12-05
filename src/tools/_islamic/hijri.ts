// Hijri dates. Uses the browser's own Islamic calendars (Intl: Umm al-Qura, civil, tabular) and falls
// back to the arithmetic civil calendar when a browser lacks them. Days are handled as UTC-midnight
// timestamps of a calendar date ("day numbers"), so time zones never shift a date.

export type HijriCal = "islamic-umalqura" | "islamic-civil" | "islamic-tbla";
export type HDate = { y: number; m: number; d: number };
export const DAY = 86400000;

const fmts = new Map<string, Intl.DateTimeFormat | null>();
function intlFor(cal: HijriCal) {
  if (!fmts.has(cal)) {
    try {
      const f = new Intl.DateTimeFormat(`en-u-ca-${cal}-nu-latn`, { timeZone: "UTC", year: "numeric", month: "numeric", day: "numeric" });
      // Some engines silently fall back to Gregorian: check a known date (1 Ramadan 1445 = 11 Mar 2024).
      const p = parts(f, Date.UTC(2024, 2, 11));
      fmts.set(cal, p.y > 1300 && p.y < 1600 ? f : null);
    } catch {
      fmts.set(cal, null);
    }
  }
  return fmts.get(cal)!;
}
function parts(f: Intl.DateTimeFormat, ms: number): HDate {
  const o: Record<string, number> = {};
  for (const p of f.formatToParts(ms)) if (p.type === "year" || p.type === "month" || p.type === "day") o[p.type] = parseInt(p.value, 10);
  return { y: o.year, m: o.month, d: o.day };
}

// Arithmetic (civil) calendar, used when Intl has no Islamic calendar.
const EPOCH = 1948439.5;
const toJd = (ms: number) => ms / DAY + 2440587.5;
const civilToJd = (y: number, m: number, d: number) => d + Math.ceil(29.5 * (m - 1)) + (y - 1) * 354 + Math.floor((3 + 11 * y) / 30) + EPOCH - 1;
function civilFromJd(jd: number): HDate {
  jd = Math.floor(jd) + 0.5;
  const y = Math.floor((30 * (jd - EPOCH) + 10646) / 10631);
  const m = Math.min(12, Math.ceil((jd - (29 + civilToJd(y, 1, 1))) / 29.5) + 1);
  return { y, m, d: jd - civilToJd(y, m, 1) + 1 };
}

/** Today's calendar date in the viewer's zone as a day number. */
export function todayDay() {
  const n = new Date();
  return Date.UTC(n.getFullYear(), n.getMonth(), n.getDate());
}

/** Hijri date of a day. `adj` shifts by whole days to match a local moon sighting (-1 = a day behind). */
export function toHijri(day: number, cal: HijriCal, adj = 0): HDate {
  const ms = day + adj * DAY;
  const f = intlFor(cal);
  return f ? parts(f, ms) : civilFromJd(toJd(ms));
}

/** Day number of a Hijri date (searches near an arithmetic estimate). Null if the date does not exist. */
export function fromHijri(h: HDate, cal: HijriCal, adj = 0): number | null {
  const guess = (civilToJd(h.y, h.m, h.d) - 2440587.5) * DAY;
  for (let k = 0; k <= 6; k++)
    for (const s of k ? [k, -k] : [0]) {
      const day = guess + s * DAY;
      const got = toHijri(day, cal, adj);
      if (got.y === h.y && got.m === h.m && got.d === h.d) return day;
    }
  return null;
}

/** Day numbers of every day of a Hijri month (29 or 30). */
export function monthDays(y: number, m: number, cal: HijriCal, adj = 0): number[] {
  const first = fromHijri({ y, m, d: 1 }, cal, adj);
  if (first === null) return [];
  const out: number[] = [];
  for (let k = 0; k < 31; k++) {
    const day = first + k * DAY;
    if (toHijri(day, cal, adj).m !== m) break;
    out.push(day);
  }
  return out;
}

export const addMonths = (y: number, m: number, n: number) => {
  const i = y * 12 + (m - 1) + n;
  return { y: Math.floor(i / 12), m: (i % 12) + 1 };
};

/** Islamic days of the year: Hijri month, day, and a string key for the label. */
export const EVENTS: { m: number; d: number; key: string; days?: number }[] = [
  { m: 1, d: 1, key: "evNewYear" },
  { m: 1, d: 10, key: "evAshura" },
  { m: 3, d: 12, key: "evMawlid" },
  { m: 7, d: 27, key: "evMiraj" },
  { m: 8, d: 15, key: "evBarat" },
  { m: 9, d: 1, key: "evRamadan" },
  { m: 9, d: 27, key: "evQadr" },
  { m: 10, d: 1, key: "evFitr", days: 3 },
  { m: 12, d: 8, key: "evHajj" },
  { m: 12, d: 9, key: "evArafah" },
  { m: 12, d: 10, key: "evAdha", days: 4 },
];

/** Completed years, months and days between two Hijri dates (a before b). */
export function hijriDiff(a: HDate, b: HDate, cal: HijriCal) {
  let y = b.y - a.y,
    m = b.m - a.m,
    d = b.d - a.d;
  if (d < 0) {
    m -= 1;
    const prev = addMonths(b.y, b.m, -1);
    d += monthDays(prev.y, prev.m, cal).length || 30;
  }
  if (m < 0) {
    y -= 1;
    m += 12;
  }
  return { y, m, d };
}
