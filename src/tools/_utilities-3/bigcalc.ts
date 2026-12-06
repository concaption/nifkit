// Arbitrary precision decimal arithmetic on BigInt: value = n / 10^s.

export type D = { n: bigint; s: number };

const TEN = 10n;
const p10 = (k: number) => TEN ** BigInt(k);
const MAX_DIGITS = 200_000;

export class CalcError extends Error {
  constructor(public key: string, public vars: Record<string, string | number> = {}) {
    super(key);
  }
}

function norm(x: D): D {
  let { n, s } = x;
  while (s > 0 && n % TEN === 0n) {
    n /= TEN;
    s--;
  }
  return { n, s };
}

function align(a: D, b: D): [bigint, bigint, number] {
  const s = Math.max(a.s, b.s);
  return [a.n * p10(s - a.s), b.n * p10(s - b.s), s];
}

const guard = (x: D) => {
  const len = (x.n < 0n ? -x.n : x.n).toString().length;
  if (len > MAX_DIGITS || x.s > MAX_DIGITS) throw new CalcError("errTooLarge");
  return x;
};

export const fromInt = (v: bigint | number): D => ({ n: BigInt(v), s: 0 });
export const isInt = (x: D) => norm(x).s === 0;
const toInt = (x: D) => {
  const y = norm(x);
  if (y.s !== 0) throw new CalcError("errNeedInt");
  return y.n;
};

export function parseNum(src: string): D {
  const m = /^(\d*)(?:\.(\d*))?(?:e([-+]?\d+))?$/i.exec(src.replace(/_/g, ""));
  if (!m) throw new CalcError("errSyntax", { at: src });
  const frac = m[2] ?? "";
  let n = BigInt((m[1] || "0") + frac);
  let s = frac.length - Number(m[3] ?? 0);
  if (Math.abs(s) > MAX_DIGITS) throw new CalcError("errTooLarge");
  if (s < 0) {
    n *= p10(-s);
    s = 0;
  }
  return norm({ n, s });
}

export const add = (a: D, b: D): D => {
  const [x, y, s] = align(a, b);
  return norm({ n: x + y, s });
};
export const sub = (a: D, b: D): D => {
  const [x, y, s] = align(a, b);
  return norm({ n: x - y, s });
};
export const mul = (a: D, b: D): D => guard(norm({ n: a.n * b.n, s: a.s + b.s }));
export const neg = (a: D): D => ({ n: -a.n, s: a.s });
export const cmp = (a: D, b: D) => {
  const [x, y] = align(a, b);
  return x < y ? -1 : x > y ? 1 : 0;
};

/** Rounds to `p` digits after the point, half to even. */
export function round(a: D, p: number): D {
  if (a.s <= p) return a;
  const d = p10(a.s - p);
  let q = a.n / d;
  const r = a.n % d;
  const r2 = (r < 0n ? -r : r) * 2n;
  if (r2 > d || (r2 === d && (q % 2n !== 0n))) q += a.n < 0n ? -1n : 1n;
  return norm({ n: q, s: p });
}

export function div(a: D, b: D, prec: number): D {
  if (b.n === 0n) throw new CalcError("errDivZero");
  // a/b = (a.n / 10^a.s) / (b.n / 10^b.s); compute with prec + 2 guard digits.
  const extra = prec + 2;
  const num = a.n * p10(b.s + extra);
  const q = num / b.n;
  return round(norm({ n: q, s: a.s + extra }), prec);
}

export function trunc(a: D): bigint {
  return a.n / p10(a.s);
}

export function floor(a: D): D {
  const t = trunc(a);
  return fromInt(a.n < 0n && fromInt(t).n * p10(a.s) !== a.n ? t - 1n : t);
}

export function mod(a: D, b: D): D {
  if (b.n === 0n) throw new CalcError("errDivZero");
  const [x, y, s] = align(a, b);
  return norm({ n: x % y, s });
}

