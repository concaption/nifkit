// Uposatha (observance) days by tradition:
//   - Thai Mahanikaya (and Lao, Cambodian): the arithmetic Thai lunar calendar (./thai.ts).
//   - Astronomical: the day of each new moon, first quarter, full moon and last quarter in a chosen zone, as
//     kept by the Thai Dhammayut order (from its own almanac) and many Theravada monasteries in the West.
//   - Sri Lankan Poya: full-moon days. The official list (Department of Buddhist Affairs, from the Sinhala
//     almanac) is used where we have it; other years are estimated (see POYA_RULE) and marked as such.
//   - Mahayana: six or ten fast days a month on the Chinese lunar calendar.
import type { Astro } from "../_faith/astro";
import { amantaMonths, makeLunisolar, LUNISOLAR } from "../_faith/lunisolar";
import { DAY, dayFromYmd } from "../_faith/zone";
import { uposathaThai, type UposathaKind } from "./thai";

export type Observance = { day: number; kind: UposathaKind; name?: string; estimated?: boolean };

// ---- Sri Lanka ----

/** Published Poya days (Gazette / Department of Buddhist Affairs). Facts, used as the authority where present. */
const POYA_PUBLISHED = [
  "2025-01-13", "2025-02-12", "2025-03-13", "2025-04-12", "2025-05-12", "2025-06-10", "2025-07-10", "2025-08-08", "2025-09-07", "2025-10-06", "2025-11-05", "2025-12-04",
  "2026-01-03", "2026-02-01", "2026-03-02", "2026-04-01", "2026-05-01", "2026-05-30", "2026-06-29", "2026-07-29", "2026-08-27", "2026-09-26", "2026-10-25", "2026-11-24", "2026-12-23",
  "2027-01-22", "2027-02-20", "2027-03-22", "2027-04-20", "2027-05-19", "2027-06-18", "2027-07-18", "2027-08-16", "2027-09-15",
].map((s) => dayFromYmd(+s.slice(0, 4), +s.slice(5, 7), +s.slice(8, 10)));
export const POYA_PUBLISHED_RANGE = [POYA_PUBLISHED[0], POYA_PUBLISHED[POYA_PUBLISHED.length - 1]];

/**
 * Estimate for years without a published list: the Sri Lanka (UTC+5:30) date of the instant 15 hours before
 * the astronomical full moon. The Sinhala almanac uses traditional (not modern) lunar positions, so no modern
 * rule is exact; this one matches 32 of the 34 published days of 2025-2027 (the other two are one day late).
 */
export const POYA_RULE = { hoursBefore: 15, offsetMin: 330 };
const slDay = (ms: number) => Math.floor((ms + POYA_RULE.offsetMin * 60000) / DAY) * DAY;

/** Sinhala month names by amanta month index (0 = Chaitra). */
export const POYA_NAMES = ["bak", "vesak", "poson", "esala", "nikini", "binara", "vap", "il", "unduvap", "duruthu", "navam", "medin"];

/** Poya days between two days, named by the lunar month (Adhi = leap month), with estimated ones flagged. */
export function poyaDays(A: Astro, from: number, to: number) {
  const fms = A.fullMoons(from - 3 * DAY, to + 3 * DAY);
  if (!fms.length) return [];
  const months = amantaMonths(A, fms[0] - 40 * DAY, fms[fms.length - 1] + 5 * DAY);
  const out: (Observance & { month: string; adhi: boolean })[] = [];
  for (const fm of fms) {
    const pub = POYA_PUBLISHED.find((p) => Math.abs(p - fm) < 2.5 * DAY);
    const day = pub ?? slDay(fm - POYA_RULE.hoursBefore * 3600000);
    if (day < from || day > to) continue;
    const m = months.find((x) => fm >= x.start && fm < x.end);
    out.push({ day, kind: "full", month: m ? POYA_NAMES[m.index] : "", adhi: !!m?.adhika, estimated: !pub });
  }
  return out;
}

// ---- Astronomical ----

const QK: UposathaKind[] = ["new", "waxing8", "full", "waning8"];
/** Day (in a fixed UTC offset or zone function) of each principal moon phase. */
export function uposathaAstro(A: Astro, from: number, to: number, offsetMin: (ms: number) => number) {
  return A.moonQuarters(from - 2 * DAY, to + 2 * DAY)
    .map((q) => ({ day: Math.floor((q.ms + offsetMin(q.ms) * 60000) / DAY) * DAY, kind: QK[q.quarter], ms: q.ms }))
    .filter((x) => x.day >= from && x.day <= to);
}

// ---- Mahayana ----

export type MahayanaSet = "six" | "ten";
/** Mahayana fast days on the Chinese lunar calendar. In a 29-day month the last days move back one. */
export function uposathaMahayana(A: Astro, from: number, to: number, set: MahayanaSet) {
  const cn = makeLunisolar(A, LUNISOLAR.chinese);
  const out: { day: number; lunarDay: number; month: number; leap: boolean }[] = [];
  for (let d = from; d <= to; d += DAY) {
    const l = cn.fromDay(d);
    const short = l.monthDays === 29;
    const six = short ? [8, 14, 15, 23, 28, 29] : [8, 14, 15, 23, 29, 30];
    const ten = short ? [1, 8, 14, 15, 18, 23, 24, 27, 28, 29] : [1, 8, 14, 15, 18, 23, 24, 28, 29, 30];
    if ((set === "six" ? six : ten).includes(l.day)) out.push({ day: d, lunarDay: l.day, month: l.month, leap: l.leap });
  }
  return out;
}

export { uposathaThai };
