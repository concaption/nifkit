"use client";
// Habit tracker data (Start page widget + habit-tracker tool). IndexedDB "nifkit-habits":
// habits {id, name, target (times per week, 1-7), color (0-7), created, order} and
// checks {id: "<habit>|<YYYY-MM-DD>", habit, day}. Weeks start on Monday. Never leaves the browser.
import { useEffect, useState } from "react";
import { addDays, dayOf, idbStore, uid, weekStart } from "./idb";

export type Habit = { id: string; name: string; target: number; color: number; created: number; order: number };
export type Check = { id: string; habit: string; day: string };
export type HabitData = { habits: Habit[]; done: Map<string, Set<string>> };

const db = idbStore("nifkit-habits", { habits: "id", checks: "id" });
export const MAX_HABITS = 40;
export const HABIT_COLORS = ["bg-brand-primary", "bg-semantic-success", "bg-sky-500", "bg-amber-500", "bg-rose-500", "bg-violet-500", "bg-teal-500", "bg-orange-500"];

const cleanHabit = (h: Partial<Habit>, i = 0): Habit | null =>
  h && typeof h.id === "string" && typeof h.name === "string" && h.name.trim()
    ? {
        id: h.id.slice(0, 40),
        name: h.name.trim().slice(0, 60),
        target: Math.max(1, Math.min(7, Math.round(Number(h.target) || 7))),
        color: Math.max(0, Math.min(HABIT_COLORS.length - 1, Math.round(Number(h.color) || 0))),
        created: Number.isFinite(h.created) ? Number(h.created) : Date.now(),
        order: Number.isFinite(h.order) ? Number(h.order) : i,
      }
    : null;
const isDay = (d: unknown): d is string => typeof d === "string" && /^\d{4}-\d\d-\d\d$/.test(d);

export async function loadHabits(): Promise<HabitData> {
  const [hs, cs] = await Promise.all([db.all<Habit>("habits"), db.all<Check>("checks")]).catch(() => [[], []] as [Habit[], Check[]]);
  const habits = hs
    .map((h, i) => cleanHabit(h, i))
    .filter((h): h is Habit => !!h)
    .sort((a, b) => a.order - b.order || a.created - b.created);
  const done = new Map<string, Set<string>>();
  for (const c of cs) {
    if (!isDay(c.day)) continue;
    if (!done.has(c.habit)) done.set(c.habit, new Set());
    done.get(c.habit)!.add(c.day);
  }
  return { habits, done };
}

export function useHabits(): HabitData | null {
  const [data, setData] = useState<HabitData | null>(null);
  useEffect(() => {
    let live = true;
    const load = () => void loadHabits().then((d) => live && setData(d));
    load();
    const off = db.onChange(load);
    return () => {
      live = false;
      off();
    };
  }, []);
  return data;
}

export async function addHabit(name: string, target: number, existing: Habit[]) {
  const h = cleanHabit({ id: uid(), name, target, color: existing.length % HABIT_COLORS.length, created: Date.now(), order: (existing.at(-1)?.order ?? -1) + 1 });
  if (!h || existing.length >= MAX_HABITS) return;
  await db.write(["habits"], (s) => s("habits").put(h));
}
export async function updateHabit(h: Habit, patch: Partial<Habit>) {
  const next = cleanHabit({ ...h, ...patch });
  if (next) await db.write(["habits"], (s) => s("habits").put(next));
}
export async function deleteHabit(id: string, days: Iterable<string> = []) {
  await db.write(["habits", "checks"], (s) => {
    s("habits").delete(id);
    for (const d of days) s("checks").delete(`${id}|${d}`);
  });
}
/** Swap order with a neighbour. */
export async function moveHabit(list: Habit[], id: string, dir: -1 | 1) {
  const i = list.findIndex((h) => h.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return;
  const a = { ...list[i], order: j };
  const b = { ...list[j], order: i };
  const rest = list.map((h, k) => ({ ...h, order: k }));
  rest[i] = b;
  rest[j] = a;
  await db.write(["habits"], (s) => rest.forEach((h) => s("habits").put(h)));
}
export async function toggleCheck(habit: string, day: string, on: boolean) {
  if (!isDay(day) || day > dayOf()) return;
  await db.write(["checks"], (s) => (on ? s("checks").put({ id: `${habit}|${day}`, habit, day }) : s("checks").delete(`${habit}|${day}`)));
}

/* ---------- Derived numbers ---------- */

export type HabitStats = { thisWeek: number; weekStreak: number; bestWeekStreak: number; dayStreak: number; total: number };

/** Weekly streak counts weeks that met the target, ending with this week if already met, else last week. */
export function habitStats(h: Habit, days: Set<string> | undefined, today = dayOf()): HabitStats {
  const set = days ?? new Set<string>();
  const perWeek = new Map<string, number>();
  for (const d of set) perWeek.set(weekStart(d), (perWeek.get(weekStart(d)) ?? 0) + 1);
  const wk = weekStart(today);
  const thisWeek = perWeek.get(wk) ?? 0;
  let weekStreak = 0;
  let w = thisWeek >= h.target ? wk : addDays(wk, -7);
  while ((perWeek.get(w) ?? 0) >= h.target) {
    weekStreak++;
    w = addDays(w, -7);
  }
  // Best: walk every week from the first check to now.
  let best = 0;
  let run = 0;
  const weeks = [...perWeek.keys()].sort();
  if (weeks.length) {
    for (let x = weeks[0]; x <= wk; x = addDays(x, 7)) {
      if ((perWeek.get(x) ?? 0) >= h.target) best = Math.max(best, ++run);
      else if (x !== wk) run = 0;
    }
  }
  let dayStreak = 0;
  let d = set.has(today) ? today : addDays(today, -1);
  while (set.has(d)) {
    dayStreak++;
    d = addDays(d, -1);
  }
  return { thisWeek, weekStreak, bestWeekStreak: best, dayStreak, total: set.size };
}

/* ---------- Export / import ---------- */

export async function exportHabits(): Promise<string> {
  const { habits, done } = await loadHabits();
  const checks: { habit: string; day: string }[] = [];
  for (const [habit, set] of done) for (const day of set) if (habits.some((h) => h.id === habit)) checks.push({ habit, day });
  return JSON.stringify({ app: "nifkit", kind: "habits", v: 1, exported: new Date().toISOString(), habits, checks }, null, 2);
}

/** Merge an export: habits with the same id are replaced, check-ins are added. Returns habits read, or -1. */
export async function importHabits(text: string, existing: Habit[]): Promise<number> {
  let data: { kind?: string; habits?: unknown; checks?: unknown };
  try {
    data = JSON.parse(text);
  } catch {
    return -1;
  }
  if (data?.kind !== "habits" || !Array.isArray(data.habits)) return -1;
  const habits = (data.habits as Partial<Habit>[]).map((h, i) => cleanHabit(h, existing.length + i)).filter((h): h is Habit => !!h);
  const room = MAX_HABITS - existing.filter((e) => !habits.some((h) => h.id === e.id)).length;
  const keep = habits.slice(0, Math.max(0, room));
  const ids = new Set(keep.map((h) => h.id));
  const checks = (Array.isArray(data.checks) ? (data.checks as Partial<Check>[]) : []).filter((c) => c && typeof c.habit === "string" && ids.has(c.habit) && isDay(c.day)).slice(0, 200000);
  await db.write(["habits", "checks"], (s) => {
    keep.forEach((h) => s("habits").put(h));
    checks.forEach((c) => s("checks").put({ id: `${c.habit}|${c.day}`, habit: c.habit, day: c.day }));
  });
  return keep.length;
}
