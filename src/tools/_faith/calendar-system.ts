// One interface for every calendar the faith tools show, so grids, converters and event rules work on any
// of them. Day numbers are UTC-midnight ms of the Gregorian date (./zone).
//
//   const heb = intlCalendar("hebrew");            // browser calendar (ICU): hebrew, persian, indian, chinese...
//   heb.supported                                  // false when this browser lacks it (show a notice)
//   heb.toParts(day)                               // { y: 5787, m: 3, d: 25 }  (m = ordinal month in that year)
//   heb.months(5787)                               // [{ m, name(locale), leap, days, start }] (13 in a leap year)
//   heb.fromParts({ y: 5787, m: 7, d: 15 })         // day number or null
//   heb.format(day, "he")                          // "כ״ה בכסלו תשפ״ז"
//   GREGORIAN, JULIAN, REVISED_JULIAN, badiCalendar(nawRuz), lunisolarCalendar(engine, names)
//   mayaFromJdn(jdn, 584283)                       // long count, tzolk'in, haab'
//
// Months are numbered by their position in the year (1-based) so leap months need no special case:
// Hebrew Adar I is month 6 of a leap year, Chinese leap months sit after their regular month.
import { dayFromJdn, gregorianToJdn, jdnFromDay, jdnToGregorian, jdnToJulian, jdnToRevisedJulian, julianToJdn, monthLength, revisedJulianToJdn } from "./computus";
import type { Lunisolar } from "./lunisolar";
import { DAY, dayFromYmd } from "./zone";

export type CalDate = { y: number; m: number; d: number };
export type MonthInfo = { m: number; leap: boolean; days: number; start: number };

export interface CalendarSystem {
  id: string;
  /** False when the browser cannot compute this calendar. */
  supported: boolean;
  toParts(day: number): CalDate;
  fromParts(p: CalDate): number | null;
  months(y: number): MonthInfo[];
  monthName(y: number, m: number, locale: string): string;
  /** Year with its era or cycle name where the calendar has one ("5787", "Reiwa 8", "丙午 2026"). */
  yearLabel(y: number, locale: string): string;
  /** Full date in the locale. */
  format(day: number, locale: string): string;
}

const nf = (n: number, locale: string) => {
  try {
    return new Intl.NumberFormat(locale, { useGrouping: false }).format(n);
  } catch {
    return String(n);
  }
};

const dtfCache = new Map<string, Intl.DateTimeFormat>();
function dtf(locale: string, o: Intl.DateTimeFormatOptions) {
  const k = locale + JSON.stringify(o);
  let f = dtfCache.get(k);
  if (!f) {
    try {
      f = new Intl.DateTimeFormat(locale, { timeZone: "UTC", ...o });
    } catch {
      f = new Intl.DateTimeFormat("en", { timeZone: "UTC", ...o });
    }
    dtfCache.set(k, f);
  }
  return f;
}

/** Month names of the Gregorian calendar in a locale (also used for Julian dates). */
export const gregMonthName = (m: number, locale: string) => dtf(locale, { month: "long" }).format(Date.UTC(2001, m - 1, 15));

// ---- Arithmetic solar calendars ----

function solar(id: string, cal: "gregorian" | "julian" | "revised-julian", to: (y: number, m: number, d: number) => number, from: (jdn: number) => CalDate): CalendarSystem {
  const months = (y: number): MonthInfo[] =>
    Array.from({ length: 12 }, (_, i) => ({ m: i + 1, leap: false, days: monthLength(y, i + 1, cal), start: dayFromJdn(to(y, i + 1, 1)) }));
  return {
    id,
    supported: true,
    toParts: (day) => from(jdnFromDay(day)),
    fromParts: ({ y, m, d }) => (m >= 1 && m <= 12 && d >= 1 && d <= monthLength(y, m, cal) ? dayFromJdn(to(y, m, d)) : null),
    months,
    monthName: (_y, m, locale) => gregMonthName(m, locale),
    yearLabel: (y, locale) => (y > 0 ? nf(y, locale) : `${nf(1 - y, locale)} BC`),
    format(day, locale) {
      const p = from(jdnFromDay(day));
      return `${nf(p.d, locale)} ${gregMonthName(p.m, locale)} ${this.yearLabel(p.y, locale)}`;
    },
  };
}

