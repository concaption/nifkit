// Sikh calendars for the sikh pack. Two systems are shown side by side, without taking a side:
//
// 1. Original Nanakshahi calendar (Pal Singh Purewal, adopted by the SGPC in 2003, still followed by many
//    gurdwaras outside India): a fixed solar calendar tied to the Gregorian one. Year 1 = 1469 CE (birth of
//    Guru Nanak); the year starts on 1 Chet = 14 March. Most gurpurabs have fixed dates. In the 2003 version
//    three observances stayed lunar: Hola Mohalla, Bandi Chhor Divas and Guru Nanak's Parkash Gurpurab.
// 2. The calendar the SGPC has used since 2010 (often called the amended Nanakshahi or Bikrami calendar):
//    months start at sangrand, the sidereal (Lahiri) entry of the sun into a sign, dated by the Indian
//    Standard Time day, and gurpurabs follow lunar tithis (reckoned at sunrise in Amritsar).
//
//   nsFromDay(dayFromYmd(2026, 3, 14))    // { year: 558, month: 0 (Chet), day: 1 }
//   dayFromNs(558, 9, 23)                   // 5 January 2027 (Guru Gobind Singh Ji's Parkash, 2003 date)
//   bikramiYear(A, 2026)                    // sangrands, lunar gurpurabs, masya and puranmashi for 2026
import type { Astro, Spot } from "../_faith/astro";
import { tithiAt, amantaMonths, type AmantaMonth } from "../_faith/lunisolar";
import { DAY, dayFromYmd, dayOf, ymdFromDay } from "../_faith/zone";

export const IST = "Asia/Kolkata";
/** Sunrise and sunset for tithi reckoning are taken at Amritsar (Sri Harmandir Sahib). */
export const AMRITSAR: Spot = { lat: 31.62, lng: 74.877, tz: IST };

/** Month keys (string keys in the tool messages), Gurmukhi names, and the 2003 start dates. */
export const NS_MONTHS = [
  { key: "chet", pa: "ਚੇਤ", m: 3, d: 14 },
  { key: "vaisakh", pa: "ਵੈਸਾਖ", m: 4, d: 14 },
  { key: "jeth", pa: "ਜੇਠ", m: 5, d: 15 },
  { key: "harh", pa: "ਹਾੜ", m: 6, d: 15 },
  { key: "sawan", pa: "ਸਾਵਣ", m: 7, d: 16 },
  { key: "bhadon", pa: "ਭਾਦੋਂ", m: 8, d: 16 },
  { key: "assu", pa: "ਅੱਸੂ", m: 9, d: 15 },
  { key: "katik", pa: "ਕੱਤਕ", m: 10, d: 15 },
  { key: "maghar", pa: "ਮੱਘਰ", m: 11, d: 14 },
  { key: "poh", pa: "ਪੋਹ", m: 12, d: 14 },
  { key: "magh", pa: "ਮਾਘ", m: 1, d: 13 },
  { key: "phagan", pa: "ਫੱਗਣ", m: 2, d: 12 },
] as const;

export const NS_EPOCH = 1468;
export const NS_MIN_YEAR = 1;

/** Start day (UTC-midnight number) of Nanakshahi month `month` (0 = Chet) of NS year `year`. */
export function nsMonthStart(year: number, month: number) {
  const g = year + NS_EPOCH + (month >= 10 ? 1 : 0);
  const s = NS_MONTHS[month];
  return dayFromYmd(g, s.m, s.d);
}
export const nsYearStart = (year: number) => nsMonthStart(year, 0);
/** Month length: 31 for Chet to Sawan, 30 after, Phagan 31 in a Gregorian leap year. */
export const nsMonthLength = (year: number, month: number) => Math.round(((month === 11 ? nsYearStart(year + 1) : nsMonthStart(year, month + 1)) - nsMonthStart(year, month)) / DAY);

export type NsDate = { year: number; month: number; day: number };

export function nsFromDay(day: number): NsDate {
  const { y } = ymdFromDay(day);
  let year = y - NS_EPOCH;
  if (day < nsYearStart(year)) year--;
  let month = 11;
  while (month > 0 && day < nsMonthStart(year, month)) month--;
  return { year, month, day: Math.round((day - nsMonthStart(year, month)) / DAY) + 1 };
}

