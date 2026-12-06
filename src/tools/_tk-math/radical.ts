// Simplified radical form of a rational number: k-th root of n/d = (a/b) * k-th root of r, with r free of k-th powers.
import { factorize } from "../_math-2/factor";
import { q, type Q } from "./dec";

export type Radical = {
  /** Even root of a negative number: the result is imaginary (coef * root(rad) * i). */
  imaginary: boolean;
  /** Odd root of a negative number: the result is negative. */
  negative: boolean;
  coef: Q;
  rad: bigint;
  /** Prime factors of the integer under the root after clearing the denominator. */
  factors: [bigint, number][];
  /** Integer under the root after rewriting root(n/d) = root(n * d^(k-1)) / d. */
  N: bigint;
  /** Factoring gave up (very large number): rad may still hold k-th powers. */
  partial: boolean;
};

export function simplifyRadical(a: Q, k: number): Radical {
  const negIn = a.n < 0n;
  const n = negIn ? -a.n : a.n;
  const N = n * a.d ** BigInt(k - 1);
  let factors: [bigint, number][] = [];
  let partial = false;
  if (N > 1n) {
    try {
      factors = N.toString().length > 60 ? [] : factorize(N, 1500);
      if (!factors.length) partial = true;
    } catch {
      partial = true;
    }
  }
  let out = 1n,
    rest = 1n;
  if (partial) rest = N;
  else
    for (const [p, e] of factors) {
      out *= p ** BigInt(Math.floor(e / k));
      rest *= p ** BigInt(e % k);
    }
  if (N === 0n) rest = 0n;
  return { imaginary: negIn && k % 2 === 0, negative: negIn && k % 2 === 1, coef: q(out, a.d), rad: rest, factors, N, partial };
}

const SUP: Record<string, string> = { "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };
export const sup = (n: number | string) => String(n).replace(/\d/g, (d) => SUP[d]);
export const rootSign = (k: number) => (k === 2 ? "√" : k === 3 ? "∛" : k === 4 ? "∜" : `${sup(k)}√`);

/** Plain-text radical like "6√2", "(3/2)∛4", "-2∛3" or "5i". */
export function radicalText(r: Radical, k: number): string {
  if (r.N === 0n) return "0";
  const sign = r.negative ? "-" : "";
  const i = r.imaginary ? "i" : "";
  const { n, d } = r.coef;
  const radPart = r.rad === 1n ? "" : `${rootSign(k)}${r.rad}`;
  if (!radPart) return `${sign}${d === 1n ? n : `${n}/${d}`}${i}`;
  const co = d === 1n ? (n === 1n ? "" : String(n)) : n === 1n ? "" : String(n);
  const body = `${co}${radPart}${i}`;
  return d === 1n ? `${sign}${body}` : `${sign}${body}/${d}`;
}

/** Factorization written out: "2^3 × 3^2". */
export function factorText(f: [bigint, number][]) {
  return f.map(([p, e]) => (e > 1 ? `${p}${sup(e)}` : String(p))).join(" × ");
}
