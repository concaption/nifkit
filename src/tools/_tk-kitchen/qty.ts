// Kitchen quantities: parse "1 1/2", "¾", "2-3", "1.5"; print kitchen fractions (halves, thirds, quarters,
// eighths); and scale a pasted recipe line by line, optionally converting units (US, metric, or kept as written).
import { TBSP_ML, TSP_ML, US_CUP_ML, gPerMl } from "./data";

const VULGAR: Record<string, number> = { "½": 1 / 2, "⅓": 1 / 3, "⅔": 2 / 3, "¼": 1 / 4, "¾": 3 / 4, "⅛": 1 / 8, "⅜": 3 / 8, "⅝": 5 / 8, "⅞": 7 / 8, "⅕": 1 / 5, "⅙": 1 / 6 };
const VG = Object.keys(VULGAR).join("");

/** A single quantity: "2", "1.5", "1,5", "3/4", "1 3/4", "1½", "½". */
export function parseQty(s: string): number | null {
  const v = s.trim().replace(",", ".").replace(/⁄/g, "/");
  let m = new RegExp(`^(\\d+)?\\s*([${VG}])$`).exec(v);
  if (m) return (m[1] ? Number(m[1]) : 0) + VULGAR[m[2]];
  m = /^(\d+)\s+(\d+)\/(\d+)$/.exec(v);
  if (m) return Number(m[3]) ? Number(m[1]) + Number(m[2]) / Number(m[3]) : null;
  m = /^(\d+)\/(\d+)$/.exec(v);
  if (m) return Number(m[2]) ? Number(m[1]) / Number(m[2]) : null;
  m = /^\d*\.?\d+$/.exec(v);
  return m ? Number(v) : null;
}

const GLYPH: Record<string, string> = { "1/2": "½", "1/3": "⅓", "2/3": "⅔", "1/4": "¼", "3/4": "¾", "1/8": "⅛", "3/8": "⅜", "5/8": "⅝", "7/8": "⅞" };

/** Nearest kitchen fraction (eighths and thirds). Returns text plus the value it stands for. */
export function kitchenFraction(x: number, ascii = false, denoms = [2, 3, 4, 8]): { text: string; value: number; exact: boolean } {
  if (!(x > 0)) return { text: "0", value: 0, exact: x === 0 };
  let best = { n: Math.round(x), num: 0, den: 1, err: Math.abs(x - Math.round(x)) };
  const whole = Math.floor(x);
  for (const d of denoms)
    for (let k = 1; k < d; k++) {
      const v = whole + k / d,
        e = Math.abs(x - v);
      if (e < best.err - 1e-12) best = { n: whole, num: k, den: d, err: e };
    }
  // Reduce (2/4 -> 1/2).
  const g = (a: number, b: number): number => (b ? g(b, a % b) : a);
  if (best.num) {
    const k = g(best.num, best.den);
    best.num /= k;
    best.den /= k;
  }
  if (best.n === 0 && best.num === 0) {
    // Below 1/16: show as a decimal rather than "0".
    return { text: String(+x.toPrecision(2)), value: x, exact: false };
  }
  const frac = best.num ? `${best.num}/${best.den}` : "";
  const fracTxt = frac && !ascii && GLYPH[frac] ? GLYPH[frac] : frac;
  const text = best.n && fracTxt ? (ascii || !GLYPH[frac] ? `${best.n} ${fracTxt}` : `${best.n}${fracTxt}`) : best.n ? String(best.n) : fracTxt;
  const value = best.n + (best.num ? best.num / best.den : 0);
  return { text, value, exact: Math.abs(value - x) < 1e-9 };
}

