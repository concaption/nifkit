// Spread N reading units (chapters, pages, juz, angs, verses) over a date range: whole units per day,
// balanced by an optional weight per unit (e.g. verses per chapter), skipping chosen weekdays or dates.
// Pure functions; the tool renders the checklist and stores ticks itself.
//
//   const plan = makePlan({ units: 1189, start, end, skipWeekdays: [0] });    // Bible chapters, Sundays off
//   const plan = makePlan({ units: juzNames, start, days: 30 });               // one juz a day for 30 days
//   plan.days  // [{ day, from: 0, to: 3, labels: ["Genesis 1", ...] }]  (from/to are unit indexes, inclusive)
//   planToIcs(plan, (d) => `Read ${d.labels[0]}-${d.labels.at(-1)}`, "Bible in a year")
import { toIcs } from "./events";
import { DAY, ymdFromDay } from "./zone";

export type PlanInput = {
  /** Number of units, or their labels (the length is the count). */
  units: number | string[];
  /** First reading day (day number). */
  start: number;
  /** Last reading day, inclusive. Give `end` or `days`. */
  end?: number;
  /** Number of reading days (skipped days do not count). */
  days?: number;
  /** Weekdays with no reading, 0 = Sunday. */
  skipWeekdays?: number[];
  /** Specific day numbers with no reading. */
  skipDays?: number[];
  /** Relative size of each unit (balances long and short chapters). Default: all equal. */
  weights?: number[];
};

export type PlanDay = { day: number; from: number; to: number; labels: string[] };
export type Plan = { days: PlanDay[]; units: number; readingDays: number; perDay: number };

/** Reading days between start and end (or the first `days` reading days), honouring skips. */
export function readingDays(i: PlanInput): number[] {
  const skipW = new Set(i.skipWeekdays ?? []);
  const skipD = new Set(i.skipDays ?? []);
  const out: number[] = [];
  if (skipW.size >= 7) return out;
  const limit = i.end ?? Infinity;
  for (let d = i.start; d <= limit && (i.days === undefined || out.length < i.days) && out.length < 20000; d += DAY) {
    if (!skipW.has(ymdFromDay(d).wd) && !skipD.has(d)) out.push(d);
  }
  return out;
}

/** Build the plan. Every reading day gets at least one unit while units remain; units are never split. */
export function makePlan(i: PlanInput): Plan {
  const labels = Array.isArray(i.units) ? i.units : Array.from({ length: i.units }, (_, k) => String(k + 1));
  const n = labels.length;
  const days = readingDays(i);
  const w = i.weights && i.weights.length === n ? i.weights.map((x) => Math.max(0, x)) : labels.map(() => 1);
  const total = w.reduce((a, b) => a + b, 0) || 1;
  const out: PlanDay[] = [];
  let u = 0;
  let acc = 0;
  for (let k = 0; k < days.length && u < n; k++) {
    // Cut where the cumulative weight passes this day's share, keeping enough units for the remaining days.
    const goal = (total * (k + 1)) / days.length;
    const from = u;
    const leftDays = days.length - k - 1;
    do {
      acc += w[u];
      u++;
    } while (u < n && n - u > leftDays && acc + w[u] / 2 <= goal);
    if (k === days.length - 1) u = n;
    out.push({ day: days[k], from, to: u - 1, labels: labels.slice(from, u) });
  }
  return { days: out, units: n, readingDays: days.length, perDay: days.length ? n / days.length : 0 };
}

/** Which plan day a date falls on (or null), and how far along the plan should be by then. */
export function progressOn(plan: Plan, day: number) {
  const idx = plan.days.findIndex((d) => d.day === day);
  const done = plan.days.filter((d) => d.day < day).reduce((a, d) => a + d.to - d.from + 1, 0);
  return { today: idx >= 0 ? plan.days[idx] : null, unitsDueBefore: done, pct: plan.units ? done / plan.units : 0 };
}

/** All-day calendar entries for each reading day. */
export function planToIcs(plan: Plan, title: (d: PlanDay) => string, name: string) {
  return toIcs(plan.days.map((d) => ({ title: title(d), start: d.day })), name);
}