export function pow(a: D, b: D, prec: number): D {
  if (!isInt(b)) {
    if (cmp(b, { n: 5n, s: 1 }) === 0) return sqrt(a, prec);
    throw new CalcError("errIntExponent");
  }
  let e = toInt(b);
  const negExp = e < 0n;
  if (negExp) e = -e;
  const digits = (a.n < 0n ? -a.n : a.n).toString().length;
  if (Number(e) * Math.max(1, digits - a.s) > MAX_DIGITS) throw new CalcError("errTooLarge");
  let result: D = fromInt(1);
  let base = a;
  while (e > 0n) {
    if (e & 1n) result = mul(result, base);
    e >>= 1n;
    if (e > 0n) base = mul(base, base);
    if (result.s > prec * 4 + 50) result = round(result, prec * 2 + 20);
    if (base.s > prec * 4 + 50) base = round(base, prec * 2 + 20);
  }
  return negExp ? div(fromInt(1), result, prec) : result.s > prec + 20 ? round(result, prec) : result;
}

function isqrt(n: bigint): bigint {
  if (n < 0n) throw new CalcError("errNegSqrt");
  if (n < 2n) return n;
  // Newton's method only converges downwards, so start at a power of two that is never below the root.
  // (A float estimate can land below it for big n, and the old fix-up then crawled up one integer at a time.)
  let x = 1n << BigInt(Math.ceil(n.toString(2).length / 2));
  for (;;) {
    const y = (x + n / x) >> 1n;
    if (y >= x) return x;
    x = y;
  }
}

export function sqrt(a: D, prec: number): D {
  if (a.n < 0n) throw new CalcError("errNegSqrt");
  const p = prec + 2;
  // sqrt(n / 10^s) = sqrt(n * 10^(2p - s + (s odd))) / 10^p
  let n = a.n;
  let s = a.s;
  if (s % 2 === 1) {
    n *= TEN;
    s++;
  }
  const r = isqrt(n * p10(2 * p));
  return round(norm({ n: r, s: s / 2 + p }), prec);
}

export function factorial(a: D): D {
  const n = toInt(a);
  if (n < 0n) throw new CalcError("errNegFactorial");
  if (n > 20000n) throw new CalcError("errTooLarge");
  let r = 1n;
  for (let i = 2n; i <= n; i++) r *= i;
  return fromInt(r);
}

const gcdI = (a: bigint, b: bigint): bigint => {
  a = a < 0n ? -a : a;
  b = b < 0n ? -b : b;
  while (b) [a, b] = [b, a % b];
  return a;
};

function modPow(b: bigint, e: bigint, m: bigint) {
  if (m === 0n) throw new CalcError("errDivZero");
  if (e < 0n) throw new CalcError("errIntExponent");
  let r = 1n;
  b %= m;
  if (b < 0n) b += m;
  while (e > 0n) {
    if (e & 1n) r = (r * b) % m;
    e >>= 1n;
    b = (b * b) % m;
  }
  return r;
}

/** pi with Machin's formula, to `p` digits. */
function piTo(p: number): D {
  const g = p + 10;
  const unit = p10(g);
  const arctanInv = (x: bigint) => {
    let sum = 0n;
    let term = unit / x;
    const x2 = x * x;
    let k = 1n;
    let sign = 1n;
    while (term !== 0n) {
      sum += (sign * term) / k;
      term /= x2;
      k += 2n;
      sign = -sign;
    }
    return sum;
  };
  const pi = 4n * (4n * arctanInv(5n) - arctanInv(239n));
  return round(norm({ n: pi, s: g }), p);
}

function eTo(p: number): D {
  const g = p + 10;
  let term = p10(g);
  let sum = 0n;
  let k = 1n;
  while (term !== 0n) {
    sum += term;
    term /= k;
    k++;
  }
  return round(norm({ n: sum, s: g }), p);
}

