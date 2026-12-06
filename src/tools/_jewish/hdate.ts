// Hebrew (Jewish) calendar arithmetic, written from the published rules (molad, dehiyyot), not from any
// GPL library. Pure functions, no React. Day numbers are UTC-midnight ms of the Gregorian date (_faith/zone).
//
//   const h = toHebrew(dayFromYmd(2026, 12, 5));   // { y: 5787, m: 9, d: 25 }  (m: Nisan = 1 ... Adar II = 13)
//   fromHebrew(5787, KISLEV, 25)                   // day number
//   monthsOfYear(5787)                             // months in year order, Tishrei first
//   hebrewDateHe(h)                                // "כ״ה כסלו תשפ״ז"
//   molad(5787, TEVET)                             // { dow, hours, minutes, chalakim, ms }
//
// Months use the traditional numbering: Nisan 1, Iyyar 2, Sivan 3, Tammuz 4, Av 5, Elul 6, Tishrei 7,
// Cheshvan 8, Kislev 9, Tevet 10, Shevat 11, Adar (Adar I in a leap year) 12, Adar II 13.
// The browser's Intl hebrew calendar is used only for localized month names; tests compare both.
import { hebrewNumeral } from "../_faith/translit";
import { DAY } from "../_faith/zone";

export const NISAN = 1, IYYAR = 2, SIVAN = 3, TAMMUZ = 4, AV = 5, ELUL = 6, TISHREI = 7, CHESHVAN = 8, KISLEV = 9, TEVET = 10, SHEVAT = 11, ADAR = 12, ADAR_II = 13;
export type HDate = { y: number; m: number; d: number };

/** RD (Rata Die) of 1 Tishrei AM 1, and RD of 1970-01-01. */
const EPOCH_RD = -1373427;
const UNIX_RD = 719163;
const rdToDay = (rd: number) => (rd - UNIX_RD) * DAY;
const dayToRd = (day: number) => Math.round(day / DAY) + UNIX_RD;

export const isLeapYear = (y: number) => (7 * y + 1) % 19 < 7;
export const monthsInYear = (y: number) => (isLeapYear(y) ? 13 : 12);

function elapsedDays(y: number) {
  const months = Math.floor((235 * y - 234) / 19);
  const parts = 12084 + 13753 * months;
  const day = months * 29 + Math.floor(parts / 25920);
  return (3 * (day + 1)) % 7 < 3 ? day + 1 : day;
}
function yearDelay(y: number) {
  const a = elapsedDays(y - 1);
  const b = elapsedDays(y);
  const c = elapsedDays(y + 1);
  return c - b === 356 ? 2 : b - a === 382 ? 1 : 0;
}
const nyCache = new Map<number, number>();
/** RD of 1 Tishrei of year y. */
function newYearRd(y: number) {
  let v = nyCache.get(y);
  if (v === undefined) {
    v = EPOCH_RD + elapsedDays(y) + yearDelay(y);
    nyCache.set(y, v);
  }
  return v;
}
/** Day number of Rosh Hashanah (1 Tishrei) of year y. */
export const roshHashanah = (y: number) => rdToDay(newYearRd(y));
export const daysInYear = (y: number) => newYearRd(y + 1) - newYearRd(y);
export const longCheshvan = (y: number) => daysInYear(y) % 10 === 5;
export const shortKislev = (y: number) => daysInYear(y) % 10 === 3;

export function monthLength(y: number, m: number) {
  if (m === IYYAR || m === TAMMUZ || m === ELUL || m === TEVET || m === ADAR_II) return 29;
  if (m === ADAR && !isLeapYear(y)) return 29;
  if (m === CHESHVAN && !longCheshvan(y)) return 29;
  if (m === KISLEV && shortKislev(y)) return 29;
  return 30;
}

/** Months of year y in calendar order (Tishrei first). */
export function monthOrder(y: number): number[] {
  const last = monthsInYear(y);
  const out: number[] = [];
  for (let m = TISHREI; m <= last; m++) out.push(m);
  for (let m = NISAN; m < TISHREI; m++) out.push(m);
  return out;
}

function fromHebrewRd(y: number, m: number, d: number) {
  let rd = newYearRd(y) + d - 1;
  if (m < TISHREI) {
    for (let i = TISHREI; i <= monthsInYear(y); i++) rd += monthLength(y, i);
    for (let i = NISAN; i < m; i++) rd += monthLength(y, i);
  } else {
    for (let i = TISHREI; i < m; i++) rd += monthLength(y, i);
  }
  return rd;
}

/** Day number of a Hebrew date. Days past the month's end roll into the next month (as arithmetic does). */
export const fromHebrew = (y: number, m: number, d: number) => rdToDay(fromHebrewRd(y, m, d));

