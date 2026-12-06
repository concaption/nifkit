// Hebrew anniversaries: yahrzeit (anniversary of a death) and Hebrew birthdays (bar and bat mitzvah).
// Written from the classical rules (as set out by Dershowitz and Reingold, Calendrical Calculations):
//   - Yahrzeit of 30 Cheshvan or 30 Kislev in a year where that day is missing: the 29th, when the year
//     after the death also lacked it, else the 1st of the next month. This is the common Ashkenazi rule.
//   - Adar of a non-leap year falls in a leap year on Adar I or Adar II depending on custom (a setting).
//   - Birthdays (bar / bat mitzvah): a 30th that does not exist moves to the 1st of the next month;
//     born in Adar of a non-leap year, the leap-year birthday is in Adar II (the widespread ruling).
// The tools say that customs differ and suggest asking a rabbi.
import { ADAR, ADAR_II, CHESHVAN, KISLEV, SHEVAT, TEVET, fromHebrew, isLeapYear, longCheshvan, monthLength, shortKislev, toHebrew, type HDate } from "./hdate";
import { DAY } from "../_faith/zone";

export type AdarRule = "adar1" | "adar2";

/** Hebrew date of a civil day, moved to the next day when the event happened after sunset. */
export const hebrewOfEvent = (day: number, afterSunset: boolean) => toHebrew(afterSunset ? day + DAY : day);

/** Day number of the yahrzeit of `death` in Hebrew year y. `adar` decides Adar deaths in a non-leap year when y is leap. */
export function yahrzeit(death: HDate, y: number, adar: AdarRule = "adar1"): number | null {
  if (y <= death.y) return null;
  const { m, d } = death;
  if (m === CHESHVAN && d === 30 && !longCheshvan(death.y + 1)) return fromHebrew(y, KISLEV, 1) - DAY;
  if (m === KISLEV && d === 30 && shortKislev(death.y + 1)) return fromHebrew(y, TEVET, 1) - DAY;
  if (m === ADAR_II) return fromHebrew(y, isLeapYear(y) ? ADAR_II : ADAR, d);
  if (m === ADAR && d === 30 && !isLeapYear(y)) return fromHebrew(y, SHEVAT, 30);
  if (m === ADAR && !isLeapYear(death.y) && isLeapYear(y) && adar === "adar2") return fromHebrew(y, ADAR_II, d);
  return fromHebrew(y, m, 1) + (d - 1) * DAY;
}

/** Day number of the Hebrew birthday of `birth` in Hebrew year y (a missing 30th moves to the 1st). */
export function hebrewBirthday(birth: HDate, y: number): number {
  const { m, d } = birth;
  const lastOfBirthYear = isLeapYear(birth.y) ? ADAR_II : ADAR;
  if (m === lastOfBirthYear) return fromHebrew(y, isLeapYear(y) ? ADAR_II : ADAR, 1) + (d - 1) * DAY;
  return fromHebrew(y, m, 1) + (d - 1) * DAY;
}

/** True when the anniversary falls on a date other than the same day and month (shown as a note). */
export function moved(orig: HDate, day: number) {
  const h = toHebrew(day);
  return h.m !== orig.m || h.d !== orig.d;
}

export { monthLength };
