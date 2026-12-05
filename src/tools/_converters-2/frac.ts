// Exact fraction <-> decimal arithmetic with BigInt.
export const babs = (a: bigint) => (a < 0n ? -a : a);
export function bgcd(a: bigint, b: bigint): bigint {
  a = babs(a);
  b = babs(b);
  while (b) [a, b] = [b, a % b];
  return a;
}

export type Frac = { n: bigint; d: bigint }; // d > 0, reduced

export function reduce(n: bigint, d: bigint): Frac {
  if (d === 0n) throw new Error("zero");
  if (d < 0n) {
    n = -n;
    d = -d;
  }
  const g = bgcd(n, d) || 1n;
  return { n: n / g, d: d / g };
}

/** Parse "3/7", "-1 1/3", "5", "2.5/4" (decimals in parts allowed). null when invalid. */
export function parseFraction(raw: string): Frac | null {
  const s = raw.trim().replace(/−/g, "-").replace(/\s*\/\s*/g, "/").replace(/\s+/g, " ");
  if (!s) return null;
  const m = /^([+-])?(?:(\d+) )?(\d*\.?\d+)(?:\/(\d*\.?\d+))?$/.exec(s);
  if (!m) return null;
  const neg = m[1] === "-";
  const dec = (x: string): Frac => parseDecimal(x)!;
  let a = dec(m[3]);
  if (m[4]) {
    const b = dec(m[4]);
    if (b.n === 0n) throw new Error("zero");
    a = reduce(a.n * b.d, a.d * b.n);
  } else if (m[2]) return null; // "1 3" is not a mixed number
  if (m[2]) a = reduce(BigInt(m[2]) * a.d + a.n, a.d);
  return neg ? { n: -a.n, d: a.d } : a;
}

/** Parse a decimal with optional repeating part: "0.375", "-2.1(6)", "0.(142857)", "0.1666...". */
export function parseDecimal(raw: string): Frac | null {
  let s = raw.trim().replace(/−/g, "-").replace(/[\s,_]/g, "");
  if (!s) return null;
  const neg = s.startsWith("-");
  s = s.replace(/^[+-]/, "");
  let rep = "";
  let ip: string, fp: string;
  if (s.endsWith("...") || s.endsWith("…")) {
    // "0.1666..." repeats the last digit.
    const m = /^(\d*)\.(\d+)(?:\.\.\.|…)$/.exec(s);
    if (!m) return null;
    ip = m[1];
    const digits = m[2];
    const last = digits[digits.length - 1];
    let i = digits.length - 1;
    while (i > 0 && digits[i - 1] === last) i--;
    fp = digits.slice(0, i);
    rep = last;
  } else {
    const m = /^(\d*)(?:\.(\d*)(?:\((\d+)\))?)?$/.exec(s);
    if (!m || (!m[1] && !m[2] && !m[3])) return null;
    ip = m[1];
    fp = m[2] ?? "";
    rep = m[3] ?? "";
  }
  const I = BigInt(ip || "0");
  const k = fp.length;
  const pk = 10n ** BigInt(k);
  let f: Frac;
  if (!rep) f = reduce(I * pk + BigInt(fp || "0"), pk);
  else {
    const r = rep.length;
    const all = BigInt((ip || "0") + fp + rep);
    const head = BigInt((ip || "0") + fp);
    f = reduce(all - head, pk * (10n ** BigInt(r) - 1n));
  }
  return neg ? { n: -f.n, d: f.d } : f;
}

/** Long division: integer part, non-repeating digits, repeating digits (cycle capped at `max`). */
export function toDecimal(f: Frac, max = 5000) {
  const neg = f.n < 0n;
  const n = babs(f.n);
  const int = n / f.d;
  let rem = n % f.d;
  const seen = new Map<bigint, number>();
  const digits: string[] = [];
  const steps: { rem: bigint; digit: string }[] = [];
  while (rem !== 0n && !seen.has(rem) && digits.length < max) {
    seen.set(rem, digits.length);
    const x = rem * 10n;
    const dg = (x / f.d).toString();
    if (steps.length < 12) steps.push({ rem, digit: dg });
    digits.push(dg);
    rem = x % f.d;
  }
  const truncated = rem !== 0n && !seen.has(rem);
  const start = rem !== 0n && seen.has(rem) ? seen.get(rem)! : digits.length;
  return {
    neg,
    int: int.toString(),
    fixed: digits.slice(0, start).join(""),
    rep: truncated ? "" : digits.slice(start).join(""),
    truncatedDigits: truncated ? digits.slice(start).join("") : "",
    truncated,
    steps,
  };
}

/** Continued-fraction convergents of f (all of them, capped at 40). */
export function convergents(f: Frac): Frac[] {
  const out: Frac[] = [];
  let [a, b] = [f.n, f.d];
  let [h0, h1, k0, k1] = [0n, 1n, 1n, 0n];
  while (b !== 0n && out.length < 40) {
    let q = a / b;
    if (a % b !== 0n && a < 0n) q -= 1n; // floor for negatives
    [a, b] = [b, a - q * b];
    [h0, h1] = [h1, q * h1 + h0];
    [k0, k1] = [k1, q * k1 + k0];
    out.push({ n: h1, d: k1 });
  }
  return out;
}

/** Best rational approximation with denominator <= maxD (semiconvergents considered). */
export function bestApprox(f: Frac, maxD: bigint): Frac {
  if (f.d <= maxD) return f;
  let [a, b] = [f.n, f.d];
  let [h0, h1, k0, k1] = [0n, 1n, 1n, 0n];
  while (b !== 0n) {
    let q = a / b;
    if (a % b !== 0n && a < 0n) q -= 1n;
    const k2 = q * k1 + k0;
    if (k2 > maxD) {
      const t = (maxD - k0) / k1;
      const semi = { n: t * h1 + h0, d: t * k1 + k0 };
      const conv = { n: h1, d: k1 };
      const err = (x: Frac) => babs(x.n * f.d - f.n * x.d) * 1n; // compare |x - f| scaled by f.d; divide by x.d
      return err(semi) * conv.d < err(conv) * semi.d ? reduce(semi.n, semi.d) : reduce(conv.n, conv.d);
    }
    [a, b] = [b, a - q * b];
    [h0, h1] = [h1, q * h1 + h0];
    [k0, k1] = [k1, k2];
  }
  return reduce(h1, k1);
}

export const fracStr = (f: Frac) => (f.d === 1n ? f.n.toString() : `${f.n}/${f.d}`);
export function mixedStr(f: Frac) {
  const neg = f.n < 0n;
  const n = babs(f.n);
  const w = n / f.d,
    r = n % f.d;
  if (r === 0n || w === 0n) return fracStr(f);
  return `${neg ? "-" : ""}${w} ${r}/${f.d}`;
}
export const fracToNumber = (f: Frac) => Number(f.n) / Number(f.d);
