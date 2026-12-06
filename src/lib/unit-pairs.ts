// Curated unit-pair landing pages (/<locale>/cm-to-inches/ ...): each is an existing converter preset to one
// from/to pair, plus computed content (exact formula, a table of common values, the reverse pair, nearby pairs).
// They are pages of existing tools, not tools: they are NOT in TOOLS, so they never change the "N tools" counts.
//
// Chosen by search demand (DataForSEO Google Ads monthly volume, global English and US, 2026-12-05; see
// memory/discovery/2026-12-05-unit-pair-volumes.md). The first TOP_ALL pairs are built in all 19 locales, the
// rest only in MAIN_LOCALES, to keep thin-content risk low. Add a pair = one RAW row (units must exist in the
// family's converter); everything else (route, sitemaps, search, HTML sitemap, 404) follows from this list.
// Plain data + math only: safe to import from server code and from the static sitemap/search routes.
import { GROUPS, convert } from "@/tools/_utilities/units";
import { ENERGY, FUEL, POWER, PRESSURE, fromBase, toBase, type Unit as Unit2 } from "@/tools/_converters-2/units";
import { LOCALE_CODES, type Locale } from "./i18n";
import { TOOLS } from "./tools";

export type Family = "length" | "weight" | "temperature" | "speed" | "area" | "volume" | "data" | "time" | "pressure" | "energy" | "power" | "fuel";

/** Which converter page each family presets. `group` = a _utilities/units.ts group; `units` = a _converters-2 table. */
export const FAMILIES: Record<Family, { base: string; group?: string; units?: Unit2[] }> = {
  length: { base: "length-converter", group: "length" },
  weight: { base: "weight-converter", group: "weight" },
  temperature: { base: "temperature-converter", group: "temperature" },
  speed: { base: "speed-converter", group: "speed" },
  area: { base: "area-converter", group: "area" },
  volume: { base: "volume-converter", group: "volume" },
  data: { base: "bytes-converter", group: "data" },
  time: { base: "unit-converter", group: "time" },
  pressure: { base: "pressure-converter", units: PRESSURE },
  energy: { base: "energy-converter", units: ENERGY },
  power: { base: "power-converter", units: POWER },
  fuel: { base: "fuel-economy-converter", units: FUEL },
};

/** Locales that get every pair; the other locales only get the TOP_ALL most searched. */
export const MAIN_LOCALES: readonly Locale[] = ["en", "ar", "es", "fr", "hi", "ja", "ur", "zh"];
export const TOP_ALL = 30;

