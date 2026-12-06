// Astronomical lunisolar calendars from real new moons and solar terms (astronomy-engine via ./astro).
//
// 1. The East Asian rule (Chinese, Vietnamese, Korean, Japanese kyureki): a month starts on the local
//    day of a new moon; month 11 contains the winter solstice; when 13 months fall between two month-11s,
//    the first month without a principal term (sun longitude a multiple of 30) is the leap month. Only
//    the zone differs, so one engine is parameterized by the UTC offset (fixed or by date).
// 2. A Hindu amanta strategy on the same new-moon list: a month runs new moon to new moon and is named
//    by the sidereal (Lahiri by default) sun sign entered during it; no sankranti = adhika (leap), two =
//    kshaya. Months are instants, not days, because the Hindu day is decided by the tithi at sunrise,
//    which the panchang tools compute themselves (see tithiAt).
//
//   const A = await loadAstro();
//   const cn = makeLunisolar(A, LUNISOLAR.chinese);
//   cn.fromDay(day)                    // { year: 2026, month: 10, leap: false, day: 27, monthDays: 30 }
//   cn.toDay({ year: 2027, month: 1, leap: false, day: 1 })   // day number of Lunar New Year 2027
//   cn.yearMonths(2027)                // [{ month, leap, start, days }, ...] 12 or 13 months
//   amantaMonths(A, from, to)          // [{ start, end, index: 0 (Chaitra)..11, adhika, kshaya }]
//   intlLunar(day, "chinese")          // the browser's own answer, for cross-checks (null if unsupported)
import { norm360, type Astro, type Ayanamsa } from "./astro";
import { DAY, dayFromYmd } from "./zone";

export type LunarDate = { year: number; month: number; leap: boolean; day: number; monthDays: number };
export type LunarMonth = { year: number; month: number; leap: boolean; start: number; days: number };
/** Minutes east of UTC that define the calendar's day, fixed or depending on the instant. */
export type ZoneRule = number | ((ms: number) => number);
export type LunisolarConfig = { id: string; offset: ZoneRule };

const T = (y: number, m: number, d: number) => dayFromYmd(y, m, d);

/** Zone histories used by the national calendars. */
export const LUNISOLAR: Record<"chinese" | "vietnamese" | "korean" | "japanese", LunisolarConfig> = {
  // 120 degrees E since 1929; Beijing local mean time (116 deg 25' E) before, as in ICU.
  chinese: { id: "chinese", offset: (ms) => (ms < T(1929, 1, 1) ? 465 + 40 / 60 : 480) },
  // UTC+8 before 1968 (Hanoi switched to UTC+7 in 1967/68; the south kept +8 until 1975 and used it for the
  // calendar until then). Most Vietnamese almanacs use +7 from 1968.
  vietnamese: { id: "vietnamese", offset: (ms) => (ms < T(1968, 1, 1) ? 480 : 420) },
  // Korea's standard meridians: 127.5 E (8:30) 1908-1911 and 1954-1961, 135 E (9:00) otherwise; 120 E before 1908.
  korean: {
    id: "korean",
    offset: (ms) => (ms < T(1908, 4, 1) ? 480 : ms < T(1912, 1, 1) ? 510 : ms < T(1954, 3, 21) ? 540 : ms < T(1961, 8, 10) ? 510 : 540),
  },
  // Japan Standard Time (135 E). The old calendar (kyureki) has no official status since 1873.
  japanese: { id: "japanese", offset: 540 },
};

