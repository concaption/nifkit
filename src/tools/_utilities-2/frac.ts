// Exact rational numbers on BigInt.
import { gcdBig } from "./num";

export type Frac = { n: bigint; d: bigint };

export function norm(n: bigint, d: bigint): Frac {
  if (d === 0n) throw new Error("zero");
  if (d < 0n) (n = -n), (d = -d);
  const g = gcdBig(n, d) || 1n;
  return { n: n / g, d: d / g };
}

/** Parse "3/4", "1 1/2", "-2 3/8", "0.75", "-5". Returns null if invalid. */
export function parseFrac(s: string): Frac | null {
  const t = s.trim().replace(/\s+/g, " ");
  if (!t) return null;
  let m = t.match(/^([+-])?(\d+) (\d+)\/(\d+)$/);
  if (m) {
    const d = BigInt(m[4]);
    if (d === 0n) return null;
    const v = norm(BigInt(m[2]) * d + BigInt(m[3]), d);
    return m[1] === "-" ? { n: -v.n, d: v.d } : v;
  }
  m = t.match(/^([+-]?\d+)\s*\/\s*([+-]?\d+)$/);
  if (m) return BigInt(m[2]) === 0n ? null : norm(BigInt(m[1]), BigInt(m[2]));
  m = t.match(/^([+-])?(\d*)(?:\.(\d+))?$/);
  if (m && (m[2] || m[3])) {
    const frac = m[3] ?? "";
    const v = norm(BigInt((m[2] || "0") + frac), 10n ** BigInt(frac.length));
    return m[1] === "-" ? { n: -v.n, d: v.d } : v;
  }
  return null;
}

export const add = (a: Frac, b: Frac) => norm(a.n * b.d + b.n * a.d, a.d * b.d);
export const sub = (a: Frac, b: Frac) => norm(a.n * b.d - b.n * a.d, a.d * b.d);
export const mul = (a: Frac, b: Frac) => norm(a.n * b.n, a.d * b.d);
export const div = (a: Frac, b: Frac) => norm(a.n * b.d, a.d * b.n);

export const str = (f: Frac) => (f.d === 1n ? String(f.n) : `${f.n}/${f.d}`);

export function mixed(f: Frac): string {
  if (f.d === 1n) return String(f.n);
  const neg = f.n < 0n;
  const n = neg ? -f.n : f.n;
  const w = n / f.d;
  const r = n % f.d;
  if (w === 0n) return str(f);
  return `${neg ? "-" : ""}${w} ${r}/${f.d}`;
}

/** Decimal string; marks repeating digits in parentheses, e.g. 1/3 -> 0.(3). */
export function decimal(f: Frac, max = 60): string {
  const neg = f.n < 0n;
  let n = neg ? -f.n : f.n;
  const int = n / f.d;
  n %= f.d;
  if (n === 0n) return (neg ? "-" : "") + String(int);
  const seen = new Map<string, number>();
  let digits = "";
  while (n !== 0n && digits.length < max) {
    const k = String(n);
    if (seen.has(k)) {
      const i = seen.get(k)!;
      digits = `${digits.slice(0, i)}(${digits.slice(i)})`;
      return `${neg ? "-" : ""}${int}.${digits}`;
    }
    seen.set(k, digits.length);
    n *= 10n;
    digits += String(n / f.d);
    n %= f.d;
  }
  return `${neg ? "-" : ""}${int}.${digits}${n !== 0n ? "..." : ""}`;
}

export const lcm = (a: bigint, b: bigint) => (a / gcdBig(a, b)) * b;
