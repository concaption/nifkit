"use client";
// Pomodoro timer state, shared by the Start page widget and the focus-timer tool ("nifkit:focus-timer").
// Timestamp based: a running timer stores its end time, so it survives reloads, sleep and background-tab
// throttling. Finishing a phase is idempotent across tabs (the stored endAt is re-checked under a lock).
import { useSyncExternalStore } from "react";

export type Phase = "focus" | "short" | "long";
export type Profile = { focus: number; short: number; long: number; every: number };
export type TimerState = {
  phase: Phase;
  running: boolean;
  /** Epoch ms when the running phase ends. */
  endAt: number;
  /** Ms left while paused. */
  left: number;
  /** Planned length of this phase in ms (including any +1 min). */
  planned: number;
  /** Focus sessions finished since the last long break. */
  round: number;
  task: string;
  profile: Profile;
  autoBreak: boolean;
  autoFocus: boolean;
  sound: boolean;
  notify: boolean;
};

export const PROFILES = { focus: { focus: 25, short: 5, long: 15, every: 4 }, study: { focus: 50, short: 10, long: 20, every: 3 } } satisfies Record<string, Profile>;
const DEF = PROFILES.focus;

export const DEFAULT_TIMER: TimerState = {
  phase: "focus",
  running: false,
  endAt: 0,
  left: DEF.focus * 60000,
  planned: DEF.focus * 60000,
  round: 0,
  task: "",
  profile: DEF,
  autoBreak: true,
  autoFocus: false,
  sound: true,
  notify: false,
};

const KEY = "nifkit:focus-timer";
const EVENT = "nifkit:focus-timer";
let cache: TimerState | null = null;

const clampMin = (n: unknown, d: number, max = 240) => Math.max(1, Math.min(max, Math.round(Number(n) || d)));
export function cleanProfile(p: Partial<Profile> | undefined): Profile {
  return { focus: clampMin(p?.focus, DEF.focus), short: clampMin(p?.short, DEF.short, 120), long: clampMin(p?.long, DEF.long, 180), every: clampMin(p?.every, DEF.every, 12) };
}
export const durOf = (p: Profile, ph: Phase) => p[ph] * 60000;

function read(): TimerState {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "null");
    if (!raw) return { ...DEFAULT_TIMER };
    const s = { ...DEFAULT_TIMER, ...raw, profile: cleanProfile(raw.profile) } as TimerState;
    if (!["focus", "short", "long"].includes(s.phase)) s.phase = "focus";
    s.task = String(s.task ?? "").slice(0, 120);
    return s;
  } catch {
    return { ...DEFAULT_TIMER };
  }
}
export function getTimer(): TimerState {
  return (cache ??= read());
}
function write(next: TimerState) {
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {}
  cache = next;
  window.dispatchEvent(new Event(EVENT));
}
export function patchTimer(p: Partial<TimerState>) {
  write({ ...getTimer(), ...p });
}

function subscribe(cb: () => void) {
  const on = (e: Event) => {
    if (e instanceof StorageEvent && e.key !== KEY) return;
    cache = null;
    cb();
  };
  window.addEventListener(EVENT, on);
  window.addEventListener("storage", on);
  return () => {
    window.removeEventListener(EVENT, on);
    window.removeEventListener("storage", on);
  };
}
export function useTimer(): TimerState {
  return useSyncExternalStore(subscribe, getTimer, () => DEFAULT_TIMER);
}

/** Ms left right now. */
export const leftNow = (s: TimerState, now = Date.now()) => (s.running ? Math.max(0, s.endAt - now) : s.left);
/** Is the timer untouched (paused at the full length)? */
export const isIdle = (s: TimerState) => !s.running && s.left === s.planned;

export function start() {
  const s = getTimer();
  if (s.running) return;
  write({ ...s, running: true, endAt: Date.now() + s.left });
}
export function pause() {
  const s = getTimer();
  if (!s.running) return;
  write({ ...s, running: false, left: Math.max(0, s.endAt - Date.now()) });
}
export function reset() {
  const s = getTimer();
  const d = durOf(s.profile, s.phase);
  write({ ...s, running: false, left: d, planned: d });
}
export function setPhase(phase: Phase) {
  const s = getTimer();
  const d = durOf(s.profile, phase);
  write({ ...s, phase, running: false, left: d, planned: d });
}
export function addMinute() {
  const s = getTimer();
  write({ ...s, planned: s.planned + 60000, ...(s.running ? { endAt: s.endAt + 60000 } : { left: s.left + 60000 }) });
}
/** Change durations; an untouched timer picks up the new length at once. */
export function setProfile(p: Partial<Profile>) {
  const s = getTimer();
  const profile = cleanProfile({ ...s.profile, ...p });
  const idle = isIdle(s);
  const d = durOf(profile, s.phase);
  write({ ...s, profile, ...(idle ? { left: d, planned: d } : {}) });
}

export type Finished = { phase: Phase; next: Phase; startedAt: number; endedAt: number; minutes: number; task: string; skipped: boolean };

/**
 * End the current phase (on time or skipped). Returns what finished, or null if another tab got there first.
 * The caller logs the session, plays the chime and shows the notification.
 */
export function finish(expectEnd: number | null, skipped = false): Finished | null {
  cache = null;
  const s = getTimer();
  if (expectEnd != null && (!s.running || s.endAt !== expectEnd)) return null;
  const now = Date.now();
  const endedAt = skipped ? now : Math.min(now, s.endAt || now);
  const elapsed = s.planned - (skipped ? leftNow(s, now) : 0);
  let next: Phase = "focus";
  let round = s.round;
  let auto = s.autoFocus;
  if (s.phase === "focus") {
    round = s.round + 1;
    next = round >= s.profile.every ? "long" : "short";
    if (next === "long") round = 0;
    auto = s.autoBreak;
  }
  const d = durOf(s.profile, next);
  write({ ...s, phase: next, running: auto, planned: d, left: d, endAt: auto ? now + d : 0, round });
  return { phase: s.phase, next, startedAt: endedAt - elapsed, endedAt, minutes: Math.floor(elapsed / 60000), task: s.task, skipped };
}

/** Run `fn` under a cross-tab lock where supported, so only one tab finishes a phase. */
export async function withLock<T>(fn: () => T): Promise<T> {
  const locks = typeof navigator !== "undefined" ? (navigator as Navigator & { locks?: LockManager }).locks : undefined;
  if (!locks) return fn();
  return locks.request("nifkit-focus-timer", () => fn()) as Promise<T>;
}

/** "25:00" / "1:05:00". */
export function clock(ms: number) {
  const t = Math.ceil(ms / 1000);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t % 60;
  const mm = h ? String(m).padStart(2, "0") : String(m);
  return `${h ? h + ":" : ""}${mm.padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}
