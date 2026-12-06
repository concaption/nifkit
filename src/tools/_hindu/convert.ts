// Lunar date to Gregorian: find the day a given tithi of a given Vikram Samvat (Chaitradi) month falls on at a
// place. The day is the one whose sunrise has the tithi; a skipped (kshaya) tithi maps to the day it begins in.
import type { Astro } from "../_faith/astro";
import { DAY } from "../_faith/zone";
import { tithiInMonth } from "./festivals";
import { hinduDayOf, monthsInYear, riseSet, yearsAt, type PanchangOpts, type Span } from "./panchang";

type Spot = { lat: number; lng: number; tz: string };

export type LunarInput = {
  /** Chaitradi Vikram Samvat year. */
  vs: number;
  /** Month 0 = Chaitra in the chosen reckoning. */
  month: number;
  adhika: boolean;
  /** Tithi 0-29 (0-14 Shukla, 15-29 Krishna). */
  tithi: number;
  system: "amanta" | "purnimanta";
};

export type LunarResult = { day: number; span: Span; skipped: boolean } | { error: "noMonth" | "noAdhika" | "noTithi" };

export function lunarToDay(A: Astro, x: LunarInput, spot: Spot, o: PanchangOpts): LunarResult {
  const krishna = x.tithi >= 15;
  // Purnimanta Krishna paksha of month m is the Krishna paksha of amanta month m - 1.
  const am = x.system === "purnimanta" && krishna && !x.adhika ? (x.month + 11) % 12 : x.month;
  const gy = x.vs - 57;
  const months = [...monthsInYear(A, gy - 1, o.ayanamsa), ...monthsInYear(A, gy, o.ayanamsa), ...monthsInYear(A, gy + 1, o.ayanamsa)];
  // The VS year of the month is the year in force at its middle (purnimanta Chaitra Krishna still belongs to the old year).
  const cands = months.filter((m) => m.index === am && yearsAt(A, (m.start + m.end) / 2, o.ayanamsa).vs === x.vs);
  if (!cands.length) return { error: "noMonth" };
  const m = cands.find((c) => c.adhika === x.adhika);
  if (!m) return { error: x.adhika ? "noAdhika" : "noMonth" };
  const span = tithiInMonth(A, m.start, x.tithi, o);
  if (!span) return { error: "noTithi" };
  const first = hinduDayOf(A, span.start, spot, o.sunrise);
  for (let d = first; d <= first + 2 * DAY; d += DAY) {
    const r = riseSet(A, d, spot, o.sunrise).rise;
    if (r >= span.start && r < span.end) return { day: d, span, skipped: false };
  }
  return { day: first, span, skipped: true };
}
