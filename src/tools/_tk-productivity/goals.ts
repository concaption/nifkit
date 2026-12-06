// Goal model and the on-pace maths. Pure logic (unit-checked in scratch).
import { addDays, dayDiff, isoDay, num, str, uid } from "./store";

export type Entry = { id: string; date: string; value: number; note?: string };
export type Milestone = { id: string; text: string; done: boolean; doneAt?: string };
export type Goal = {
  id: string;
  title: string;
  kind: "number" | "milestones";
  unit: string;
  /** "total": entries add up (books read). "latest": each entry is a new reading (body weight, savings balance). */
  mode: "total" | "latest";
  startValue: number;
  target: number;
  startDate: string;
  due?: string;
  entries: Entry[];
  milestones: Milestone[];
  color: string;
};
export type GoalList = { id: string; name: string; goals: Goal[] };

export function parseGoal(v: unknown): Goal | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const title = str(o.title, 200).trim();
  const startDate = isoDay(o.startDate);
  if (!title || !startDate) return null;
  const entries: Entry[] = Array.isArray(o.entries)
    ? o.entries
        .map((e) => {
          if (!e || typeof e !== "object") return null;
          const x = e as Record<string, unknown>;
          const date = isoDay(x.date);
          if (!date || typeof x.value !== "number" || !Number.isFinite(x.value)) return null;
          const note = str(x.note, 300);
          return { id: str(x.id, 40) || uid(), date, value: x.value, ...(note ? { note } : {}) };
        })
        .filter((e): e is Entry => !!e)
        .slice(0, 5000)
    : [];
  const milestones: Milestone[] = Array.isArray(o.milestones)
    ? o.milestones
        .map((m) => {
          if (!m || typeof m !== "object") return null;
          const x = m as Record<string, unknown>;
          const text = str(x.text, 200).trim();
          return text ? { id: str(x.id, 40) || uid(), text, done: !!x.done, ...(isoDay(x.doneAt) ? { doneAt: isoDay(x.doneAt) } : {}) } : null;
        })
        .filter((m): m is Milestone => !!m)
        .slice(0, 200)
    : [];
  return {
    id: str(o.id, 40) || uid(),
    title,
    kind: o.kind === "milestones" ? "milestones" : "number",
    unit: str(o.unit, 30),
    mode: o.mode === "latest" ? "latest" : "total",
    startValue: num(o.startValue),
    target: num(o.target, 100),
    startDate,
    ...(isoDay(o.due) ? { due: isoDay(o.due) } : {}),
    entries: sortEntries(entries),
    milestones,
    color: str(o.color, 20) || "blue",
  };
}

export const sortEntries = (e: Entry[]) => [...e].sort((a, b) => a.date.localeCompare(b.date));

export function currentValue(g: Goal): number {
  if (g.mode === "latest") return g.entries.length ? g.entries[g.entries.length - 1].value : g.startValue;
  return g.startValue + g.entries.reduce((s, e) => s + e.value, 0);
}

/** 0..1 share done. Works for falling targets too (weight 90 -> 80). */
export function progress(g: Goal): number {
  if (g.kind === "milestones") return g.milestones.length ? g.milestones.filter((m) => m.done).length / g.milestones.length : 0;
  const span = g.target - g.startValue;
  if (span === 0) return 1;
  return Math.max(0, Math.min(1, (currentValue(g) - g.startValue) / span));
}

export type Pace = "done" | "ahead" | "ontrack" | "behind" | "overdue" | "nodate" | "notstarted";

export type PaceInfo = {
  pace: Pace;
  progress: number;
  /** Share of the time window used, 0..1 (null without a due date). */
  expected: number | null;
  daysLeft: number | null;
  /** Units (or milestones) still needed per day / per week to finish on time. */
  perDay: number | null;
  perWeek: number | null;
  remaining: number;
  /** Projected finish date at the rate so far, if moving toward the target. */
  projected: string | null;
};

