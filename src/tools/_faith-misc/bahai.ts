// Bahá'í Holy Days on the Badí' calendar (in force since Naw-Rúz 172 B.E., 2015). Dates and names only:
// no Bahá'í writings are shipped. Days begin at sunset; a holy day starts the evening before its date.
//   - Naw-Rúz: the day the March equinox falls before sunset in Tehran (shared nawRuzTehran, with the
//     published 2026 override kept).
//   - Fixed Badí' dates for Ridván, the Declaration and Martyrdom of the Báb, the Ascensions and the Day
//     of the Covenant.
//   - Twin Holy Birthdays: the first and second days after the eighth new moon following Naw-Rúz, with
//     Tehran as the reference.
import type { Astro } from "../_faith/astro";
import { badiCalendar, nawRuzTehran, type CalendarSystem } from "../_faith/calendar-system";
import { DAY, dayOf } from "../_faith/zone";

export const TEHRAN = { lat: 35.6892, lng: 51.389, tz: "Asia/Tehran" };

/** key, Badí' month (1-18 regular, 19 Ayyám-i-Há, 20 ʻAláʼ) and day; `work` = work suspended. */
export const FIXED_HOLY_DAYS = [
  { key: "nawRuz", m: 1, d: 1, work: true },
  { key: "ridvan1", m: 2, d: 13, work: true },
  { key: "ridvan9", m: 3, d: 2, work: true },
  { key: "ridvan12", m: 3, d: 5, work: true },
  { key: "declarationBab", m: 4, d: 8, work: true },
  { key: "ascensionBahaullah", m: 4, d: 13, work: true },
  { key: "martyrdomBab", m: 6, d: 17, work: true },
  { key: "covenant", m: 14, d: 4, work: false },
  { key: "ascensionAbdulBaha", m: 14, d: 6, work: false },
] as const;

export type HolyDay = { key: string; day: number; work: boolean; days?: number };

export function makeBahai(A: Astro) {
  const nawRuz = nawRuzTehran(A);
  const cal: CalendarSystem = badiCalendar(nawRuz);
  /** Gregorian day of the Badí' day that contains an instant (Tehran sunset rule). */
  const badiDayOf = (ms: number) => {
    const d = dayOf(ms, TEHRAN.tz);
    return ms >= A.sunRiseSet(d, TEHRAN).set ? d + DAY : d;
  };
  function twinBirthdays(badiYear: number) {
    const nr = nawRuz(badiYear + 1843);
    const nms = A.newMoons(nr - DAY, nr + 260 * DAY).filter((t) => badiDayOf(t) >= nr);
    const day = badiDayOf(nms[7]);
    return [day + DAY, day + 2 * DAY];
  }
  function holyDays(badiYear: number): HolyDay[] {
    const out: HolyDay[] = FIXED_HOLY_DAYS.map((h) => ({ key: h.key, day: cal.fromParts({ y: badiYear, m: h.m, d: h.d })!, work: h.work }));
    const [bab, baha] = twinBirthdays(badiYear);
    out.push({ key: "birthBab", day: bab, work: true }, { key: "birthBahaullah", day: baha, work: true });
    const ha = cal.months(badiYear)[18];
    out.push({ key: "ayyamiHa", day: ha.start, work: false, days: ha.days });
    out.push({ key: "fast", day: cal.months(badiYear)[19].start, work: false, days: 19 });
    return out.sort((a, b) => a.day - b.day);
  }
  return { cal, nawRuz, holyDays, twinBirthdays, badiDayOf };
}
