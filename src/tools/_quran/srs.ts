// Simple spaced repetition for Quran memorisation (an SM-2 style schedule, kept small and predictable).
// One item per ayah, keyed "s:a". Days are local calendar day numbers (see localDay), so "due today"
// follows the user's clock. Pure functions: storage lives in the tool.
import { ayahCount, parseKey, toIndex, type Ref } from "./core";

export type Item = {
  /** Day it was marked memorised. */
  d: number;
  /** Day the next revision is due. */
  due: number;
  /** Current interval in days. */
  iv: number;
  /** Ease factor (2.5 at start, never below 1.3). */
  ef: number;
  /** Revisions done. */
  n: number;
  /** Times forgotten. */
  lapses: number;
};
export type Grade = "good" | "hard" | "again";
export type Store = Record<string, Item>;

export const MAX_INTERVAL = 365;
const DAY_MS = 86_400_000;

/** Local calendar day number (days since 1970-01-01 in the user's time zone). */
export const localDay = (ms = Date.now()) => Math.floor((ms - new Date(ms).getTimezoneOffset() * 60_000) / DAY_MS);

/** A freshly memorised ayah: first revision tomorrow. */
export const newItem = (today: number): Item => ({ d: today, due: today + 1, iv: 1, ef: 2.5, n: 0, lapses: 0 });

/**
 * Next state after a revision.
 * - again: forgotten, back to a 1-day interval, ease -0.2.
 * - hard: interval x1.2 (at least +1 day), ease -0.15.
 * - good: 1 -> 3 days on the first revision, then interval x ease (at least +1 day).
 * Intervals are capped at a year.
 */
export function review(it: Item, g: Grade, today: number): Item {
  const n = it.n + 1;
  if (g === "again") return { ...it, iv: 1, due: today + 1, ef: Math.max(1.3, +(it.ef - 0.2).toFixed(2)), n, lapses: it.lapses + 1 };
  let iv: number;
  let ef = it.ef;
  if (g === "hard") {
    iv = Math.max(it.iv + 1, Math.round(it.iv * 1.2));
    ef = Math.max(1.3, +(ef - 0.15).toFixed(2));
  } else {
    iv = it.n === 0 ? 3 : Math.max(it.iv + 1, Math.round(it.iv * it.ef));
  }
  iv = Math.min(MAX_INTERVAL, iv);
  return { ...it, iv, ef, n, due: today + iv };
}

export type Group = { s: number; from: number; to: number; due: number; keys: string[] };

/** Memorised ayahs due on or before `until`, grouped into runs of consecutive ayahs of one surah with the same due day. */
export function dueGroups(store: Store, until: number): Group[] {
  const list = Object.entries(store)
    .map(([k, it]) => ({ k, r: parseKey(k), it }))
    .filter((x): x is { k: string; r: Ref; it: Item } => !!x.r && x.it.due <= until)
    .sort((x, y) => x.it.due - y.it.due || toIndex(x.r) - toIndex(y.r));
  const out: Group[] = [];
  for (const x of list) {
    const g = out[out.length - 1];
    if (g && g.s === x.r.s && g.due === x.it.due && g.to === x.r.a - 1) {
      g.to = x.r.a;
      g.keys.push(x.k);
    } else out.push({ s: x.r.s, from: x.r.a, to: x.r.a, due: x.it.due, keys: [x.k] });
  }
  return out;
}

/** Memorised ayah count per surah. */
export function perSurah(store: Store): Map<number, number> {
  const m = new Map<number, number>();
  for (const k of Object.keys(store)) {
    const r = parseKey(k);
    if (r) m.set(r.s, (m.get(r.s) ?? 0) + 1);
  }
  return m;
}

/** Share memorised of a surah, 0..1. */
export const surahProgress = (store: Store, s: number) => (perSurah(store).get(s) ?? 0) / Math.max(1, ayahCount(s));

/** Keep only well-formed entries (for imported backups and old storage). */
export function sanitize(raw: unknown): Store {
  const out: Store = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!parseKey(k) || !v || typeof v !== "object") continue;
    const o = v as Partial<Item>;
    const nums = [o.d, o.due, o.iv, o.ef, o.n, o.lapses];
    if (nums.every((x) => typeof x === "number" && Number.isFinite(x))) out[k] = { d: o.d!, due: o.due!, iv: o.iv!, ef: o.ef!, n: o.n!, lapses: o.lapses! };
  }
  return out;
}
