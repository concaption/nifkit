// Panchang core for the Hindu calendar tools, written on ../_faith/astro (astronomy-engine, MIT). No GPL code
// and no Swiss Ephemeris: tithi, karana, nakshatra, yoga, rashi, the lunar month, samvat years, the eight-part
// day (Rahu kalam, Yamaganda, Gulika), muhurtas and choghadiya are computed here.
//
//   const A = await loadAstro();
//   const p = dayPanchang(A, day, { lat, lng, tz }, DEFAULT_OPTS);   // one Hindu day (sunrise to sunrise)
//   p.tithis[0]  -> { index: 10, start, end }                       // the tithi at sunrise and when it ends
//   spansIn(A, "tithi", from, to)                                   // every tithi in a window
//
// Conventions: instants are UTC ms; a "day" is the UTC-midnight ms of the civil date (see ../_faith/zone). The
// Hindu day runs from that date's sunrise to the next sunrise. Tithi and karana use the moon-sun elongation
// (ayanamsa cancels out); nakshatra, yoga and rashi use sidereal longitudes with the chosen ayanamsa.
import { ayanamsa as ayanamsaDeg, norm360, type Astro, type Ayanamsa, type Spot, type SunDef } from "../_faith/astro";
import { amantaMonths, type AmantaMonth } from "../_faith/lunisolar";
import { DAY, dayFromYmd, dayOf, localMidnight, ymdFromDay, ymdIn } from "../_faith/zone";
import { CHOGHADIYA, type ChoghadiyaName } from "./names";

export type SunriseId = "drik" | "center" | "centerNoRefr";
/** Sunrise definitions offered by the tools. "drik": upper limb with refraction (Drik Panchang and most modern panchangs). */
export const SUNRISE_DEFS: Record<SunriseId, SunDef> = {
  drik: { limb: "upper", refraction: true },
  center: { limb: "center", refraction: true },
  centerNoRefr: { limb: "center", refraction: false },
};
export type MonthSystem = "amanta" | "purnimanta";
export type PanchangOpts = { ayanamsa: Ayanamsa; sunrise: SunriseId };
export const DEFAULT_OPTS: PanchangOpts = { ayanamsa: "lahiri", sunrise: "drik" };

export type Kind = "tithi" | "karana" | "nakshatra" | "yoga" | "moonRashi" | "sunRashi";
export type Span = { index: number; start: number; end: number };

type ElDef = { seg: number; n: number; speed: number; f: (A: Astro, t: number, k: Ayanamsa) => number };
const NAK = 360 / 27;
const EL: Record<Kind, ElDef> = {
  tithi: { seg: 12, n: 30, speed: 12.19, f: (A, t) => norm360(A.moonLon(t) - A.sunLon(t)) },
  karana: { seg: 6, n: 60, speed: 12.19, f: (A, t) => norm360(A.moonLon(t) - A.sunLon(t)) },
  nakshatra: { seg: NAK, n: 27, speed: 13.18, f: (A, t, k) => A.siderealMoonLon(t, k) },
  yoga: { seg: NAK, n: 27, speed: 14.17, f: (A, t, k) => norm360(A.siderealMoonLon(t, k) + A.siderealSunLon(t, k)) },
  moonRashi: { seg: 30, n: 12, speed: 13.18, f: (A, t, k) => A.siderealMoonLon(t, k) },
  sunRashi: { seg: 30, n: 12, speed: 0.9856, f: (A, t, k) => A.siderealSunLon(t, k) },
};

const wrap180 = (x: number) => norm360(x + 180) - 180;

/** Instant near `guess` when f equals `target` (degrees, mod 360). Secant iteration; about 0.1 s precision. */
function cross(A: Astro, d: ElDef, k: Ayanamsa, target: number, guess: number) {
  let t0 = guess;
  let e0 = wrap180(target - d.f(A, t0, k));
  let t1 = t0 + (e0 / d.speed) * DAY;
  for (let i = 0; i < 12; i++) {
    const e1 = wrap180(target - d.f(A, t1, k));
    if (Math.abs(e1) < 2e-6 * d.speed) return t1;
    const slope = (e0 - e1) / (t1 - t0); // degrees per ms (target - f decreases as f grows)
    const next = slope > 0 && Number.isFinite(slope) ? t1 + e1 / slope : t1 + (e1 / d.speed) * DAY;
    t0 = t1;
    e0 = e1;
    t1 = next;
  }
  return t1;
}