export const dayFromNs = (year: number, month: number, d: number) => nsMonthStart(year, month) + (d - 1) * DAY;

// ---- Observances ----

export type Kind = "gurpurab" | "shaheedi" | "gurgaddi" | "jor-mela" | "other";
/** Fixed dates of the 2003 Nanakshahi calendar: [key, month, day, kind]. */
export const NS_FIXED: [string, number, number, Kind][] = [
  ["nsNewYear", 0, 1, "other"],
  ["harRaiGurgaddi", 0, 1, "gurgaddi"],
  ["hargobindJyoti", 0, 6, "jor-mela"],
  ["vaisakhi", 1, 1, "jor-mela"],
  ["angadJyoti", 1, 3, "jor-mela"],
  ["amarDasGurgaddi", 1, 3, "gurgaddi"],
  ["harKrishanJyoti", 1, 3, "jor-mela"],
  ["tegBahadurGurgaddi", 1, 3, "gurgaddi"],
  ["angadParkash", 1, 5, "gurpurab"],
  ["arjanParkash", 1, 19, "gurpurab"],
  ["amarDasParkash", 2, 9, "gurpurab"],
  ["hargobindGurgaddi", 2, 28, "gurgaddi"],
  ["arjanShaheedi", 3, 2, "shaheedi"],
  ["akalTakht", 3, 18, "other"],
  ["hargobindParkash", 3, 21, "gurpurab"],
  ["harKrishanParkash", 4, 8, "gurpurab"],
  ["granthParkash", 5, 15, "other"],
  ["amarDasJyoti", 5, 17, "jor-mela"],
  ["ramDasGurgaddi", 5, 17, "gurgaddi"],
  ["ramDasJyoti", 6, 2, "jor-mela"],
  ["arjanGurgaddi", 6, 2, "gurgaddi"],
  ["nanakJyoti", 6, 8, "jor-mela"],
  ["ramDasParkash", 6, 25, "gurpurab"],
  ["granthGurgaddi", 7, 6, "gurgaddi"],
  ["gobindJyoti", 7, 7, "jor-mela"],
  ["tegBahadurShaheedi", 8, 11, "shaheedi"],
  ["gobindGurgaddi", 8, 11, "gurgaddi"],
  ["vaddeSahibzade", 9, 8, "shaheedi"],
  ["chhoteSahibzade", 9, 13, "shaheedi"],
  ["gobindParkash", 9, 23, "gurpurab"],
  ["harRaiParkash", 10, 19, "gurpurab"],
];
/** Mool Nanakshahi (Purewal's proposal, followed by some groups since 2017): the three lunar dates fixed too. */
export const MOOL_FIXED: [string, number, number, Kind][] = [
  ["holaMohalla", 0, 1, "jor-mela"],
  ["nanakParkash", 1, 1, "gurpurab"],
  ["bandiChhor", 10, 1, "jor-mela"],
];

// ---- Lunar reckoning (sunrise at Amritsar) ----

/** Tithi (0-29) at sunrise in Amritsar on an IST day; tithi 14 = Puranmashi, 29 = Masya. */
export function sunriseTithi(A: Astro, day: number) {
  const r = A.sunRiseSet(day, AMRITSAR).rise;
  return tithiAt(A, Number.isFinite(r) ? r : day + 1.5 * 3600000 - 5.5 * 3600000).index;
}
export function sunsetTithi(A: Astro, day: number) {
  const s = A.sunRiseSet(day, AMRITSAR).set;
  return tithiAt(A, Number.isFinite(s) ? s : day + 13 * 3600000).index;
}

export type LunarDay = { day: number; tithi: number; month: AmantaMonth };

/** Sunrise tithi and amanta month (Lahiri) of every IST day in [from, to). */
export function lunarDays(A: Astro, from: number, to: number): LunarDay[] {
  const months = amantaMonths(A, from - 40 * DAY, to + 5 * DAY);
  const out: LunarDay[] = [];
  for (let d = from; d < to; d += DAY) {
    const r = A.sunRiseSet(d, AMRITSAR).rise;
    const t = Number.isFinite(r) ? r : d;
    const month = months.find((m) => m.start <= t && t < m.end) ?? months[months.length - 1];
    out.push({ day: d, tithi: tithiAt(A, t).index, month });
  }
  return out;
}