export function makeLunisolar(A: Astro, cfg: LunisolarConfig) {
  const off = (ms: number) => (typeof cfg.offset === "number" ? cfg.offset : cfg.offset(ms));
  /** Local calendar day (day number) of an instant. */
  const local = (ms: number) => Math.floor((ms + off(ms) * 60000) / DAY) * DAY;

  const suiCache = new Map<number, LunarMonth[]>();
  /** Months from the month-11 that holds the December solstice of y-1 up to (not including) the next month-11. */
  function sui(y: number): LunarMonth[] {
    const hit = suiCache.get(y);
    if (hit) return hit;
    const ws1 = local(A.seasons(y - 1).decSolstice);
    const ws2 = local(A.seasons(y).decSolstice);
    const nms = A.newMoons(ws1 - 40 * DAY, ws2 + 40 * DAY).map(local);
    const zq: number[] = [];
    for (let k = 0; k < 12; k++) for (const t of A.sunLonTimes(k * 30, ws1 - 40 * DAY, ws2 + 40 * DAY)) zq.push(local(t));
    const i0 = nms.findLastIndex((d) => d <= ws1);
    const i1 = nms.findLastIndex((d) => d <= ws2);
    const hasZq = (i: number) => zq.some((d) => d >= nms[i] && d < nms[i + 1]);
    let leapAt = -1;
    if (i1 - i0 === 13) for (let i = i0 + 1; i < i1; i++) if (!hasZq(i)) {
      leapAt = i;
      break;
    }
    const out: LunarMonth[] = [];
    let num = 11;
    let year = y - 1;
    for (let i = i0; i < i1; i++) {
      const leap = i === leapAt;
      if (i > i0 && !leap) {
        num = num === 12 ? 1 : num + 1;
        if (num === 1) year = y;
      }
      out.push({ year, month: num, leap, start: nms[i], days: (nms[i + 1] - nms[i]) / DAY });
    }
    suiCache.set(y, out);
    return out;
  }

  /** The 12 or 13 months of lunar year y (month 1 = Lunar New Year in Gregorian year y). */
  function yearMonths(y: number): LunarMonth[] {
    return [...sui(y), ...sui(y + 1)].filter((m) => m.year === y);
  }

  function fromDay(day: number): LunarDate {
    const g = new Date(day).getUTCFullYear();
    for (const y of [g, g + 1, g - 1]) for (const m of sui(y)) if (day >= m.start && day < m.start + m.days * DAY) return { year: m.year, month: m.month, leap: m.leap, day: (day - m.start) / DAY + 1, monthDays: m.days };
    throw new Error("lunisolar: date out of range");
  }

  /** Day number of a lunar date, or null when that month (or day 30) does not exist. */
  function toDay(p: { year: number; month: number; leap?: boolean; day: number }): number | null {
    const m = yearMonths(p.year).find((x) => x.month === p.month && x.leap === !!p.leap);
    if (!m || p.day < 1 || p.day > m.days) return null;
    return m.start + (p.day - 1) * DAY;
  }

  const newYear = (y: number) => yearMonths(y)[0].start;
  /** The leap month number of lunar year y, or 0. */
  const leapMonth = (y: number) => yearMonths(y).find((m) => m.leap)?.month ?? 0;

  return { id: cfg.id, local, sui, yearMonths, fromDay, toDay, newYear, leapMonth };
}
export type Lunisolar = ReturnType<typeof makeLunisolar>;

// ---- Hindu amanta (new moon to new moon) months ----

/** IAST names of the amanta months, index 0 = Chaitra (the month in which the sun enters Mesha). */
export const AMANTA_MONTHS = ["Caitra", "Vaiśākha", "Jyeṣṭha", "Āṣāḍha", "Śrāvaṇa", "Bhādrapada", "Āśvina", "Kārttika", "Mārgaśīrṣa", "Pauṣa", "Māgha", "Phālguna"];

export type AmantaMonth = {
  /** New-moon instants (UTC ms) that open and close the month. */
  start: number;
  end: number;
  /** 0 = Chaitra ... 11 = Phalguna. */
  index: number;
  adhika: boolean;
  /** Index of the month skipped (kshaya) when two sankrantis fall in this month, else -1. */
  kshaya: number;
  /** Sidereal sun signs entered during the month (0 = Mesha), with instants. */
  sankrantis: { rashi: number; ms: number }[];
};

/**
 * Amanta lunar months whose new moon falls in [from, to). Purnimanta (used in most of North India) names
 * the dark half (Krishna paksha) after the next month instead: purnimanta index of a Krishna-paksha day =
 * (amanta index + 1) % 12.
 */
