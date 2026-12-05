// Pure number helpers for the eng-systems pack (copied from eng-electrical): SI parsing and formatting, E-series preferred values,
// and a tiny complex-number kit. No React, no imports, so it can be unit-tested with plain node.

const PREFIX: Record<string, number> = { f: 1e-15, p: 1e-12, n: 1e-9, u: 1e-6, "µ": 1e-6, "μ": 1e-6, m: 1e-3, k: 1e3, K: 1e3, M: 1e6, G: 1e9, T: 1e12 };

/**
 * Parse a number that may carry an SI prefix: "4.7k", "4k7", "2.2u", "100n", "1e-3", "10M", "0.5 m".
 * Commas are accepted as decimal separators when there is no dot. Returns NaN when it cannot be read.
 */
export function parseNum(raw: string): number {
  let s = String(raw ?? "").trim().replace(/\s+/g, "").replace(/Ω|ohms?|ohm/gi, "");
  if (!s) return NaN;
  if (!s.includes(".") && /^-?\d+,\d+$/.test(s)) s = s.replace(",", ".");
  s = s.replace(/,/g, "");
  // 4k7 style (prefix as decimal point), also 2R2 for ohms
  const mid = s.match(/^(-?\d+)([fpnuµμmkKMGTR])(\d+)$/);
  if (mid) {
    const f = mid[2] === "R" ? 1 : PREFIX[mid[2]];
    return Number(`${mid[1]}.${mid[3]}`) * f;
  }
  const m = s.match(/^([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)([fpnuµμmkKMGTR]?)$/);
  if (!m) return NaN;
  const n = Number(m[1]);
  return m[2] && m[2] !== "R" ? n * PREFIX[m[2]] : n;
}

const SI = [
  [1e12, "T"],
  [1e9, "G"],
  [1e6, "M"],
  [1e3, "k"],
  [1, ""],
  [1e-3, "m"],
  [1e-6, "µ"],
  [1e-9, "n"],
  [1e-12, "p"],
  [1e-15, "f"],
] as const;

/** Engineering format with SI prefix: fmtSI(4700, "Ω") -> "4.7 kΩ". `digits` significant figures. */
export function fmtSI(v: number, unit = "", digits = 4): string {
  if (!Number.isFinite(v)) return Number.isNaN(v) ? "-" : (v > 0 ? "∞" : "-∞") + (unit ? " " + unit : "");
  if (v === 0) return `0${unit ? " " + unit : ""}`;
  const a = Math.abs(v);
  let pick: readonly [number, string] = SI[SI.length - 1];
  for (const p of SI) {
    if (a >= p[0] * 0.99995) {
      pick = p;
      break;
    }
  }
  if (a >= 1e15) return `${+v.toExponential(digits - 1)} ${unit}`.trim();
  let m = +(v / pick[0]).toPrecision(digits);
  // 999.99k rounds to 1000k: bump the prefix
  if (Math.abs(m) >= 1000 && pick[0] < 1e12) {
    const i = SI.findIndex((p) => p === pick);
    pick = SI[i - 1];
    m = +(v / pick[0]).toPrecision(digits);
  }
  return `${m} ${pick[1]}${unit}`.trim();
}

/** Plain number with up to `digits` significant figures, no exponent for ordinary magnitudes. */
export function fmtNum(v: number, digits = 4): string {
  if (!Number.isFinite(v)) return Number.isNaN(v) ? "-" : v > 0 ? "∞" : "-∞";
  if (v === 0) return "0";
  const a = Math.abs(v);
  if (a >= 1e9 || a < 1e-4) return v.toExponential(digits - 1).replace(/\.?0+e/, "e");
  return String(+v.toPrecision(digits));
}

/* ------------------------------------------------------------------ E-series ------------------------------------------------------------------ */

const E24 = [1.0, 1.1, 1.2, 1.3, 1.5, 1.6, 1.8, 2.0, 2.2, 2.4, 2.7, 3.0, 3.3, 3.6, 3.9, 4.3, 4.7, 5.1, 5.6, 6.2, 6.8, 7.5, 8.2, 9.1];
const E12 = E24.filter((_, i) => i % 2 === 0);
const E6 = E12.filter((_, i) => i % 2 === 0);
const E3 = E6.filter((_, i) => i % 2 === 0);
function eHigh(n: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i++) out.push(Math.round(10 ** (i / n) * 100) / 100);
  // IEC 60063 keeps 9.20 in E192 where the formula gives 9.19
  if (n === 192) out[185] = 9.2;
  return out;
}