// [slug, family, from unit id, to unit id, global monthly searches, US monthly searches], most searched first.
const RAW: [string, Family, string, string, number, number][] = [
  ["cm-to-inches", "length", "cm", "in", 4090000, 1220000],
  ["inches-to-cm", "length", "in", "cm", 4090000, 368000],
  ["kg-to-lbs", "weight", "kg", "lb", 2740000, 1500000],
  ["lbs-to-kg", "weight", "lb", "kg", 2740000, 823000],
  ["mm-to-inches", "length", "mm", "in", 2240000, 1000000],
  ["celsius-to-fahrenheit", "temperature", "C", "F", 1830000, 1000000],
  ["feet-to-meters", "length", "ft", "m", 1830000, 246000],
  ["cm-to-feet", "length", "cm", "ft", 1830000, 201000],
  ["km-to-miles", "length", "km", "mi", 1220000, 450000],
  ["fahrenheit-to-celsius", "temperature", "F", "C", 1220000, 450000],
  ["meters-to-feet", "length", "m", "ft", 1220000, 301000],
  ["inches-to-mm", "length", "in", "mm", 1220000, 246000],
  ["miles-to-km", "length", "mi", "km", 1220000, 165000],
  ["cm-to-mm", "length", "cm", "mm", 1220000, 165000],
  ["mm-to-cm", "length", "mm", "cm", 1220000, 165000],
  ["feet-to-cm", "length", "ft", "cm", 1220000, 110000],
  ["inches-to-feet", "length", "in", "ft", 1000000, 301000],
  ["mm-to-feet", "length", "mm", "ft", 823000, 40500],
  ["meters-to-cm", "length", "m", "cm", 673000, 135000],
  ["cm-to-meters", "length", "cm", "m", 673000, 135000],
  ["ml-to-oz", "volume", "ml", "flozUS", 550000, 301000],
  ["grams-to-oz", "weight", "g", "oz", 550000, 246000],
  ["oz-to-ml", "volume", "flozUS", "ml", 550000, 165000],
  ["kg-to-stone", "weight", "kg", "st", 550000, 2400],
  ["stone-to-kg", "weight", "st", "kg", 550000, 1600],
  ["feet-to-inches", "length", "ft", "in", 450000, 135000],
  ["square-feet-to-square-meters", "area", "ft2", "m2", 450000, 40500],
  ["gallons-to-oz", "volume", "galUS", "flozUS", 368000, 368000],
  ["lbs-to-oz", "weight", "lb", "oz", 368000, 301000],
  ["cups-to-oz", "volume", "cup", "flozUS", 368000, 301000],
  ["oz-to-cups", "volume", "flozUS", "cup", 368000, 301000],
  ["grams-to-pounds", "weight", "g", "lb", 368000, 246000],
  ["acres-to-square-feet", "area", "ac", "ft2", 368000, 246000],
  ["square-feet-to-acres", "area", "ft2", "ac", 368000, 246000],
  ["grams-to-kg", "weight", "g", "kg", 368000, 110000],
  ["inches-to-meters", "length", "in", "m", 368000, 49500],
  ["square-meters-to-square-feet", "area", "m2", "ft2", 368000, 40500],
  ["hectares-to-acres", "area", "ha", "ac", 301000, 40500],
  ["psi-to-bar", "pressure", "psi", "bar", 301000, 14800],
  ["oz-to-lbs", "weight", "oz", "lb", 246000, 201000],
  ["m-to-km", "length", "m", "km", 246000, 74000],
  ["km-to-m", "length", "km", "m", 246000, 74000],
  ["oz-to-grams", "weight", "oz", "g", 246000, 74000],
  ["gallons-to-liters", "volume", "galUS", "l", 246000, 49500],
  ["yards-to-meters", "length", "yd", "m", 246000, 40500],
  ["mm-to-meters", "length", "mm", "m", 246000, 40500],
  ["liters-to-ml", "volume", "l", "ml", 201000, 74000],
  ["ml-to-liters", "volume", "ml", "l", 201000, 74000],
  ["kg-to-grams", "weight", "kg", "g", 201000, 60500],
  ["hours-to-minutes", "time", "h", "min", 201000, 60500],
  ["minutes-to-hours", "time", "min", "h", 201000, 60500],
  ["stone-to-lbs", "weight", "st", "lb", 201000, 33100],
  ["bar-to-psi", "pressure", "bar", "psi", 201000, 33100],
  ["mph-to-kmh", "speed", "mph", "kmh", 201000, 22200],
  ["kw-to-hp", "power", "kW", "hp", 201000, 18100],
  ["tbsp-to-tsp", "volume", "tbsp", "tsp", 165000, 110000],
  ["tsp-to-tbsp", "volume", "tsp", "tbsp", 165000, 110000],
  ["yards-to-feet", "length", "yd", "ft", 165000, 90500],
  ["feet-to-yards", "length", "ft", "yd", 165000, 90500],
  ["mg-to-mcg", "weight", "mg", "ug", 165000, 74000],
  ["mcg-to-mg", "weight", "ug", "mg", 165000, 74000],
  ["mg-to-grams", "weight", "mg", "g", 165000, 60500],
  ["meters-to-inches", "length", "m", "in", 165000, 49500],
  ["mb-to-gb", "data", "MB", "GB", 165000, 40500],
  ["gb-to-mb", "data", "GB", "MB", 165000, 40500],
  ["mb-to-kb", "data", "MB", "KB", 165000, 9900],
  ["liters-to-gallons", "volume", "l", "galUS", 135000, 201000],
  ["feet-to-miles", "length", "ft", "mi", 135000, 110000],
  ["kelvin-to-celsius", "temperature", "K", "C", 135000, 49500],
  ["oz-to-kg", "weight", "oz", "kg", 135000, 40500],
  ["kb-to-mb", "data", "KB", "MB", 135000, 33100],
  ["kpa-to-psi", "pressure", "kPa", "psi", 135000, 22200],
  ["tonne-to-kg", "weight", "t", "kg", 135000, 6600],
  ["oz-to-liters", "volume", "flozUS", "l", 110000, 74000],
  ["liters-to-oz", "volume", "l", "flozUS", 110000, 74000],
  ["ml-to-cups", "volume", "ml", "cup", 110000, 60500],
  ["kmh-to-mph", "speed", "kmh", "mph", 110000, 49500],
  ["ms-to-seconds", "time", "ms", "s", 110000, 33100],
  ["seconds-to-ms", "time", "s", "ms", 110000, 33100],
  ["seconds-to-minutes", "time", "s", "min", 110000, 27100],
  ["cups-to-ml", "volume", "cup", "ml", 110000, 22200],
  ["hp-to-kw", "power", "hp", "kW", 110000, 9900],
  ["kj-to-kcal", "energy", "kJ", "kcal", 110000, 3600],
  ["knots-to-mph", "speed", "kn", "mph", 90500, 74000],
  ["pounds-to-grams", "weight", "lb", "g", 90500, 40500],
  ["acres-to-square-meters", "area", "ac", "m2", 90500, 8100],
  ["meters-to-yards", "length", "m", "yd", 74000, 49500],
  ["tons-to-lbs", "weight", "tonUS", "lb", 74000, 49500],
  ["tsp-to-ml", "volume", "tsp", "ml", 74000, 49500],
  ["ml-to-tsp", "volume", "ml", "tsp", 74000, 49500],
  ["liters-to-quarts", "volume", "l", "qtUS", 74000, 49500],
  ["celsius-to-kelvin", "temperature", "C", "K", 74000, 40500],
  ["nautical-miles-to-miles", "length", "nmi", "mi", 74000, 33100],
  ["tbsp-to-ml", "volume", "tbsp", "ml", 74000, 33100],
  ["kb-to-gb", "data", "KB", "GB", 74000, 22200],
  ["acres-to-hectares", "area", "ac", "ha", 74000, 8100],
  ["kg-to-tonne", "weight", "kg", "t", 74000, 6600],
  ["lbs-to-stone", "weight", "lb", "st", 74000, 4400],
  ["miles-to-nautical-miles", "length", "mi", "nmi", 74000, 1600],
  ["km-to-feet", "length", "km", "ft", 60500, 22200],
];

