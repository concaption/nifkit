"use client";
// Small, always-loaded side of the Start page wallpapers (the library itself is src/lib/start-wallpapers, loaded
// with import() only when needed). Holds the option lists used by the modes parser, and one localStorage key,
// "nifkit:start-wp": favourites (global, not per mode), the wallpaper pre-picked for the next new tab, and the last
// shown wallpaper's dark flag so text colour is right before the library loads.
import { useSyncExternalStore } from "react";

/** Every wallpaper kind (the picker shows them in index.ts CATS order). Kept in sync with WpCat in the library. */
export const WP_CATS = ["gradients", "patterns", "doodles", "scenes", "generative", "solids", "textures", "geometric", "city", "space", "festive", "dynamic", "live", "photos"] as const;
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

/** Colour controls applied over any wallpaper (per mode). Neutral values change nothing. */
export type WpAdjust = {
  /** Hue shift in degrees, -180..180. */
  hue: number;
  /** Brightness in %, 40..140. */
  bright: number;
  /** Saturation in %, 0..200. */
  sat: number;
  /** Blur in px, 0..24. */
  blur: number;
  /** Film grain, 0..100. */
  grain: number;
  /** Tint strength 0..100 and colour ("accent" follows the site accent, or #rrggbb). */
  tint: number;
  tintColor: string;
};
export const ADJ_NEUTRAL: WpAdjust = { hue: 0, bright: 100, sat: 100, blur: 0, grain: 0, tint: 0, tintColor: "accent" };
export const isNeutral = (a?: WpAdjust) => !a || (a.hue === 0 && a.bright === 100 && a.sat === 100 && a.blur === 0 && a.grain === 0 && a.tint === 0);
export const PHOTO_SOURCES = ["photo-wikimedia", "photo-unsplash", "photo-pexels", "my-photos"] as const;
/** Cached photo of the day (or of the slot) for a source, with the credit the UI must show. */
export type PhotoPick = { day: string; url: string; title?: string; author?: string; authorUrl?: string; licence?: string; licenceUrl?: string; page?: string; site?: string; siteUrl?: string; id?: string; tracked?: boolean };

export type WpStore = {
  favs: string[];
  /** Colour controls per mode id. */
  adj?: Record<string, WpAdjust>;
  /** Opt-in: show today's festive or seasonal wallpaper automatically on festival dates. */
  seasonal?: boolean;
  /** Opt-in location (rounded to 0.1 degree) for sunrise and sunset times; only set after the user asks. */
  loc?: { lat: number; lon: number };
  /** Topic for the Unsplash and Pexels photo of the day. */
  photoQuery?: string;
  /** Today's photo per source (credit included). */
  photos?: Partial<Record<(typeof PHOTO_SOURCES)[number], PhotoPick>>;
  /** Picker filters remembered between openings. */
  ui?: { tone?: "all" | "light" | "dark" };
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
  const adj: Record<string, WpAdjust> = {};
  if (r.adj && typeof r.adj === "object")
    for (const [k, v] of Object.entries(r.adj).slice(0, 60)) if (/^[a-z0-9-]{1,40}$/.test(k) && v && typeof v === "object") adj[k] = cleanAdj(v);
  const loc = r.loc && Number.isFinite(r.loc.lat) && Number.isFinite(r.loc.lon) && Math.abs(r.loc.lat) <= 90 && Math.abs(r.loc.lon) <= 180 ? { lat: Math.round(r.loc.lat * 10) / 10, lon: Math.round(r.loc.lon * 10) / 10 } : undefined;
  const photos: WpStore["photos"] = {};
  if (r.photos && typeof r.photos === "object")
    for (const k of PHOTO_SOURCES) {
      const v = (r.photos as Record<string, PhotoPick | undefined>)[k];
      if (v && typeof v.url === "string" && /^https:\/\//.test(v.url) && typeof v.day === "string") photos[k] = { ...v, url: v.url.replace(/["()\\\s]/g, encodeURIComponent) };
    }
  const photoQuery = typeof r.photoQuery === "string" ? r.photoQuery.slice(0, 60) : undefined;
  const tone = r.ui?.tone === "light" || r.ui?.tone === "dark" ? r.ui.tone : undefined;
  return {
    favs,
    ...(next ? { next } : {}),
    ...(last ? { last } : {}),
    ...(Object.keys(adj).length ? { adj } : {}),
    ...(r.seasonal ? { seasonal: true } : {}),
    ...(loc ? { loc } : {}),
    ...(photoQuery ? { photoQuery } : {}),
    ...(Object.keys(photos).length ? { photos } : {}),
    ...(tone ? { ui: { tone } } : {}),
  };
}
const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, Math.round(v))) : d);
export function cleanAdj(v: Partial<WpAdjust>): WpAdjust {
  return {
    hue: num(v.hue, -180, 180, 0),
    bright: num(v.bright, 40, 140, 100),
    sat: num(v.sat, 0, 200, 100),
    blur: num(v.blur, 0, 24, 0),
    grain: num(v.grain, 0, 100, 0),
    tint: num(v.tint, 0, 100, 0),
    tintColor: v.tintColor === "accent" || (typeof v.tintColor === "string" && /^#[0-9a-f]{6}$/i.test(v.tintColor)) ? v.tintColor : "accent",
  };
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
/** The whole store (re-renders on any change). */
export function useWpStore(): WpStore {
  return useSyncExternalStore(subscribe, getWp, () => EMPTY);
}
/** Merge a change into the store and notify. */
export function patchWp(p: Partial<WpStore>) {
  save(parse({ ...getWp(), ...p }));
}
/** Colour controls for a mode (neutral when unset). */
export const adjOf = (s: WpStore, modeId: string): WpAdjust => s.adj?.[modeId] ?? ADJ_NEUTRAL;
export function setAdj(modeId: string, a: Partial<WpAdjust> | null) {
  const s = getWp();
  const adj = { ...(s.adj ?? {}) };
  if (a === null) delete adj[modeId];
  else adj[modeId] = cleanAdj({ ...(adj[modeId] ?? ADJ_NEUTRAL), ...a });
  if (adj[modeId] && isNeutral(adj[modeId])) delete adj[modeId];
  save({ ...s, adj });
}
export function setPhotoPick(src: (typeof PHOTO_SOURCES)[number], pick: PhotoPick | undefined) {
  const s = getWp();
  save(parse({ ...s, photos: { ...(s.photos ?? {}), [src]: pick } }));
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
