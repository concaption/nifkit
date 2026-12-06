// A small lunar-day (tithi) engine for festival dates in the Jain and interfaith tools. Built on the shared
// astronomy core (./_faith/astro and the amanta month list in ./_faith/lunisolar); no panchang library.
//
//   const P = makePanchang(astro, { lat: 28.61, lng: 77.21, tz: "Asia/Kolkata" });
//   P.tithiDay(2026, 6, 29, "sunset")   // Ashvin (amanta) Amavasya prevailing at sunset: Diwali
//   P.dayInfo(day)                       // tithi at sunrise, amanta month, adhika, paksha
//
// Months are amanta (new moon to new moon), 0 = Chaitra. Tithi 0-14 = Shukla 1 to Purnima,
// 15-29 = Krishna 1 to Amavasya. Festival rules pick the civil day on which the tithi prevails at a
// time of day (sunrise, midday, aparahna, sunset or midnight), the first such day when it covers two,
// and the day the tithi starts when it touches none (kshaya). Regional panchangs can differ by a day.
import type { Astro, Spot } from "../_faith/astro";
import { amantaMonths, type AmantaMonth } from "../_faith/lunisolar";
import { norm360 } from "../_faith/astro";
import { DAY, dayFromYmd, dayOf, localMidnight } from "../_faith/zone";

export type TithiRule = "sunrise" | "midday" | "aparahna" | "sunset" | "midnight";
export type DayInfo = { day: number; rise: number; set: number; tithi: number; month: number; adhika: boolean; paksha: "shukla" | "krishna" };

export const TITHI_NAMES = ["Pratipada", "Dvitiya", "Tritiya", "Chaturthi", "Panchami", "Shashthi", "Saptami", "Ashtami", "Navami", "Dashami", "Ekadashi", "Dvadashi", "Trayodashi", "Chaturdashi"];
/** Tithi name: index 0-29 (14 = Purnima, 29 = Amavasya). */
export const tithiName = (i: number) => (i === 14 ? "Purnima" : i === 29 ? "Amavasya" : TITHI_NAMES[i % 15]);
/** Plain-Latin month names (0 = Chaitra) for UI text. */
export const MONTHS_LATIN = ["Chaitra", "Vaishakha", "Jyeshtha", "Ashadha", "Shravana", "Bhadrapada", "Ashvin", "Kartika", "Margashirsha", "Pausha", "Magha", "Phalguna"];

