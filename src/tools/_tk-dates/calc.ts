// Pure date maths for the tk-dates pack: proleptic Gregorian (and Julian) weekdays with worked steps, leap-year
// rules, and day offsets. Months are 1-12, weekdays 0 = Sunday.

export const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
export const isJulianLeap = (y: number) => ((y % 4) + 4) % 4 === 0;
export const monthDays = (y: number, m: number, julian = false) => [31, (julian ? isJulianLeap(y) : isLeap(y)) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
const mod = (a: number, b: number) => ((a % b) + b) % b;

/** Zeller's congruence (Gregorian or Julian), returning the weekday (0 = Sunday) and the intermediate values. */
export function zeller(y: number, m: number, d: number, julian = false) {
  const mm = m < 3 ? m + 12 : m;
  const yy = m < 3 ? y - 1 : y;
  const K = mod(yy, 100);
  const J = Math.floor(yy / 100);
  const a = Math.floor((13 * (mm + 1)) / 5);
  const b = Math.floor(K / 4);
  const cTerm = julian ? 5 + 6 * J : Math.floor(J / 4) + 5 * J;
  const h = mod(d + a + K + b + cTerm, 7); // 0 = Saturday
  return { mm, yy, K, J, a, b, cTerm, h, wd: mod(h + 6, 7) };
}

/** Conway's Doomsday rule (Gregorian), with each step. */
export function doomsday(y: number, m: number, d: number) {
  const c = Math.floor(y / 100);
  const anchor = mod(5 * mod(c, 4) + 2, 7); // Tuesday for 1900s, Wednesday for 2000s...
  const yy = mod(y, 100);
  const q = Math.floor(yy / 12),
    r = yy % 12,
    s = Math.floor(r / 4);
  const dd = mod(anchor + q + r + s, 7);
  const leap = isLeap(y);
  const ref = [leap ? 4 : 3, leap ? 29 : 28, 14, 4, 9, 6, 11, 8, 5, 10, 7, 12][m - 1];
  const wd = mod(dd + d - ref, 7);
  return { c, anchor, yy, q, r, s, doomsday: dd, ref, wd };
}

/** Days from 1970-01-01 for a proleptic Gregorian date (any integer year). */
export function epochDay(y: number, m: number, d: number) {
  const yy = m <= 2 ? y - 1 : y;
  const era = Math.floor(yy / 400);
  const yoe = yy - era * 400;
  const doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

export function fromEpochDay(z: number) {
  z += 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp + (mp < 10 ? 3 : -9);
  return { y: yoe + era * 400 + (m <= 2 ? 1 : 0), m, d };
}

export const weekdayOf = (y: number, m: number, d: number) => mod(epochDay(y, m, d) + 4, 7);

/** Count Mon-Fri days strictly after `from` up to and including `to` (negative if `to` is earlier). */
export function businessDaysBetween(from: number, to: number) {
  const sign = to >= from ? 1 : -1;
  const [a, b] = sign > 0 ? [from, to] : [to, from];
  const n = b - a;
  const full = Math.floor(n / 7);
  let count = full * 5;
  for (let i = a + full * 7 + 1; i <= b; i++) {
    const w = mod(i + 4, 7);
    if (w !== 0 && w !== 6) count++;
  }
  return sign * count;
}

/** Add n business days (Mon-Fri) to an epoch day. */
export function addBusinessDays(from: number, n: number) {
  const sign = n < 0 ? -1 : 1;
  let left = Math.abs(n),
    z = from;
  while (left > 0) {
    z += sign;
    const w = mod(z + 4, 7);
    if (w !== 0 && w !== 6) left--;
  }
  return z;
}

/** Why a year is or is not a leap year, as the rule chain. */
export function leapReason(y: number): { leap: boolean; steps: { rule: "div4" | "div100" | "div400"; yes: boolean }[] } {
  const s: { rule: "div4" | "div100" | "div400"; yes: boolean }[] = [{ rule: "div4", yes: y % 4 === 0 }];
  if (y % 4 !== 0) return { leap: false, steps: s };
  s.push({ rule: "div100", yes: y % 100 === 0 });
  if (y % 100 !== 0) return { leap: true, steps: s };
  s.push({ rule: "div400", yes: y % 400 === 0 });
  return { leap: y % 400 === 0, steps: s };
}

export function nextLeap(y: number, dir: 1 | -1) {
  let x = y + dir;
  while (!isLeap(x)) x += dir;
  return x;
}

export function leapYearsIn(a: number, b: number) {
  const out: number[] = [];
  for (let y = Math.min(a, b); y <= Math.max(a, b) && out.length <= 2000; y++) if (isLeap(y)) out.push(y);
  return out;
}

/** Leap-year count from year 1 to y (inclusive), closed form. */
export const leapsUpTo = (y: number) => Math.floor(y / 4) - Math.floor(y / 100) + Math.floor(y / 400);
