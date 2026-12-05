"use client";
// Focus session log in IndexedDB ("nifkit-focus" / "sessions", keyed by start time). Never leaves the browser.
// Loaded with a dynamic import by the stats widget and when a focus session ends.

export type Session = { start: number; end: number; min: number; task?: string; mode?: string };

const DB = "nifkit-focus";
const STORE = "sessions";
export const STATS_EVENT = "nifkit:focus-stats";

function db(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: "start" });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const d = await db();
  return new Promise((res, rej) => {
    const tx = d.transaction(STORE, mode);
    const r = fn(tx.objectStore(STORE));
    tx.oncomplete = () => (res(r ? r.result : undefined), d.close());
    tx.onerror = () => (rej(tx.error), d.close());
  });
}

function changed() {
  window.dispatchEvent(new Event(STATS_EVENT));
  try {
    const bc = new BroadcastChannel(STATS_EVENT);
    bc.postMessage(1);
    bc.close();
  } catch {}
}

/** Listen for changes from this tab and others. */
export function onStatsChange(cb: () => void) {
  window.addEventListener(STATS_EVENT, cb);
  let bc: BroadcastChannel | null = null;
  try {
    bc = new BroadcastChannel(STATS_EVENT);
    bc.onmessage = cb;
  } catch {}
  return () => {
    window.removeEventListener(STATS_EVENT, cb);
    bc?.close();
  };
}

const valid = (s: unknown): s is Session => !!s && typeof s === "object" && Number.isFinite((s as Session).start) && Number.isFinite((s as Session).end) && Number.isFinite((s as Session).min) && (s as Session).min >= 0 && (s as Session).min < 24 * 60;

export async function addSession(s: Session) {
  if (!valid(s) || s.min < 1) return;
  await run("readwrite", (st) => st.put(s)).catch(() => {});
  changed();
}
export async function listSessions(): Promise<Session[]> {
  return ((await run<Session[]>("readonly", (st) => st.getAll()).catch(() => [])) ?? []).filter(valid);
}
export async function clearSessions() {
  await run("readwrite", (st) => st.clear()).catch(() => {});
  changed();
}

export async function exportJson(): Promise<string> {
  return JSON.stringify({ app: "nifkit", kind: "focus-sessions", v: 1, exported: new Date().toISOString(), sessions: await listSessions() }, null, 2);
}
/** Merge a previous export (same start time = same session). Returns how many were read, or -1 if not an export. */
export async function importJson(text: string): Promise<number> {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return -1;
  }
  const list = Array.isArray(data) ? data : (data as { kind?: string; sessions?: unknown })?.kind === "focus-sessions" ? (data as { sessions: unknown[] }).sessions : null;
  if (!Array.isArray(list)) return -1;
  const ok = list.filter(valid).slice(0, 100000).map((s) => ({ start: s.start, end: s.end, min: Math.round(s.min), ...(typeof s.task === "string" ? { task: s.task.slice(0, 120) } : {}), ...(typeof s.mode === "string" ? { mode: s.mode.slice(0, 40) } : {}) }));
  if (!ok.length) return list.length ? -1 : 0;
  await run("readwrite", (st) => void ok.forEach((s) => st.put(s)));
  changed();
  return ok.length;
}

/* ---------- Derived numbers ---------- */

/** Local calendar day key "YYYY-MM-DD". */
export function dayKey(t: number | Date) {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export type Summary = { today: number; week: number; total: number; sessions: number; todaySessions: number; streak: number; perDay: Map<string, number> };

export function summarize(list: Session[], now = new Date()): Summary {
  const perDay = new Map<string, number>();
  for (const s of list) perDay.set(dayKey(s.start), (perDay.get(dayKey(s.start)) ?? 0) + s.min);
  const today = dayKey(now);
  const weekAgo = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6).getTime();
  // Streak: consecutive days with focus, ending today (or yesterday, so it does not reset before today's first session).
  let streak = 0;
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (!perDay.get(today)) d.setDate(d.getDate() - 1);
  while (perDay.get(dayKey(d))) {
    streak++;
    d.setDate(d.getDate() - 1);
  }
  return {
    today: perDay.get(today) ?? 0,
    week: list.filter((s) => s.start >= weekAgo).reduce((a, s) => a + s.min, 0),
    total: list.reduce((a, s) => a + s.min, 0),
    sessions: list.length,
    todaySessions: list.filter((s) => dayKey(s.start) === today).length,
    streak,
    perDay,
  };
}

/** 12 weeks of days as columns of 7 (Monday first), ending with the current week. Future days are null. */
export function heatmap(perDay: Map<string, number>, now = new Date(), weeks = 12): ({ key: string; date: Date; min: number } | null)[][] {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dow = (today.getDay() + 6) % 7; // Monday = 0
  const first = new Date(today);
  first.setDate(today.getDate() - dow - (weeks - 1) * 7);
  const cols: ({ key: string; date: Date; min: number } | null)[][] = [];
  for (let w = 0; w < weeks; w++) {
    const col: ({ key: string; date: Date; min: number } | null)[] = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(first);
      d.setDate(first.getDate() + w * 7 + i);
      col.push(d > today ? null : { key: dayKey(d), date: d, min: perDay.get(dayKey(d)) ?? 0 });
    }
    cols.push(col);
  }
  return cols;
}
