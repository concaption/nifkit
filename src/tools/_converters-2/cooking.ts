// Kitchen units and ingredient densities for the cooking converter.
// Volumes in millilitres (US customary units are exact by definition), weights in grams.
export type KUnit = { id: string; sym: string; kind: "vol" | "mass"; f: number };

export const KUNITS: KUnit[] = [
  { id: "tsp", sym: "tsp", kind: "vol", f: 4.92892159375 },
  { id: "tbsp", sym: "tbsp", kind: "vol", f: 14.78676478125 },
  { id: "floz", sym: "fl oz", kind: "vol", f: 29.5735295625 },
  { id: "cup", sym: "cup", kind: "vol", f: 236.5882365 },
  { id: "cupMetric", sym: "cup (metric)", kind: "vol", f: 250 },
  { id: "cupUK", sym: "cup (UK)", kind: "vol", f: 284.130625 },
  { id: "pint", sym: "pt", kind: "vol", f: 473.176473 },
  { id: "pintUK", sym: "pt (UK)", kind: "vol", f: 568.26125 },
  { id: "quart", sym: "qt", kind: "vol", f: 946.352946 },
  { id: "gallon", sym: "gal", kind: "vol", f: 3785.411784 },
  { id: "ml", sym: "ml", kind: "vol", f: 1 },
  { id: "dl", sym: "dl", kind: "vol", f: 100 },
  { id: "l", sym: "L", kind: "vol", f: 1000 },
  { id: "g", sym: "g", kind: "mass", f: 1 },
  { id: "kg", sym: "kg", kind: "mass", f: 1000 },
  { id: "oz", sym: "oz", kind: "mass", f: 28.349523125 },
  { id: "lb", sym: "lb", kind: "mass", f: 453.59237 },
];

// Typical grams per US cup (spooned and levelled, or packed where noted). Densities vary with how an
// ingredient is measured, so results are kitchen estimates.
const CUP = 236.5882365;
export const INGREDIENTS: { id: string; gPerCup: number }[] = [
  { id: "water", gPerCup: 236.6 },
  { id: "flourAP", gPerCup: 125 },
  { id: "flourBread", gPerCup: 130 },
  { id: "flourWhole", gPerCup: 120 },
  { id: "flourCake", gPerCup: 114 },
  { id: "sugar", gPerCup: 200 },
  { id: "sugarBrown", gPerCup: 220 },
  { id: "sugarPowdered", gPerCup: 120 },
  { id: "butter", gPerCup: 227 },
  { id: "oil", gPerCup: 218 },
  { id: "milk", gPerCup: 245 },
  { id: "cream", gPerCup: 238 },
  { id: "yogurt", gPerCup: 245 },
  { id: "honey", gPerCup: 340 },
  { id: "maple", gPerCup: 315 },
  { id: "riceWhite", gPerCup: 185 },
  { id: "oats", gPerCup: 90 },
  { id: "cocoa", gPerCup: 85 },
  { id: "cornstarch", gPerCup: 120 },
  { id: "salt", gPerCup: 292 },
  { id: "bakingPowder", gPerCup: 192 },
  { id: "chocChips", gPerCup: 170 },
  { id: "nuts", gPerCup: 120 },
  { id: "parmesan", gPerCup: 100 },
];

export const density = (id: string) => (INGREDIENTS.find((i) => i.id === id)?.gPerCup ?? 236.6) / CUP; // g per ml

// Gas marks with the usual conventional-oven temperatures (UK cookery standard).
export const GAS: { mark: string; c: number; f: number; word: string }[] = [
  { mark: "1/4", c: 110, f: 225, word: "veryCool" },
  { mark: "1/2", c: 120, f: 250, word: "veryCool" },
  { mark: "1", c: 140, f: 275, word: "cool" },
  { mark: "2", c: 150, f: 300, word: "cool" },
  { mark: "3", c: 160, f: 325, word: "moderate" },
  { mark: "4", c: 180, f: 350, word: "moderate" },
  { mark: "5", c: 190, f: 375, word: "moderatelyHot" },
  { mark: "6", c: 200, f: 400, word: "moderatelyHot" },
  { mark: "7", c: 220, f: 425, word: "hot" },
  { mark: "8", c: 230, f: 450, word: "veryHot" },
  { mark: "9", c: 240, f: 475, word: "veryHot" },
];

export const cToF = (c: number) => (c * 9) / 5 + 32;
export const fToC = (f: number) => ((f - 32) * 5) / 9;
/** Nearest gas mark to a conventional-oven °C, or null outside the gas-mark range. */
export function nearestGas(c: number) {
  if (c < 100 || c > 260) return null;
  return GAS.reduce((a, b) => (Math.abs(b.c - c) < Math.abs(a.c - c) ? b : a));
}
