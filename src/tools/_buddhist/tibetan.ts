// Tibetan calendar, Phugpa (Phuglug) system, the one used by most almanacs in Tibet, India, Nepal and Bhutan
// (Bhutan and the Tsurphu tradition differ slightly). Implemented from the arithmetic published by
// Svante Janson, "Tibetan calendar mathematics" (arXiv:1401.6285), with epoch E806:
//
//   month count  n  = floor((67 M* + 61 + 17) / 65), M* = 12 (Y - 806) + M - 3; a leap month (ix = 48, 49) comes
//                     first and has n - 1
//   true date       = mean date + moon equation / 60 - sun equation / 60 (Julian Day of the civil day = floor)
//
// A lunar day d (tithi, 1..30) is written on the civil day in which it ends. A tithi that ends on the same
// day as the one before is skipped (chad); when two days pass, the earlier day repeats the number (lhag).
// Checked against published Losar and Saga Dawa dates; see the test notes in memory/features/tools-buddhist.md.
import { DAY } from "../_faith/zone";

const M0 = 2015501 + 4783 / 5656;
const M1 = 167025 / 5656;
const M2 = 11135 / 11312;
const SUN = [0, 6, 10, 11];
const MOON = [0, 5, 10, 15, 19, 22, 24, 25];
const frac = (x: number) => x - Math.floor(x);

/** Symmetric table with interpolation: t holds a quarter (q steps), the other three quarters mirror it. */
function table(t: number[], q: number, i: number) {
  const p = 4 * q;
  i = ((i % p) + p) % p;
  const f = (x: number) => {
    const a = Math.floor(x);
    return a >= q ? t[q] : t[a] + (t[a + 1] - t[a]) * (x - a);
  };
  if (i <= q) return f(i);
  if (i <= 2 * q) return f(2 * q - i);
  if (i <= 3 * q) return -f(i - 2 * q);
  return -f(p - i);
}

/** Phugpa true date (Julian Day, fractional) at the end of lunar day d of true month n. */
export function trueDate(n: number, d: number) {
  const mean = n * M1 + d * M2 + M0;
  const sunAnomaly = frac(n * (65 / 804) + d * (13 / 4824) + 743 / 804 - 1 / 4);
  const moonAnomaly = frac(n * (253 / 3528) + d / 28 + 475 / 3528);
  return mean + table(MOON, 7, 28 * moonAnomaly) / 60 - table(SUN, 3, 12 * sunAnomaly) / 60;
}

const mStar = (y: number, m: number) => 12 * (y - 806) + m - 3;
/** True when month m of Tibetan year y is doubled (its leap copy comes first). */
export const isLeapMonth = (y: number, m: number) => [48, 49].includes((((67 * mStar(y, m) + 61) % 65) + 65) % 65);
/** True month count of month m (1-12) of year y; the leap copy is one less. */
export const monthCount = (y: number, m: number, leap = false) => Math.floor((67 * mStar(y, m) + 78) / 65) - (leap ? 1 : 0);

const jdToDay = (jd: number) => (jd - 2440588) * DAY;
const dayToJd = (day: number) => Math.round(day / DAY) + 2440588;
const civil = (n: number, d: number) => Math.floor(trueDate(n, d));

/** Civil day of lunar day d of a month (for a skipped day: the day on which it ends, shared with d - 1). */
export function tibDay(y: number, m: number, d: number, leap = false) {
  return jdToDay(civil(monthCount(y, m, leap), d));
}
/** Losar (1st day of month 1) of Tibetan year y, named by the Western year in which it falls. */
export const losar = (y: number) => jdToDay(civil(monthCount(y - 1, 12), 30) + 1);

export type TibMonth = { year: number; month: number; leap: boolean; n: number; start: number; end: number };
/** Months of Tibetan year y in order, with their first and last civil days. */
export function tibMonths(y: number): TibMonth[] {
  const out: TibMonth[] = [];
  for (let m = 1; m <= 12; m++) {
    const variants = isLeapMonth(y, m) ? [true, false] : [false];
    for (const leap of variants) {
      const n = monthCount(y, m, leap);
      out.push({ year: y, month: m, leap, n, start: jdToDay(civil(n - 1, 30) + 1), end: jdToDay(civil(n, 30)) });
    }
  }
  return out;
}

export type TibDate = { year: number; month: number; leapMonth: boolean; d: number; repeated: boolean; skippedBefore: boolean };
/** Tibetan date of a civil day. `repeated` marks the first of two days with the same number; `skippedBefore` that d - 1 was skipped. */
export function tibetanDate(day: number): TibDate {
  const jd = dayToJd(day);
  const gy = new Date(day).getUTCFullYear();
  for (const y of [gy, gy + 1, gy - 1])
    for (const mo of tibMonths(y)) {
      if (day < mo.start || day > mo.end) continue;
      for (let d = 1; d <= 30; d++) {
        const c = civil(mo.n, d);
        if (c < jd) continue;
        return { year: y, month: mo.month, leapMonth: mo.leap, d, repeated: c > jd, skippedBefore: d >= 2 && civil(mo.n, d - 1) === civil(mo.n, d - 2) };
      }
    }
  throw new Error("tibetanDate: out of range");
}

const ELEMENTS = ["wood", "fire", "earth", "iron", "water"];
const ANIMALS = ["rat", "ox", "tiger", "rabbit", "dragon", "snake", "horse", "sheep", "monkey", "bird", "dog", "pig"];
/** Element, gender and animal of year y (keys for translation), the royal year and the rabjung (60-year cycle). */
export function tibYearInfo(y: number) {
  const s = (((y - 4) % 10) + 10) % 10;
  const b = (((y - 4) % 12) + 12) % 12;
  const k = y - 1027;
  return { element: ELEMENTS[Math.floor(s / 2)], male: s % 2 === 0, animal: ANIMALS[b], royal: y + 127, rabjung: Math.floor(k / 60) + 1, inCycle: (((k % 60) + 60) % 60) + 1 };
}
