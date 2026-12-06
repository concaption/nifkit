// Sun and moon astronomy for the faith and calendar tools, on astronomy-engine 2.1.19 (MIT, validated
// against JPL and NOVAS). The library (about 45 KB gzip) is loaded on demand: nothing is fetched until
// a tool calls `loadAstro()` (or the `useAstro()` hook in ./useAstro).
//
//   const A = await loadAstro();
//   const s = A.sunEvents(day, place);                    // sunrise, sunset, noon, twilights (UTC ms)
//   const z = A.sunEvents(day, place, { limb: "center", refraction: false }); // a "disc centre" sunrise
//   A.moonPhaseAt(Date.now())                              // { angle, illum, age, phase }
//   A.seasons(2027), A.newMoons(from, to), A.solarTerms(2027), A.siderealSunLon(ms, "lahiri")
//
// Every instant is UTC milliseconds; NaN means "does not happen" (polar day or night, no moonrise).
// Days are local calendar days of the place's IANA zone (see ./zone).
import type * as AE from "astronomy-engine";
import { DAY, dayFromYmd, localMidnight } from "./zone";

/** Where to calculate: latitude/longitude in degrees (east and north positive), IANA zone, metres above sea level. */
export type Spot = { lat: number; lng: number; tz: string; elev?: number };

/**
 * When the sun counts as "up". Defaults: upper limb, standard refraction (34'), no horizon dip, which is the
 * NOAA / almanac sunrise. Communities differ (Drik panchangs: upper limb; some traditional panchangs: disc
 * centre without refraction; netz: upper limb with refraction), so tools expose this as a setting.
 */
export type SunDef = {
  limb?: "upper" | "center" | "lower";
  /** true = 34 arcminutes (standard), false = none, number = arcminutes. */
  refraction?: boolean | number;
  /** Lower the horizon for an observer above the surroundings (uses Spot.elev). */
  dip?: boolean;
};

export type SunDay = {
  rise: number;
  set: number;
  noon: number;
  /** Geometric altitude of the sun's centre at solar noon, degrees. */
  noonAlt: number;
  civilDawn: number;
  civilDusk: number;
  nauticalDawn: number;
  nauticalDusk: number;
  astroDawn: number;
  astroDusk: number;
  /** Morning golden hour ends / evening golden hour starts (sun 6 degrees high). */
  goldenAmEnd: number;
  goldenPmStart: number;
  /** Blue hour edges (sun 4 degrees below the horizon); blue hour is between dawn -6 and -4, dusk -4 and -6. */
  blueAmEnd: number;
  bluePmStart: number;
  /** Sun above the horizon all day ("day") or below all day ("night"), else null. */
  polar: "day" | "night" | null;
  /** Milliseconds between rise and set (24 h in polar day, 0 in polar night). */
  length: number;
};

export type MoonDay = { rise: number; set: number; transit: number; transitAlt: number };
export type PhaseName = "new" | "waxingCrescent" | "firstQuarter" | "waxingGibbous" | "full" | "waningGibbous" | "lastQuarter" | "waningCrescent";
export type MoonPhase = {
  /** Moon minus sun ecliptic longitude, 0-360 (0 new, 90 first quarter, 180 full, 270 last quarter). */
  angle: number;
  /** Lit fraction of the disc, 0-1. */
  illum: number;
  /** Days since the last new moon. */
  age: number;
  phase: PhaseName;
};
/** quarter: 0 new moon, 1 first quarter, 2 full moon, 3 last quarter. */
export type Quarter = { quarter: 0 | 1 | 2 | 3; ms: number };
export type Seasons = { marEquinox: number; junSolstice: number; sepEquinox: number; decSolstice: number };
export type Ayanamsa = "lahiri" | "raman" | "kp" | "fagan";
export type SolarTerm = { index: number; lon: number; ms: number };

export const SYNODIC_MONTH = 29.530588853;
export const SUN_RADIUS_DEG_1AU = 959.63 / 3600;

/**
 * Ayanamsa epochs (Julian date, degrees at that date), the values Swiss Ephemeris uses. Advanced by the
 * IAU 2006 general precession in longitude. Lahiri is the Indian government (Chitrapaksha) standard.
 */
const AYANAMSA: Record<Ayanamsa, [number, number]> = {
  lahiri: [2435553.5, 23.250182778 - 0.004658035],
  raman: [2415020.0, 360 - 338.98556],
  kp: [2415020.0, 360 - 337.636111],
  fagan: [2433282.42346, 24.042044444],
};

