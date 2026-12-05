// Resistor colour code (IEC 60062). Pure helpers, testable with node.

export type Colour = "black" | "brown" | "red" | "orange" | "yellow" | "green" | "blue" | "violet" | "grey" | "white" | "gold" | "silver" | "pink" | "none";
export const SWATCH: Record<Colour, string> = {
  black: "#111111",
  brown: "#7b3f12",
  red: "#e11d1d",
  orange: "#f97316",
  yellow: "#facc15",
  green: "#16a34a",
  blue: "#2563eb",
  violet: "#7c3aed",
  grey: "#8b8b8b",
  white: "#f8f8f8",
  gold: "#c9a227",
  silver: "#c0c0c0",
  pink: "#f9a8d4",
  none: "transparent",
};
export const DIGIT: Partial<Record<Colour, number>> = { black: 0, brown: 1, red: 2, orange: 3, yellow: 4, green: 5, blue: 6, violet: 7, grey: 8, white: 9 };
export const MULT: Partial<Record<Colour, number>> = { pink: -3, silver: -2, gold: -1, black: 0, brown: 1, red: 2, orange: 3, yellow: 4, green: 5, blue: 6, violet: 7, grey: 8, white: 9 };
export const TOL: Partial<Record<Colour, number>> = { brown: 1, red: 2, orange: 0.05, yellow: 0.02, green: 0.5, blue: 0.25, violet: 0.1, grey: 0.01, gold: 5, silver: 10, none: 20 };
export const TEMPCO: Partial<Record<Colour, number>> = { black: 250, brown: 100, red: 50, orange: 15, yellow: 25, green: 20, blue: 10, violet: 5, grey: 1 };

export const DIGIT_COLOURS = Object.keys(DIGIT) as Colour[];
export const MULT_COLOURS = Object.keys(MULT) as Colour[];
export const TOL_COLOURS = (Object.keys(TOL) as Colour[]);
export const TEMPCO_COLOURS = Object.keys(TEMPCO) as Colour[];

export type BandCount = 4 | 5 | 6;
/** Band roles in order for a given count. */
export function roles(n: BandCount): ("digit" | "mult" | "tol" | "tempco")[] {
  return n === 4 ? ["digit", "digit", "mult", "tol"] : n === 5 ? ["digit", "digit", "digit", "mult", "tol"] : ["digit", "digit", "digit", "mult", "tol", "tempco"];
}

/** Decode bands to { ohms, tol %, tempco ppm/K | null }. */
export function decode(bands: Colour[], n: BandCount): { ohms: number; tol: number; tempco: number | null } | null {
  const r = roles(n);
  let digits = "";
  let mult = 0,
    tol = 20,
    tempco: number | null = null;
  for (let i = 0; i < n; i++) {
    const c = bands[i];
    if (r[i] === "digit") {
      if (DIGIT[c] === undefined) return null;
      digits += DIGIT[c];
    } else if (r[i] === "mult") {
      if (MULT[c] === undefined) return null;
      mult = MULT[c]!;
    } else if (r[i] === "tol") {
      if (TOL[c] === undefined) return null;
      tol = TOL[c]!;
    } else {
      if (TEMPCO[c] === undefined) return null;
      tempco = TEMPCO[c]!;
    }
  }
  const ohms = +(Number(digits) * 10 ** mult).toPrecision(6);
  return { ohms, tol, tempco };
}

/**
 * Encode a resistance to digit + multiplier colours using `sig` significant digits (2 or 3).
 * Rounds to what the bands can express; returns the encoded value too.
 */
export function encode(ohms: number, sig: 2 | 3): { colours: Colour[]; value: number; exact: boolean } | null {
  if (!(ohms > 0) || !Number.isFinite(ohms)) return null;
  let e = Math.floor(Math.log10(ohms)) - (sig - 1);
  let m = Math.round(ohms / 10 ** e);
  if (m >= 10 ** sig) {
    m = Math.round(m / 10);
    e += 1;
  }
  if (e < -3 || e > 9) return null;
  const ds = String(m).padStart(sig, "0").split("").map(Number);
  const byDigit = (d: number) => DIGIT_COLOURS.find((c) => DIGIT[c] === d)!;
  const multC = MULT_COLOURS.find((c) => MULT[c] === e)!;
  const value = +(m * 10 ** e).toPrecision(6);
  return { colours: [...ds.map(byDigit), multC], value, exact: Math.abs(value - ohms) / ohms < 1e-9 };
}