/** Strict version: null when the month or day does not exist in that year. */
export function fromHebrewStrict(y: number, m: number, d: number) {
  if (y < 1 || m < 1 || m > monthsInYear(y) || d < 1 || d > monthLength(y, m)) return null;
  return fromHebrew(y, m, d);
}

/** Hebrew date of a day number (the daytime date; for "after sunset" pass the next day). */
export function toHebrew(day: number): HDate {
  const rd = dayToRd(day);
  let y = Math.floor((rd - EPOCH_RD) / (35975351 / 98496)) + 1;
  while (newYearRd(y) > rd) y--;
  while (newYearRd(y + 1) <= rd) y++;
  let m = rd < fromHebrewRd(y, NISAN, 1) ? TISHREI : NISAN;
  while (rd > fromHebrewRd(y, m, monthLength(y, m))) m++;
  return { y, m, d: rd - fromHebrewRd(y, m, 1) + 1 };
}

/** Position (1-based) of a month in its year, Tishrei = 1. */
export const monthOrdinal = (y: number, m: number) => monthOrder(y).indexOf(m) + 1;

// ---- Names ----

/** Transliterated month names (proper nouns, as most English calendars print them). */
export function monthNameEn(y: number, m: number) {
  const leap = isLeapYear(y);
  return ["", "Nisan", "Iyyar", "Sivan", "Tamuz", "Av", "Elul", "Tishrei", "Cheshvan", "Kislev", "Tevet", "Sh'vat", leap ? "Adar I" : "Adar", "Adar II"][m];
}
export function monthNameHe(y: number, m: number) {
  const leap = isLeapYear(y);
  return ["", "ניסן", "אייר", "סיון", "תמוז", "אב", "אלול", "תשרי", "חשון", "כסלו", "טבת", "שבט", leap ? "אדר א׳" : "אדר", "אדר ב׳"][m];
}

const intlNames = new Map<string, Intl.DateTimeFormat | null>();
/** Month name in the page language from the browser's Hebrew calendar; transliteration when unavailable or for en. */
export function monthName(y: number, m: number, lang: string) {
  if (lang === "he") return monthNameHe(y, m);
  if (lang.startsWith("en")) return monthNameEn(y, m);
  let f = intlNames.get(lang);
  if (f === undefined) {
    try {
      const x = new Intl.DateTimeFormat(`${lang}-u-ca-hebrew`, { timeZone: "UTC", month: "long" });
      f = x.resolvedOptions().calendar === "hebrew" ? x : null;
    } catch {
      f = null;
    }
    intlNames.set(lang, f);
  }
  if (!f) return monthNameEn(y, m);
  const name = f.format(fromHebrew(y, m, 15));
  // Some engines print a number when they lack names for the language.
  return /\d/.test(name) ? monthNameEn(y, m) : name;
}

/** "25 Kislev 5787" with transliterated month names (digits in the page language). */
export function hebrewDateEn(h: HDate, lang = "en") {
  const nf = (n: number) => {
    try {
      return new Intl.NumberFormat(lang, { useGrouping: false }).format(n);
    } catch {
      return String(n);
    }
  };
  return `${nf(h.d)} ${monthName(h.y, h.m, lang)} ${nf(h.y)}`;
}
/** "כ״ה כסלו תשפ״ז" in Hebrew letters. */
export const hebrewDateHe = (h: HDate) => `${hebrewNumeral(h.d)} ${monthNameHe(h.y, h.m)} ${hebrewNumeral(h.y)}`;

// ---- Molad ----

/**
 * Molad (mean conjunction) of month m in year y, in the traditional reckoning (Jerusalem mean time).
 * `dow` 0 Sunday ... 6 Saturday and `hours` (0-23) are civil clock values; `chalakim` 0-17 (1/1080 hour each).
 */
export function molad(y: number, m: number) {
  const months = Math.floor((235 * y - 234) / 19) + monthOrdinal(y, m) - 1;
  // BaHaRaD: day 2, 5 hours, 204 parts after the start of the week (Sunday 6 pm).
  const parts = 31524 + 765433 * months;
  const days = Math.floor(parts / 25920);
  const rem = parts - days * 25920;
  const tradHours = Math.floor(rem / 1080);
  const part = rem % 1080;
  const tradDow = days % 7; // the traditional day that started at 6 pm the evening before
  const dow = tradHours < 6 ? (tradDow + 6) % 7 : tradDow;
  const hours = tradHours < 6 ? tradHours + 18 : tradHours - 6;
  // Instant: Sunday 6 pm before 1 Tishrei AM 1, Jerusalem mean time (UTC+2:21).
  const epochMs = (EPOCH_RD - 1 - UNIX_RD) * DAY + 18 * 3600000 - 141 * 60000;
  return { dow, hours, minutes: Math.floor(part / 18), chalakim: part % 18, ms: epochMs + (parts / 25920) * DAY };
}
