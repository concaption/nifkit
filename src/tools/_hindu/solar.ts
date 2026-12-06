// Sidereal solar months (Tamil, Malayalam, Bengali, Odia, Punjabi) and sankranti dates. A solar month starts when
// the sun enters a sidereal sign (sankranti); regions differ in which civil day that start is counted on:
//   tamil      sankranti before sunset -> that day, else the next day
//   malayalam  sankranti before 3/5 of the daytime has passed -> that day, else the next day
//   bengal     the day after the civil day of the sankranti (West Bengal panjika rule, simplified)
//   odia       the civil day of the sankranti
//   drik       as Drik Panchang lists sankranti festivals: that day, or the next day if after sunset
//   hinduDay   the Hindu day (sunrise to sunrise) containing the sankranti
import type { Astro, Spot } from "../_faith/astro";
import { DAY, dayFromYmd, dayOf } from "../_faith/zone";
import { DEFAULT_OPTS, hinduDayOf, riseSet, type PanchangOpts } from "./panchang";

export type SolarRule = "tamil" | "malayalam" | "bengal" | "odia" | "drik" | "hinduDay";

/** Civil day on which a sankranti instant is counted under a regional rule. */
export function sankrantiStart(A: Astro, instant: number, spot: Spot, rule: SolarRule, o: PanchangOpts = DEFAULT_OPTS) {
  const c = dayOf(instant, spot.tz);
  if (rule === "odia") return c;
  if (rule === "bengal") return c + DAY;
  if (rule === "hinduDay") return hinduDayOf(A, instant, spot, o.sunrise);
  const r = riseSet(A, c, spot, o.sunrise);
  if (rule === "tamil" || rule === "drik") return instant < r.set ? c : c + DAY;
  return instant < r.rise + ((r.set - r.rise) * 3) / 5 ? c : c + DAY;
}

/** Sankrantis of one sign in a Gregorian year (by the regional start day), with the instant. */
export function sankrantiDay(A: Astro, gy: number, rashi: number, spot: Spot, rule: SolarRule, o: PanchangOpts = DEFAULT_OPTS) {
  const from = dayFromYmd(gy, 1, 1) - 3 * DAY;
  const to = dayFromYmd(gy + 1, 1, 1) + 3 * DAY;
  return A.siderealSunLonTimes(rashi * 30, from, to, o.ayanamsa)
    .map((instant) => ({ instant, day: sankrantiStart(A, instant, spot, rule, o) }))
    .filter((x) => x.day >= dayFromYmd(gy, 1, 1) && x.day < dayFromYmd(gy + 1, 1, 1));
}

/** All 12 sankrantis (sun entering each sidereal sign) in [from, to), sorted. */
export function sankrantisBetween(A: Astro, from: number, to: number, o: PanchangOpts = DEFAULT_OPTS) {
  const out: { rashi: number; instant: number }[] = [];
  for (let r = 0; r < 12; r++) for (const t of A.siderealSunLonTimes(r * 30, from, to, o.ayanamsa)) out.push({ rashi: r, instant: t });
  return out.sort((a, b) => a.instant - b.instant);
}

export type SolarDate = {
  /** Sign the sun entered to start this month: 0 = Mesha. */
  rashi: number;
  /** Day of the solar month, 1-32. */
  date: number;
  start: number;
  /** First day of the next month. */
  next: number;
  instant: number;
};

const solarCache = new Map<string, { rashi: number; start: number; instant: number }[]>();
function starts(A: Astro, gy: number, spot: Spot, rule: SolarRule, o: PanchangOpts) {
  const key = `${gy}|${rule}|${spot.lat.toFixed(3)}|${spot.lng.toFixed(3)}|${spot.tz}|${o.ayanamsa}|${o.sunrise}`;
  let v = solarCache.get(key);
  if (!v) {
    v = sankrantisBetween(A, dayFromYmd(gy, 1, 1) - 40 * DAY, dayFromYmd(gy + 1, 1, 1) + 40 * DAY, o).map((s) => ({ rashi: s.rashi, start: sankrantiStart(A, s.instant, spot, rule, o), instant: s.instant }));
    if (solarCache.size > 60) solarCache.clear();
    solarCache.set(key, v);
  }
  return v;
}

/** The regional solar date of a civil day. */
export function solarDate(A: Astro, day: number, spot: Spot, rule: SolarRule, o: PanchangOpts = DEFAULT_OPTS): SolarDate {
  const gy = new Date(day).getUTCFullYear();
  const list = starts(A, gy, spot, rule, o);
  let i = list.length - 1;
  while (i > 0 && list[i].start > day) i--;
  const cur = list[i];
  const nxt = list[i + 1] ?? { start: cur.start + 31 * DAY };
  return { rashi: cur.rashi, date: Math.round((day - cur.start) / DAY) + 1, start: cur.start, next: nxt.start, instant: cur.instant };
}

/** First day of the solar month that begins with `rashi` in a Gregorian year (NaN if none). */
export function solarMonthStart(A: Astro, gy: number, rashi: number, spot: Spot, rule: SolarRule, o: PanchangOpts = DEFAULT_OPTS) {
  const s = starts(A, gy, spot, rule, o).find((x) => x.rashi === rashi && new Date(x.start).getUTCFullYear() === gy);
  return s ? s.start : NaN;
}

// ---- Bangladesh revised Bengali calendar (fixed, Gregorian-aligned since the 2019 revision) ----

/**
 * Bangla Academy calendar: 1 Boishakh = 14 April; Boishakh to Ashwin have 31 days, Kartik to Chaitra 30, except
 * Falgun with 29 (30 in a Gregorian leap year). Year = Gregorian - 593 from 14 April.
 */
export function bangladeshDate(day: number) {
  const g = new Date(day);
  const gy = g.getUTCFullYear();
  const ny = dayFromYmd(gy, 4, 14);
  const startY = day >= ny ? gy : gy - 1;
  let rest = Math.round((day - dayFromYmd(startY, 4, 14)) / DAY);
  const leap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const lens = [31, 31, 31, 31, 31, 31, 30, 30, 30, 30, leap(startY + 1) ? 30 : 29, 30];
  let m = 0;
  while (m < 11 && rest >= lens[m]) rest -= lens[m++];
  return { year: startY - 593, month: m, date: rest + 1, monthLength: lens[m] };
}
