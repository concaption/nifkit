// Arbitrary-size integer arithmetic in any base (BigInt), shared by the hex and binary calculators.

export const DIGITS = "0123456789abcdefghijklmnopqrstuvwxyz";
export const PREFIX: Record<number, string> = { 2: "0b", 8: "0o", 16: "0x" };

/** Parse a signed integer written in `base`. Accepts 0x/0b/0o prefixes for that base, spaces and underscores. */
export function parseBase(raw: string, base: number): bigint | null {
  let s = raw.trim().replace(/[\s_]/g, "").toLowerCase().replace(/^−/, "-");
  if (!s) return null;
  let neg = false;
  if (s[0] === "-" || s[0] === "+") {
    neg = s[0] === "-";
    s = s.slice(1);
  }
  const p = PREFIX[base];
  if (p && s.startsWith(p)) s = s.slice(2);
  if (base === 16 && s.endsWith("h")) s = s.slice(0, -1);
  if (!s) return null;
  let v = 0n;
  const B = BigInt(base);
  for (const ch of s) {
    const d = DIGITS.indexOf(ch);
    if (d < 0 || d >= base) return null;
    v = v * B + BigInt(d);
  }
  return neg ? -v : v;
}

export function toBase(v: bigint, base: number, upper = true): string {
  const s = (v < 0n ? -v : v).toString(base);
  return (v < 0n ? "-" : "") + (upper ? s.toUpperCase() : s);
}

/** Group digits from the end: 4 for binary/hex, 3 for decimal/octal. */
export function group(s: string, size: number, sep = " "): string {
  const neg = s.startsWith("-");
  const d = neg ? s.slice(1) : s;
  const out: string[] = [];
  for (let i = d.length; i > 0; i -= size) out.unshift(d.slice(Math.max(0, i - size), i));
  return (neg ? "-" : "") + out.join(sep);
}

export type Op = "add" | "sub" | "mul" | "div" | "mod" | "pow" | "and" | "or" | "xor" | "shl" | "shr";

/** Returns the result, and for division the remainder. Division truncates toward zero (like most calculators). */
export function run(op: Op, a: bigint, b: bigint): { value: bigint; rem?: bigint; error?: "divZero" | "negExp" | "tooBig" } {
  switch (op) {
    case "add":
      return { value: a + b };
    case "sub":
      return { value: a - b };
    case "mul":
      return { value: a * b };
    case "div":
      if (b === 0n) return { value: 0n, error: "divZero" };
      return { value: a / b, rem: a % b };
    case "mod":
      if (b === 0n) return { value: 0n, error: "divZero" };
      return { value: ((a % b) + b) % b };
    case "pow":
      if (b < 0n) return { value: 0n, error: "negExp" };
      if (b > 100000n || (a !== 0n && a !== 1n && a !== -1n && BigInt(a.toString(2).length) * b > 1000000n)) return { value: 0n, error: "tooBig" };
      return { value: a ** b };
    case "and":
      return { value: a & b };
    case "or":
      return { value: a | b };
    case "xor":
      return { value: a ^ b };
    case "shl":
      if (b < 0n) return { value: a >> -b };
      if (b > 1000000n) return { value: 0n, error: "tooBig" };
      return { value: a << b };
    case "shr":
      return { value: b < 0n ? a << -b : a >> b };
  }
}

/**
 * Column-by-column working for addition of two non-negative numbers in `base`:
 * returns aligned rows (carry, a, b, sum) as digit strings of equal width.
 */
export function addWorking(a: bigint, b: bigint, base: number) {
  const A = toBase(a, base), Bs = toBase(b, base);
  const w = Math.max(A.length, Bs.length) + 1;
  const pa = A.padStart(w, " "), pb = Bs.padStart(w, " ");
  const carries: string[] = Array(w).fill(" ");
  let carry = 0;
  for (let i = w - 1; i >= 0; i--) {
    const da = pa[i] === " " ? 0 : DIGITS.indexOf(pa[i].toLowerCase());
    const db = pb[i] === " " ? 0 : DIGITS.indexOf(pb[i].toLowerCase());
    const s = da + db + carry;
    carry = s >= base ? 1 : 0;
    if (carry && i > 0) carries[i - 1] = "1";
  }
  const sum = toBase(a + b, base).padStart(w, " ");
  return { carry: carries.join(""), a: pa, b: pb, sum };
}