export type UnitPair = { slug: string; family: Family; base: string; from: string; to: string; volume: number; volumeUs: number; rank: number; locales: readonly Locale[] };

const valid = (f: Family, id: string) => (FAMILIES[f].group ? GROUPS[FAMILIES[f].group!].units.some((u) => u.id === id) : FAMILIES[f].units!.some((u) => u.id === id));
const toolSlugs = new Set(TOOLS.map((t) => t.slug));

/** Every pair, most searched first. A row whose units are missing or whose slug became a tool is skipped. */
export const UNIT_PAIRS: UnitPair[] = RAW.filter(([slug, f, a, b]) => !toolSlugs.has(slug) && valid(f, a) && valid(f, b) && toolSlugs.has(FAMILIES[f].base)).map(([slug, family, from, to, volume, volumeUs], rank) => ({
  slug,
  family,
  base: FAMILIES[family].base,
  from,
  to,
  volume,
  volumeUs,
  rank,
  locales: rank < TOP_ALL ? LOCALE_CODES : MAIN_LOCALES,
}));

const BY_SLUG = new Map(UNIT_PAIRS.map((p) => [p.slug, p]));
export const pairBySlug = (slug: string) => BY_SLUG.get(slug);
export const pairIn = (p: UnitPair, locale: string) => (p.locales as readonly string[]).includes(locale);
export const pairsIn = (locale: string) => UNIT_PAIRS.filter((p) => pairIn(p, locale));

/** Unit symbol as the converter shows it (cm, °F, fl oz...). */
export function unitSym(f: Family, id: string): string {
  const fam = FAMILIES[f];
  return (fam.group ? GROUPS[fam.group].units.find((u) => u.id === id)?.sym : fam.units!.find((u) => u.id === id)?.sym) ?? id;
}

/** Converts a value of `from` into `to` for a family, with the converters' own math. */
export function convertUnits(f: Family, v: number, from: string, to: string): number {
  const fam = FAMILIES[f];
  if (fam.group) return convert(fam.group, v, from, to);
  const a = fam.units!.find((u) => u.id === from)!;
  const b = fam.units!.find((u) => u.id === to)!;
  return fromBase(b, toBase(a, v));
}
export const convertPair = (p: UnitPair, v: number) => convertUnits(p.family, v, p.from, p.to);

/** The pair going the other way, if it exists. */
export const reversePair = (p: UnitPair) => UNIT_PAIRS.find((x) => x.family === p.family && x.from === p.to && x.to === p.from);

/** Up to n other pairs of the same family available in this locale: sharing a unit first, then the most searched. */
export function nearbyPairs(p: UnitPair, locale: string, n = 6): UnitPair[] {
  const rev = reversePair(p);
  const same = UNIT_PAIRS.filter((x) => x !== p && x !== rev && x.family === p.family && pairIn(x, locale));
  const shares = (x: UnitPair) => [x.from, x.to].some((u) => u === p.from || u === p.to);
  return [...same.filter(shares), ...same.filter((x) => !shares(x))].slice(0, n);
}