type UnitDef = { id: string; kind: "vol" | "mass" | "count"; f: number; label: [string, string] };
export const UNITS: UnitDef[] = [
  { id: "cup", kind: "vol", f: US_CUP_ML, label: ["cup", "cups"] },
  { id: "tbsp", kind: "vol", f: TBSP_ML, label: ["tbsp", "tbsp"] },
  { id: "tsp", kind: "vol", f: TSP_ML, label: ["tsp", "tsp"] },
  { id: "floz", kind: "vol", f: 29.5735295625, label: ["fl oz", "fl oz"] },
  { id: "pint", kind: "vol", f: 473.176473, label: ["pint", "pints"] },
  { id: "quart", kind: "vol", f: 946.352946, label: ["quart", "quarts"] },
  { id: "gallon", kind: "vol", f: 3785.411784, label: ["gallon", "gallons"] },
  { id: "ml", kind: "vol", f: 1, label: ["ml", "ml"] },
  { id: "dl", kind: "vol", f: 100, label: ["dl", "dl"] },
  { id: "l", kind: "vol", f: 1000, label: ["L", "L"] },
  { id: "g", kind: "mass", f: 1, label: ["g", "g"] },
  { id: "kg", kind: "mass", f: 1000, label: ["kg", "kg"] },
  { id: "oz", kind: "mass", f: 28.349523125, label: ["oz", "oz"] },
  { id: "lb", kind: "mass", f: 453.59237, label: ["lb", "lb"] },
];
const ALIAS: [RegExp, string][] = [
  [/^(cups?|c)$/i, "cup"],
  [/^(tablespoons?|tbsps?|tbls?|tbs|T)$/, "tbsp"],
  [/^(tablespoons?|tbsps?|tbls?|tbs)$/i, "tbsp"],
  [/^(teaspoons?|tsps?|t)$/, "tsp"],
  [/^(teaspoons?|tsps?)$/i, "tsp"],
  [/^(fl\.?\s?oz|fluid ounces?)$/i, "floz"],
  [/^(pints?|pt)$/i, "pint"],
  [/^(quarts?|qt)$/i, "quart"],
  [/^(gallons?|gal)$/i, "gallon"],
  [/^(ml|millilit(er|re)s?|mL)$/i, "ml"],
  [/^(dl|decilit(er|re)s?)$/i, "dl"],
  [/^(l|lit(er|re)s?)$/i, "l"],
  [/^(g|grams?|gr)$/i, "g"],
  [/^(kg|kilograms?|kilos?)$/i, "kg"],
  [/^(oz|ounces?)$/i, "oz"],
  [/^(lbs?|pounds?)$/i, "lb"],
];
export const unitOf = (w: string) => {
  const s = w.replace(/\.$/, "");
  for (const [re, id] of ALIAS) if (re.test(s)) return UNITS.find((u) => u.id === id)!;
  return null;
};

