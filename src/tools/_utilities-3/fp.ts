// IEEE 754 binary formats: exact encoding (round half to even) and exact decimal decoding.

export type Fmt = { id: "half" | "bfloat16" | "single" | "double"; bits: number; e: number; m: number };
export const FORMATS: Fmt[] = [
  { id: "half", bits: 16, e: 5, m: 10 },
  { id: "bfloat16", bits: 16, e: 8, m: 7 },
  { id: "single", bits: 32, e: 8, m: 23 },
  { id: "double", bits: 64, e: 11, m: 52 },
];

const bias = (f: Fmt) => (1 << (f.e - 1)) - 1;

/** Splits a JS number into sign, integer significand and power of two: x = (-1)^s * M * 2^k. */
function decomposeDouble(x: number): { s: number; M: bigint; k: number } {
  const dv = new DataView(new ArrayBuffer(8));
  dv.setFloat64(0, x);
  const b = dv.getBigUint64(0);
  const s = Number(b >> 63n);
  const E = Number((b >> 52n) & 0x7ffn);
  const F = b & ((1n << 52n) - 1n);
  if (E === 0) return { s, M: F, k: -1074 };
  return { s, M: F | (1n << 52n), k: E - 1075 };
}

const bitLen = (v: bigint) => (v === 0n ? 0 : v.toString(2).length);

/** Rounds M * 2^k to an integer at bit position `drop` (half to even). */
function roundShift(M: bigint, drop: number): bigint {
  if (drop <= 0) return M << BigInt(-drop);
  const d = BigInt(drop);
  const q = M >> d;
  const r = M & ((1n << d) - 1n);
  const half = 1n << (d - 1n);
  if (r > half || (r === half && (q & 1n) === 1n)) return q + 1n;
  return q;
}

export function encode(x: number, f: Fmt): bigint {
  const B = BigInt(f.bits);
  const signBit = 1n << (B - 1n);
  const expMax = (1n << BigInt(f.e)) - 1n;
  if (Number.isNaN(x)) return (expMax << BigInt(f.m)) | (1n << BigInt(f.m - 1));
  const neg = x < 0 || Object.is(x, -0);
  const sign = neg ? signBit : 0n;
  if (!Number.isFinite(x)) return sign | (expMax << BigInt(f.m));
  if (x === 0) return sign;
  const { M, k } = decomposeDouble(Math.abs(x));
  const b = bias(f);
  // Exponent of the leading bit.
  let e = bitLen(M) - 1 + k;
  const minE = 1 - b;
  let mant: bigint;
  let expField: number;
  if (e < minE) {
    // Subnormal: value = mant * 2^(minE - m)
    mant = roundShift(M, minE - f.m - k);
    if (mant >> BigInt(f.m)) return sign | (1n << BigInt(f.m)); // rounded up into the smallest normal
    return sign | mant;
  }
  mant = roundShift(M, e - f.m - k);
  if (mant >> BigInt(f.m + 1)) {
    mant >>= 1n;
    e++;
  }
  expField = e + b;
  if (expField >= Number(expMax)) return sign | (expMax << BigInt(f.m));
  return sign | (BigInt(expField) << BigInt(f.m)) | (mant & ((1n << BigInt(f.m)) - 1n));
}

export type Decoded = {
  sign: number;
  expField: number;
  mantField: bigint;
  kind: "zero" | "subnormal" | "normal" | "infinity" | "nan";
  unbiased: number | null;
  /** Exact value as a decimal string. */
  exact: string;
  /** Exact rational: num / 2^den2 (den2 >= 0). */
  num: bigint;
  den2: number;
  number: number;
};