/** Ayanamsa (degrees) at an instant: sidereal = tropical - ayanamsa. Pure maths, no library needed. */
export function ayanamsa(ms: number, kind: Ayanamsa = "lahiri") {
  const [jd0, a0] = AYANAMSA[kind];
  const p = (jd: number) => {
    const T = (jd - 2451545.0) / 36525;
    return (5028.796195 * T + 1.1054348 * T * T) / 3600;
  };
  return a0 + p(ms / DAY + 2440587.5) - p(jd0);
}

export const norm360 = (x: number) => ((x % 360) + 360) % 360;

/** Chinese / East Asian names of the 24 solar terms, indexed by sun longitude / 15 (0 = Spring Equinox). */
export const SOLAR_TERMS_ZH = ["春分", "清明", "谷雨", "立夏", "小满", "芒种", "夏至", "小暑", "大暑", "立秋", "处暑", "白露", "秋分", "寒露", "霜降", "立冬", "小雪", "大雪", "冬至", "小寒", "大寒", "立春", "雨水", "惊蛰"];
/** Pinyin keys of the same terms (use as translation keys). */
export const SOLAR_TERM_KEYS = ["chunfen", "qingming", "guyu", "lixia", "xiaoman", "mangzhong", "xiazhi", "xiaoshu", "dashu", "liqiu", "chushu", "bailu", "qiufen", "hanlu", "shuangjiang", "lidong", "xiaoxue", "daxue", "dongzhi", "xiaohan", "dahan", "lichun", "yushui", "jingzhe"];

export type Astro = ReturnType<typeof make>;

let loading: Promise<Astro> | null = null;
/** Load astronomy-engine once (dynamic import) and return the helpers below. */
export function loadAstro(): Promise<Astro> {
  if (!loading) loading = import("astronomy-engine").then(make).catch((e) => ((loading = null), Promise.reject(e)));
  return loading;
}

