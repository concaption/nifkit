// Buddhist Era (B.E., Phutthasakarat / Buddha Sasana) year numbers by country.
//   - Thailand, Laos: CE + 543, the year turning on 1 January. Thailand turned on 1 April from 1889 (B.E. 2432)
//     to 1940, so 1 January to 31 March of those years were still the previous B.E.; B.E. 2483 lasted only
//     from 1 April to 31 December 1940. Before 1889 the year turned at the lunar new year (not modelled).
//   - Sri Lanka, Myanmar, Cambodia: the year turns at Vesak (the Buddha's Parinibbana counted from that full
//     moon), so CE + 543 before it and CE + 544 after. The day of Vesak comes from each country's calendar.
import type { Astro } from "../_faith/astro";
import { DAY, dayFromYmd, ymdFromDay } from "../_faith/zone";
import { poyaDays } from "./uposatha";
import { thaiDay, THAI_FIRST, THAI_LAST } from "./thai";

export type EraSystem = "thai" | "lao" | "sriLanka" | "myanmar" | "cambodia";
export const ERA_SYSTEMS: EraSystem[] = ["thai", "lao", "sriLanka", "myanmar", "cambodia"];

/** Vesak (the full-moon day that starts the new B.E.) in a Gregorian year for the Vesak-based systems. */
export function vesakDay(A: Astro, y: number, sys: "sriLanka" | "myanmar" | "cambodia"): { day: number; approx: boolean } | null {
  if (sys === "cambodia") {
    // Khmer Visak Bochea: always the 15th waxing day of month 6 (no shift in extra-month years).
    if (y < THAI_FIRST || y > THAI_LAST) return null;
    return { day: thaiDay(y, 6, true, 15)!, approx: false };
  }
  const p = poyaDays(A, dayFromYmd(y, 4, 1), dayFromYmd(y, 6, 30)).find((x) => x.month === "vesak" && !x.adhi);
  if (!p) return null;
  if (sys === "sriLanka") return { day: p.day, approx: !!p.estimated };
  // Myanmar: the full moon of Kason, taken as the astronomical full moon in Myanmar time (UTC+6:30).
  const fm = A.fullMoons(p.day - 3 * DAY, p.day + 3 * DAY)[0];
  return fm ? { day: Math.floor((fm + 390 * 60000) / DAY) * DAY, approx: true } : null;
}

/** B.E. year of a civil day in a system, with whether it rests on an approximation. */
export function beOf(A: Astro | null, day: number, sys: EraSystem): { be: number; approx: boolean; note?: "lunarNewYear" | "april" | "vesakUnknown" } {
  const { y, m } = ymdFromDay(day);
  if (sys === "thai" || sys === "lao") {
    if (sys === "thai" && y < 1941) {
      if (y < 1889) return { be: y + 543, approx: true, note: "lunarNewYear" };
      return { be: m >= 4 ? y + 543 : y + 542, approx: false, note: "april" };
    }
    return { be: y + 543, approx: false };
  }
  const v = A ? vesakDay(A, y, sys) : null;
  if (!v) return { be: y + 544, approx: true, note: "vesakUnknown" };
  return { be: day >= v.day ? y + 544 : y + 543, approx: v.approx };
}

/** Simple year conversion (no day): Thai and Lao add 543; the Vesak-based systems add 544 for most of the year. */
export const offsetOf = (sys: EraSystem) => (sys === "thai" || sys === "lao" ? 543 : 544);
