// Exact decimal handling for the scientific notation converter: numbers are kept as a digit string and a
// power of ten, so 0.1, 123456789012345678901 or 6.02214076e23 never pick up float noise.

/** value = d0.d1d2... x 10^exp, digits has no leading zeros. */
export type Dec = { neg: boolean; digits: string; exp: number };

/**
 * Parse "1234.5", "-0.00012", "6.022e23", "6.022E+23", "3.2 x 10^5", "3.2×10^-5", "3.2*10**5", "1,234.5".
 * Returns null when invalid. Zero gives digits "0".
 */
export function parseDec(raw: string): Dec | null {
  let s = raw.trim().replace(/[\s,_']/g, "").replace(/[−–]/g, "-");
  if (!s) return null;
  let extra = 0;
  const pow = /^(.+?)(?:x|×|\*|·)10(?:\^|\*\*)\(?([+-]?\d+)\)?$/i.exec(s);
  if (pow) {
    s = pow[1];
    extra = parseInt(pow[2], 10);
  } else if (/^[+-]?10(?:\^|\*\*)\(?[+-]?\d+\)?$/.test(s)) {
    const m = /([+-]?)10(?:\^|\*\*)\(?([+-]?\d+)\)?$/.exec(s)!;
    s = m[1] + "1";
    extra = parseInt(m[2], 10);
  }
  const m = /^([+-]?)(\d*)(?:\.(\d*))?(?:e([+-]?\d+))?$/i.exec(s);
  if (!m || (!m[2] && !m[3])) return null;
  const neg = m[1] === "-";
  const int = m[2] || "";
  const frac = m[3] || "";
  const e = (m[4] ? parseInt(m[4], 10) : 0) + extra;
  const all = int + frac;
  const lead = all.search(/[1-9]/);
  if (lead < 0) return { neg: false, digits: "0", exp: 0 };
  // Position of the decimal point in `all` is int.length; first significant digit at `lead`.
  const exp = int.length - lead - 1 + e;
  const digits = all.slice(lead);
  return { neg, digits, exp };
}

/** Significant figures of the typed number (trailing zeros in a whole number without a point are counted as ambiguous). */
export function sigFigs(raw: string): { n: number; ambiguous: boolean } {
  const s = raw.trim().replace(/[\s,_']/g, "");
  const mant = s.split(/e|x|×|\*|·/i)[0].replace(/^[+-]/, "");
  const hasPoint = mant.includes(".");
  const ds = mant.replace(".", "").replace(/^0+/, "");
  if (!ds) return { n: 1, ambiguous: false };
  if (hasPoint) return { n: ds.length, ambiguous: false };
  const trimmed = ds.replace(/0+$/, "");
  return { n: trimmed.length, ambiguous: trimmed.length !== ds.length };
}

/** Round to n significant digits (half away from zero). */
export function roundSig(d: Dec, n: number): Dec {
  if (d.digits === "0" || d.digits.length <= n) return d;
  const keep = d.digits.slice(0, n).split("").map(Number);
  if (Number(d.digits[n]) >= 5) {
    let i = n - 1;
    while (i >= 0) {
      if (keep[i] < 9) {
        keep[i]++;
        break;
      }
      keep[i] = 0;
      i--;
    }
    if (i < 0) return { neg: d.neg, digits: "1" + keep.join("").slice(0, n - 1), exp: d.exp + 1 };
  }
  return { neg: d.neg, digits: keep.join(""), exp: d.exp };
}

/** Drop trailing zeros of the significand (for "auto" precision). */
export const trimDec = (d: Dec): Dec => ({ ...d, digits: d.digits.replace(/(.)0+$/, "$1") });

/** Pad digits with zeros to n significant figures (so 2.50 keeps three). */
const pad = (digits: string, n: number) => (digits.length >= n ? digits : digits + "0".repeat(n - digits.length));

function mantissa(digits: string, intLen: number): string {
  const d = intLen > digits.length ? digits + "0".repeat(intLen - digits.length) : digits;
  const i = d.slice(0, intLen), f = d.slice(intLen);
  return f ? `${i}.${f}` : i;
}

export type Formats = { sci: string; e: string; eng: string; plain: string; mant: string; exp: number; engMant: string; engExp: number };

/** Format a (rounded) Dec. `n` = significant figures to show (pads with zeros). */
export function formats(d: Dec, n?: number): Formats {
  const sign = d.neg ? "-" : "";
  const digits = n ? pad(d.digits, n) : d.digits;
  const mant = sign + mantissa(digits, 1);
  const engExp = Math.floor(d.exp / 3) * 3;
  const engMant = sign + mantissa(digits, d.exp - engExp + 1);
  return {
    sci: `${mant} × 10^${d.exp}`,
    e: `${mant}e${d.exp >= 0 ? "+" : ""}${d.exp}`,
    eng: `${engMant} × 10^${engExp}`,
    plain: sign + plainOf(digits, d.exp),
    mant,
    exp: d.exp,
    engMant,
    engExp,
  };
}

/** Positional decimal string. */
export function plainOf(digits: string, exp: number): string {
  if (digits === "0") return "0";
  if (exp >= 0) {
    if (digits.length <= exp + 1) return digits + "0".repeat(exp + 1 - digits.length);
    return `${digits.slice(0, exp + 1)}.${digits.slice(exp + 1)}`;
  }
  return `0.${"0".repeat(-exp - 1)}${digits}`;
}

const SUP: Record<string, string> = { "-": "⁻", "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹" };
export const superscript = (n: number) => String(n).split("").map((c) => SUP[c] ?? c).join("");

/** SI prefix for an engineering exponent, if one exists. */
export const SI: Record<number, string> = { [-30]: "q", [-27]: "r", [-24]: "y", [-21]: "z", [-18]: "a", [-15]: "f", [-12]: "p", [-9]: "n", [-6]: "µ", [-3]: "m", 0: "", 3: "k", 6: "M", 9: "G", 12: "T", 15: "P", 18: "E", 21: "Z", 24: "Y", 27: "R", 30: "Q" };