export function makePanchang(A: Astro, spot: Spot) {
  const monthCache = new Map<number, AmantaMonth[]>();
  /** Amanta months whose new moon falls in Gregorian year gy (plus a margin), cached per year. */
  const monthsOf = (gy: number) => {
    let m = monthCache.get(gy);
    if (!m) {
      m = amantaMonths(A, dayFromYmd(gy, 1, 1) - 60 * DAY, dayFromYmd(gy + 1, 1, 1) + 30 * DAY);
      monthCache.set(gy, m);
    }
    return m;
  };
  const sunCache = new Map<number, { rise: number; set: number }>();
  const sun = (day: number) => {
    let s = sunCache.get(day);
    if (!s) {
      s = A.sunRiseSet(day, spot, { limb: "upper", refraction: true });
      if (!Number.isFinite(s.rise)) s = { rise: localMidnight(day, spot.tz) + 6 * 3600000, set: localMidnight(day, spot.tz) + 18 * 3600000 };
      sunCache.set(day, s);
    }
    return s;
  };
  const elong = (ms: number) => norm360(A.moonLon(ms) - A.sunLon(ms));

  /** Instant the elongation reaches `deg` inside a month (0 < deg < 360). */
  function elongTime(m: AmantaMonth, deg: number) {
    if (deg <= 0) return m.start;
    if (deg >= 360) return m.end;
    let lo = m.start;
    let hi = m.end;
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2;
      let e = elong(mid);
      if (mid - m.start < 3 * DAY && e > 300) e -= 360;
      if (m.end - mid < 3 * DAY && e < 60) e += 360;
      if (e < deg) lo = mid;
      else hi = mid;
    }
    return (lo + hi) / 2;
  }

  /** The amanta month containing an instant. */
  function monthAt(ms: number): AmantaMonth | null {
    const gy = new Date(ms).getUTCFullYear();
    for (const y of [gy, gy - 1, gy + 1]) {
      const hit = monthsOf(y).find((m) => ms >= m.start && ms < m.end);
      if (hit) return hit;
    }
    return null;
  }

  /** Time of day a rule tests on a civil day. */
  function probe(day: number, rule: TithiRule) {
    const s = sun(day);
    switch (rule) {
      case "sunrise":
        return s.rise;
      case "sunset":
        return s.set;
      case "midday":
        return (s.rise + s.set) / 2;
      case "aparahna":
        return s.rise + (s.set - s.rise) * 0.7;
      case "midnight":
        return (s.set + sun(day + DAY).rise) / 2;
    }
  }

  /** Start and end of tithi `t` in the regular (not adhika) amanta month `index` whose tithi falls in year gy. */
  function tithiSpan(gy: number, index: number, t: number) {
    const ms = [...monthsOf(gy - 1), ...monthsOf(gy)].filter((m, i, a) => m.index === index && !m.adhika && a.findIndex((x) => x.start === m.start) === i);
    for (const m of ms) {
      const start = elongTime(m, t * 12);
      const end = elongTime(m, (t + 1) * 12);
      const d0 = dayOf(start, spot.tz);
      if (new Date(d0).getUTCFullYear() === gy || new Date(dayOf(end, spot.tz)).getUTCFullYear() === gy) return { start, end, month: m };
    }
    return null;
  }

  /** Civil day for tithi t of amanta month `index` in Gregorian year gy under a rule (null if none that year). */
  function tithiDay(gy: number, index: number, t: number, rule: TithiRule = "sunrise"): number | null {
    const sp = tithiSpan(gy, index, t);
    if (!sp) return null;
    const first = dayOf(sp.start, spot.tz) - DAY;
    const last = dayOf(sp.end, spot.tz);
    for (let d = first; d <= last; d += DAY) {
      const p = probe(d, rule);
      if (p >= sp.start && p < sp.end) return new Date(d).getUTCFullYear() === gy ? d : null;
    }
    // Kshaya: the tithi misses every probe time; fall back to the sunrise rule, then the day it starts.
    if (rule !== "sunrise") return tithiDay(gy, index, t, "sunrise");
    const d = dayOf(sp.start, spot.tz);
    return new Date(d).getUTCFullYear() === gy ? d : null;
  }

  /** Holika Dahan: Phalguna Purnima at sunset; moved to the next day when Bhadra (the first half of the
   * Purnima) covers the evening and lasts past midnight. Holi (colours) is the day after. */
  function holikaDahan(gy: number): number | null {
    const sp = tithiSpan(gy, 11, 14);
    if (!sp) return null;
    let d = tithiDay(gy, 11, 14, "sunset");
    if (d === null) return null;
    const bhadraEnd = elongTime(sp.month, 174);
    if (sun(d).set < bhadraEnd && bhadraEnd > localMidnight(d + DAY, spot.tz)) d += DAY;
    return d;
  }

  /** Raksha Bandhan: Shravana Purnima at aparahna, or the next sunrise when Bhadra covers that aparahna. */
  function rakshaBandhan(gy: number): number | null {
    const sp = tithiSpan(gy, 4, 14);
    const d = tithiDay(gy, 4, 14, "aparahna");
    if (!sp || d === null) return d;
    return probe(d, "aparahna") < elongTime(sp.month, 174) ? tithiDay(gy, 4, 14, "sunrise") : d;
  }

  /** Day of a sidereal sankranti (sun entering rashi r, 0 = Mesha); after sunset it counts for the next day. */
  function sankrantiDay(gy: number, rashi: number): number | null {
    const from = dayFromYmd(gy, 1, 1);
    const t = A.siderealSunLonTimes(rashi * 30, from, dayFromYmd(gy + 1, 1, 1), "lahiri")[0];
    if (!Number.isFinite(t)) return null;
    const d = dayOf(t, spot.tz);
    return t > sun(d).set ? d + DAY : d;
  }

  function dayInfo(day: number): DayInfo {
    const s = sun(day);
    const tithi = Math.floor(elong(s.rise) / 12);
    const m = monthAt(s.rise);
    return { day, rise: s.rise, set: s.set, tithi, month: m?.index ?? 0, adhika: !!m?.adhika, paksha: tithi < 15 ? "shukla" : "krishna" };
  }

  return { monthsOf, monthAt, tithiSpan, tithiDay, holikaDahan, rakshaBandhan, sankrantiDay, dayInfo, sun, elong };
}
export type Panchang = ReturnType<typeof makePanchang>;
