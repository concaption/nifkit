// Exact rational arithmetic for coordinate tools (inputs are typed decimals, so they are exact rationals).
import { bgcd, fracStr, parseDecimal, reduce, type Frac } from "../_converters-2/frac";

export type { Frac };
export const R = (raw: string): Frac | null => {
  try {
    return parseDecimal(raw.replace(/,/g, "."));
  } catch {
    return null;
  }
};
export const add = (a: Frac, b: Frac) => reduce(a.n * b.d + b.n * a.d, a.d * b.d);
export const sub = (a: Frac, b: Frac) => reduce(a.n * b.d - b.n * a.d, a.d * b.d);
export const mul = (a: Frac, b: Frac) => reduce(a.n * b.n, a.d * b.d);
export const div = (a: Frac, b: Frac) => reduce(a.n * b.d, a.d * b.n);
export const half = (a: Frac) => reduce(a.n, a.d * 2n);
export const num = (a: Frac) => Number(a.n) / Number(a.d);
export const isZero = (a: Frac) => a.n === 0n;
export const neg = (a: Frac) => ({ n: -a.n, d: a.d });
export const lcm = (a: bigint, b: bigint) => (a / bgcd(a, b)) * b;

/** Display: integer, "p/q", or decimal when the fraction has a huge denominator. */
export function show(a: Frac): string {
  if (a.d === 1n) return a.n.toString();
  if (a.d > 10000n) return String(Number(num(a).toPrecision(10)));
  return fracStr(a);
}
/** Same, wrapped in parentheses when negative or a fraction (for substitution in formulas). */
export const par = (a: Frac) => (a.n < 0n || a.d !== 1n ? `(${show(a)})` : show(a));