/**
 * Days of a tithi in an amanta month (index 0 = Chaitra, not adhika). A tithi that holds at no sunrise
 * (kshaya) is kept on the day it begins and ends in.
 */
export function findTithi(days: LunarDay[], monthIndex: number, tithi: number) {
  const out: number[] = [];
  for (let i = 0; i < days.length; i++) {
    const x = days[i];
    if (x.month.index !== monthIndex || x.month.adhika) continue;
    if (x.tithi === tithi) {
      if (!out.length || out[out.length - 1] !== x.day - DAY) out.push(x.day);
    } else if (x.tithi === (tithi + 29) % 30 && days[i + 1] && days[i + 1].tithi === (tithi + 1) % 30) out.push(x.day);
  }
  return out;
}

/** Lunar gurpurabs in the SGPC calendar: [key, amanta month index, tithi, kind]. */
export const SGPC_LUNAR: [string, number, number, Kind][] = [
  ["holaMohalla", 11, 15, "jor-mela"],
  ["arjanShaheedi", 2, 3, "shaheedi"],
  ["tegBahadurShaheedi", 8, 4, "shaheedi"],
  ["gobindParkash", 9, 6, "gurpurab"],
  ["nanakParkash", 7, 14, "gurpurab"],
];

/**
 * Bandi Chhor Divas falls with Diwali on Katik masya (amanta Ashvin, tithi 29). The day is the one whose
 * sunset (pradosh) falls in the masya tithi; when two do, the later one.
 */
export function bandiChhor(A: Astro, days: LunarDay[]) {
  const cand = days.filter((x) => x.month.index === 6 && !x.month.adhika && (x.tithi === 28 || x.tithi === 29));
  const hit = cand.filter((x) => sunsetTithi(A, x.day) === 29);
  if (hit.length) return [hit[hit.length - 1].day];
  const s = cand.find((x) => x.tithi === 29);
  return s ? [s.day] : [];
}

export type Sangrand = { day: number; ms: number; month: number };

/** Sangrands (sidereal Lahiri ingress) in a Gregorian year; `month` is the Sikh month (0 = Chet = Meen). */
export function sangrands(A: Astro, gy: number): Sangrand[] {
  const from = dayFromYmd(gy, 1, 1) - 6 * 3600000;
  const to = dayFromYmd(gy + 1, 1, 1) - 6 * 3600000;
  const out: Sangrand[] = [];
  for (let r = 0; r < 12; r++) for (const ms of A.siderealSunLonTimes(r * 30, from, to, "lahiri")) out.push({ ms, day: dayOf(ms, IST), month: (r + 1) % 12 });
  return out.sort((a, b) => a.ms - b.ms);
}

export type MonthlyMethod = "sunrise" | "instant";
export type Monthly = { kind: "masya" | "puranmashi"; day: number; ms: number; month: number; adhika: boolean };

/**
 * Masya (new moon) and Puranmashi (full moon) days in a Gregorian year. "instant": the IST date of the exact
 * new or full moon. "sunrise": the day whose Amritsar sunrise falls in the Masya or Puranmashi tithi.
 * `month` is the purnimanta month name index (0 = Chet) used in Sikh usage.
 */
export function monthlyDays(A: Astro, gy: number, method: MonthlyMethod, days?: LunarDay[]): Monthly[] {
  const from = dayFromYmd(gy, 1, 1);
  const to = dayFromYmd(gy + 1, 1, 1);
  const out: Monthly[] = [];
  if (method === "instant") {
    for (const ms of A.newMoons(from - DAY, to + DAY)) {
      const d = dayOf(ms, IST);
      if (d >= from && d < to) out.push({ kind: "masya", day: d, ms, ...label(monthAt(A, ms - 60000), "masya") });
    }
    for (const ms of A.fullMoons(from - DAY, to + DAY)) {
      const d = dayOf(ms, IST);
      if (d >= from && d < to) out.push({ kind: "puranmashi", day: d, ms, ...label(monthAt(A, ms), "puranmashi") });
    }
  } else {
    const ld = days ?? yearDays(A, gy);
    for (let i = 0; i < ld.length; i++) {
      const x = ld[i];
      if (x.day >= to) break;
      if (x.day < from) continue;
      for (const [kind, tt] of [["masya", 29], ["puranmashi", 14]] as const) {
        const prev = ld[i - 1];
        const hit = x.tithi === tt ? !prev || prev.tithi !== tt : x.tithi === (tt + 29) % 30 && ld[i + 1]?.tithi === (tt + 1) % 30;
        if (hit) out.push({ kind, day: x.day, ms: NaN, ...label(x.month, kind) });
      }
    }
  }
  return out.sort((a, b) => a.day - b.day);
}