export const GREGORIAN = solar("gregorian", "gregorian", gregorianToJdn, jdnToGregorian);
export const JULIAN = solar("julian", "julian", julianToJdn, jdnToJulian);
export const REVISED_JULIAN = solar("revised-julian", "revised-julian", revisedJulianToJdn, jdnToRevisedJulian);

// ---- Browser (Intl / ICU) calendars ----

export type IntlCalId = "hebrew" | "persian" | "indian" | "chinese" | "dangi" | "buddhist" | "japanese" | "ethiopic" | "coptic" | "roc" | "islamic-umalqura" | "islamic-civil" | "islamic-tbla" | "islamic";

const systems = new Map<string, CalendarSystem>();

/** A calendar backed by the browser's Intl.DateTimeFormat. Month tables are built by scanning days and cached per year. */
export function intlCalendar(id: IntlCalId): CalendarSystem {
  const hit = systems.get(id);
  if (hit) return hit;
  if (id === "japanese") return japanese();
  let base: Intl.DateTimeFormat | null = null;
  try {
    const f = new Intl.DateTimeFormat(`en-u-ca-${id}-nu-latn`, { timeZone: "UTC", year: "numeric", month: "long", day: "numeric" });
    if (f.resolvedOptions().calendar === id) base = f;
  } catch {
    /* unsupported */
  }
  const read = (day: number) => {
    const o: Record<string, string> = {};
    for (const p of base!.formatToParts(day)) o[p.type] = p.value;
    return { y: +(o.relatedYear ?? o.year), month: o.month, d: +o.day, era: o.era ?? "" };
  };
  const yearKey = (r: { y: number; era: string }) => r.y;
  const cache = new Map<number, MonthInfo[]>();
  const meanYear = id === "hebrew" || id === "chinese" || id === "dangi" ? 365.25 : id.startsWith("islamic") ? 354.37 : 365.2425;

  function startOfYear(y: number): number | null {
    // Find any day in year y, then walk back to its first day.
    let guess = anchorDay + (y - anchorYear) * meanYear * DAY;
    guess = Math.round(guess / DAY) * DAY;
    for (let i = 0; i < 6; i++) {
      const r = yearKey(read(guess));
      if (r === y) break;
      guess += (y - r) * meanYear * DAY * (i < 3 ? 1 : 0.5);
      guess = Math.round(guess / DAY) * DAY;
    }
    if (yearKey(read(guess)) !== y) return null;
    while (yearKey(read(guess - 20 * DAY)) === y) guess -= 20 * DAY;
    while (yearKey(read(guess - DAY)) === y) guess -= DAY;
    return guess;
  }
  function months(y: number): MonthInfo[] {
    if (!base) return [];
    const c = cache.get(y);
    if (c) return c;
    const out: MonthInfo[] = [];
    const s = startOfYear(y);
    if (s !== null) {
      let day = s;
      let cur = read(day);
      let start = day;
      while (yearKey(cur) === y) {
        const nxt = read(day + DAY);
        if (nxt.month !== cur.month || yearKey(nxt) !== y) {
          out.push({ m: out.length + 1, leap: /bis|leap|Adar I$/i.test(cur.month), days: (day - start) / DAY + 1, start });
          start = day + DAY;
        }
        day += DAY;
        cur = nxt;
        // Jump through the middle of long months.
        if (day - start === 0 && cur.d === 1) {
          const jump = day + 26 * DAY;
          if (read(jump).month === cur.month && yearKey(read(jump)) === y) day = jump, (cur = read(jump));
        }
      }
    }
    cache.set(y, out);
    return out;
  }
  const anchorDay = dayFromYmd(2000, 6, 1);
  const anchorYear = base ? yearKey(read(anchorDay)) : 0;

  const sys: CalendarSystem = {
    id,
    supported: !!base,
    toParts(day) {
      const r = read(day);
      const y = yearKey(r);
      const ms = months(y);
      const i = ms.findIndex((x) => day >= x.start && day < x.start + x.days * DAY);
      return { y, m: i + 1, d: r.d };
    },
    fromParts({ y, m, d }) {
      const mi = months(y)[m - 1];
      return mi && d >= 1 && d <= mi.days ? mi.start + (d - 1) * DAY : null;
    },
    months,
    monthName(y, m, locale) {
      const mi = months(y)[m - 1];
      return mi ? dtf(`${locale}-u-ca-${id}`, { month: "long" }).format(mi.start + 14 * DAY) : "";
    },
    yearLabel(y, locale) {
      const s = months(y)[0]?.start;
      if (s === undefined) return nf(y, locale);
      if (id === "chinese" || id === "dangi") {
        const parts = dtf(`${locale}-u-ca-${id}`, { year: "numeric" }).formatToParts(s + 40 * DAY);
        const name = parts.find((p) => (p.type as string) === "yearName")?.value;
        return name ? `${name} (${nf(y, locale)})` : nf(y, locale);
      }
      return dtf(`${locale}-u-ca-${id}`, { year: "numeric", era: "short" }).format(s + 40 * DAY);
    },
    format: (day, locale) => dtf(`${locale}-u-ca-${id}`, { dateStyle: "long" }).format(day),
  };
  systems.set(id, sys);
  return sys;
}