function make(A: typeof AE) {
  const at = (ms: number) => new Date(ms);
  const ms = (t: AE.AstroTime | null | undefined) => (t ? t.date.getTime() : NaN);
  const obs = (p: Spot) => new A.Observer(p.lat, p.lng, p.elev ?? 0);

  /** Target altitude of the sun's centre (degrees, geometric) for a rise/set definition. */
  function sunTarget(p: Spot, def: SunDef = {}, atMs = Date.now()) {
    const limb = def.limb ?? "upper";
    const refr = def.refraction === undefined || def.refraction === true ? 34 / 60 : def.refraction === false ? 0 : def.refraction / 60;
    const sd = limb === "center" ? 0 : SUN_RADIUS_DEG_1AU / A.Equator(A.Body.Sun, at(atMs), obs(p), true, true).dist;
    const dip = def.dip && (p.elev ?? 0) > 0 ? 0.0347 * Math.sqrt(p.elev ?? 0) : 0;
    return -refr - dip - (limb === "upper" ? sd : limb === "lower" ? -sd : 0);
  }

  /** First time in [start, end) the sun's centre crosses `alt` (dir +1 rising, -1 setting). */
  function sunCross(p: Spot, alt: number, dir: 1 | -1, start: number, end: number) {
    const t = ms(A.SearchAltitude(A.Body.Sun, obs(p), dir, at(start), (end - start) / DAY, alt));
    return t < end ? t : NaN;
  }

  /** Sunrise, sunset, solar noon, twilights, golden and blue hour for a local calendar day. */
  function sunEvents(day: number, p: Spot, def: SunDef = {}): SunDay {
    const start = localMidnight(day, p.tz);
    const end = localMidnight(day + DAY, p.tz);
    const o = obs(p);
    const he = A.SearchHourAngle(A.Body.Sun, o, 0, at(start), +1);
    const noon = ms(he.time);
    const eq = A.Equator(A.Body.Sun, he.time, o, true, true);
    const noonAlt = A.Horizon(he.time, o, eq.ra, eq.dec).altitude;
    const target = sunTarget(p, def, noon);
    const pair = (alt: number) => [sunCross(p, alt, 1, start, end), sunCross(p, alt, -1, start, end)] as const;
    const [rise, set] = pair(target);
    const [civilDawn, civilDusk] = pair(-6);
    const [nauticalDawn, nauticalDusk] = pair(-12);
    const [astroDawn, astroDusk] = pair(-18);
    const [goldenAmEnd, goldenPmStart] = pair(6);
    const [blueAmEnd, bluePmStart] = pair(-4);
    let polar: SunDay["polar"] = null;
    if (!Number.isFinite(rise) && !Number.isFinite(set)) {
      // No crossing at all: up all day if the sun is above the horizon at noon and at midnight.
      const mid = (start + end) / 2;
      polar = noonAlt > target && sunPosition(mid - 43200000, p, false).alt > target ? "day" : noonAlt > target ? null : "night";
    }
    let length = 0;
    if (polar === "day") length = end - start;
    else if (Number.isFinite(rise) && Number.isFinite(set)) length = set > rise ? set - rise : end - rise + (set - start);
    else if (Number.isFinite(rise)) length = end - rise;
    else if (Number.isFinite(set)) length = set - start;
    return { rise, set, noon: noon < end ? noon : NaN, noonAlt, civilDawn, civilDusk, nauticalDawn, nauticalDusk, astroDawn, astroDusk, goldenAmEnd, goldenPmStart, blueAmEnd, bluePmStart, polar, length };
  }

  /** Times the sun's centre is at a given geometric altitude on a local day (e.g. -16.1 for alot hashachar). */
  function sunAltitudeTimes(day: number, p: Spot, alt: number) {
    const start = localMidnight(day, p.tz);
    const end = localMidnight(day + DAY, p.tz);
    return { rising: sunCross(p, alt, 1, start, end), setting: sunCross(p, alt, -1, start, end) };
  }

  /** Only sunrise and sunset with a chosen definition (cheaper than sunEvents). */
  function sunRiseSet(day: number, p: Spot, def: SunDef = {}) {
    const start = localMidnight(day, p.tz);
    const end = localMidnight(day + DAY, p.tz);
    const target = sunTarget(p, def, (start + end) / 2);
    return { rise: sunCross(p, target, 1, start, end), set: sunCross(p, target, -1, start, end) };
  }

  /** Sun altitude and azimuth (degrees; azimuth from north, clockwise) at an instant. Refraction on by default. */
  function sunPosition(t: number, p: Spot, refraction = true) {
    const o = obs(p);
    const eq = A.Equator(A.Body.Sun, at(t), o, true, true);
    const h = A.Horizon(at(t), o, eq.ra, eq.dec, refraction ? "normal" : undefined);
    return { alt: h.altitude, az: h.azimuth, distAu: eq.dist };
  }

  /** Moon altitude, azimuth (degrees), distance (km) and lit fraction at an instant. */
  function moonPosition(t: number, p: Spot) {
    const o = obs(p);
    const eq = A.Equator(A.Body.Moon, at(t), o, true, true);
    const h = A.Horizon(at(t), o, eq.ra, eq.dec, "normal");
    return { alt: h.altitude, az: h.azimuth, distKm: eq.dist * A.KM_PER_AU, illum: A.Illumination(A.Body.Moon, at(t)).phase_fraction };
  }

  /** Moonrise, moonset and transit (upper culmination) within a local day; NaN when it does not happen that day. */
  function moonEvents(day: number, p: Spot): MoonDay {
    const start = localMidnight(day, p.tz);
    const end = localMidnight(day + DAY, p.tz);
    const o = obs(p);
    const lim = (end - start) / DAY;
    const r = ms(A.SearchRiseSet(A.Body.Moon, o, +1, at(start), lim));
    const s = ms(A.SearchRiseSet(A.Body.Moon, o, -1, at(start), lim));
    const he = A.SearchHourAngle(A.Body.Moon, o, 0, at(start), +1);
    const tr = ms(he.time);
    return { rise: r < end ? r : NaN, set: s < end ? s : NaN, transit: tr < end ? tr : NaN, transitAlt: he.hor.altitude };
  }

  /** Moon phase at an instant. */
  function moonPhaseAt(t: number): MoonPhase {
    const angle = A.MoonPhase(at(t));
    const illum = A.Illumination(A.Body.Moon, at(t)).phase_fraction;
    const prev = ms(A.SearchMoonPhase(0, at(t), -32));
    const age = Number.isFinite(prev) ? (t - prev) / DAY : (angle / 360) * SYNODIC_MONTH;
    return { angle, illum, age, phase: phaseName(angle) };
  }

  /** New moons, quarters and full moons with instants in [from, to). */
  function moonQuarters(from: number, to: number): Quarter[] {
    const out: Quarter[] = [];
    let q = A.SearchMoonQuarter(at(from));
    while (ms(q.time) < to) {
      out.push({ quarter: q.quarter as Quarter["quarter"], ms: ms(q.time) });
      q = A.NextMoonQuarter(q);
    }
    return out;
  }

  /** Instants when the moon reaches a phase angle (0 new, 180 full, any 0-360) in [from, to). */
  function phaseTimes(angle: number, from: number, to: number) {
    const out: number[] = [];
    let t = from;
    for (;;) {
      const f = ms(A.SearchMoonPhase(angle, at(t), (to - t) / DAY + 1));
      if (!(f < to)) break;
      out.push(f);
      t = f + DAY;
    }
    return out;
  }
  const newMoons = (from: number, to: number) => phaseTimes(0, from, to);
  const fullMoons = (from: number, to: number) => phaseTimes(180, from, to);

  /** Equinoxes and solstices of a Gregorian year. */
  function seasons(year: number): Seasons {
    const s = A.Seasons(year);
    return { marEquinox: ms(s.mar_equinox), junSolstice: ms(s.jun_solstice), sepEquinox: ms(s.sep_equinox), decSolstice: ms(s.dec_solstice) };
  }

  /** Apparent geocentric ecliptic longitude of the sun (tropical, of date), degrees. */
  const sunLon = (t: number) => A.SunPosition(at(t)).elon;
  /** Geocentric ecliptic longitude of the moon (tropical, of date), degrees. */
  const moonLon = (t: number) => A.EclipticGeoMoon(at(t)).lon;
  const siderealSunLon = (t: number, k: Ayanamsa = "lahiri") => norm360(sunLon(t) - ayanamsa(t, k));
  const siderealMoonLon = (t: number, k: Ayanamsa = "lahiri") => norm360(moonLon(t) - ayanamsa(t, k));

  /** Instants in [from, to) when the tropical sun longitude equals `lon`. */
  function sunLonTimes(lon: number, from: number, to: number) {
    const out: number[] = [];
    let t = from;
    while (t < to) {
      // Estimate from the mean motion, then let the library refine inside a short window (a long
      // window makes its root finder fail on the 360-degree wrap).
      const est = t + (norm360(lon - sunLon(t)) / 0.98565) * DAY;
      const s = Math.max(t, est - 4 * DAY);
      const f = ms(A.SearchSunLongitude(norm360(lon), at(s), (est + 4 * DAY - s) / DAY));
      if (!Number.isFinite(f)) {
        t = est + 4 * DAY;
        continue;
      }
      if (!(f < to)) break;
      if (f >= from) out.push(f);
      t = f + 300 * DAY;
    }
    return out;
  }

  /** Instants in [from, to) when the sidereal sun longitude equals `lon` (a sankranti when lon is a multiple of 30). */
  function siderealSunLonTimes(lon: number, from: number, to: number, k: Ayanamsa = "lahiri") {
    // Ayanamsa changes by about 50" a year, so solve on the tropical longitude and correct twice.
    const out: number[] = [];
    for (const g of sunLonTimes(lon + ayanamsa(from, k), from - 5 * DAY, to + 5 * DAY)) {
      let t = g;
      for (let i = 0; i < 3; i++) {
        const err = norm360(siderealSunLon(t, k) - lon + 180) - 180;
        t -= (err / 0.9856) * DAY;
      }
      if (t >= from && t < to) out.push(t);
    }
    return out;
  }

  /** The 24 solar terms of a Gregorian year (UTC), sorted by time. index = lon / 15 (0 = Spring Equinox, 21 = Lichun). */
  function solarTerms(year: number): SolarTerm[] {
    const start = dayFromYmd(year, 1, 1);
    const end = dayFromYmd(year + 1, 1, 1);
    const out: SolarTerm[] = [];
    for (let i = 0; i < 24; i++) for (const t of sunLonTimes(i * 15, start, end)) out.push({ index: i, lon: i * 15, ms: t });
    return out.sort((a, b) => a.ms - b.ms);
  }

  return {
    lib: A,
    sunTarget,
    sunEvents,
    sunRiseSet,
    sunAltitudeTimes,
    sunPosition,
    moonPosition,
    moonEvents,
    moonPhaseAt,
    moonQuarters,
    phaseTimes,
    newMoons,
    fullMoons,
    seasons,
    sunLon,
    moonLon,
    siderealSunLon,
    siderealMoonLon,
    sunLonTimes,
    siderealSunLonTimes,
    solarTerms,
  };
}

/** Phase name for a moon-sun elongation: the four principal phases cover +-6 degrees (about half a day). */
export function phaseName(angle: number): PhaseName {
  const a = norm360(angle);
  if (a < 6 || a >= 354) return "new";
  if (a < 84) return "waxingCrescent";
  if (a < 96) return "firstQuarter";
  if (a < 174) return "waxingGibbous";
  if (a < 186) return "full";
  if (a < 264) return "waningGibbous";
  if (a < 276) return "lastQuarter";
  return "waningCrescent";
}
