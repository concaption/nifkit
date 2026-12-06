"use client";
// Small, always-loaded side of the Start page wallpapers (the library itself is src/lib/start-wallpapers, loaded
// with import() only when needed). Holds the option lists used by the modes parser, and one localStorage key,
// "nifkit:start-wp": favourites (global, not per mode), the wallpaper pre-picked for the next new tab, and the last
// shown wallpaper's dark flag so text colour is right before the library loads.
import { useSyncExternalStore } from "react";

export const WP_CATS = ["gradients", "patterns", "doodles", "scenes", "generative"] as const;
export type WpCategory = (typeof WP_CATS)[number];
export const WP_POOLS = ["all", ...WP_CATS, "favourites"] as const;
export type WpPool = (typeof WP_POOLS)[number];
export const WP_ROTATES = ["off", "tab", "hour", "day"] as const;
export type WpRotate = (typeof WP_ROTATES)[number];
export const EFFECTS = ["none", "snow", "stars", "fireflies", "bubbles", "rain", "leaves", "doodles"] as const;
export type Effect = (typeof EFFECTS)[number];
/** A library id or a generated one. */
export const WP_ID = /^(?:[a-z0-9-]{1,40}|gen:\d{1,9})$/;
export const WP_DEFAULT = "lagoon";
const MAX_FAVS = 200;

export type WpStore = {
  favs: string[];
  /** Pre-picked for the next Start page open in "every new tab" rotation (its paint is already cached). */
  next?: { m: string; id: string; d: boolean };
  /** Last wallpaper shown and whether it is dark. */
  last?: { id: string; d: boolean };
};

const KEY = "nifkit:start-wp";
const EVENT = "nifkit:start-wp";
let cache: WpStore | null = null;
const EMPTY: WpStore = { favs: [] };

function parse(raw: unknown): WpStore {
  const r = (raw ?? {}) as Partial<WpStore>;
  const favs = Array.isArray(r.favs) ? [...new Set(r.favs.filter((x): x is string => typeof x === "string" && WP_ID.test(x)))].slice(0, MAX_FAVS) : [];
  const next = r.next && typeof r.next.m === "string" && typeof r.next.id === "string" && WP_ID.test(r.next.id) ? { m: r.next.m, id: r.next.id, d: !!r.next.d } : undefined;
  const last = r.last && typeof r.last.id === "string" && WP_ID.test(r.last.id) ? { id: r.last.id, d: !!r.last.d } : undefined;
  return { favs, ...(next ? { next } : {}), ...(last ? { last } : {}) };
}

export function getWp(): WpStore {
  if (cache) return cache;
  try {
    cache = parse(JSON.parse(localStorage.getItem(KEY) || "null"));
  } catch {
    cache = { favs: [] };
  }
  return cache;
}
function save(next: WpStore, notify = true) {
  cache = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {}
  if (notify) window.dispatchEvent(new Event(EVENT));
}
function subscribe(cb: () => void) {
  const on = (e: Event) => {
    if (e instanceof StorageEvent && e.key !== KEY) return;
    if (e instanceof StorageEvent) cache = null;
    cb();
  };
  window.addEventListener(EVENT, on);
  window.addEventListener("storage", on);
  return () => {
    window.removeEventListener(EVENT, on);
    window.removeEventListener("storage", on);
  };
}
export function useWpFavs(): string[] {
  return useSyncExternalStore(subscribe, () => getWp().favs, () => EMPTY.favs);
}
export function toggleFav(id: string) {
  const s = getWp();
  const favs = s.favs.includes(id) ? s.favs.filter((x) => x !== id) : [id, ...s.favs].slice(0, MAX_FAVS);
  save({ ...s, favs });
}
/** Book-keeping only (no re-render needed). */
export function setNextWp(next: WpStore["next"]) {
  save({ ...getWp(), next }, false);
}
export function setLastWp(id: string, d: boolean) {
  const s = getWp();
  if (s.last?.id !== id || s.last.d !== d) save({ ...s, last: { id, d } }, false);
}

/** The time slot for hour/day rotation; every tab computes the same one. */
export function slotKey(rotate: WpRotate, now = new Date()): string {
  const day = `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
  return rotate === "hour" ? `h${day}-${now.getHours()}` : `d${day}`;
}
