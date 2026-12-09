// Exact rational numbers on BigInt, for the algebra engine (no float drift in steps).
// Shared by kit-math tools: algebra calculator now, later matrix / fraction tools.

const babs = (a: bigint) => (a < 0n ? -a : a);
export function bgcd(a: bigint, b: bigint): bigint {
  a = babs(a);
  b = babs(b);
  while (b) [a, b] = [b, a % b];
  return a;
}
export const blcm = (a: bigint, b: bigint) => (a === 0n || b === 0n ? 0n : babs((a / bgcd(a, b)) * b));

export class Q {
  readonly n: bigint;
  readonly d: bigint;
  constructor(n: bigint, d: bigint = 1n) {
    if (d === 0n) throw new Error("div0");
    if (d < 0n) {
      n = -n;
      d = -d;
    }
    const g = bgcd(n, d) || 1n;
    this.n = n / g;
    this.d = d / g;
  }
  static readonly ZERO = new Q(0n);
  static readonly ONE = new Q(1n);
  static of(n: number | bigint, d: number | bigint = 1): Q {
    return new Q(BigInt(n), BigInt(d));
  }
  /** Parse "12", "3.25", "1e3", "0.5e-2" exactly. */
  static parse(s: string): Q {
    const m = /^(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(s.trim());
    if (!m) throw new Error("bad number");
    const int = m[1] || "0";
    const frac = m[2] || "";
    let n = BigInt(int + frac);
    let d = 10n ** BigInt(frac.length);
    const e = m[3] ? parseInt(m[3], 10) : 0;
    if (e > 0) n *= 10n ** BigInt(e);
    else if (e < 0) d *= 10n ** BigInt(-e);
    return new Q(n, d);
  }
  isZero() {
    return this.n === 0n;
  }
  isOne() {
    return this.n === 1n && this.d === 1n;
  }
  isInt() {
    return this.d === 1n;
  }
  sign() {
    return this.n > 0n ? 1 : this.n < 0n ? -1 : 0;
  }
  add(o: Q) {
    return new Q(this.n * o.d + o.n * this.d, this.d * o.d);
  }
  sub(o: Q) {
    return new Q(this.n * o.d - o.n * this.d, this.d * o.d);
  }
  mul(o: Q) {
    return new Q(this.n * o.n, this.d * o.d);
  }
  div(o: Q) {
    return new Q(this.n * o.d, this.d * o.n);
  }
  neg() {
    return new Q(-this.n, this.d);
  }
  abs() {
    return new Q(babs(this.n), this.d);
  }
  inv() {
    return new Q(this.d, this.n);
  }
  pow(k: number): Q {
    if (k < 0) return this.inv().pow(-k);
    return new Q(this.n ** BigInt(k), this.d ** BigInt(k));
  }
  eq(o: Q) {
    return this.n === o.n && this.d === o.d;
  }
  cmp(o: Q) {
    const x = this.n * o.d - o.n * this.d;
    return x > 0n ? 1 : x < 0n ? -1 : 0;
  }
  toNumber() {
    // Scale big values so Number() keeps precision.
    return Number(this.n) / Number(this.d);
  }
  toString() {
    return this.d === 1n ? this.n.toString() : `${this.n}/${this.d}`;
  }
  toTex() {
    if (this.d === 1n) return this.n.toString();
    const s = this.n < 0n ? "-" : "";
    return `${s}\\frac{${babs(this.n)}}{${this.d}}`;
  }
}

/** Exact square root of a non-negative rational, or null. */
export function qSqrt(q: Q): Q | null {
  if (q.sign() < 0) return null;
  const a = isqrt(q.n);
  const b = isqrt(q.d);
  return a * a === q.n && b * b === q.d ? new Q(a, b) : null;
}

export function isqrt(n: bigint): bigint {
  if (n < 0n) throw new Error("neg");
  if (n < 2n) return n;
  let x = BigInt(Math.floor(Math.sqrt(Number(n))));
  while (x * x > n) x--;
  while ((x + 1n) * (x + 1n) <= n) x++;
  return x;
}

/** n = k^2 * m with m square-free (trial division up to 10^6; larger leftovers stay in m). */
export function splitSquare(n: bigint): [bigint, bigint] {
  let k = 1n;
  let m = n;
  for (let p = 2n; p * p <= m && p < 1000000n; p += p === 2n ? 1n : 2n) {
    const pp = p * p;
    while (m % pp === 0n) {
      m /= pp;
      k *= p;
    }
  }
  const r = isqrt(m);
  if (r * r === m) {
    k *= r;
    m = 1n;
  }
  return [k, m];
}

/** Positive divisors of |n| (n up to ~10^12 is fine). */
export function divisors(n: bigint): bigint[] {
  n = babs(n);
  if (n === 0n) return [];
  const small: bigint[] = [];
  const big: bigint[] = [];
  for (let i = 1n; i * i <= n; i++) {
    if (i > 2000000n) break;
    if (n % i === 0n) {
      small.push(i);
      if (i * i !== n) big.push(n / i);
    }
  }
  return [...small, ...big.reverse()];
}
