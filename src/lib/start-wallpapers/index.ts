// The Start page wallpaper library: about 290 procedural wallpapers (CSS gradients and inline SVG data URIs, no
// downloads) of many kinds, plus endless seeded "surprise" ones, dynamic ones (time of day, theme, moon, season),
// live animated ones (renderers in ./live, loaded on demand) and photo sources (./photos, opt-in network).
// Loaded only with import() when a mode shows a wallpaper or the picker opens, so the default Start page does not
// carry it. Everything in this module is pure string building (no DOM at import), so node can render it too.
import { CITY } from "./city";
import { DOODLES } from "./doodles";
import { DYNAMIC, PHOTO_WPS, LIVE_WPS, setWpContext, getWpContext, type WpContext } from "./dynamic";
import { FESTIVE } from "./festive";
import { generated } from "./generative";
import { GEOMETRIC } from "./geometric";
import { GRADIENTS } from "./gradients";
import { LANDSCAPES } from "./landscapes";
import { PATTERNS } from "./patterns";
import { SCENES } from "./scenes";
import { SOLIDS } from "./solids";
import { SPACE } from "./space";
import { hash } from "./svg";
import { TEXTURES } from "./textures";
import type { Entry, Wallpaper, WpCat } from "./types";

export type { Wallpaper, WpCat, WpContext };
export { hash, setWpContext, getWpContext };
export { festivalToday, FESTIVALS, moonPhase, skyPhase, sunTimesAt, type Festival } from "./dynamic";
export { colourWords, matches, tagsOf } from "./meta";

function build(cat: WpCat, list: Entry[]): Wallpaper[] {
  return list.map(([id, dark, css, tags]) => {
    let memo: string | null = typeof css === "string" ? css : null;
    return { id, cat, dark: !!dark, bg: () => (memo ??= (css as () => string)()), ...(tags ? { tags: tags.split(" ") } : {}) };
  });
}

/** Category order in the picker. */
export const CATS: WpCat[] = ["dynamic", "gradients", "solids", "textures", "patterns", "geometric", "doodles", "scenes", "city", "space", "festive", "live", "photos", "generative"];

/** Every fixed (non-photo, non-live) wallpaper: the "all" rotation pool. Order kept for old ids. */
export const WALLPAPERS: Wallpaper[] = [
  ...build("gradients", GRADIENTS),
  ...build("patterns", PATTERNS),
  ...build("doodles", DOODLES),
  ...build("scenes", SCENES),
  ...build("scenes", LANDSCAPES),
  ...build("solids", SOLIDS),
  ...build("textures", TEXTURES),
  ...build("geometric", GEOMETRIC),
  ...build("city", CITY),
  ...build("space", SPACE),
  ...build("festive", FESTIVE),
  ...DYNAMIC,
];
/** Every listed wallpaper, live and photo sources included (not the endless generated ones). */
export const ALL: Wallpaper[] = [...WALLPAPERS, ...LIVE_WPS, ...PHOTO_WPS];
const BY_ID = new Map(ALL.map((w) => [w.id, w]));
const GEN = new Map<number, Wallpaper>();

export const DEFAULT_WP = "lagoon";
/** How many surprise variants the picker shows at a time. */
export const GEN_PAGE = 12;

/** A wallpaper by id ("gen:<seed>" builds a generated one), or undefined if unknown. */
export function byId(id: string | undefined): Wallpaper | undefined {
  if (!id) return undefined;
  const m = /^gen:(\d{1,9})$/.exec(id);
  if (!m) return BY_ID.get(id);
  const seed = Number(m[1]);
  let w = GEN.get(seed);
  if (!w) {
    w = generated(seed);
    if (GEN.size > 200) GEN.clear();
    GEN.set(seed, w);
  }
  return w;
}

/** The wallpapers of one category; for "generative", GEN_PAGE seeds starting at `page`. */
export function list(cat: WpCat, page = 0): Wallpaper[] {
  if (cat === "generative") return Array.from({ length: GEN_PAGE }, (_, k) => byId(`gen:${1 + page * GEN_PAGE + k}`)!);
  return ALL.filter((w) => w.cat === cat);
}

/** How many wallpapers a category holds (generative: endless, reported as 0). */
export const countOf = (cat: WpCat) => (cat === "generative" ? 0 : ALL.reduce((n, w) => n + (w.cat === cat ? 1 : 0), 0));

/**
 * Rotation pool ids. "all" is every fixed wallpaper; "favourites" falls back to all when empty; "generative" is
 * open-ended; "live" and "photos" rotate within themselves (picking them is the opt-in); "festive" is the festive set.
 */
export function poolIds(pool: string, favs: string[]): string[] | "gen" {
  if (pool === "generative") return "gen";
  if (pool === "favourites") {
    const ok = favs.filter((id) => byId(id));
    if (ok.length) return ok;
  }
  const cat = ALL.filter((w) => w.cat === pool);
  return cat.length ? cat.map((w) => w.id) : WALLPAPERS.map((w) => w.id);
}

/** Deterministic pick from a pool by seed, never `avoid` (unless the pool has only that one). */
export function pick(pool: string, favs: string[], seed: number, avoid?: string): string {
  const ids = poolIds(pool, favs);
  if (ids === "gen") {
    const s = (seed % 999_999_999) + 1;
    return `gen:${`gen:${s}` === avoid ? s + 1 : s}`;
  }
  let k = seed % ids.length;
  if (ids[k] === avoid && ids.length > 1) k = (k + 1 + (Math.floor(seed / ids.length) % (ids.length - 1))) % ids.length;
  return ids[k];
}

/** A random pick (for "every new tab" and the shuffle button). */
export function random(pool: string, favs: string[], avoid?: string): string {
  return pick(pool, favs, Math.floor(Math.random() * 2 ** 31), avoid);
}

/**
 * Resolve an id to what a page needs to paint it: the CSS (static fallback for live ones), whether text over it is
 * light, and the live renderer id if any. Unknown ids resolve to the default wallpaper.
 */
export function resolve(id: string | undefined): { id: string; css: string; dark: boolean; live?: string; dynamic?: boolean } {
  const w = byId(id) ?? byId(DEFAULT_WP)!;
  return { id: w.id, css: w.bg(), dark: w.dark, ...(w.live ? { live: w.live } : {}), ...(w.dynamic ? { dynamic: true } : {}) };
}