/** Ingredient guess from the rest of a line, for weighing in metric mode. */
const KEYWORDS: [RegExp, string][] = [
  [/\bbrown sugar\b/i, "sugarBrown"],
  [/\b(powdered|icing|confectioners'?) sugar\b/i, "sugarPowdered"],
  [/\bsugar\b/i, "sugar"],
  [/\bbread flour\b/i, "flourBread"],
  [/\bwhole[- ]wheat flour\b/i, "flourWhole"],
  [/\bcake flour\b/i, "flourCake"],
  [/\balmond flour\b/i, "flourAlmond"],
  [/\bflour\b/i, "flourAP"],
  [/\bcocoa\b/i, "cocoa"],
  [/\bcornstarch|corn starch|cornflour\b/i, "cornstarch"],
  [/\bbutter\b/i, "butter"],
  [/\boats?\b/i, "oats"],
  [/\brice\b/i, "riceWhite"],
  [/\bhoney\b/i, "honey"],
  [/\bmaple\b/i, "maple"],
  [/\bchocolate chips?\b/i, "chocChips"],
  [/\bbaking powder\b/i, "bakingPowder"],
  [/\bbaking soda\b/i, "bakingSoda"],
  [/\bkosher salt\b/i, "saltKosherMorton"],
  [/\bsalt\b/i, "saltTable"],
  [/\b(milk)\b/i, "milk"],
  [/\bwater\b/i, "water"],
  [/\boil\b/i, "oil"],
];
export const guessIngredient = (s: string) => KEYWORDS.find(([re]) => re.test(s))?.[1] ?? null;

export type Mode = "keep" | "us" | "metric";
export type Opts = { mode: Mode; ascii: boolean; weigh: boolean };

const Q = `(?:\\d+\\s+\\d+\\s*[/⁄]\\s*\\d+|\\d+\\s*[/⁄]\\s*\\d+|\\d*[.,]?\\d+\\s*[${VG}]?|[${VG}])`;
const LINE = new RegExp(`^(\\s*(?:[-*•]\\s*)?)(${Q})(?:\\s*(?:-|–|to)\\s*(${Q}))?(\\s*)(.*)$`);

/** Format an amount of one unit: kitchen fraction for US units and counts, rounded decimals for metric. */
function amount(x: number, u: UnitDef | null, ascii: boolean) {
  if (!u || ["cup", "tbsp", "tsp", "floz", "pint", "quart", "gallon", "oz", "lb"].includes(u.id)) return kitchenFraction(x, ascii).text;
  if (u.id === "g" || u.id === "ml") return x >= 100 ? String(Math.round(x / 5) * 5) : x >= 10 ? String(Math.round(x)) : String(+x.toFixed(1));
  return String(+x.toFixed(x >= 10 ? 1 : 2));
}
const name = (u: UnitDef, x: number) => (x > 1 + 1e-9 ? u.label[1] : u.label[0]);
const U = (id: string) => UNITS.find((u) => u.id === id)!;

/** Pick a friendly US volume unit for an amount in ml. */
function usVolume(ml: number): [number, UnitDef] {
  if (ml >= US_CUP_ML / 4 - 0.5) return [ml / US_CUP_ML, U("cup")];
  if (ml >= TBSP_ML - 0.05) return [ml / TBSP_ML, U("tbsp")];
  return [ml / TSP_ML, U("tsp")];
}

/** Convert a quantity to the target system. Returns [amount, unit]. */
export function convert(x: number, u: UnitDef, mode: Mode, ingredient: string | null, weigh: boolean): [number, UnitDef] {
  if (u.kind === "vol") {
    const ml = x * u.f;
    if (mode === "metric") {
      if (weigh && ingredient && ["cup", "tbsp", "tsp", "floz"].includes(u.id)) {
        const g = ml * gPerMl(ingredient);
        return g >= 1000 ? [g / 1000, U("kg")] : [g, U("g")];
      }
      return ml >= 1000 ? [ml / 1000, U("l")] : [ml, U("ml")];
    }
    if (mode === "us" || ["cup", "tbsp", "tsp"].includes(u.id)) {
      if (mode === "keep" && u.id === "cup" && ml >= US_CUP_ML / 4 - 0.5) return [x, u];
      return usVolume(ml);
    }
    return [x, u];
  }
  if (u.kind === "mass") {
    const g = x * u.f;
    if (mode === "metric") return g >= 1000 ? [g / 1000, U("kg")] : [g, U("g")];
    if (mode === "us") return g >= 453.59237 ? [g / 453.59237, U("lb")] : [g / 28.349523125, U("oz")];
    if (u.id === "oz" && x >= 16) return [g / 453.59237, U("lb")];
    if (u.id === "g" && x >= 1000) return [g / 1000, U("kg")];
    return [x, u];
  }
  return [x, u];
}

export type ScaledLine = { input: string; output: string; scaled: boolean; changedUnit: boolean };

/** Scale one recipe line. Lines without a leading quantity are kept as written. */
export function scaleLine(line: string, factor: number, o: Opts): ScaledLine {
  const m = LINE.exec(line);
  if (!m || /^\s*\d+[.)]\s/.test(line)) return { input: line, output: line, scaled: false, changedUnit: false };
  const [, lead, q1, q2, sp, rest] = m;
  const a = parseQty(q1);
  const b = q2 ? parseQty(q2) : null;
  if (a === null) return { input: line, output: line, scaled: false, changedUnit: false };
  const wm = /^([A-Za-z.]+(?:\s?oz)?)(\b\.?)(.*)$/.exec(rest);
  let u = wm ? unitOf(wm[1]) : null;
  // Single-letter "c", "t", "T" only count as units when followed by a space and a word.
  if (u && wm && wm[1].length === 1 && !/^\s+\S/.test(wm[3])) u = null;
  const gap = ((q2 ?? q1).match(/\s*$/)?.[0] ?? "") + sp;
  const after = u && wm ? wm[3] : gap + rest;
  const ing = guessIngredient(rest);
  const fmtOne = (x: number) => {
    if (!u) return { txt: amount(x * factor, null, o.ascii), unit: null as UnitDef | null, val: x * factor };
    const [v, uu] = convert(x * factor, u, o.mode, ing, o.weigh);
    return { txt: amount(v, uu, o.ascii), unit: uu, val: v };
  };
  const A = fmtOne(a);
  const B = b !== null ? fmtOne(b) : null;
  const unitTxt = A.unit ? " " + name(A.unit, (B ?? A).val) : "";
  const qty = B && (!B.unit || B.unit.id === A.unit?.id) ? `${A.txt}-${B.txt}` : A.txt;
  const body = u ? after.replace(/^\s*/, " ").replace(/^ $/, "") : after;
  return { input: line, output: `${lead}${qty}${unitTxt}${body}`.replace(/\s+$/, ""), scaled: true, changedUnit: !!u && A.unit?.id !== u.id };
}

export function scaleRecipe(text: string, factor: number, o: Opts) {
  return text.split(/\r?\n/).map((l) => scaleLine(l, factor, o));
}
