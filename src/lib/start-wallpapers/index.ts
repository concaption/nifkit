// The Start page wallpaper library: about 120 procedural wallpapers (CSS gradients and inline SVG data URIs, no
// downloads) plus endless seeded "surprise" ones. Loaded only with import() when a mode shows a wallpaper or the
// picker opens, so the default Start page does not carry it.
import { DOODLES } from "./doodles";
import { generated } from "./generative";
import { GRADIENTS } from "./gradients";
import { PATTERNS } from "./patterns";
import { SCENES } from "./scenes";
import { hash } from "./svg";
import type { Entry, Wallpaper, WpCat } from "./types";

export type { Wallpaper, WpCat };
export { hash };

function build(cat: WpCat, list: Entry[]): Wallpaper[] {
  return list.map(([id, dark, css]) => {
    let memo: string | null = typeof css === "string" ? css : null;
    return { id, cat, dark: !!dark, bg: () => (memo ??= (css as () => string)()) };
  });
}

export const WALLPAPERS: Wallpaper[] = [
  ...build("gradients", GRADIENTS),
  ...build("patterns", PATTERNS),
  ...build("doodles", DOODLES),
  ...build("scenes", SCENES),
];
const BY_ID = new Map(WALLPAPERS.map((w) => [w.id, w]));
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
  return WALLPAPERS.filter((w) => w.cat === cat);
}

/** Rotation pool ids. "all" is every fixed wallpaper; "favourites" falls back to all when empty; "generative" is open-ended. */
export function poolIds(pool: string, favs: string[]): string[] | "gen" {
  if (pool === "generative") return "gen";
  if (pool === "favourites") {
    const ok = favs.filter((id) => byId(id));
    if (ok.length) return ok;
  }
  const cat = WALLPAPERS.filter((w) => w.cat === pool);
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
