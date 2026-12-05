// Number fields for the eng-math pack: exact rationals (BigInt fractions) and floats, behind one interface
// so the same elimination code records steps with fractions when inputs are rational and decimals otherwise.

export type Frac = { n: bigint; d: bigint };

function gcd(a: bigint, b: bigint): bigint {
  if (a < 0n) a = -a;
  if (b < 0n) b = -b;
  while (b) [a, b] = [b, a % b];
  return a;
}

export function frac(n: bigint, d: bigint = 1n): Frac {
  if (d === 0n) throw new Error("division by zero");
  if (d < 0n) {
    n = -n;
    d = -d;
  }
  const g = gcd(n, d) || 1n;
  return { n: n / g, d: d / g };
}

/** Parse "3", "-2.5", "1/3", "-7/4", "1.2e3" exactly. Returns null for anything else. */
export function parseFrac(s: string): Frac | null {
  const t = s.trim().replace(/−/g, "-");
  let m = /^([+-]?\d+)\s*\/\s*([+-]?\d+)$/.exec(t);
  if (m) {
    const d = BigInt(m[2]);
    return d === 0n ? null : frac(BigInt(m[1]), d);
  }
  m = /^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(t);
  if (!m || (!m[2] && !m[3])) return null;
  const sign = m[1] === "-" ? -1n : 1n;
  const int = m[2] || "0";
  const dec = m[3] || "";
  let n = BigInt(int + dec) * sign;
  let d = 10n ** BigInt(dec.length);
  const e = m[4] ? parseInt(m[4], 10) : 0;
  if (Math.abs(e) > 50) return null;
  if (e > 0) n *= 10n ** BigInt(e);
  else if (e < 0) d *= 10n ** BigInt(-e);
  return frac(n, d);
}

export function fracToNum(f: Frac): number {
  // Scale down huge numerators/denominators to keep precision.
  const n = f.n, d = f.d;
  const big = 10n ** 300n;
  if ((n < 0n ? -n : n) < big && d < big) return Number(n) / Number(d);
  const nl = n.toString().length, dl = d.toString().length;
  const s = Math.max(0, Math.min(nl, dl) - 20);
  const k = 10n ** BigInt(s);
  return Number(n / k) / Number(d / k);
}

export function fracStr(f: Frac): string {
  return f.d === 1n ? f.n.toString() : `${f.n}/${f.d}`;
}

/** Common interface for the elimination code. */
export interface Field<T> {
  exact: boolean;
  zero: T;
  one: T;
  add(a: T, b: T): T;
  sub(a: T, b: T): T;
  mul(a: T, b: T): T;
  div(a: T, b: T): T;
  neg(a: T): T;
  isZero(a: T): boolean;
  isOne(a: T): boolean;
  num(a: T): number;
  fromInt(n: number): T;
  str(a: T, decimals: number): string;
}

export const Q: Field<Frac> = {
  exact: true,
  zero: { n: 0n, d: 1n },
  one: { n: 1n, d: 1n },
  add: (a, b) => frac(a.n * b.d + b.n * a.d, a.d * b.d),
  sub: (a, b) => frac(a.n * b.d - b.n * a.d, a.d * b.d),
  mul: (a, b) => frac(a.n * b.n, a.d * b.d),
  div: (a, b) => frac(a.n * b.d, a.d * b.n),
  neg: (a) => ({ n: -a.n, d: a.d }),
  isZero: (a) => a.n === 0n,
  isOne: (a) => a.n === a.d,
  num: fracToNum,
  fromInt: (n) => ({ n: BigInt(Math.round(n)), d: 1n }),
  str: (a) => fracStr(a),
};

/** Format a float with `decimals` places, trailing zeros trimmed; exponent form for very large or tiny values. */
export function fmtNum(v: number, decimals = 6): string {
  if (Number.isNaN(v)) return "NaN";
  if (!Number.isFinite(v)) return v > 0 ? "∞" : "-∞";
  if (v === 0 || Object.is(v, -0)) return "0";
  const a = Math.abs(v);
  if (a >= 1e9 || a < 10 ** -Math.min(decimals, 8)) {
    const s = v.toExponential(Math.max(2, Math.min(decimals, 10) - 1));
    return s.replace(/\.?0+e/, "e").replace("e+", "e");
  }
  const s = v.toFixed(decimals);
  const t = s.includes(".") ? s.replace(/\.?0+$/, "") : s;
  return t === "-0" ? "0" : t;
}

/** Fixed decimals without trimming (for aligned iteration tables). */
export function fmtFixed(v: number, decimals = 6): string {
  if (Number.isNaN(v)) return "NaN";
  if (!Number.isFinite(v)) return v > 0 ? "∞" : "-∞";
  const a = Math.abs(v);
  if (v !== 0 && (a >= 1e9 || a < 10 ** -Math.min(decimals, 8))) return v.toExponential(Math.max(2, Math.min(decimals, 10) - 1)).replace("e+", "e");
  const s = v.toFixed(decimals);
  return /^-0\.?0*$/.test(s) ? s.slice(1) : s;
}

export function makeR(tol = 1e-10): Field<number> {
  return {
    exact: false,
    zero: 0,
    one: 1,
    add: (a, b) => a + b,
    sub: (a, b) => a - b,
    mul: (a, b) => a * b,
    div: (a, b) => a / b,
    neg: (a) => -a,
    isZero: (a) => Math.abs(a) < tol,
    isOne: (a) => Math.abs(a - 1) < tol,
    num: (a) => a,
    fromInt: (n) => n,
    str: (a, d) => fmtNum(Math.abs(a) < tol ? 0 : a, d),
  };
}
export const R = makeR();
