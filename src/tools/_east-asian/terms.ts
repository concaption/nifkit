// Solar terms (jieqi) dated in a time zone, cached per year and zone, and the term-based helpers the
// tools share: the Lichun instant (zodiac and bazi year boundary) and the solar month (jie) of an instant.
import type { Astro, SolarTerm } from "../_faith/astro";
import { dayOf } from "../_faith/zone";

const byYear = new Map<number, SolarTerm[]>();
/** The 24 terms of Gregorian year y (UTC instants), cached. */
export function yearTerms(A: Astro, y: number): SolarTerm[] {
  let v = byYear.get(y);
  if (!v) byYear.set(y, (v = A.solarTerms(y)));
  return v;
}

const dayMaps = new Map<string, Map<number, SolarTerm>>();
/** Map from local day number to the term that starts on it, for Gregorian year y in zone tz. */
export function termDays(A: Astro, y: number, tz: string) {
  const key = `${y}|${tz}`;
  let m = dayMaps.get(key);
  if (!m) {
    m = new Map();
    for (const t of [...yearTerms(A, y - 1), ...yearTerms(A, y), ...yearTerms(A, y + 1)]) {
      const d = dayOf(t.ms, tz);
      if (new Date(d).getUTCFullYear() === y) m.set(d, t);
    }
    dayMaps.set(key, m);
  }
  return m;
}

/** Lichun (start of spring, sun at 315 degrees) of Gregorian year y. */
export const lichun = (A: Astro, y: number) => yearTerms(A, y).find((t) => t.index === 21)!.ms;

/**
 * Solar (jie) month of an instant for the month pillar: 0 = 寅 month (from Lichun), ... 11 = 丑 month,
 * plus the "solar year" (the Gregorian year whose Lichun opened it).
 */
export function solarMonth(A: Astro, ms: number) {
  const y = new Date(ms).getUTCFullYear();
  // Jie terms: sun longitude 315 + 30k (Lichun, Jingzhe, Qingming, Lixia, ...).
  const jie: { ms: number; k: number; y: number }[] = [];
  for (const yy of [y - 1, y, y + 1])
    for (const t of yearTerms(A, yy)) {
      const off = (t.lon - 315 + 360) % 360;
      if (off % 30 === 0) jie.push({ ms: t.ms, k: off / 30, y: yy });
    }
  jie.sort((a, b) => a.ms - b.ms);
  let cur = jie[0];
  for (const j of jie) if (j.ms <= ms) cur = j;
  // The solar year starts at Lichun (k = 0); months k = 11 (Xiaohan) belong to the previous solar year.
  const lc = lichun(A, y);
  const solarYear = ms >= lc ? y : y - 1;
  return { month: cur.k, solarYear, startedAt: cur.ms };
}
