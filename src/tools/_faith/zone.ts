// Calendar days and time zones for the faith and calendar tools. Pure functions, no React, no network.
//
// A "day number" is the UTC-midnight timestamp (ms) of a calendar date, so a date never shifts with the
// viewer's zone. Instants (sunrise, a new moon) are plain UTC ms; show them in a place's IANA zone with
// `ymdIn` / `clock` or convert a local date to the instant its day starts with `localMidnight`.
//
//   const day = dayFromYmd(2026, 12, 5);          // 5 Dec 2026
//   const start = localMidnight(day, "Asia/Tokyo"); // instant of 00:00 in Tokyo that day
//   ymdIn(Date.now(), "Europe/London")           // { y, m, d, h, mi, s }

export const DAY = 86400000;

const fmtCache = new Map<string, Intl.DateTimeFormat>();
function partsFmt(tz: string) {
  let f = fmtCache.get(tz);
  if (!f) {
    try {
      f = new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric", hourCycle: "h23", era: "short" });
    } catch {
      f = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric", hourCycle: "h23", era: "short" });
    }
    fmtCache.set(tz, f);
  }
  return f;
}

/** Calendar fields (Gregorian) of an instant in an IANA zone. Years before 1 AD are astronomical (0 = 1 BC). */
export function ymdIn(ms: number, tz: string) {
  const o: Record<string, string> = {};
  for (const p of partsFmt(tz).formatToParts(ms)) o[p.type] = p.value;
  let y = +o.year;
  if (o.era && /^B/.test(o.era)) y = 1 - y;
  return { y, m: +o.month, d: +o.day, h: +o.hour % 24, mi: +o.minute, s: +o.second };
}

/** Day number of a Gregorian date (works for any year, including 0-99 and negative years). */
export function dayFromYmd(y: number, m: number, d: number) {
  const t = new Date(0);
  t.setUTCFullYear(y, m - 1, d);
  t.setUTCHours(0, 0, 0, 0);
  return t.getTime();
}

/** Gregorian fields of a day number. */
export function ymdFromDay(day: number) {
  const t = new Date(day);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), wd: t.getUTCDay() };
}

/** The day number an instant falls on in a zone. */
export function dayOf(ms: number, tz: string) {
  const p = ymdIn(ms, tz);
  return dayFromYmd(p.y, p.m, p.d);
}

/** UTC offset of a zone at an instant, in minutes (east positive, e.g. +330 for India). */
export function zoneOffsetMin(ms: number, tz: string) {
  const p = ymdIn(ms, tz);
  const asUtc = dayFromYmd(p.y, p.m, p.d) + ((p.h * 60 + p.mi) * 60 + p.s) * 1000;
  return Math.round((asUtc - Math.floor(ms / 1000) * 1000) / 60000);
}

/** The instant a local calendar day starts in a zone (00:00, or the first valid minute after a DST gap). */
export function localMidnight(day: number, tz: string) {
  let t = day - zoneOffsetMin(day, tz) * 60000;
  t = day - zoneOffsetMin(t, tz) * 60000;
  // A zone that skips midnight (DST at 00:00): step forward to the first instant on that date.
  if (dayOf(t, tz) !== day) {
    const after = t + 3600000;
    if (dayOf(after, tz) === day) t = after;
  }
  return t;
}

/** The device's IANA zone, or UTC. */
export function localZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

/** Today's day number in a zone (the device zone by default). */
export const todayIn = (tz = localZone()) => dayOf(Date.now(), tz);

/** "2026-12-05" for a day number (years outside 0000-9999 are signed and padded to 6 digits). */
export function isoDay(day: number) {
  const { y, m, d } = ymdFromDay(day);
  const ys = y >= 0 && y <= 9999 ? String(y).padStart(4, "0") : (y < 0 ? "-" : "+") + String(Math.abs(y)).padStart(6, "0");
  return `${ys}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** Day number from "YYYY-MM-DD", or null. Rejects dates like 2026-02-30. */
export function parseIsoDay(s: string) {
  const m = /^([+-]?\d{4,6})-(\d{2})-(\d{2})$/.exec(s.trim());
  if (!m) return null;
  const day = dayFromYmd(+m[1], +m[2], +m[3]);
  const back = ymdFromDay(day);
  return back.m === +m[2] && back.d === +m[3] ? day : null;
}

/** All IANA zones the browser knows (falls back to a short list). */
export function allZones(): string[] {
  try {
    const list = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("timeZone");
    if (list?.length) return list.includes("UTC") ? list : ["UTC", ...list];
  } catch {
    /* old engine */
  }
  return ["UTC", "Europe/London", "Europe/Paris", "America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles", "Asia/Kolkata", "Asia/Shanghai", "Asia/Tokyo", "Australia/Sydney"];
}

/** "UTC+05:30" label for a zone at an instant. */
export function offsetLabel(ms: number, tz: string) {
  const o = zoneOffsetMin(ms, tz);
  const a = Math.abs(o);
  return `UTC${o < 0 ? "-" : "+"}${String(Math.floor(a / 60)).padStart(2, "0")}:${String(a % 60).padStart(2, "0")}`;
}