/** The element (tithi, nakshatra...) in force at an instant, with its start and end. */
export function spanAt(A: Astro, kind: Kind, t: number, k: Ayanamsa = "lahiri"): Span {
  const d = EL[kind];
  const v = d.f(A, t, k);
  const index = Math.floor(v / d.seg) % d.n;
  const lo = index * d.seg;
  const hi = (index + 1) * d.seg;
  const start = cross(A, d, k, lo, t - ((v - lo) / d.speed) * DAY);
  const end = cross(A, d, k, hi % 360, t + ((hi - v) / d.speed) * DAY);
  return { index, start, end };
}

/** Every span of an element that overlaps [from, to), in order. */
export function spansIn(A: Astro, kind: Kind, from: number, to: number, k: Ayanamsa = "lahiri"): Span[] {
  const d = EL[kind];
  const out: Span[] = [];
  let s = spanAt(A, kind, from, k);
  out.push(s);
  while (s.end < to) {
    const index = (s.index + 1) % d.n;
    const end = cross(A, d, k, (((index + 1) * d.seg) % 360), s.end + (d.seg / d.speed) * DAY);
    s = { index, start: s.end, end };
    out.push(s);
    if (out.length > 5000) break;
  }
  return out;
}

/** Index of an element at an instant (no end-time search). */
export function indexAt(A: Astro, kind: Kind, t: number, k: Ayanamsa = "lahiri") {
  const d = EL[kind];
  return Math.floor(d.f(A, t, k) / d.seg) % d.n;
}

// ---- Sunrise (cached) ----

const riseCache = new Map<string, { rise: number; set: number; polar: boolean }>();
/** Sunrise and sunset of a civil day. In polar day or night, falls back to 06:00 and 18:00 local and flags it. */
export function riseSet(A: Astro, day: number, spot: Spot, sunrise: SunriseId = "drik") {
  const key = `${day}|${spot.lat.toFixed(4)}|${spot.lng.toFixed(4)}|${spot.tz}|${sunrise}`;
  let v = riseCache.get(key);
  if (!v) {
    const r = A.sunRiseSet(day, spot, SUNRISE_DEFS[sunrise]);
    const mid = localMidnight(day, spot.tz);
    const polar = !Number.isFinite(r.rise) || !Number.isFinite(r.set);
    v = { rise: Number.isFinite(r.rise) ? r.rise : mid + 6 * 3600000, set: Number.isFinite(r.set) ? r.set : mid + 18 * 3600000, polar };
    if (riseCache.size > 4000) riseCache.clear();
    riseCache.set(key, v);
  }
  return v;
}

/** The civil day whose Hindu day (sunrise to next sunrise) contains instant t. */
export function hinduDayOf(A: Astro, t: number, spot: Spot, sunrise: SunriseId = "drik") {
  const d = dayOf(t, spot.tz);
  return t < riseSet(A, d, spot, sunrise).rise ? d - DAY : d;
}

// ---- Lunar months, years ----

const monthCache = new Map<string, AmantaMonth[]>();
function monthsOfYear(A: Astro, gy: number, k: Ayanamsa) {
  const key = `${gy}|${k}`;
  let v = monthCache.get(key);
  if (!v) {
    v = amantaMonths(A, dayFromYmd(gy, 1, 1), dayFromYmd(gy + 1, 1, 1), k);
    monthCache.set(key, v);
  }
  return v;
}

export type Masa = {
  /** Amanta month 0 = Chaitra ... 11 = Phalguna, and whether it is adhika (leap). */
  amanta: number;
  adhika: boolean;
  /** The same day's month in purnimanta reckoning (dark half named after the next month). */
  purnimanta: number;
  purnimantaAdhika: boolean;
  /** Month skipped (kshaya) when this month has two sankrantis, else -1. */
  kshaya: number;
  start: number;
  end: number;
};

/** Lunar month containing an instant (normally the day's sunrise). */
export function masaAt(A: Astro, t: number, k: Ayanamsa = "lahiri"): Masa {
  const gy = ymdIn(t, "UTC").y;
  const list = [...monthsOfYear(A, gy - 1, k), ...monthsOfYear(A, gy, k)];
  const m = list.find((x) => t >= x.start && t < x.end) ?? list[list.length - 1];
  const krishna = indexAt(A, "tithi", t, k) >= 15;
  const pIdx = krishna && !m.adhika ? (m.index + 1) % 12 : m.index;
  return { amanta: m.index, adhika: m.adhika, purnimanta: pIdx, purnimantaAdhika: m.adhika, kshaya: m.kshaya, start: m.start, end: m.end };
}