/**
 * Japanese calendar: Gregorian months and days, years named by era (Reiwa 8). Era years restart, so parts
 * keep the Gregorian year; yearLabel and format give the era form.
 */
function japanese(): CalendarSystem {
  let ok = false;
  try {
    ok = new Intl.DateTimeFormat("en-u-ca-japanese", { timeZone: "UTC" }).resolvedOptions().calendar === "japanese";
  } catch {
    /* unsupported */
  }
  const sys: CalendarSystem = {
    ...GREGORIAN,
    id: "japanese",
    supported: ok,
    monthName: (_y, m, locale) => dtf(`${locale}-u-ca-japanese`, { month: "long" }).format(Date.UTC(2001, m - 1, 15)),
    yearLabel: (y, locale) => dtf(`${locale}-u-ca-japanese`, { year: "numeric", era: "long" }).format(dayFromYmd(y, 7, 1)),
    format: (day, locale) => dtf(`${locale}-u-ca-japanese`, { dateStyle: "long" }).format(day),
  };
  systems.set("japanese", sys);
  return sys;
}

// ---- Bahá'í (Badí') calendar ----

/** Transliterated Badí' month names; index 0-18 = months 1-19 (ʻAláʼ, the fasting month, is 19). */
export const BADI_MONTHS = ["Bahá", "Jalál", "Jamál", "ʻAẓamat", "Núr", "Raḥmat", "Kalimát", "Kamál", "Asmáʼ", "ʻIzzat", "Mashíyyat", "ʻIlm", "Qudrat", "Qawl", "Masáʼil", "Sharaf", "Sulṭán", "Mulk", "ʻAláʼ"];
export const AYYAM_I_HA = "Ayyám-i-Há";

/** Naw-Rúz as fixed on 21 March (the rule before 172 BE / 2015). */
export const nawRuzFixed = (gy: number) => dayFromYmd(gy, 3, 21);

/**
 * Badí' calendar. Pass `nawRuz(gregorianYear)` returning its day number: use `nawRuzTehran(A)` for the
 * astronomical rule (in force since 2015), which falls back to 21 March before 2015.
 * Ordinal months: 1-18, then 19 = Ayyám-i-Há (leap: true, 4 or 5 days), then 20 = ʻAláʼ.
 * A Badí' day starts at sunset: the tool should offer an "after sunset" toggle that adds a day.
 */