export function decode(bits: bigint, f: Fmt): Decoded {
  const sign = Number((bits >> BigInt(f.bits - 1)) & 1n);
  const expField = Number((bits >> BigInt(f.m)) & ((1n << BigInt(f.e)) - 1n));
  const mantField = bits & ((1n << BigInt(f.m)) - 1n);
  const expMax = (1 << f.e) - 1;
  const b = bias(f);
  const sg = sign ? "-" : "";
  if (expField === expMax) {
    const nan = mantField !== 0n;
    return { sign, expField, mantField, kind: nan ? "nan" : "infinity", unbiased: null, exact: nan ? "NaN" : `${sg}Infinity`, num: 0n, den2: 0, number: nan ? NaN : sign ? -Infinity : Infinity };
  }
  let M: bigint;
  let k: number;
  let kind: Decoded["kind"];
  if (expField === 0) {
    M = mantField;
    k = 1 - b - f.m;
    kind = mantField === 0n ? "zero" : "subnormal";
  } else {
    M = mantField | (1n << BigInt(f.m));
    k = expField - b - f.m;
    kind = "normal";
  }
  let num = M;
  let den2 = 0;
  if (k >= 0) num = M << BigInt(k);
  else den2 = -k;
  // Reduce the fraction.
  while (den2 > 0 && num !== 0n && (num & 1n) === 0n) {
    num >>= 1n;
    den2--;
  }
  const exact = sg + ratToDecimal(num, den2);
  return { sign, expField, mantField, kind, unbiased: kind === "normal" ? expField - b : kind === "subnormal" ? 1 - b : null, exact, num: sign ? -num : num, den2, number: Number(sg + exact.replace(/^-/, "")) };
}

/** num / 2^den2 as an exact decimal string (always terminates). */
export function ratToDecimal(num: bigint, den2: number): string {
  if (den2 === 0) return num.toString();
  const scaled = num * 5n ** BigInt(den2);
  const s = scaled.toString().padStart(den2 + 1, "0");
  const int = s.slice(0, s.length - den2);
  const frac = s.slice(s.length - den2).replace(/0+$/, "");
  return frac ? `${int}.${frac}` : int;
}

/** Parses a decimal string into num / 10^den10 exactly. */
export function parseDecimal(s: string): { num: bigint; den10: number } | null {
  const m = /^([-+]?)(\d*)(?:\.(\d*))?(?:e([-+]?\d+))?$/i.exec(s.trim());
  if (!m || (!m[2] && !m[3])) return null;
  const digits = (m[2] || "") + (m[3] || "");
  let den10 = (m[3] || "").length - Number(m[4] || 0);
  let num = BigInt(digits || "0");
  if (den10 < 0) {
    num *= 10n ** BigInt(-den10);
    den10 = 0;
  }
  return { num: m[1] === "-" ? -num : num, den10 };
}

/** Difference stored - input, in scientific notation with `sig` significant digits. */
export function errorSci(stored: { num: bigint; den2: number }, input: { num: bigint; den10: number }, sig = 4): string {
  // stored = a / 2^p, input = b / 10^q  ->  diff = (a*10^q - b*2^p) / (2^p * 10^q)
  const p = BigInt(stored.den2);
  const q = BigInt(input.den10);
  const n = stored.num * 10n ** q - input.num * (1n << p);
  if (n === 0n) return "0";
  const d = (1n << p) * 10n ** q;
  const neg = n < 0n;
  const an = neg ? -n : n;
  // exponent estimate
  let exp = an.toString().length - d.toString().length;
  let mant = (an * 10n ** BigInt(Math.max(0, sig - 1 - exp))) / (d * 10n ** BigInt(Math.max(0, exp - sig + 1)));
  while (mant >= 10n ** BigInt(sig)) {
    exp++;
    mant = (an * 10n ** BigInt(Math.max(0, sig - 1 - exp))) / (d * 10n ** BigInt(Math.max(0, exp - sig + 1)));
  }
  while (mant < 10n ** BigInt(sig - 1)) {
    exp--;
    mant = (an * 10n ** BigInt(Math.max(0, sig - 1 - exp))) / (d * 10n ** BigInt(Math.max(0, exp - sig + 1)));
  }
  const ms = mant.toString();
  return `${neg ? "-" : ""}${ms[0]}.${ms.slice(1)}e${exp >= 0 ? "+" : ""}${exp}`;
}

/** Shortest decimal that encodes back to the same bits. */
export function shortest(bits: bigint, f: Fmt): string {
  const d = decode(bits, f);
  if (d.kind === "nan" || d.kind === "infinity") return d.exact;
  if (f.id === "double") return String(d.number);
  for (let p = 1; p <= 17; p++) {
    const s = d.number.toPrecision(p);
    if (encode(Number(s), f) === bits) return String(Number(s));
  }
  return String(d.number);
}

export function constants(f: Fmt) {
  const b = bias(f);
  const max = encode(Infinity, f) - 1n;
  return {
    bias: b,
    epsilon: decode(encode(1, f) + 1n, f).number - 1,
    max: decode(max, f).exact,
    minNormal: decode(1n << BigInt(f.m), f).exact,
    minSub: decode(1n, f).exact,
    digits: Math.floor((f.m + 1) * Math.log10(2)),
  };
}