export type ESeries = "E3" | "E6" | "E12" | "E24" | "E48" | "E96" | "E192";
export const E_SERIES: ESeries[] = ["E3", "E6", "E12", "E24", "E48", "E96", "E192"];
export const E_TOL: Record<ESeries, string> = { E3: "40%", E6: "20%", E12: "10%", E24: "5%", E48: "2%", E96: "1%", E192: "0.5% / 0.25% / 0.1%" };
const cache: Partial<Record<ESeries, number[]>> = {};
/** The mantissas of one decade (1.0 .. <10). */
export function eValues(s: ESeries): number[] {
  if (cache[s]) return cache[s]!;
  const v = s === "E3" ? E3 : s === "E6" ? E6 : s === "E12" ? E12 : s === "E24" ? E24 : eHigh(Number(s.slice(1)));
  cache[s] = v;
  return v;
}

/** All values of a series between lo and hi (inclusive), across decades. */
export function eRange(s: ESeries, lo: number, hi: number): number[] {
  const out: number[] = [];
  const vals = eValues(s);
  for (let d = Math.floor(Math.log10(lo)) - 1; d <= Math.ceil(Math.log10(hi)); d++) {
    for (const m of vals) {
      const v = +(m * 10 ** d).toPrecision(6);
      if (v >= lo * (1 - 1e-9) && v <= hi * (1 + 1e-9)) out.push(v);
    }
  }
  return out;
}

/** Nearest preferred values: closest (by ratio), the one at or below, the one at or above. */
export function eNearest(v: number, s: ESeries): { closest: number; below: number; above: number; errPct: number } {
  if (!(v > 0) || !Number.isFinite(v)) return { closest: NaN, below: NaN, above: NaN, errPct: NaN };
  const d = Math.floor(Math.log10(v));
  const cands = eRange(s, 10 ** (d - 1), 10 ** (d + 2));
  let below = NaN,
    above = NaN;
  for (const c of cands) {
    if (c <= v * (1 + 1e-9)) below = c;
    if (c >= v * (1 - 1e-9) && Number.isNaN(above)) above = c;
  }
  const closest = Number.isNaN(below) ? above : Number.isNaN(above) ? below : Math.abs(Math.log(v / below)) <= Math.abs(Math.log(above / v)) ? below : above;
  return { closest, below, above, errPct: ((closest - v) / v) * 100 };
}

/** Is v (within 0.1%) a member of the series? */
export function inSeries(v: number, s: ESeries): boolean {
  const n = eNearest(v, s);
  return Math.abs(n.errPct) < 0.1;
}

/* ------------------------------------------------------------------ complex ------------------------------------------------------------------ */

export type C = { re: number; im: number };
export const cx = (re: number, im = 0): C => ({ re, im });
export const cadd = (a: C, b: C): C => ({ re: a.re + b.re, im: a.im + b.im });
export const csub = (a: C, b: C): C => ({ re: a.re - b.re, im: a.im - b.im });
export const cmul = (a: C, b: C): C => ({ re: a.re * b.re - a.im * b.im, im: a.re * b.im + a.im * b.re });
export const cdiv = (a: C, b: C): C => {
  const d = b.re * b.re + b.im * b.im;
  return { re: (a.re * b.re + a.im * b.im) / d, im: (a.im * b.re - a.re * b.im) / d };
};
export const cinv = (a: C): C => cdiv(cx(1), a);
export const cabs = (a: C) => Math.hypot(a.re, a.im);
export const carg = (a: C) => Math.atan2(a.im, a.re);
export const cpolar = (r: number, th: number): C => ({ re: r * Math.cos(th), im: r * Math.sin(th) });
export const cscale = (a: C, k: number): C => ({ re: a.re * k, im: a.im * k });
export const cconj = (a: C): C => ({ re: a.re, im: -a.im });
/** Parallel combination of impedances (ignores infinite branches marked null). */
export function cpar(...zs: C[]): C {
  let y = cx(0);
  for (const z of zs) y = cadd(y, cinv(z));
  return cinv(y);
}
/** "12.5 + j3.2" style text. */
export function fmtC(z: C, unit = "", digits = 4): string {
  const re = fmtNum(z.re, digits);
  const im = fmtNum(Math.abs(z.im), digits);
  return `${re} ${z.im < 0 ? "-" : "+"} j${im}${unit ? " " + unit : ""}`;
}
export const deg = (r: number) => (r * 180) / Math.PI;
export const rad = (d: number) => (d * Math.PI) / 180;