export function badiCalendar(nawRuz: (gy: number) => number = nawRuzFixed): CalendarSystem {
  const cache = new Map<number, MonthInfo[]>();
  const months = (y: number): MonthInfo[] => {
    const c = cache.get(y);
    if (c) return c;
    const s = nawRuz(y + 1843);
    const next = nawRuz(y + 1844);
    const out: MonthInfo[] = [];
    for (let i = 0; i < 18; i++) out.push({ m: i + 1, leap: false, days: 19, start: s + i * 19 * DAY });
    const ha = s + 18 * 19 * DAY;
    const haDays = (next - ha) / DAY - 19;
    out.push({ m: 19, leap: true, days: haDays, start: ha });
    out.push({ m: 20, leap: false, days: 19, start: ha + haDays * DAY });
    cache.set(y, out);
    return out;
  };
  return {
    id: "badi",
    supported: true,
    toParts(day) {
      const gy = new Date(day).getUTCFullYear();
      const y = day >= nawRuz(gy) ? gy - 1843 : gy - 1844;
      const ms = months(y);
      const i = ms.findIndex((x) => day >= x.start && day < x.start + x.days * DAY);
      return { y, m: i + 1, d: (day - ms[i].start) / DAY + 1 };
    },
    fromParts({ y, m, d }) {
      const mi = months(y)[m - 1];
      return mi && d >= 1 && d <= mi.days ? mi.start + (d - 1) * DAY : null;
    },
    months,
    monthName: (_y, m) => (m === 19 ? AYYAM_I_HA : BADI_MONTHS[m === 20 ? 18 : m - 1] ?? ""),
    yearLabel: (y, locale) => `${nf(y, locale)} BE`,
    format(day, locale) {
      const p = this.toParts(day);
      return `${nf(p.d, locale)} ${this.monthName(p.y, p.m, locale)} ${this.yearLabel(p.y, locale)}`;
    },
  };
}

/**
 * March day of Naw-Rúz where the Bahá'í World Centre's published table (HM Nautical Almanac Office data)
 * differs from our computation. 2026: the equinox and Tehran sunset are 20 seconds apart; bahai.org says 21.
 * Checked against the published 2015-2031 dates. 2059 is also within 2 minutes; verify when the table covers it.
 */
export const NAW_RUZ_PUBLISHED: Record<number, number> = { 2026: 21 };

/** Naw-Rúz by the Tehran rule: the day the March equinox happens before sunset in Tehran (21 March before 2015). */
export function nawRuzTehran(A: { seasons(y: number): { marEquinox: number }; sunRiseSet(day: number, p: { lat: number; lng: number; tz: string }): { set: number } }) {
  const cache = new Map<number, number>();
  return (gy: number) => {
    if (gy < 2015) return nawRuzFixed(gy);
    if (NAW_RUZ_PUBLISHED[gy]) return dayFromYmd(gy, 3, NAW_RUZ_PUBLISHED[gy]);
    const c = cache.get(gy);
    if (c !== undefined) return c;
    const eq = A.seasons(gy).marEquinox;
    const tehran = { lat: 35.6892, lng: 51.389, tz: "Asia/Tehran" };
    const d = Math.floor((eq + 210 * 60000) / DAY) * DAY; // date of the equinox at UTC+3:30
    const r = eq < A.sunRiseSet(d, tehran).set ? d : d + DAY;
    cache.set(gy, r);
    return r;
  };
}

// ---- Lunisolar engine as a calendar system ----

/** Wrap ./lunisolar (Chinese, Vietnamese, Korean, Japanese) as a CalendarSystem. `monthLabel` names a month. */
export function lunisolarCalendar(L: Lunisolar, monthLabel: (month: number, leap: boolean, locale: string) => string): CalendarSystem {
  const months = (y: number): MonthInfo[] => L.yearMonths(y).map((m, i) => ({ m: i + 1, leap: m.leap, days: m.days, start: m.start }));
  return {
    id: L.id,
    supported: true,
    toParts(day) {
      const p = L.fromDay(day);
      const i = L.yearMonths(p.year).findIndex((m) => m.month === p.month && m.leap === p.leap);
      return { y: p.year, m: i + 1, d: p.day };
    },
    fromParts({ y, m, d }) {
      const mi = months(y)[m - 1];
      return mi && d >= 1 && d <= mi.days ? mi.start + (d - 1) * DAY : null;
    },
    months,
    monthName(y, m, locale) {
      const mi = L.yearMonths(y)[m - 1];
      return mi ? monthLabel(mi.month, mi.leap, locale) : "";
    },
    yearLabel: (y, locale) => nf(y, locale),
    format(day, locale) {
      const p = this.toParts(day);
      return `${nf(p.d, locale)} ${this.monthName(p.y, p.m, locale)} ${nf(p.y, locale)}`;
    },
  };
}