export function amantaMonths(A: Astro, from: number, to: number, ayanamsa: Ayanamsa = "lahiri"): AmantaMonth[] {
  const nms = A.newMoons(from - 35 * DAY, to + 70 * DAY);
  const sk: { rashi: number; ms: number }[] = [];
  for (let r = 0; r < 12; r++) for (const t of A.siderealSunLonTimes(r * 30, nms[0], nms[nms.length - 1], ayanamsa)) sk.push({ rashi: r, ms: t });
  sk.sort((a, b) => a.ms - b.ms);
  const raw = nms.slice(0, -1).map((s, i) => ({ start: s, end: nms[i + 1], sankrantis: sk.filter((x) => x.ms >= s && x.ms < nms[i + 1]) }));
  const out: AmantaMonth[] = [];
  raw.forEach((m, i) => {
    let index: number;
    let adhika = false;
    let kshaya = -1;
    if (m.sankrantis.length) {
      index = m.sankrantis[0].rashi;
      if (m.sankrantis.length > 1) kshaya = m.sankrantis[1].rashi;
    } else {
      // Adhika: takes the name of the following regular month.
      const next = raw.slice(i + 1).find((x) => x.sankrantis.length);
      index = next ? next.sankrantis[0].rashi : 0;
      adhika = true;
    }
    if (m.start >= from && m.start < to) out.push({ start: m.start, end: m.end, index, adhika, kshaya, sankrantis: m.sankrantis });
  });
  return out;
}

/** Tithi at an instant: 0-29 (0-14 Shukla paksha, 15-29 Krishna paksha), with the elongation in degrees. */
export function tithiAt(A: Astro, ms: number) {
  const e = norm360(A.moonLon(ms) - A.sunLon(ms));
  return { index: Math.floor(e / 12), elongation: e };
}

// ---- Browser cross-check ----

const fmts = new Map<string, Intl.DateTimeFormat | null>();
/** The browser's Chinese or Korean lunisolar date (ICU), or null when the calendar is not supported. */
export function intlLunar(day: number, cal: "chinese" | "dangi"): LunarDate | null {
  if (!fmts.has(cal)) {
    try {
      const f = new Intl.DateTimeFormat(`en-u-ca-${cal}-nu-latn`, { timeZone: "UTC", year: "numeric", month: "numeric", day: "numeric" });
      fmts.set(cal, f.resolvedOptions().calendar === cal ? f : null);
    } catch {
      fmts.set(cal, null);
    }
  }
  const f = fmts.get(cal);
  if (!f) return null;
  const o: Record<string, string> = {};
  for (const p of f.formatToParts(day)) o[p.type] = p.value;
  const leap = /bis|leap|闰|閏/i.test(o.month);
  return { year: +(o.relatedYear ?? o.year), month: parseInt(o.month, 10), leap, day: +o.day, monthDays: 0 };
}

// ---- Sexagenary cycle ----

export const STEMS = ["甲", "乙", "丙", "丁", "戊", "己", "庚", "辛", "壬", "癸"];
export const BRANCHES = ["子", "丑", "寅", "卯", "辰", "巳", "午", "未", "申", "酉", "戌", "亥"];
/** Animal keys for the branches (translate them in the tool). */
export const ANIMALS = ["rat", "ox", "tiger", "rabbit", "dragon", "snake", "horse", "goat", "monkey", "rooster", "dog", "pig"];
/** Year stem and branch indices of a lunar year (2024 = 甲辰, wood dragon). */
export function ganzhiYear(y: number) {
  const s = (((y - 4) % 10) + 10) % 10;
  const b = (((y - 4) % 12) + 12) % 12;
  return { stem: s, branch: b, text: STEMS[s] + BRANCHES[b], animal: ANIMALS[b] };
}
/** Day stem and branch of a day number (1 Jan 2000 was 戊午). */
export function ganzhiDay(day: number) {
  const n = Math.round(day / DAY) + 2440588; // JDN
  const i = (((n + 49) % 60) + 60) % 60;
  return { stem: i % 10, branch: i % 12, text: STEMS[i % 10] + BRANCHES[i % 12] };
}
