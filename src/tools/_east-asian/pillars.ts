// Stem-branch pillars of a moment (year, month, day, hour), shared by sexagenary-cycle and bazi-calculator.
// Month pillars follow the solar terms (jie); the year pillar starts at Lichun, Lunar New Year or 1 January
// depending on the convention chosen; the day pillar can change at 23:00 (zi hour) or midnight.
import type { Astro } from "../_faith/astro";
import type { Lunisolar } from "../_faith/lunisolar";
import { ganzhiDay } from "../_faith/lunisolar";
import { DAY, dayFromYmd } from "../_faith/zone";
import { cycleIndex, yearCycle } from "./cycle";
import { lichun, solarMonth } from "./terms";

export type YearRule = "lichun" | "lny" | "jan1";
export type Pillars = { year: number; month: number; day: number; hour: number; solarYear: number; hourBranch: number };

/**
 * `instant` is the real moment (UTC ms) for the year and month pillars. `civil` is the wall-clock date and
 * time ({y,m,d,h,mi}) used for the day and hour pillars: local clock time, or true solar time.
 */
export function pillarsOf(A: Astro, L: Lunisolar, instant: number, civil: { y: number; m: number; d: number; h: number; mi: number }, o: { yearRule: YearRule; ziChangesDay: boolean }): Pillars {
  const sm = solarMonth(A, instant);
  let yy: number;
  if (o.yearRule === "lichun") yy = instant >= lichun(A, civil.y) ? civil.y : civil.y - 1;
  else if (o.yearRule === "lny") {
    const day = dayFromYmd(civil.y, civil.m, civil.d);
    yy = day >= L.newYear(civil.y) ? civil.y : civil.y - 1;
  } else yy = civil.y;
  const year = yearCycle(yy);
  const ys = (((sm.solarYear - 4) % 10) + 10) % 10;
  const month = cycleIndex(((ys % 5) * 2 + 2 + sm.month) % 10, (sm.month + 2) % 12);
  let day = dayFromYmd(civil.y, civil.m, civil.d);
  if (o.ziChangesDay && civil.h >= 23) day += DAY;
  const g = ganzhiDay(day);
  const dayIdx = cycleIndex(g.stem, g.branch);
  const hb = Math.floor((civil.h + 1) / 2) % 12;
  const hs = ((g.stem % 5) * 2 + hb) % 10;
  return { year, month, day: dayIdx, hour: cycleIndex(hs, hb), solarYear: yy, hourBranch: hb };
}

/** Equation of time in minutes (apparent minus mean solar time), NOAA approximation, good to about 30 s. */
export function equationOfTime(ms: number) {
  const jd = ms / DAY + 2440587.5;
  const T = (jd - 2451545) / 36525;
  const L0 = ((280.46646 + T * (36000.76983 + 0.0003032 * T)) % 360) * (Math.PI / 180);
  const M = (357.52911 + T * (35999.05029 - 0.0001537 * T)) * (Math.PI / 180);
  const e = 0.016708634 - T * (0.000042037 + 1.267e-7 * T);
  const eps = (23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60) * (Math.PI / 180);
  const y = Math.tan(eps / 2) ** 2;
  const E = y * Math.sin(2 * L0) - 2 * e * Math.sin(M) + 4 * e * y * Math.sin(M) * Math.cos(2 * L0) - 0.5 * y * y * Math.sin(4 * L0) - 1.25 * e * e * Math.sin(2 * M);
  return (E * 180) / Math.PI * 4;
}

/** True (apparent) solar time at longitude `lng` for an instant, as a UTC-based ms whose UTC fields are the solar clock. */
export const trueSolarClock = (ms: number, lng: number) => ms + (lng * 4 + equationOfTime(ms)) * 60000;
