// Easter (computus) and the Julian, Gregorian and Revised Julian calendars. Pure maths, no dependencies.
//
// Dates are carried as Julian Day Numbers (JDN, an integer day count; 1 Jan 2000 Gregorian = 2451545)
// or as day numbers (UTC-midnight ms, see ./zone). Years are astronomical: 0 = 1 BC, -1 = 2 BC.
//
//   easterWestern(2027)          // day number of Western Easter Sunday (Gregorian computus)
//   easterOrthodox(2027)         // day number (Gregorian calendar) of Orthodox Pascha (Julian computus)
//   easterJulianMD(2027)         // { m, d } in the Julian calendar
//   julianToJdn(1752, 9, 2) + 1 === gregorianToJdn(1752, 9, 14)
//   jdnToJulian(jdn), jdnToGregorian(jdn), revisedJulianToJdn(y, m, d), jdnToRevisedJulian(jdn)
//   julianOffset(day)            // days the Julian calendar is behind the Gregorian on that date (13 in 1900-2099)
import { DAY } from "./zone";

export type YMD = { y: number; m: number; d: number };

const div = (a: number, b: number) => Math.floor(a / b);

/** JDN of a proleptic Gregorian date. */
export function gregorianToJdn(y: number, m: number, d: number) {
  const a = div(14 - m, 12);
  const yy = y + 4800 - a;
  const mm = m + 12 * a - 3;
  return d + div(153 * mm + 2, 5) + 365 * yy + div(yy, 4) - div(yy, 100) + div(yy, 400) - 32045;
}

/** JDN of a proleptic Julian date. */
export function julianToJdn(y: number, m: number, d: number) {
  const a = div(14 - m, 12);
  const yy = y + 4800 - a;
  const mm = m + 12 * a - 3;
  return d + div(153 * mm + 2, 5) + 365 * yy + div(yy, 4) - 32083;
}

/** Proleptic Gregorian date of a JDN. */
export function jdnToGregorian(jdn: number): YMD {
  const a = jdn + 32044;
  const b = div(4 * a + 3, 146097);
  const c = a - div(146097 * b, 4);
  const d = div(4 * c + 3, 1461);
  const e = c - div(1461 * d, 4);
  const m = div(5 * e + 2, 153);
  return { d: e - div(153 * m + 2, 5) + 1, m: m + 3 - 12 * div(m, 10), y: 100 * b + d - 4800 + div(m, 10) };
}

/** Proleptic Julian date of a JDN. */
export function jdnToJulian(jdn: number): YMD {
  const c = jdn + 32082;
  const d = div(4 * c + 3, 1461);
  const e = c - div(1461 * d, 4);
  const m = div(5 * e + 2, 153);
  return { d: e - div(153 * m + 2, 5) + 1, m: m + 3 - 12 * div(m, 10), y: d - 4800 + div(m, 10) };
}

export const isJulianLeap = (y: number) => ((y % 4) + 4) % 4 === 0;
export const isGregorianLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
/** Revised Julian (Milankovic, 1923): century years are leap only when year mod 900 is 200 or 600. */
export const isRevisedJulianLeap = (y: number) => (y % 100 !== 0 ? y % 4 === 0 : [200, 600].includes(((y % 900) + 900) % 900));

const MONTH = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
export function monthLength(y: number, m: number, cal: "gregorian" | "julian" | "revised-julian" = "gregorian") {
  const leap = cal === "julian" ? isJulianLeap(y) : cal === "revised-julian" ? isRevisedJulianLeap(y) : isGregorianLeap(y);
  return m === 2 && leap ? 29 : MONTH[m - 1];
}

/** Leap years of the Revised Julian calendar in years 1..Y (a cumulative count; differences are right for any Y). */
const rjLeaps = (Y: number) => div(Y, 4) - div(Y, 100) + div(Y + 700, 900) + div(Y + 300, 900);

/**
 * Revised Julian to JDN. 1 Jan 1 RJ = JDN 1721426 (as in the proleptic Gregorian calendar). Identical to
 * the Gregorian calendar from 1 Mar 1600 to 28 Feb 2800.
 */
export function revisedJulianToJdn(y: number, m: number, d: number) {
  let days = 365 * (y - 1) + rjLeaps(y - 1);
  for (let i = 1; i < m; i++) days += monthLength(y, i, "revised-julian");
  return 1721426 + days + d - 1;
}

/** Revised Julian date of a JDN. */
export function jdnToRevisedJulian(jdn: number): YMD {
  // Start from the Gregorian date (equal or within a day or two for any practical year) and correct.
  let { y } = jdnToGregorian(jdn);
  while (revisedJulianToJdn(y, 1, 1) > jdn) y--;
  while (revisedJulianToJdn(y + 1, 1, 1) <= jdn) y++;
  let rest = jdn - revisedJulianToJdn(y, 1, 1);
  let m = 1;
  while (rest >= monthLength(y, m, "revised-julian")) rest -= monthLength(y, m++, "revised-julian");
  return { y, m, d: rest + 1 };
}

/** Day number (UTC-midnight ms) from a JDN and back. */
export const dayFromJdn = (jdn: number) => (jdn - 2440588) * DAY;
export const jdnFromDay = (day: number) => Math.round(day / DAY) + 2440588;

/** Western Easter Sunday in the Gregorian calendar (Meeus / Jones / Butcher). Valid from 1583. */
export function easterGregorianMD(y: number) {
  const a = y % 19;
  const b = div(y, 100);
  const c = y % 100;
  const d = div(b, 4);
  const e = b % 4;
  const f = div(b + 8, 25);
  const g = div(b - f + 1, 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = div(c, 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = div(a + 11 * h + 22 * l, 451);
  const month = div(h + l - 7 * m + 114, 31);
  return { m: month, d: ((h + l - 7 * m + 114) % 31) + 1 };
}

/** Easter Sunday in the Julian calendar (Meeus' Julian algorithm), as used by the Orthodox churches. */
export function easterJulianMD(y: number) {
  const a = y % 4;
  const b = y % 7;
  const c = y % 19;
  const d = (19 * c + 15) % 30;
  const e = (2 * a + 4 * b - d + 34) % 7;
  const month = div(d + e + 114, 31);
  return { m: month, d: ((d + e + 114) % 31) + 1 };
}

/** Day number of Western Easter Sunday. */
export function easterWestern(y: number) {
  const { m, d } = easterGregorianMD(y);
  return dayFromJdn(gregorianToJdn(y, m, d));
}

/** Day number (shown in the Gregorian calendar) of Orthodox Pascha (Julian computus). */
export function easterOrthodox(y: number) {
  const { m, d } = easterJulianMD(y);
  return dayFromJdn(julianToJdn(y, m, d));
}

/** How many days the Julian calendar is behind the Gregorian on a given day (10 in 1582-1700, 13 in 1900-2099). */
export function julianOffset(day: number) {
  const jdn = jdnFromDay(day);
  const g = jdnToGregorian(jdn);
  const j = jdnToJulian(jdn);
  return gregorianToJdn(g.y, g.m, g.d) - gregorianToJdn(j.y, j.m, j.d);
}

/** Weekday 0 (Sunday) to 6 of a JDN. */
export const weekdayOfJdn = (jdn: number) => (((jdn + 1) % 7) + 7) % 7;
