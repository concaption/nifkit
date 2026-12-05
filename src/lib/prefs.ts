"use client";
// User preferences for history features, stored only in this browser ("nifkit:prefs").
// Read with usePrefs() in components, or getPrefs() anywhere in client code.
import { useSyncExternalStore } from "react";

export type Prefs = { recentTools: boolean; recentFiles: boolean; keepCopies: boolean };
export const DEFAULT_PREFS: Prefs = { recentTools: true, recentFiles: true, keepCopies: false };

const KEY = "nifkit:prefs";
const EVENT = "nifkit:prefs";

/** Every localStorage key Nifkit itself writes (tools may add their own; "erase everything" clears the whole origin). */
export const KEYS = {
  prefs: KEY,
  theme: "theme",
  palette: "palette",
  recentTools: "toolkit:recent",
  recentQueries: "toolkit:recent-queries",
  favourites: "toolkit:favs",
  recentFiles: "nifkit:recent-files",
  start: "nifkit:start",
  startNote: "nifkit:start-note",
  startTodo: "nifkit:start-todo",
  startModes: "nifkit:start-modes",
  startClocks: "nifkit:start-clocks",
  startCountdowns: "nifkit:start-countdowns",
  startOneThing: "nifkit:start-onething",
  focusTimer: "nifkit:focus-timer",
  focusMix: "nifkit:focus-mix",
  bookmarks: "nifkit:bookmarks",
  lastPage: "nifkit:last",
  lang: "nifkit:lang",
} as const;
// IndexedDB: "nifkit" (recent file copies) and "nifkit-start" (the Start page background image).

let cache: Prefs | null = null;
export function getPrefs(): Prefs {
  if (cache) return cache;
  try {
    cache = { ...DEFAULT_PREFS, ...JSON.parse(localStorage.getItem(KEY) || "{}") };
  } catch {
    cache = { ...DEFAULT_PREFS };
  }
  return cache!;
}

export function setPref<K extends keyof Prefs>(k: K, v: Prefs[K]) {
  const next = { ...getPrefs(), [k]: v };
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {}
  cache = next;
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(cb: () => void) {
  const on = () => {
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
export function usePrefs(): Prefs {
  return useSyncExternalStore(subscribe, getPrefs, () => DEFAULT_PREFS);
}
