// Zoroastrian (Parsi and Irani) calendar in its three reckonings. Every year has twelve months of 30 days
// (each day named for a yazata, the roj) plus five Gatha days at the end.
//   - Shahenshahi and Kadmi (Qadimi): no leap day, so New Year moves through the Gregorian year. Kadmi runs
//     30 days ahead of Shahenshahi. Anchors: 1 Farvardin 1370 Y.Z. = 21 Aug 2000 (Shahenshahi) and
//     22 Jul 2000 (Kadmi).
//   - Fasli (Bastani): New Year fixed on 21 March, with a sixth Gatha day (Avardad-sal-Gah) on 20 March
//     in years that contain 29 February. 21 March 2000 = 1 Farvardin 1370 Y.Z. Fasli.
// Year numbers are Yazdegerdi (Y.Z.). Pure arithmetic on day numbers (UTC midnights).
import { DAY, dayFromYmd, ymdFromDay } from "../_faith/zone";
import { isGregorianLeap } from "../_faith/computus";

export type Reckoning = "shahenshahi" | "kadmi" | "fasli";
export const RECKONINGS: Reckoning[] = ["shahenshahi", "kadmi", "fasli"];

/** Roj (day) names in the usual Parsi spelling, 1-30. */
export const ROJ = ["Hormazd", "Bahman", "Ardibehesht", "Shehrevar", "Aspandad", "Khordad", "Amardad", "Dae-pa-Adar", "Adar", "Avan", "Khorshed", "Mohor", "Tir", "Gosh", "Dae-pa-Meher", "Meher", "Srosh", "Rashne", "Fravardin", "Behram", "Ram", "Govad", "Dae-pa-Din", "Din", "Ashishvangh", "Ashtad", "Asman", "Zamyad", "Mareshpand", "Aneran"];
/** Mah (month) names, 1-12. */
export const MAH = ["Fravardin", "Ardibehesht", "Khordad", "Tir", "Amardad", "Shehrevar", "Meher", "Avan", "Adar", "Dae", "Bahman", "Aspandarmad"];
/** The five Gatha days, then the Fasli leap day. */
export const GATHA = ["Ahunavad", "Ushtavad", "Spentomad", "Vohukhshathra", "Vahishtoisht", "Avardad-sal-Gah"];

/** A date: month 1-12 with roj 1-30, or month 0 with gatha 1-6. */
export type ZDate = { year: number; month: number; roj: number; gatha: number; reckoning: Reckoning };

const ANCHOR = { shahenshahi: dayFromYmd(2000, 8, 21), kadmi: dayFromYmd(2000, 7, 22) };
const floorDiv = (a: number, b: number) => Math.floor(a / b);

function fromDoy(year: number, doy: number, reckoning: Reckoning): ZDate {
  if (doy < 360) return { year, month: floorDiv(doy, 30) + 1, roj: (doy % 30) + 1, gatha: 0, reckoning };
  return { year, month: 0, roj: 0, gatha: doy - 359, reckoning };
}

/** Start (day number) of Zoroastrian year `year` in a reckoning, and its length in days. */
export function yearStart(year: number, r: Reckoning) {
  if (r === "fasli") {
    const gy = year + 630;
    return { start: dayFromYmd(gy, 3, 21), length: isGregorianLeap(gy + 1) ? 366 : 365 };
  }
  return { start: ANCHOR[r] + (year - 1370) * 365 * DAY, length: 365 };
}

export function toZoroastrian(day: number, r: Reckoning): ZDate {
  if (r === "fasli") {
    const { y } = ymdFromDay(day);
    const gy = day >= dayFromYmd(y, 3, 21) ? y : y - 1;
    return fromDoy(gy - 630, Math.round((day - dayFromYmd(gy, 3, 21)) / DAY), r);
  }
  const diff = Math.round((day - ANCHOR[r]) / DAY);
  const year = 1370 + floorDiv(diff, 365);
  return fromDoy(year, diff - (year - 1370) * 365, r);
}

