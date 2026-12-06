// Eastern Orthodox church calendar for a civil (Gregorian) year: fixed feasts on the Julian ("Old") or
// Revised Julian ("New") calendar, the movable Paschal cycle from the Julian computus, and the usual fasting
// periods and fast-free weeks. Fasting levels follow the common Typikon practice in simplified form; local
// churches and spiritual fathers differ, and tools must say so.
import { easterOrthodox, jdnFromDay, jdnToJulian, jdnToRevisedJulian } from "../_faith/computus";
import { DAY, dayFromYmd, ymdFromDay } from "../_faith/zone";

export type OrthoCal = "julian" | "revised";
export type Rank = "great" | "major" | "minor";
/** free: fast-free; none: ordinary day; dairy: no meat; fish: fish, wine and oil allowed; fast: no meat, dairy or fish; strict: strict fast. */
export type FastLevel = "free" | "none" | "dairy" | "fish" | "fast" | "strict";
export type Period = "lent" | "holyWeek" | "apostles" | "dormition" | "nativity" | "cheesefare" | "freeWeek" | "christmastide";
export type OFeast = { id: string; rank: Rank };
export type ODay = { day: number; church: { y: number; m: number; d: number }; feasts: OFeast[]; fast: FastLevel; period?: Period };

/** Fixed feasts by church calendar month-day. */
export const FIXED: [string, string, Rank][] = [
  ["09-01", "indiction", "minor"],
  ["09-08", "nativityTheotokos", "great"],
  ["09-14", "exaltation", "great"],
  ["10-01", "protection", "minor"],
  ["11-08", "archangels", "major"],
  ["11-21", "entry", "great"],
  ["11-30", "andrew", "minor"],
  ["12-06", "nicholas", "major"],
  ["12-24", "nativityEve", "minor"],
  ["12-25", "nativity", "great"],
  ["01-01", "circumcision", "major"],
  ["01-05", "theophanyEve", "minor"],
  ["01-06", "theophany", "great"],
  ["01-30", "hierarchs", "minor"],
  ["02-02", "meeting", "great"],
  ["03-25", "annunciation", "great"],
  ["04-23", "george", "major"],
  ["05-21", "constantine", "minor"],
  ["06-24", "nativityBaptist", "major"],
  ["06-29", "peterPaul", "major"],
  ["07-20", "elijah", "minor"],
  ["08-06", "transfiguration", "great"],
  ["08-15", "dormition", "great"],
  ["08-29", "beheading", "major"],
];

/** Movable feasts: days from Pascha. */
export const MOVABLE: [number, string, Rank][] = [
  [-70, "publican", "minor"],
  [-63, "prodigal", "minor"],
  [-57, "soulsSaturday", "minor"],
  [-56, "meatfare", "minor"],
  [-49, "cheesefare", "minor"],
  [-48, "cleanMonday", "major"],
  [-42, "orthodoxy", "major"],
  [-35, "palamas", "minor"],
  [-28, "cross", "major"],
  [-21, "climacus", "minor"],
  [-14, "maryEgypt", "minor"],
  [-8, "lazarus", "major"],
  [-7, "palm", "great"],
  [-3, "holyThursday", "major"],
  [-2, "holyFriday", "major"],
  [-1, "holySaturday", "major"],
  [0, "pascha", "great"],
  [7, "thomas", "major"],
  [14, "myrrhbearers", "minor"],
  [24, "midPentecost", "minor"],
  [39, "ascension", "great"],
  [48, "soulsSaturday2", "minor"],
  [49, "pentecost", "great"],
  [50, "holySpirit", "major"],
  [56, "allSaints", "major"],
];

const md = (m: number, d: number) => m * 100 + d;

/** Church calendar date of a civil day. */
export function churchDate(day: number, cal: OrthoCal) {
  return cal === "julian" ? jdnToJulian(jdnFromDay(day)) : jdnToRevisedJulian(jdnFromDay(day));
}

const yearCache = new Map<string, ODay[]>();