/**
 * Sikh (purnimanta) month name of a Masya or Puranmashi. Puranmashi closes the month it is named after;
 * Masya falls mid-month, in the dark half named after the next amanta month. In an adhika (extra) month the
 * adhika name is kept.
 */
function label(m: AmantaMonth, kind: "masya" | "puranmashi") {
  return { month: kind === "puranmashi" || m.adhika ? m.index : (m.index + 1) % 12, adhika: m.adhika };
}

function monthAt(A: Astro, ms: number) {
  const list = amantaMonths(A, ms - 40 * DAY, ms + DAY);
  return list.find((x) => x.start <= ms && ms < x.end) ?? list[list.length - 1];
}

const yearCache = new Map<number, LunarDay[]>();
/** lunarDays for a Gregorian year plus one day either side, cached (about 370 sunrise computations). */
export function yearDays(A: Astro, gy: number) {
  let v = yearCache.get(gy);
  if (!v) {
    v = lunarDays(A, dayFromYmd(gy, 1, 1) - DAY, dayFromYmd(gy + 1, 1, 1) + DAY);
    if (yearCache.size > 8) yearCache.clear();
    yearCache.set(gy, v);
  }
  return v;
}

export type Observance = { key: string; day: number; kind: Kind; system: "ns2003" | "sgpc" | "mool"; note?: "lunar" | "jantri" };

/** All observances of a Gregorian year in one system. */
export function observances(A: Astro | null, gy: number, system: "ns2003" | "sgpc" | "mool"): Observance[] {
  const out: Observance[] = [];
  const from = dayFromYmd(gy, 1, 1);
  const to = dayFromYmd(gy + 1, 1, 1);
  const fixed = system === "mool" ? [...NS_FIXED, ...MOOL_FIXED] : system === "ns2003" ? NS_FIXED : [];
  for (const y of [gy - NS_EPOCH - 1, gy - NS_EPOCH])
    for (const [key, m, d, kind] of fixed) {
      const day = dayFromNs(y, m, d);
      if (day >= from && day < to) out.push({ key, day, kind, system });
    }
  if (A && system !== "mool") {
    const days = yearDays(A, gy).filter((x) => x.day >= from && x.day < to);
    const lunar = system === "ns2003" ? SGPC_LUNAR.filter(([k]) => k === "holaMohalla" || k === "nanakParkash") : SGPC_LUNAR;
    for (const [key, mi, tt, kind] of lunar) for (const day of findTithi(days, mi, tt)) out.push({ key, day, kind, system, note: "lunar" });
    for (const day of bandiChhor(A, days)) out.push({ key: "bandiChhor", day, kind: "jor-mela", system, note: "lunar" });
    if (system === "sgpc") {
      for (const s of sangrands(A, gy)) {
        if (s.month === 1) out.push({ key: "vaisakhi", day: s.day, kind: "jor-mela", system });
        if (s.month === 0) out.push({ key: "nsNewYear", day: s.day, kind: "other", system });
      }
    }
  }
  return out.sort((a, b) => a.day - b.day || a.key.localeCompare(b.key));
}

/** Sikh solar month and day in the SGPC (sangrand) reckoning for an IST day. */
export function bikramiSolarDate(A: Astro, day: number) {
  const { y } = ymdFromDay(day);
  const list = [...sangrands(A, y - 1), ...sangrands(A, y)].filter((s) => s.day <= day);
  const s = list[list.length - 1];
  return { month: s.month, day: Math.round((day - s.day) / DAY) + 1, start: s.day };
}