/** Day number of a date; null when it does not exist (e.g. the leap Gatha outside a Fasli leap year). */
export function fromZoroastrian(z: { year: number; month: number; roj: number; gatha: number }, r: Reckoning): number | null {
  const { start, length } = yearStart(z.year, r);
  const doy = z.month ? (z.month - 1) * 30 + z.roj - 1 : 359 + z.gatha;
  if (z.month && (z.month < 1 || z.month > 12 || z.roj < 1 || z.roj > 30)) return null;
  if (!z.month && (z.gatha < 1 || doy >= length)) return null;
  return start + doy * DAY;
}

export function zLabel(z: ZDate) {
  return z.month ? `Roj ${ROJ[z.roj - 1]}, Mah ${MAH[z.month - 1]}` : `${GATHA[z.gatha - 1]} Gatha`;
}

/** Observances as (month, roj) or Gatha positions, with optional length in days. `key` names the label. */
export type ZEvent = { key: string; month: number; roj: number; gatha?: number; days?: number; group: "major" | "jashan" | "gahambar" };
export const Z_EVENTS: ZEvent[] = [
  { key: "navroz", month: 1, roj: 1, group: "major" },
  { key: "khordadSal", month: 1, roj: 6, group: "major" },
  { key: "farvardegan", month: 1, roj: 19, group: "jashan" },
  { key: "ardibeheshtJashan", month: 2, roj: 3, group: "jashan" },
  { key: "maidyozarem", month: 2, roj: 11, days: 5, group: "gahambar" },
  { key: "khordadJashan", month: 3, roj: 6, group: "jashan" },
  { key: "maidyoshahem", month: 4, roj: 11, days: 5, group: "gahambar" },
  { key: "tirangan", month: 4, roj: 13, group: "jashan" },
  { key: "amardadJashan", month: 5, roj: 7, group: "jashan" },
  { key: "shehrevarJashan", month: 6, roj: 4, group: "jashan" },
  { key: "paitishahem", month: 6, roj: 26, days: 5, group: "gahambar" },
  { key: "meherangan", month: 7, roj: 16, group: "jashan" },
  { key: "ayathrem", month: 7, roj: 26, days: 5, group: "gahambar" },
  { key: "avanJashan", month: 8, roj: 10, group: "jashan" },
  { key: "adarJashan", month: 9, roj: 9, group: "jashan" },
  { key: "daeJashan", month: 10, roj: 1, group: "jashan" },
  { key: "zarthostNoDiso", month: 10, roj: 11, group: "major" },
  { key: "maidyarem", month: 10, roj: 16, days: 5, group: "gahambar" },
  { key: "bahmanJashan", month: 11, roj: 2, group: "jashan" },
  { key: "aspandarmadJashan", month: 12, roj: 5, group: "jashan" },
  { key: "muktad", month: 12, roj: 26, days: 10, group: "major" },
  { key: "hamaspathmaidyem", month: 0, roj: 0, gatha: 1, days: 5, group: "gahambar" },
  { key: "pateti", month: 0, roj: 0, gatha: 5, group: "major" },
];

/** Every observance whose first day falls in Gregorian year gy, for a reckoning. */
export function zEventsInYear(gy: number, r: Reckoning) {
  const from = dayFromYmd(gy, 1, 1);
  const to = dayFromYmd(gy + 1, 1, 1);
  const out: { ev: ZEvent; day: number; year: number; days: number }[] = [];
  const y0 = toZoroastrian(from, r).year;
  for (let year = y0; year <= y0 + 1; year++)
    for (const ev of Z_EVENTS) {
      const day = fromZoroastrian({ year, month: ev.month, roj: ev.roj, gatha: ev.gatha ?? 0 }, r);
      if (day === null || day < from || day >= to) continue;
      // The Fasli leap day repeats the fifth Gatha and is not counted in Muktad or the Gahambar.
      out.push({ ev, day, year, days: ev.days ?? 1 });
    }
  return out.sort((a, b) => a.day - b.day);
}