// ---- Maya calendar ----

export const TZOLKIN_NAMES = ["Imix", "Ik'", "Ak'b'al", "K'an", "Chikchan", "Kimi", "Manik'", "Lamat", "Muluk", "Ok", "Chuwen", "Eb'", "B'en", "Ix", "Men", "K'ib'", "Kab'an", "Etz'nab'", "Kawak", "Ajaw"];
export const HAAB_NAMES = ["Pop", "Wo'", "Sip", "Sotz'", "Sek", "Xul", "Yaxk'in", "Mol", "Ch'en", "Yax", "Sak'", "Keh", "Mak", "K'ank'in", "Muwan", "Pax", "K'ayab", "Kumk'u", "Wayeb'"];

/**
 * Maya Long Count, Tzolk'in and Haab' of a JDN. `correlation` is the JDN of 13.0.0.0.0 4 Ajaw 8 Kumk'u:
 * 584283 (GMT, the most used) or 584285 (astronomical variant). Show the choice in the tool.
 */
export function mayaFromJdn(jdn: number, correlation = 584283) {
  const days = jdn - correlation;
  const mod = (a: number, b: number) => ((a % b) + b) % b;
  const baktun = Math.floor(days / 144000);
  let r = mod(days, 144000);
  const katun = Math.floor(r / 7200);
  r %= 7200;
  const tun = Math.floor(r / 360);
  r %= 360;
  const uinal = Math.floor(r / 20);
  const kin = r % 20;
  const tzNum = mod(days + 3, 13) + 1;
  const tzName = mod(days + 19, 20);
  const haab = mod(days + 348, 365);
  return {
    longCount: [baktun, katun, tun, uinal, kin],
    longCountText: `${baktun}.${katun}.${tun}.${uinal}.${kin}`,
    tzolkin: { n: tzNum, name: TZOLKIN_NAMES[tzName] },
    haab: { d: haab % 20, month: HAAB_NAMES[Math.floor(haab / 20)] },
  };
}

// ---- Helpers for grids ----

/** First day of the week for a language: 0 Sunday ... 6 Saturday (Intl weekInfo where available). */
export function weekStart(lang: string): number {
  try {
    const loc = new Intl.Locale(lang) as Intl.Locale & { weekInfo?: { firstDay: number }; getWeekInfo?: () => { firstDay: number } };
    const fd = loc.getWeekInfo?.().firstDay ?? loc.weekInfo?.firstDay;
    if (fd) return fd % 7;
  } catch {
    /* old browser */
  }
  return ["ar", "ur", "fa"].includes(lang) ? 6 : ["en", "ja", "zh", "he", "hi", "pt", "ko"].includes(lang) ? 0 : 1;
}

/** Day numbers of one month of any calendar system. */
export function monthDays(sys: CalendarSystem, y: number, m: number): number[] {
  const mi = sys.months(y)[m - 1];
  return mi ? Array.from({ length: mi.days }, (_, i) => mi.start + i * DAY) : [];
}

/** Step a (year, ordinal month) pair by n months in any calendar system. */
export function stepMonth(sys: CalendarSystem, y: number, m: number, n: number) {
  while (n > 0) {
    if (m < sys.months(y).length) m++;
    else (y++, (m = 1));
    n--;
  }
  while (n < 0) {
    if (m > 1) m--;
    else (y--, (m = sys.months(y).length));
    n++;
  }
  return { y, m };
}