/** Query string that presets a converter to this pair (used where the pair has no page in a locale). */
export const presetQuery = (from: string, to: string) => `?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;

// ---------------------------------------------------------------------------------------------------------------
// Formula: worked out from the conversion itself, so it can never disagree with the converter.

/** Significant digits a number needs (up to 10), e.g. 2.54 -> 3, 0.3937007874 -> 10. */
function digits(x: number) {
  const s = Math.abs(x).toPrecision(10).replace(/e.*$/, "").replace(".", "").replace(/^0+/, "").replace(/0+$/, "");
  return Math.max(1, s.length);
}
const near = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));

/**
 * The relation y = f(x) in its simplest form:
 * - linear: y = x * k (or y = x / d when 1/k has fewer digits, e.g. in = cm / 2.54);
 * - affine (temperature): y = x * a + b, or y = (x + c) * a when that is shorter;
 * - reciprocal (fuel consumption vs economy): y = c / x.
 */
export type Formula =
  | { kind: "mul"; k: number }
  | { kind: "div"; k: number }
  | { kind: "add"; b: number }
  | { kind: "affine"; op: "mul" | "div"; a: number; b: number }
  | { kind: "shift"; op: "mul" | "div"; a: number; c: number }
  | { kind: "recip"; c: number };

export function pairFormula(f: Family, from: string, to: string): Formula {
  const y = (x: number) => convertUnits(f, x, from, to);
  const y0 = y(0), y1 = y(1), y2 = y(2);
  if (!Number.isFinite(y0) && near(y(2) * 2, y1)) return { kind: "recip", c: y1 };
  const a = y1 - y0;
  const b = y0;
  // Fewer digits wins; on a tie, never multiply by a fraction (GB = MB ÷ 1000, not × 0.001).
  const pick = (k: number) => (digits(1 / k) < digits(k) || (digits(1 / k) === digits(k) && Math.abs(k) < 1) ? { op: "div" as const, v: 1 / k } : { op: "mul" as const, v: k });
  if (near(b, 0) && near(y2, 2 * y1)) {
    const p = pick(y1);
    return p.op === "div" ? { kind: "div", k: p.v } : { kind: "mul", k: p.v };
  }
  if (near(a, 1)) return { kind: "add", b };
  const p = pick(a);
  const c = b / a;
  return digits(c) < digits(b) ? { kind: "shift", op: p.op, a: p.v, c } : { kind: "affine", op: p.op, a: p.v, b };
}

// ---------------------------------------------------------------------------------------------------------------
// Table values: common inputs for the "from" unit.

const TABLE: Record<string, number[]> = {
  "temperature:C": [-40, -30, -20, -10, -5, 0, 5, 10, 15, 20, 22, 25, 30, 35, 36.6, 37, 38, 40, 50, 60, 80, 100, 150, 180, 200, 250],
  "temperature:F": [-40, -20, 0, 10, 20, 32, 40, 50, 60, 65, 68, 70, 72, 75, 80, 85, 90, 95, 98.6, 100, 104, 110, 212, 350, 400, 450],
  "temperature:K": [0, 50, 100, 200, 250, 255.37, 273.15, 283.15, 293.15, 300, 310.15, 323.15, 350, 373.15, 400, 500, 1000],
  "temperature:R": [0, 100, 200, 300, 400, 459.67, 491.67, 527.67, 600, 671.67, 800, 1000],
  "data:any": [1, 2, 4, 8, 10, 16, 25, 32, 50, 64, 100, 128, 250, 256, 500, 512, 750, 1000, 1024, 2048, 4096, 10000],
  "time:any": [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 24, 30, 36, 45, 48, 60, 72, 90, 100, 120, 1000],
};
const SMALL = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 20, 25, 30, 40, 50, 60, 75, 100, 150, 200, 250, 500, 1000];
const LARGE = [1, 5, 10, 25, 50, 100, 150, 200, 250, 300, 400, 500, 750, 1000, 1500, 2000, 2500, 5000, 10000, 25000, 50000, 100000];

export function tableValues(p: UnitPair): number[] {
  const own = TABLE[`${p.family}:${p.from}`] ?? TABLE[`${p.family}:any`];
  if (own) return own;
  // Big-to-small unit (1 km = 1000 m) reads best from 1; small-to-big (1 ml = 0.001 l) from larger numbers.
  return Math.abs(convertPair(p, 1)) < 0.05 ? LARGE : SMALL;
}