/** New-moon instant that opens the first month named `index` in a Gregorian year (adhika counts first). */
export function monthStartInYear(A: Astro, gy: number, index: number, k: Ayanamsa = "lahiri") {
  const m = monthsOfYear(A, gy, k).find((x) => x.index === index);
  return m ? m.start : NaN;
}

/** All amanta months whose new moon falls in a Gregorian year. */
export const monthsInYear = (A: Astro, gy: number, k: Ayanamsa = "lahiri") => monthsOfYear(A, gy, k);

export type Years = { shaka: number; vs: number; vsKartikadi: number; kali: number };
/** Shaka and Vikram Samvat (Chaitradi from Chaitra Shukla Pratipada, Kartikadi from Kartika Shukla Pratipada). */
export function yearsAt(A: Astro, t: number, k: Ayanamsa = "lahiri"): Years {
  const gy = ymdIn(t, "UTC").y;
  const cs = monthStartInYear(A, gy, 0, k);
  const shaka = t >= cs ? gy - 78 : gy - 79;
  const ks = monthStartInYear(A, gy, 7, k);
  const vsKartikadi = t >= ks ? gy + 57 : gy + 56;
  return { shaka, vs: shaka + 135, vsKartikadi, kali: shaka + 3179 };
}

// ---- The day's divisions ----

/** Rahu kalam, Yamaganda and Gulika kalam: which eighth of the daytime (1-8) by weekday, Sunday first. */
const RAHU = [8, 2, 7, 5, 6, 4, 3];
const YAMA = [5, 4, 3, 2, 1, 7, 6];
const GULIKA = [7, 6, 5, 4, 3, 2, 1];
/** Dur muhurtam: day muhurtas (1-15) by weekday; Tuesday also has a night muhurta (negative = night). */
const DUR: number[][] = [[14], [9, 12], [4, -7], [8], [6, 12], [4, 9], [1, 2]];
/** First day choghadiya per weekday (index into CHOGHADIYA). */
const CHOG_DAY = [0, 3, 6, 2, 5, 1, 4];

export type Window = [number, number];
export type Choghadiya = { name: ChoghadiyaName; start: number; end: number; night: boolean };

export type Muhurtas = {
  rahu: Window;
  yamaganda: Window;
  gulika: Window;
  abhijit: Window;
  brahma: Window;
  nishita: Window;
  pradosh: Window;
  /** Five-fold day: pratah (morning), sangava, madhyahna (midday), aparahna (afternoon), sayahna. */
  pratah: Window;
  madhyahna: Window;
  aparahna: Window;
  durMuhurta: Window[];
  /** Arunodaya: 4 ghatis (96 minutes) before sunrise, used by Vaishnava ekadashi rules. */
  arunodaya: number;
};

/** Muhurtas for a Hindu day from its sunrise, sunset, the previous sunset and the next sunrise. */
export function muhurtas(rise: number, set: number, prevSet: number, nextRise: number, weekday: number): Muhurtas {
  const day = set - rise;
  const e = day / 8;
  const dm = day / 15;
  const nm = (nextRise - set) / 15;
  const pnm = (rise - prevSet) / 15;
  const f = day / 5;
  const part = (p: number): Window => [rise + (p - 1) * e, rise + p * e];
  return {
    rahu: part(RAHU[weekday]),
    yamaganda: part(YAMA[weekday]),
    gulika: part(GULIKA[weekday]),
    abhijit: [rise + 7 * dm, rise + 8 * dm],
    brahma: [rise - 2 * pnm, rise - pnm],
    nishita: [set + 7 * nm, set + 8 * nm],
    pradosh: [set, set + 3 * nm],
    pratah: [rise, rise + f],
    madhyahna: [rise + 2 * f, rise + 3 * f],
    aparahna: [rise + 3 * f, rise + 4 * f],
    durMuhurta: DUR[weekday].map((n) => (n > 0 ? [rise + (n - 1) * dm, rise + n * dm] : [set + (-n - 1) * nm, set - n * nm]) as Window),
    arunodaya: rise - 96 * 60000,
  };
}

/** Eight day and eight night choghadiyas from sunrise to the next sunrise. */
export function choghadiyas(rise: number, set: number, nextRise: number, weekday: number): Choghadiya[] {
  const out: Choghadiya[] = [];
  let i = CHOG_DAY[weekday];
  const d = (set - rise) / 8;
  for (let p = 0; p < 8; p++, i = (i + 1) % 7) out.push({ name: CHOGHADIYA[i], start: rise + p * d, end: rise + (p + 1) * d, night: false });
  let j = (CHOG_DAY[weekday] + 5) % 7;
  const n = (nextRise - set) / 8;
  for (let p = 0; p < 8; p++, j = (j + 5) % 7) out.push({ name: CHOGHADIYA[j], start: set + p * n, end: set + (p + 1) * n, night: true });
  return out;
}