export function toPlain(a: D): string {
  const negv = a.n < 0n;
  const digits = (negv ? -a.n : a.n).toString().padStart(a.s + 1, "0");
  const int = digits.slice(0, digits.length - a.s);
  const frac = digits.slice(digits.length - a.s);
  return (negv ? "-" : "") + int + (frac ? "." + frac : "");
}

export function toSci(a: D, sig = 20): string {
  if (a.n === 0n) return "0";
  const negv = a.n < 0n;
  const ds = (negv ? -a.n : a.n).toString();
  const exp = ds.length - 1 - a.s;
  const r = round({ n: negv ? -a.n : a.n, s: ds.length - 1 }, sig - 1);
  const rs = toPlain(r);
  // r is in [1, 10]; rounding may give 10.
  let [i, f = ""] = rs.split(".");
  let e = exp;
  if (i === "10") {
    i = "1";
    f = f.slice(0, -1);
    e++;
  }
  f = f.replace(/0+$/, "");
  return `${negv ? "-" : ""}${i}${f ? "." + f : ""}e${e >= 0 ? "+" : ""}${e}`;
}

// ---- Parser ---------------------------------------------------------------------------------

type Tok = { k: "num"; v: string } | { k: "id"; v: string } | { k: "op"; v: string };

function lex(src: string): Tok[] {
  const out: Tok[] = [];
  const re = /\s*(?:(\d[\d_]*(?:\.\d*)?(?:e[-+]?\d+)?|\.\d+(?:e[-+]?\d+)?)|([A-Za-z_]\w*)|(\*\*|[-+*/%^!(),=]))/iy;
  let i = 0;
  while (i < src.length) {
    re.lastIndex = i;
    const m = re.exec(src);
    if (!m) {
      if (/^\s*$/.test(src.slice(i))) break;
      throw new CalcError("errSyntax", { at: src.slice(i).trim().slice(0, 12) });
    }
    if (m[1] !== undefined) out.push({ k: "num", v: m[1] });
    else if (m[2] !== undefined) out.push({ k: "id", v: m[2].toLowerCase() });
    else out.push({ k: "op", v: m[3] === "**" ? "^" : m[3] });
    i = re.lastIndex;
  }
  return out;
}

