// Time zone helpers (Intl only, no data files).

export const localZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

export function allZones(): string[] {
  const fn = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf;
  const list = fn ? fn("timeZone") : [];
  return list.length ? (list.includes("UTC") ? list : ["UTC", ...list]) : ["UTC", localZone()];
}

/** Wall-clock parts of an instant in a zone. */
export function partsIn(ms: number, tz: string) {
  const f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const p: Record<string, number> = {};
  for (const x of f.formatToParts(new Date(ms))) if (x.type !== "literal") p[x.type] = Number(x.value);
  return { y: p.year, mo: p.month, d: p.day, h: p.hour === 24 ? 0 : p.hour, mi: p.minute, s: p.second };
}

/** Offset of a zone at an instant, in minutes east of UTC. */
export function offsetMin(ms: number, tz: string) {
  const p = partsIn(ms, tz);
  const asUtc = Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s);
  return Math.round((asUtc - Math.floor(ms / 1000) * 1000) / 60000);
}

export function fmtOffset(min: number) {
  const sign = min < 0 ? "-" : "+";
  const a = Math.abs(min);
  return `${sign}${String(Math.floor(a / 60)).padStart(2, "0")}:${String(a % 60).padStart(2, "0")}`;
}

/** Instant for a wall-clock time in a zone (two passes handle DST edges). */
export function zonedToUtc(y: number, mo: number, d: number, h: number, mi: number, s: number, ms: number, tz: string) {
  const guess = Date.UTC(y, mo - 1, d, h, mi, s, ms);
  let off = offsetMin(guess, tz);
  let t = guess - off * 60000;
  const off2 = offsetMin(t, tz);
  if (off2 !== off) {
    off = off2;
    t = guess - off * 60000;
  }
  return t;
}

/** ISO 8601 with the zone's offset, e.g. 2026-12-03T14:05:00+05:00. */
export function isoIn(ms: number, tz: string) {
  const p = partsIn(ms, tz);
  const pad = (n: number, w = 2) => String(n).padStart(w, "0");
  const frac = ((ms % 1000) + 1000) % 1000;
  const off = offsetMin(ms, tz);
  return `${pad(p.y, 4)}-${pad(p.mo)}-${pad(p.d)}T${pad(p.h)}:${pad(p.mi)}:${pad(p.s)}${frac ? "." + pad(frac, 3) : ""}${off === 0 ? "Z" : fmtOffset(off)}`;
}

export function relative(ms: number, now: number, lang?: string) {
  const rtf = new Intl.RelativeTimeFormat(lang, { numeric: "auto" });
  const s = Math.round((ms - now) / 1000);
  const units: [Intl.RelativeTimeFormatUnit, number][] = [["year", 31536000], ["month", 2592000], ["week", 604800], ["day", 86400], ["hour", 3600], ["minute", 60], ["second", 1]];
  for (const [u, sec] of units) if (Math.abs(s) >= sec || u === "second") return rtf.format(Math.round(s / sec), u);
  return "";
}

/** ISO week number and day of year for a wall-clock date. */
export function isoWeek(y: number, mo: number, d: number) {
  const dt = new Date(Date.UTC(y, mo - 1, d));
  const day = dt.getUTCDay() || 7;
  dt.setUTCDate(dt.getUTCDate() + 4 - day);
  const yStart = Date.UTC(dt.getUTCFullYear(), 0, 1);
  return Math.ceil(((dt.getTime() - yStart) / 86400000 + 1) / 7);
}
export function dayOfYear(y: number, mo: number, d: number) {
  return Math.round((Date.UTC(y, mo - 1, d) - Date.UTC(y, 0, 1)) / 86400000) + 1;
}