/** Every civil day of Gregorian year `y`. */
export function orthodoxYear(y: number, cal: OrthoCal): ODay[] {
  const k = `${y}:${cal}`;
  const hit = yearCache.get(k);
  if (hit) return hit;
  const E = easterOrthodox(y);
  const out: ODay[] = [];
  const end = dayFromYmd(y + 1, 1, 1);
  const fixed = new Map(FIXED.map(([k2, id, rank]) => [k2, { id, rank }]));
  for (let day = dayFromYmd(y, 1, 1); day < end; day += DAY) {
    const c = churchDate(day, cal);
    const off = Math.round((day - E) / DAY);
    const wd = ymdFromDay(day).wd;
    const feasts: OFeast[] = [];
    const mv = MOVABLE.filter(([o]) => o === off).map(([, id, rank]) => ({ id, rank }));
    feasts.push(...mv);
    const f = fixed.get(`${String(c.m).padStart(2, "0")}-${String(c.d).padStart(2, "0")}`);
    if (f) feasts.push(f);
    const cmd = md(c.m, c.d);
    let fast: FastLevel = wd === 3 || wd === 5 ? "fast" : "none";
    let period: Period | undefined;

    // Fasting periods.
    const apostlesStart = E + 57 * DAY;
    if (off >= -48 && off <= -8) period = "lent";
    else if (off >= -7 && off <= -1) period = "holyWeek";
    else if (off >= -55 && off <= -49) period = "cheesefare";
    else if ((off >= -70 && off <= -64) || (off >= 0 && off <= 6) || (off >= 49 && off <= 55)) period = "freeWeek";
    else if (day >= apostlesStart && cmd <= md(6, 28) && c.m >= 5) period = "apostles";
    else if (cmd >= md(8, 1) && cmd <= md(8, 14)) period = "dormition";
    else if (cmd >= md(11, 15) && cmd <= md(12, 24)) period = "nativity";
    else if (cmd >= md(12, 25) || cmd <= md(1, 4)) period = "christmastide";

    if (period === "lent" || period === "holyWeek") fast = "fast";
    else if (period === "cheesefare") fast = "dairy";
    else if (period === "freeWeek" || period === "christmastide") fast = "free";
    else if (period === "apostles") fast = wd === 3 || wd === 5 ? "fast" : "fish";
    else if (period === "dormition") fast = "fast";
    else if (period === "nativity") fast = cmd >= md(12, 20) ? "fast" : wd === 3 || wd === 5 ? "fast" : "fish";

    // Single days.
    if (off === -2) fast = "strict";
    if (off === -7 || (f?.id === "annunciation" && (period === "lent" || period === "holyWeek") && off !== -2 && off !== -1)) fast = "fish";
    if (f?.id === "transfiguration" || f?.id === "entry") fast = "fish";
    if (f?.id === "nativityEve") fast = "strict";
    if (f && ["exaltation", "beheading", "theophanyEve"].includes(f.id)) fast = "fast";
    // Great feasts on a Wednesday or Friday outside a fasting period relax the fast.
    if (!period && fast === "fast" && feasts.some((x) => x.rank === "great") && !["exaltation"].includes(f?.id ?? "")) fast = "fish";
    if (f?.id === "theophany" || f?.id === "nativity") fast = "free";
    // Pentecost to All Saints is the fast-free Trinity week; Pascha and Bright Week likewise.
    if (off === 0) fast = "free";

    out.push({ day, church: c, feasts, fast, period });
  }
  yearCache.set(k, out);
  if (yearCache.size > 12) yearCache.delete(yearCache.keys().next().value!);
  return out;
}

/** Start and end (inclusive) of each fasting period that touches civil year y. */
export function fastingPeriods(y: number, cal: OrthoCal): { id: Period; from: number; to: number }[] {
  const days = orthodoxYear(y, cal);
  const res: { id: Period; from: number; to: number }[] = [];
  for (const d of days) {
    if (!d.period || d.period === "christmastide") continue;
    const id = d.period === "holyWeek" ? "lent" : d.period;
    const last = res[res.length - 1];
    if (last && last.id === id && last.to === d.day - DAY) last.to = d.day;
    else res.push({ id, from: d.day, to: d.day });
  }
  return res;
}