export function evaluate(src: string, prec: number, vars: Map<string, D>): { value: D; assigned?: string } {
  let toks = lex(src);
  let assigned: string | undefined;
  if (toks.length > 2 && toks[0].k === "id" && toks[1].k === "op" && toks[1].v === "=") {
    assigned = toks[0].v;
    toks = toks.slice(2);
  }
  let i = 0;
  const peek = () => toks[i];
  const isOp = (v: string) => peek()?.k === "op" && peek()!.v === v;
  const expect = (v: string) => {
    if (!isOp(v)) throw new CalcError("errExpected", { what: v });
    i++;
  };

  const callFn = (name: string, args: D[]): D => {
    const need = (n: number) => {
      if (args.length !== n) throw new CalcError("errArgs", { fn: name, n });
    };
    switch (name) {
      case "sqrt": need(1); return sqrt(args[0], prec);
      case "abs": need(1); return args[0].n < 0n ? neg(args[0]) : args[0];
      case "floor": need(1); return floor(args[0]);
      case "ceil": need(1); return neg(floor(neg(args[0])));
      case "trunc": need(1); return fromInt(trunc(args[0]));
      case "round": return round(args[0], args[1] ? Number(toInt(args[1])) : 0);
      case "gcd": if (args.length < 2) throw new CalcError("errArgs", { fn: name, n: 2 }); return fromInt(args.map(toInt).reduce(gcdI));
      case "lcm": if (args.length < 2) throw new CalcError("errArgs", { fn: name, n: 2 }); return fromInt(args.map(toInt).reduce((a, b) => (a === 0n || b === 0n ? 0n : (a / gcdI(a, b)) * b * (a * b < 0n ? -1n : 1n))));
      case "modpow": need(3); return fromInt(modPow(toInt(args[0]), toInt(args[1]), toInt(args[2])));
      case "fact": case "factorial": need(1); return factorial(args[0]);
      case "min": return args.reduce((a, b) => (cmp(a, b) <= 0 ? a : b));
      case "max": return args.reduce((a, b) => (cmp(a, b) >= 0 ? a : b));
      case "root": {
        need(2);
        const k = toInt(args[1]);
        if (k <= 0n) throw new CalcError("errIntExponent");
        if (k === 2n) return sqrt(args[0], prec);
        const negv = args[0].n < 0n;
        if (negv && k % 2n === 0n) throw new CalcError("errNegSqrt");
        const K = Number(k);
        if (K > 1000) throw new CalcError("errTooLarge");
        const p = prec + 2;
        const s2 = Math.ceil(args[0].s / K) * K;
        const target = (negv ? -args[0].n : args[0].n) * p10(s2 - args[0].s + K * p);
        if (target === 0n) return fromInt(0);
        let x = 1n << BigInt(Math.ceil(target.toString(2).length / K) + 1);
        for (;;) {
          const y = ((k - 1n) * x + target / x ** (k - 1n)) / k;
          if (y >= x) break;
          x = y;
        }
        while (x ** k > target) x--;
        return round(norm({ n: negv ? -x : x, s: s2 / K + p }), prec);
      }
      default:
        throw new CalcError("errUnknownFn", { fn: name });
    }
  };

  const primary = (): D => {
    const tk = toks[i++];
    if (!tk) throw new CalcError("errEnd");
    if (tk.k === "num") return parseNum(tk.v);
    if (tk.k === "id") {
      if (isOp("(")) {
        i++;
        const args: D[] = [];
        if (!isOp(")")) {
          args.push(expr(0));
          while (isOp(",")) {
            i++;
            args.push(expr(0));
          }
        }
        expect(")");
        return callFn(tk.v, args);
      }
      if (tk.v === "pi") return piTo(Math.min(prec, 10000));
      if (tk.v === "e") return eTo(Math.min(prec, 10000));
      const v = vars.get(tk.v);
      if (!v) throw new CalcError("errUnknownName", { name: tk.v });
      return v;
    }
    if (tk.v === "(") {
      const v = expr(0);
      expect(")");
      return v;
    }
    if (tk.v === "-") return neg(unary());
    if (tk.v === "+") return unary();
    throw new CalcError("errSyntax", { at: tk.v });
  };
  const postfix = (): D => {
    let v = primary();
    while (isOp("!")) {
      i++;
      v = factorial(v);
    }
    return v;
  };
  const unary = (): D => {
    // ^ binds tighter than unary minus: -2^2 = -4
    const base = postfix();
    if (isOp("^")) {
      i++;
      return pow(base, unary(), prec);
    }
    return base;
  };
  const PREC: Record<string, number> = { "+": 1, "-": 1, "*": 2, "/": 2, "%": 2 };
  const expr = (min: number): D => {
    let left = isOp("-") ? (i++, neg(unary())) : unary();
    for (;;) {
      const tk = peek();
      if (!tk || tk.k !== "op" || !(tk.v in PREC) || PREC[tk.v] < min) break;
      i++;
      const right = expr(PREC[tk.v] + 1);
      if (tk.v === "+") left = add(left, right);
      else if (tk.v === "-") left = sub(left, right);
      else if (tk.v === "*") left = mul(left, right);
      else if (tk.v === "/") left = div(left, right, prec);
      else left = mod(left, right);
    }
    return left;
  };
  if (!toks.length) throw new CalcError("errEnd");
  const value = expr(0);
  if (i < toks.length) throw new CalcError("errSyntax", { at: (toks[i] as { v: string }).v });
  if (assigned) vars.set(assigned, value);
  return { value, assigned };
}