// ---- One Hindu day ----

export type DayPanchang = {
  day: number;
  weekday: number;
  rise: number;
  set: number;
  nextRise: number;
  prevSet: number;
  /** Sunrise or sunset did not happen (polar regions): 06:00 / 18:00 were used instead. */
  polar: boolean;
  moonrise: number;
  moonset: number;
  tithis: Span[];
  karanas: Span[];
  nakshatras: Span[];
  yogas: Span[];
  moonRashis: Span[];
  sunRashi: number;
  masa: Masa;
  years: Years;
  ayanamsa: number;
  muhurta: Muhurtas;
};

/** Full panchang for the Hindu day that starts at the sunrise of civil date `day`. */
export function dayPanchang(A: Astro, day: number, spot: Spot, o: PanchangOpts = DEFAULT_OPTS): DayPanchang {
  const k = o.ayanamsa;
  const today = riseSet(A, day, spot, o.sunrise);
  const next = riseSet(A, day + DAY, spot, o.sunrise);
  const prev = riseSet(A, day - DAY, spot, o.sunrise);
  const { rise, set } = today;
  const nextRise = next.rise;
  const weekday = ymdFromDay(day).wd;
  const m = moonRiseSetIn(A, spot, rise, nextRise);
  const clip = (s: Span[]) => s.filter((x) => x.end > rise && x.start < nextRise);
  return {
    day,
    weekday,
    rise,
    set,
    nextRise,
    prevSet: prev.set,
    polar: today.polar,
    moonrise: m.rise,
    moonset: m.set,
    tithis: clip(spansIn(A, "tithi", rise, nextRise, k)),
    karanas: clip(spansIn(A, "karana", rise, nextRise, k)),
    nakshatras: clip(spansIn(A, "nakshatra", rise, nextRise, k)),
    yogas: clip(spansIn(A, "yoga", rise, nextRise, k)),
    moonRashis: clip(spansIn(A, "moonRashi", rise, nextRise, k)),
    sunRashi: indexAt(A, "sunRashi", rise, k),
    masa: masaAt(A, rise, k),
    years: yearsAt(A, rise, k),
    ayanamsa: ayanamsaDeg(rise, k),
    muhurta: muhurtas(rise, set, prev.set, nextRise, weekday),
  };
}

/** Light version: tithi and paksha at sunrise plus the month, for month grids (no end-time searches beyond the tithi). */
export function dayBrief(A: Astro, day: number, spot: Spot, o: PanchangOpts = DEFAULT_OPTS) {
  const { rise } = riseSet(A, day, spot, o.sunrise);
  const nextRise = riseSet(A, day + DAY, spot, o.sunrise).rise;
  const tithi = spanAt(A, "tithi", rise, o.ayanamsa);
  return {
    rise,
    tithi,
    /** A tithi that starts and ends inside this Hindu day (kshaya, "skipped" at sunrise). */
    skipped: tithi.end < nextRise && spanAt(A, "tithi", tithi.end + 60000, o.ayanamsa).end < nextRise ? (tithi.index + 1) % 30 : -1,
    nakshatra: indexAt(A, "nakshatra", rise, o.ayanamsa),
    masa: masaAt(A, rise, o.ayanamsa),
  };
}

/**
 * Moonrise and moonset inside a window (normally the Hindu day, sunrise to next sunrise), NaN if none. Panchangs
 * time the moon's disc centre at the horizon without refraction; this matched Drik Panchang to a minute in tests
 * (the top-edge-with-refraction definition used by almanacs comes 3 to 9 minutes earlier at rise).
 */
export function moonRiseSetIn(A: Astro, spot: Spot, from: number, to: number) {
  const L = A.lib;
  const o = new L.Observer(spot.lat, spot.lng, spot.elev ?? 0);
  const f = (dir: 1 | -1) => {
    const t = L.SearchAltitude(L.Body.Moon, o, dir, new Date(from), (to - from) / DAY + 0.01, 0);
    const ms = t ? t.date.getTime() : NaN;
    return ms < to ? ms : NaN;
  };
  return { rise: f(1), set: f(-1) };
}

/** True when two windows overlap; the overlap length in ms. */
export const overlap = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