export function pace(g: Goal, today: string): PaceInfo {
  const p = progress(g);
  const total = g.kind === "milestones" ? g.milestones.length : Math.abs(g.target - g.startValue);
  const remaining = g.kind === "milestones" ? g.milestones.filter((m) => !m.done).length : Math.max(0, total * (1 - p));
  const elapsed = Math.max(0, dayDiff(g.startDate, today));
  const doneAmount = total * p;
  const rate = elapsed > 0 ? doneAmount / elapsed : 0;
  const projected = p >= 1 ? null : rate > 0 ? addDays(today, Math.ceil(remaining / rate)) : null;
  if (p >= 1) return { pace: "done", progress: 1, expected: null, daysLeft: null, perDay: null, perWeek: null, remaining: 0, projected: null };
  if (today < g.startDate) return { pace: "notstarted", progress: p, expected: 0, daysLeft: g.due ? dayDiff(today, g.due) : null, perDay: null, perWeek: null, remaining, projected: null };
  if (!g.due) return { pace: "nodate", progress: p, expected: null, daysLeft: null, perDay: null, perWeek: null, remaining, projected };
  const window = Math.max(1, dayDiff(g.startDate, g.due));
  const daysLeft = dayDiff(today, g.due);
  if (daysLeft < 0) return { pace: "overdue", progress: p, expected: 1, daysLeft, perDay: null, perWeek: null, remaining, projected };
  const expected = Math.min(1, elapsed / window);
  const perDay = remaining / Math.max(1, daysLeft);
  const diff = p - expected;
  return { pace: diff >= 0.05 ? "ahead" : diff >= -0.05 ? "ontrack" : "behind", progress: p, expected, daysLeft, perDay, perWeek: perDay * 7, remaining, projected };
}

/** Running value after each entry, for the chart. */
export function series(g: Goal): { date: string; value: number }[] {
  let acc = g.startValue;
  const out = [{ date: g.startDate, value: g.startValue }];
  for (const e of g.entries) {
    acc = g.mode === "latest" ? e.value : acc + e.value;
    out.push({ date: e.date < g.startDate ? g.startDate : e.date, value: acc });
  }
  return out;
}

export function sampleGoals(today: string, s: { books: string; booksUnit: string; run: string; site: string; m: string[] }): Goal[] {
  const start = addDays(today, -60);
  return [
    {
      id: uid(),
      title: s.books,
      kind: "number",
      unit: s.booksUnit,
      mode: "total",
      startValue: 0,
      target: 12,
      startDate: start,
      due: addDays(today, 120),
      entries: [
        { id: uid(), date: addDays(today, -50), value: 1 },
        { id: uid(), date: addDays(today, -30), value: 1 },
        { id: uid(), date: addDays(today, -8), value: 1 },
        { id: uid(), date: addDays(today, -2), value: 1 },
      ],
      milestones: [],
      color: "blue",
    },
    {
      id: uid(),
      title: s.run,
      kind: "number",
      unit: "km",
      mode: "total",
      startValue: 0,
      target: 300,
      startDate: start,
      due: addDays(today, 60),
      entries: [
        { id: uid(), date: addDays(today, -40), value: 42 },
        { id: uid(), date: addDays(today, -20), value: 38 },
        { id: uid(), date: addDays(today, -5), value: 25 },
      ],
      milestones: [],
      color: "green",
    },
    {
      id: uid(),
      title: s.site,
      kind: "milestones",
      unit: "",
      mode: "total",
      startValue: 0,
      target: 0,
      startDate: addDays(today, -14),
      due: addDays(today, 30),
      entries: [],
      milestones: s.m.map((text, i) => ({ id: uid(), text, done: i < 2, ...(i < 2 ? { doneAt: addDays(today, -10 + i * 4) } : {}) })),
      color: "purple",
    },
  ];
}

export const fmtNum = (n: number, locale: string, max = 2) => new Intl.NumberFormat(locale, { maximumFractionDigits: max }).format(n);
