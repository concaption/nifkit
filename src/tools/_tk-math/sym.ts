// A compact symbolic engine for the derivative and integral calculators: parser, exact rational constants,
// simplifying constructors, text and TeX printers, a numeric evaluator, differentiation with rule-by-rule steps and
// antiderivatives of common forms (table, linear substitution, u-substitution, integration by parts, expansion).
// Every antiderivative is checked by differentiating it back and comparing numerically, so a wrong answer is never
// shown. Self-contained on purpose (no imports) so the tools can load it on demand.

export type Fn = "sin" | "cos" | "tan" | "sec" | "csc" | "cot" | "asin" | "acos" | "atan" | "sinh" | "cosh" | "tanh" | "ln" | "abs";
export type Node =
  | { k: "n"; n: number; d: number }
  | { k: "s"; s: string }
  | { k: "+"; a: Node[] }
  | { k: "*"; a: Node[] }
  | { k: "^"; b: Node; e: Node }
  | { k: "f"; f: Fn; x: Node };

const FNS: Fn[] = ["sin", "cos", "tan", "sec", "csc", "cot", "asin", "acos", "atan", "sinh", "cosh", "tanh", "ln", "abs"];

/* ------------------------------------------------------------------ rationals */

const igcd = (a: number, b: number): number => {
  a = Math.abs(a);
  b = Math.abs(b);
  while (b) [a, b] = [b, a % b];
  return a;
};
const SAFE = 2 ** 52;

export function num(n: number, d = 1): Node {
  if (!Number.isFinite(n) || !Number.isFinite(d) || d === 0) return { k: "n", n: NaN, d: 1 };
  if (!Number.isInteger(n) || !Number.isInteger(d)) return { k: "n", n: n / d, d: 1 };
  if (d < 0) [n, d] = [-n, -d];
  const g = igcd(n, d) || 1;
  return { k: "n", n: n / g, d: d / g };
}
const ZERO = num(0);
const ONE = num(1);
const isNum = (a: Node): a is { k: "n"; n: number; d: number } => a.k === "n";
const isZero = (a: Node) => isNum(a) && a.n === 0;
const isOne = (a: Node) => isNum(a) && a.n === 1 && a.d === 1;
const isInt = (a: Node) => isNum(a) && a.d === 1 && Number.isInteger(a.n);
const nval = (a: { n: number; d: number }) => a.n / a.d;
function qadd(a: { n: number; d: number }, b: { n: number; d: number }) {
  const n = a.n * b.d + b.n * a.d,
    d = a.d * b.d;
  return Math.abs(n) > SAFE || d > SAFE ? num(nval(a) + nval(b)) : num(n, d);
}
function qmul(a: { n: number; d: number }, b: { n: number; d: number }) {
  const n = a.n * b.n,
    d = a.d * b.d;
  return Math.abs(n) > SAFE || d > SAFE ? num(nval(a) * nval(b)) : num(n, d);
}
function iroot(x: number, q: number): number | null {
  if (x < 0 && q % 2 === 0) return null;
  const r = Math.round(Math.sign(x) * Math.abs(x) ** (1 / q));
  return r ** q === x ? r : null;
}

export const sym = (s: string): Node => ({ k: "s", s });

/* ------------------------------------------------------------------ keys and ordering */

export function key(a: Node): string {
  switch (a.k) {
    case "n":
      return a.d === 1 ? String(a.n) : `${a.n}/${a.d}`;
    case "s":
      return a.s;
    case "+":
      return `(+ ${a.a.map(key).join(" ")})`;
    case "*":
      return `(* ${a.a.map(key).join(" ")})`;
    case "^":
      return `(^ ${key(a.b)} ${key(a.e)})`;
    case "f":
      return `(${a.f} ${key(a.x)})`;
  }
}
export const same = (a: Node, b: Node) => key(a) === key(b);

export function has(a: Node, v: string): boolean {
  switch (a.k) {
    case "n":
      return false;
    case "s":
      return a.s === v;
    case "+":
    case "*":
      return a.a.some((x) => has(x, v));
    case "^":
      return has(a.b, v) || has(a.e, v);
    case "f":
      return has(a.x, v);
  }
}

/** Polynomial degree in the main variable for display order (higher first); -1 = no variable. */
function degree(a: Node, v: string): number {
  switch (a.k) {
    case "n":
      return -1;
    case "s":
      return a.s === v ? 1 : 0;
    case "*":
      return a.a.reduce((s, x) => s + Math.max(0, degree(x, v)), 0) || (has(a, v) ? 0.5 : -1);
    case "^":
      return isNum(a.e) && same(a.b, sym(v)) ? nval(a.e) : has(a, v) ? 0.5 : -1;
    default:
      return has(a, v) ? 0.5 : -1;
  }
}
let MAINV = "x";
const rank = (a: Node) => (a.k === "n" ? 0 : a.k === "s" ? (a.s === "pi" || a.s === "e" ? 1 : 2) : a.k === "^" ? 3 : a.k === "f" ? 4 : 5);

/* ------------------------------------------------------------------ simplifying constructors */

/** Coefficient and the rest of a product term. */
function split(a: Node): [{ n: number; d: number }, Node] {
  if (isNum(a)) return [a, ONE];
  if (a.k === "*" && isNum(a.a[0])) {
    const rest = a.a.slice(1);
    return [a.a[0], rest.length === 1 ? rest[0] : { k: "*", a: rest }];
  }
  return [{ n: 1, d: 1 }, a];
}

export function add(...xs: Node[]): Node {
  const flat: Node[] = [];
  for (const x of xs) {
    if (x.k === "+") flat.push(...x.a);
    else flat.push(x);
  }
  let c: { n: number; d: number } = { n: 0, d: 1 };
  const groups = new Map<string, { co: { n: number; d: number }; rest: Node }>();
  for (const x of flat) {
    if (isNum(x)) {
      c = qadd(c, x) as { n: number; d: number };
      continue;
    }
    const [co, rest] = split(x);
    const k = key(rest);
    const g = groups.get(k);
    if (g) g.co = qadd(g.co, co) as { n: number; d: number };
    else groups.set(k, { co, rest });
  }
  const out: Node[] = [];
  for (const { co, rest } of groups.values()) if (co.n !== 0) out.push(mul(num(co.n, co.d), rest));
  out.sort((p, q) => degree(q, MAINV) - degree(p, MAINV) || key(p).localeCompare(key(q)));
  if (c.n !== 0 || Number.isNaN(c.n)) out.push(num(c.n, c.d));
  if (!out.length) return ZERO;
  return out.length === 1 ? out[0] : { k: "+", a: out };
}

export function mul(...xs: Node[]): Node {
  const flat: Node[] = [];
  for (const x of xs) {
    if (x.k === "*") flat.push(...x.a);
    else flat.push(x);
  }
  let c: { n: number; d: number } = { n: 1, d: 1 };
  const groups = new Map<string, { base: Node; exp: Node }>();
  for (const x of flat) {
    if (isNum(x)) {
      c = qmul(c, x) as { n: number; d: number };
      continue;
    }
    const base = x.k === "^" ? x.b : x;
    const exp = x.k === "^" ? x.e : ONE;
    const k = key(base);
    const g = groups.get(k);
    if (g) g.exp = add(g.exp, exp);
    else groups.set(k, { base, exp });
  }
  if (c.n === 0) return ZERO;
  const out: Node[] = [];
  for (const { base, exp } of groups.values()) {
    const p = pow(base, exp);
    if (isNum(p)) c = qmul(c, p) as { n: number; d: number };
    else if (p.k === "*") {
      for (const q of p.a) {
        if (isNum(q)) c = qmul(c, q) as { n: number; d: number };
        else out.push(q);
      }
    } else out.push(p);
  }
  if (c.n === 0) return ZERO;
  out.sort((p, q) => rank(p) - rank(q) || key(p).localeCompare(key(q)));
  if (!(c.n === 1 && c.d === 1)) out.unshift(num(c.n, c.d));
  if (!out.length) return ONE;
  return out.length === 1 ? out[0] : { k: "*", a: out };
}

export function pow(b: Node, e: Node): Node {
  if (isZero(e)) return ONE;
  if (isOne(e)) return b;
  if (isOne(b)) return ONE;
  if (isZero(b)) return isNum(e) && nval(e) > 0 ? ZERO : { k: "^", b, e };
  if (isNum(b) && isNum(e)) {
    if (e.d === 1 && Math.abs(e.n) <= 64) {
      const k = Math.abs(e.n);
      const n = b.n ** k,
        d = b.d ** k;
      if (Math.abs(n) <= SAFE && d <= SAFE) return e.n > 0 ? num(n, d) : num(d, n);
    } else if (e.d <= 12 && Math.abs(e.n) <= 12) {
      const rn = iroot(b.n, e.d),
        rd = iroot(b.d, e.d);
      if (rn !== null && rd !== null) return pow(num(rn, rd), num(e.n));
      // Pull a whole number out of the radical: 8^(1/2) = 2 * 2^(1/2).
      if (b.d === 1 && b.n > 0 && e.n > 0 && e.n < e.d && b.n < 1e7) {
        let out = 1,
          rest = b.n;
        for (let p = 2; p ** e.d <= rest; p++) {
          const pp = p ** e.d;
          while (rest % pp === 0) {
            out *= p;
            rest /= pp;
          }
        }
        if (out > 1) return mul(num(out ** e.n), { k: "^", b: num(rest), e });
      }
      // 1/a under a root: (1/2)^(1/2) = 2^(-1/2).
      if (b.n === 1 && b.d > 1) return pow(num(b.d), num(-e.n, e.d));
    }
    return { k: "^", b, e };
  }
  if (b.k === "^" && (isInt(e) || (isNum(b.e) && isNum(e) && b.e.d === 1 && b.e.n % 2 === 1))) return pow(b.b, mul(b.e, e));
  if (b.k === "*" && isInt(e)) return mul(...b.a.map((x) => pow(x, e)));
  if (b.k === "s" && b.s === "e" && e.k === "f" && e.f === "ln") return e.x;
  if (b.k === "s" && b.s === "e" && e.k === "*") {
    // e^(k ln u) = u^k
    const lnf = e.a.find((x) => x.k === "f" && x.f === "ln");
    if (lnf && lnf.k === "f") {
      const others = e.a.filter((x) => x !== lnf);
      if (others.every(isNum)) return pow(lnf.x, mul(...others));
    }
  }
  return { k: "^", b, e };
}

export const neg = (a: Node) => mul(num(-1), a);
export const sub = (a: Node, b: Node) => add(a, neg(b));
export const div = (a: Node, b: Node) => mul(a, pow(b, num(-1)));
const PI = sym("pi");
const E = sym("e");

export function fn(f: Fn, x: Node): Node {
  if (isNum(x)) {
    if (x.n === 0) {
      if (f === "sin" || f === "tan" || f === "asin" || f === "atan" || f === "sinh" || f === "tanh" || f === "abs") return ZERO;
      if (f === "cos" || f === "cosh" || f === "sec") return ONE;
    }
    if (f === "ln" && isOne(x)) return ZERO;
    if (f === "abs") return num(Math.abs(x.n), x.d);
    if (f === "asin" && isOne(x)) return div(PI, num(2));
    if (f === "atan" && isOne(x)) return div(PI, num(4));
    if (f === "acos" && isOne(x)) return ZERO;
  }
  if (same(x, PI)) {
    if (f === "sin" || f === "tan") return ZERO;
    if (f === "cos" || f === "sec") return num(-1);
  }
  if (f === "ln") {
    if (same(x, E)) return ONE;
    if (x.k === "^" && same(x.b, E)) return x.e;
  }
  if (f === "abs" && x.k === "^" && same(x.b, E)) return x;
  return { k: "f", f, x };
}

/** Replace every occurrence of `from` (structural) with `to`, rebuilding with simplification. */
export function subst(a: Node, from: Node, to: Node): Node {
  if (same(a, from)) return to;
  switch (a.k) {
    case "n":
    case "s":
      return a;
    case "+":
      return add(...a.a.map((x) => subst(x, from, to)));
    case "*":
      return mul(...a.a.map((x) => subst(x, from, to)));
    case "^":
      return pow(subst(a.b, from, to), subst(a.e, from, to));
    case "f":
      return fn(a.f, subst(a.x, from, to));
  }
}

/* ------------------------------------------------------------------ parser */

export class ParseError extends Error {
  constructor(
    public code: string,
    public pos: number,
  ) {
    super(code);
  }
}

type Tok = { t: "num" | "id" | "op"; v: string; p: number };

function lex(src: string): Tok[] {
  const s = src.replace(/\*\*/g, "^").replace(/[×·⋅]/g, "*").replace(/÷/g, "/").replace(/[−–]/g, "-").replace(/π/g, "pi").replace(/√/g, "sqrt");
  const out: Tok[] = [];
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      const m = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(s.slice(i));
      if (!m) throw new ParseError("badNumber", i);
      out.push({ t: "num", v: m[0], p: i });
      i += m[0].length;
      continue;
    }
    if (/[a-zA-Z]/.test(ch)) {
      const m = /^[a-zA-Z]+[0-9]*/.exec(s.slice(i))!;
      out.push({ t: "id", v: m[0], p: i });
      i += m[0].length;
      continue;
    }
    if ("+-*/^()[]{},|".includes(ch)) {
      out.push({ t: "op", v: ch === "[" || ch === "{" ? "(" : ch === "]" || ch === "}" ? ")" : ch, p: i });
      i++;
      continue;
    }
    throw new ParseError("badChar", i);
  }
  return out;
}

const FN_ALIASES: Record<string, string> = {
  arcsin: "asin",
  arccos: "acos",
  arctan: "atan",
  log: "log",
  lg: "log",
  sqrt: "sqrt",
  cbrt: "cbrt",
  exp: "exp",
  abs: "abs",
  cosec: "csc",
};

/** Split an identifier like "xsin" or "pix" into known names (implicit multiplication of letters). */
function splitId(id: string, vars: Set<string>): string[] {
  const names = [...FNS, ...Object.keys(FN_ALIASES), "pi", "e", ...vars].sort((a, b) => b.length - a.length);
  const out: string[] = [];
  let rest = id;
  while (rest) {
    const n = names.find((x) => rest.startsWith(x));
    if (n) {
      out.push(n);
      rest = rest.slice(n.length);
    } else {
      out.push(rest[0]);
      rest = rest.slice(1);
    }
  }
  return out;
}

const isFnName = (s: string) => (FNS as string[]).includes(s) || s in FN_ALIASES;

function decimal(v: string): Node {
  const m = /^(\d*)\.?(\d*)(?:e([+-]?\d+))?$/i.exec(v);
  if (!m) return num(Number(v));
  const int = m[1] || "0",
    frac = m[2] || "";
  let n = Number(int + frac),
    d = 10 ** frac.length;
  const ex = Number(m[3] || 0);
  if (ex > 0) n *= 10 ** ex;
  else if (ex < 0) d *= 10 ** -ex;
  return num(n, d);
}

/** Parse an expression. `vars` lists the letters that are variables (others are treated as constants). */
export function parse(src: string, vars: string[] = ["x"]): Node {
  const V = new Set(vars);
  const raw = lex(src);
  const toks: Tok[] = [];
  for (const t of raw) {
    if (t.t === "id" && !isFnName(t.v) && t.v !== "pi" && !V.has(t.v)) {
      for (const part of splitId(t.v, V)) toks.push({ t: "id", v: part, p: t.p });
    } else toks.push(t);
  }
  if (!toks.length) throw new ParseError("empty", 0);
  let i = 0;
  const peek = () => toks[i];
  const eat = (v: string) => {
    if (peek()?.t === "op" && peek().v === v) {
      i++;
      return true;
    }
    return false;
  };
  const startsAtom = (t?: Tok) => !!t && (t.t === "num" || t.t === "id" || (t.t === "op" && (t.v === "(" || t.v === "|")));
  let absDepth = 0;

  function expr(): Node {
    let a = term();
    for (;;) {
      if (eat("+")) a = add(a, term());
      else if (eat("-")) a = sub(a, term());
      else return a;
    }
  }
  function term(): Node {
    let a = unary();
    for (;;) {
      if (eat("*")) a = mul(a, unary());
      else if (eat("/")) a = div(a, unary());
      else if (startsAtom(peek()) && !(peek().t === "op" && peek().v === "|" && absDepth > 0)) a = mul(a, power());
      else return a;
    }
  }
  function unary(): Node {
    if (eat("-")) return neg(unary());
    if (eat("+")) return unary();
    return power();
  }
  function power(): Node {
    const b = atom();
    if (eat("^")) {
      const e = unaryExp();
      return pow(b, e);
    }
    return b;
  }
  function unaryExp(): Node {
    if (eat("-")) return neg(unaryExp());
    if (eat("+")) return unaryExp();
    return power();
  }
  function call(name: string, p: number): Node {
    // sin^2(x) means (sin x)^2.
    let outerPow: Node | null = null;
    if (eat("^")) outerPow = unaryExp();
    let arg: Node;
    if (eat("(")) {
      arg = expr();
      if (!eat(")")) throw new ParseError("missingParen", peek()?.p ?? src.length);
    } else {
      if (!startsAtom(peek())) throw new ParseError("missingArg", p);
      arg = power();
    }
    const n = FN_ALIASES[name] ?? name;
    let r: Node;
    if (n === "sqrt") r = pow(arg, num(1, 2));
    else if (n === "cbrt") r = pow(arg, num(1, 3));
    else if (n === "exp") r = pow(E, arg);
    else if (n === "log") r = div(fn("ln", arg), fn("ln", num(10)));
    else r = fn(n as Fn, arg);
    return outerPow ? pow(r, outerPow) : r;
  }
  function atom(): Node {
    const t = peek();
    if (!t) throw new ParseError("unexpectedEnd", src.length);
    i++;
    if (t.t === "num") return decimal(t.v);
    if (t.t === "id") {
      if (isFnName(t.v)) return call(t.v, t.p);
      if (t.v === "pi") return PI;
      if (t.v === "e" && !V.has("e")) return E;
      return sym(t.v);
    }
    if (t.v === "(") {
      const a = expr();
      if (!eat(")")) throw new ParseError("missingParen", peek()?.p ?? src.length);
      return a;
    }
    if (t.v === "|") {
      absDepth++;
      const a = expr();
      absDepth--;
      if (!eat("|")) throw new ParseError("missingBar", peek()?.p ?? src.length);
      return fn("abs", a);
    }
    throw new ParseError("unexpected", t.p);
  }
  const r = expr();
  if (i < toks.length) throw new ParseError("unexpected", toks[i].p);
  return r;
}

/** Letters used as variables in an expression (for picking the variable of differentiation). */
export function letters(src: string): string[] {
  try {
    const out = new Set<string>();
    const walk = (a: Node) => {
      if (a.k === "s" && a.s !== "pi" && a.s !== "e") out.add(a.s);
      else if (a.k === "+" || a.k === "*") a.a.forEach(walk);
      else if (a.k === "^") {
        walk(a.b);
        walk(a.e);
      } else if (a.k === "f") walk(a.x);
    };
    walk(parse(src, []));
    return [...out].sort();
  } catch {
    return [];
  }
}

/* ------------------------------------------------------------------ printers */

const negCo = (a: Node) => {
  const [co] = split(a);
  return co.n < 0;
};

/** Numerator and denominator factors of a product (negative numeric exponents go below the line). */
function fraction(a: Node): { co: { n: number; d: number }; top: Node[]; bot: Node[] } {
  const fs = a.k === "*" ? a.a : [a];
  let co: { n: number; d: number } = { n: 1, d: 1 };
  const top: Node[] = [],
    bot: Node[] = [];
  for (const f of fs) {
    if (isNum(f)) co = qmul(co, f) as { n: number; d: number };
    else if (f.k === "^" && isNum(f.e) && f.e.n < 0) bot.push(pow(f.b, num(-f.e.n, f.e.d)));
    else top.push(f);
  }
  return { co, top, bot };
}

type Style = "text" | "tex";
const FN_TEX: Record<Fn, string> = {
  sin: "\\sin",
  cos: "\\cos",
  tan: "\\tan",
  sec: "\\sec",
  csc: "\\csc",
  cot: "\\cot",
  asin: "\\arcsin",
  acos: "\\arccos",
  atan: "\\arctan",
  sinh: "\\sinh",
  cosh: "\\cosh",
  tanh: "\\tanh",
  ln: "\\ln",
  abs: "",
};

function prec(a: Node): number {
  if (a.k === "+") return 1;
  if (a.k === "*") return 2;
  if (a.k === "n") return a.d !== 1 ? 2 : a.n < 0 ? 1.5 : 4;
  if (a.k === "^") {
    if (isNum(a.e) && a.e.n < 0) return 2;
    return 3;
  }
  return 4;
}

function numStr(n: number, d: number, st: Style): string {
  const fmtN = (x: number) => (Number.isInteger(x) ? String(x) : String(+x.toPrecision(12)));
  if (d === 1) return fmtN(n);
  if (st === "tex") return `${n < 0 ? "-" : ""}\\frac{${Math.abs(n)}}{${d}}`;
  return `${n}/${d}`;
}

function wrap(s: string, st: Style) {
  return st === "tex" ? `\\left(${s}\\right)` : `(${s})`;
}

export function print(a: Node, st: Style = "text"): string {
  switch (a.k) {
    case "n":
      return numStr(a.n, a.d, st);
    case "s":
      return a.s === "pi" ? (st === "tex" ? "\\pi" : "π") : a.s;
    case "f": {
      const inner = print(a.x, st);
      if (a.f === "abs") return st === "tex" ? `\\left|${inner}\\right|` : `|${inner}|`;
      return st === "tex" ? `${FN_TEX[a.f]}${wrap(inner, st)}` : `${a.f}(${inner})`;
    }
    case "^": {
      if (isNum(a.e) && a.e.n < 0) return printProduct(a, st);
      if (isNum(a.e) && a.e.n === 1 && a.e.d === 2) return st === "tex" ? `\\sqrt{${print(a.b, st)}}` : `sqrt(${print(a.b, st)})`;
      if (isNum(a.e) && a.e.n === 1 && a.e.d === 3) return st === "tex" ? `\\sqrt[3]{${print(a.b, st)}}` : `cbrt(${print(a.b, st)})`;
      // sin(x)^2 reads better as sin^2(x).
      if (a.b.k === "f" && a.b.f !== "abs" && isInt(a.e) && nval(a.e as { n: number; d: number }) > 0) {
        const n = print(a.e, st);
        return st === "tex" ? `${FN_TEX[a.b.f]}^{${n}}${wrap(print(a.b.x, st), st)}` : `${a.b.f}^${n}(${print(a.b.x, st)})`;
      }
      const bs = prec(a.b) <= 3 || (isNum(a.b) && a.b.n < 0) ? wrap(print(a.b, st), st) : print(a.b, st);
      if (st === "tex") return `${bs}^{${print(a.e, st)}}`;
      const es = a.e.k === "s" || (isNum(a.e) && a.e.d === 1 && a.e.n >= 0) ? print(a.e, st) : `(${print(a.e, st)})`;
      return `${bs}^${es}`;
    }
    case "*":
      return printProduct(a, st);
    case "+": {
      let s = "";
      a.a.forEach((t, i) => {
        if (i === 0) {
          s = print(t, st);
          return;
        }
        if (negCo(t)) {
          const m = neg(t);
          s += ` - ${prec(m) <= 1.5 ? wrap(print(m, st), st) : print(m, st)}`;
        }
        else s += ` + ${print(t, st)}`;
      });
      return s;
    }
  }
}

function printProduct(a: Node, st: Style): string {
  const { co, top, bot } = fraction(a);
  const sign = co.n < 0 ? "-" : "";
  const cn = Math.abs(co.n),
    cd = co.d;
  const join = (fs: Node[], lead: number) => {
    const parts: string[] = [];
    if (lead !== 1 || !fs.length) parts.push(numStr(lead, 1, st));
    const many = fs.length + (lead !== 1 ? 1 : 0) > 1;
    fs.forEach((f) => {
      const s = many && prec(f) < 3 ? wrap(print(f, st), st) : print(f, st);
      parts.push(s);
    });
    if (st === "tex") {
      let out = parts[0] ?? "";
      for (let i = 1; i < parts.length; i++) out += /^\d/.test(parts[i]) ? ` \\cdot ${parts[i]}` : ` ${parts[i]}`;
      return out;
    }
    // Text: "2x", "3sin(x)", but "x*y" stays readable as "x*y" only between two letters' names.
    let out = parts[0] ?? "";
    for (let i = 1; i < parts.length; i++) {
      const prev = out,
        next = parts[i];
      out += /^-?[\d.]+$/.test(prev) && /^[a-zπ(]/i.test(next) ? next : `*${next}`;
    }
    return out;
  };
  if (!bot.length && cd === 1) return sign + join(top, cn);
  const topS = join(top, cn);
  const botS = join(bot, cd);
  if (st === "tex") return `${sign}\\frac{${topS}}{${botS}}`;
  const tWrap = top.length + (cn !== 1 ? 1 : 0) > 1 || (top.length === 1 && prec(top[0]) < 3) ? `(${topS})` : topS;
  const bWrap = bot.length + (cd !== 1 ? 1 : 0) > 1 || (bot.length === 1 && prec(bot[0]) < 3) ? `(${botS})` : botS;
  return `${sign}${tWrap}/${bWrap}`;
}

/* ------------------------------------------------------------------ numeric evaluation */

export function evaluate(a: Node, env: Record<string, number>): number {
  switch (a.k) {
    case "n":
      return a.n / a.d;
    case "s":
      if (a.s === "pi") return Math.PI;
      if (a.s === "e" && !(a.s in env)) return Math.E;
      return a.s in env ? env[a.s] : NaN;
    case "+":
      return a.a.reduce((s, x) => s + evaluate(x, env), 0);
    case "*":
      return a.a.reduce((s, x) => s * evaluate(x, env), 1);
    case "^": {
      const b = evaluate(a.b, env),
        e = evaluate(a.e, env);
      // Real odd roots of negatives: (-8)^(1/3) = -2.
      if (b < 0 && isNum(a.e) && a.e.d % 2 === 1 && !Number.isInteger(e)) return (a.e.n % 2 === 0 ? 1 : -1) * Math.abs(b) ** e;
      return b ** e;
    }
    case "f": {
      const x = evaluate(a.x, env);
      switch (a.f) {
        case "sin":
          return Math.sin(x);
        case "cos":
          return Math.cos(x);
        case "tan":
          return Math.tan(x);
        case "sec":
          return 1 / Math.cos(x);
        case "csc":
          return 1 / Math.sin(x);
        case "cot":
          return 1 / Math.tan(x);
        case "asin":
          return Math.asin(x);
        case "acos":
          return Math.acos(x);
        case "atan":
          return Math.atan(x);
        case "sinh":
          return Math.sinh(x);
        case "cosh":
          return Math.cosh(x);
        case "tanh":
          return Math.tanh(x);
        case "ln":
          return Math.log(x);
        case "abs":
          return Math.abs(x);
      }
    }
  }
}

/* ------------------------------------------------------------------ differentiation with steps */

export type Step = { rule: string; expr: Node; result: Node; depth: number; note?: string };

export function derivative(a: Node, v: string, steps?: Step[], depth = 0): Node {
  MAINV = v;
  const X = sym(v);
  const log = (rule: string, result: Node, note?: string) => {
    steps?.push({ rule, expr: a, result, depth, note });
    return result;
  };
  if (!has(a, v)) return log("constant", ZERO);
  if (a.k === "s") return log("variable", ONE);
  if (a.k === "+") {
    const idx = steps ? steps.length : 0;
    const parts = a.a.map((t) => derivative(t, v, steps, depth + 1));
    const r = add(...parts);
    steps?.splice(idx, 0, { rule: "sum", expr: a, result: r, depth });
    return r;
  }
  if (a.k === "*") {
    const { co, top, bot } = fraction(a);
    const cFactors = [...top, ...bot.map((b) => pow(b, num(-1)))].filter((f) => !has(f, v));
    const vTop = top.filter((f) => has(f, v));
    const vBot = bot.filter((f) => has(f, v));
    const c = mul(num(co.n, co.d), ...cFactors);
    if (!isOne(c)) {
      const rest = mul(...vTop, ...vBot.map((b) => pow(b, num(-1))));
      const idx = steps ? steps.length : 0;
      const d = derivative(rest, v, steps, depth + 1);
      const r = mul(c, d);
      steps?.splice(idx, 0, { rule: "constantMultiple", expr: a, result: r, depth, note: print(c) });
      return r;
    }
    if (vBot.length && vTop.length) {
      const u = mul(...vTop),
        w = mul(...vBot);
      const idx = steps ? steps.length : 0;
      const du = derivative(u, v, steps, depth + 1);
      const dw = derivative(w, v, steps, depth + 1);
      const r = div(sub(mul(du, w), mul(u, dw)), pow(w, num(2)));
      steps?.splice(idx, 0, { rule: "quotient", expr: a, result: r, depth, note: `u = ${print(u)}, v = ${print(w)}` });
      return r;
    }
    const fs = a.k === "*" ? a.a : [a];
    if (fs.length >= 2) {
      const f = fs[0],
        g = mul(...fs.slice(1));
      const idx = steps ? steps.length : 0;
      const df = derivative(f, v, steps, depth + 1);
      const dg = derivative(g, v, steps, depth + 1);
      const r = add(mul(df, g), mul(f, dg));
      steps?.splice(idx, 0, { rule: "product", expr: a, result: r, depth, note: `u = ${print(f)}, v = ${print(g)}` });
      return r;
    }
  }
  if (a.k === "^") {
    const { b, e } = a;
    const bx = has(b, v),
      ex = has(e, v);
    if (bx && !ex) {
      const inner = same(b, X);
      const idx = steps ? steps.length : 0;
      const db = inner ? ONE : derivative(b, v, steps, depth + 1);
      const r = mul(e, pow(b, sub(e, ONE)), db);
      steps?.splice(idx, 0, { rule: inner ? "power" : "powerChain", expr: a, result: r, depth, note: inner ? undefined : `u = ${print(b)}` });
      return r;
    }
    if (!bx && ex) {
      const inner = same(e, X);
      const idx = steps ? steps.length : 0;
      const de = inner ? ONE : derivative(e, v, steps, depth + 1);
      const r = mul(a, fn("ln", b), de);
      steps?.splice(idx, 0, { rule: same(b, E) ? (inner ? "exp" : "expChain") : inner ? "expBase" : "expBaseChain", expr: a, result: r, depth, note: inner ? undefined : `u = ${print(e)}` });
      return r;
    }
    // f^g: logarithmic differentiation.
    const idx = steps ? steps.length : 0;
    const db = derivative(b, v, steps, depth + 1);
    const de = derivative(e, v, steps, depth + 1);
    const r = mul(a, add(mul(de, fn("ln", b)), mul(e, db, pow(b, num(-1)))));
    steps?.splice(idx, 0, { rule: "logDiff", expr: a, result: r, depth });
    return r;
  }
  if (a.k === "f") {
    const u = a.x;
    const inner = same(u, X);
    const idx = steps ? steps.length : 0;
    const du = inner ? ONE : derivative(u, v, steps, depth + 1);
    const outer = outerDerivative(a.f, u);
    const r = mul(outer, du);
    steps?.splice(idx, 0, { rule: inner ? `fn_${a.f}` : "chain", expr: a, result: r, depth, note: inner ? undefined : `u = ${print(u)}; d/du ${a.f}(u) = ${print(outerDerivative(a.f, sym("u")))}` });
    return r;
  }
  return log("constant", ZERO);
}

function outerDerivative(f: Fn, u: Node): Node {
  const two = num(2);
  switch (f) {
    case "sin":
      return fn("cos", u);
    case "cos":
      return neg(fn("sin", u));
    case "tan":
      return pow(fn("sec", u), two);
    case "sec":
      return mul(fn("sec", u), fn("tan", u));
    case "csc":
      return neg(mul(fn("csc", u), fn("cot", u)));
    case "cot":
      return neg(pow(fn("csc", u), two));
    case "asin":
      return pow(sub(ONE, pow(u, two)), num(-1, 2));
    case "acos":
      return neg(pow(sub(ONE, pow(u, two)), num(-1, 2)));
    case "atan":
      return pow(add(ONE, pow(u, two)), num(-1));
    case "sinh":
      return fn("cosh", u);
    case "cosh":
      return fn("sinh", u);
    case "tanh":
      return sub(ONE, pow(fn("tanh", u), two));
    case "ln":
      return pow(u, num(-1));
    case "abs":
      return div(u, fn("abs", u));
  }
}

/* ------------------------------------------------------------------ expansion */

/** Distribute products over sums and expand small integer powers of sums (for polynomials). */
export function expand(a: Node): Node {
  switch (a.k) {
    case "+":
      return add(...a.a.map(expand));
    case "*": {
      let acc: Node = ONE;
      for (const f of a.a.map(expand)) {
        const next = distribute(acc, f);
        if (!next) return a;
        acc = next;
      }
      return acc;
    }
    case "^": {
      const b = expand(a.b);
      if (b.k === "+" && isInt(a.e) && nval(a.e as { n: number; d: number }) > 1 && nval(a.e as { n: number; d: number }) <= 12) {
        let r: Node = b;
        for (let i = 1; i < nval(a.e as { n: number; d: number }); i++) {
          const next = distribute(r, b);
          if (!next) return pow(b, a.e);
          r = next;
        }
        return r;
      }
      return pow(b, a.e);
    }
    default:
      return a;
  }
}

/** Multiply two expressions term by term (no regrouping of equal sums into powers). Null when too big. */
function distribute(p: Node, q: Node): Node | null {
  const ps = p.k === "+" ? p.a : [p],
    qs = q.k === "+" ? q.a : [q];
  if (ps.length * qs.length > 400) return null;
  const out: Node[] = [];
  for (const x of ps) for (const y of qs) out.push(mul(x, y));
  return add(...out);
}

/** A tidier equal form for display: expands polynomial numerators when that makes the result shorter. */
export function tidy(a: Node): Node {
  const opts: Node[] = [a];
  const e = expand(a);
  opts.push(e);
  if (a.k === "*") {
    const { co, top, bot } = fraction(a);
    if (bot.length) opts.push(div(mul(num(co.n, co.d), expand(mul(...top))), mul(...bot)));
  }
  if (a.k === "+") opts.push(add(...a.a.map(tidy)));
  return opts.reduce((best, x) => (print(x).length < print(best).length ? x : best));
}

/* ------------------------------------------------------------------ integration */

/** a and b with u = a*x + b, or null when u is not linear in v. */
function linear(u: Node, v: string): { a: Node; b: Node } | null {
  const X = sym(v);
  if (same(u, X)) return { a: ONE, b: ZERO };
  const d = derivative(u, v);
  if (has(d, v) || isZero(d)) return null;
  const b = subst(u, X, ZERO);
  if (!same(expand(sub(u, add(mul(d, X), b))), ZERO)) return null;
  return { a: d, b };
}

type IRes = Node | null;

/** Table of basic antiderivatives, with u = a x + b linear inside. */
function table(g: Node, v: string, steps: Step[], depth: number): IRes {
  const X = sym(v);
  const log = (rule: string, r: Node, note?: string) => {
    steps.push({ rule, expr: g, result: r, depth, note });
    return r;
  };
  if (same(g, X)) return log("iPower", div(pow(X, num(2)), num(2)));
  if (g.k === "^") {
    const { b, e } = g;
    if (!has(e, v)) {
      const L = linear(b, v);
      if (L) {
        const note = same(b, X) ? undefined : `u = ${print(b)}`;
        if (isNum(e) && e.n === -1 && e.d === 1) return log(note ? "iLnLinear" : "iLn", div(fn("ln", fn("abs", b)), L.a), note);
        const e1 = add(e, ONE);
        return log(note ? "iPowerLinear" : "iPower", div(pow(b, e1), mul(e1, L.a)), note);
      }
      // 1/(p x^2 + q) and (q - p x^2)^(-1/2)
      if (isNum(e) && b.k === "+") {
        const q = subst(b, X, ZERO);
        const p = div(sub(b, q), pow(X, num(2)));
        if (!has(p, v) && isNum(p) && isNum(q)) {
          const pv = nval(p),
            qv = nval(q);
          if (e.n === -1 && e.d === 1 && pv > 0 && qv > 0) {
            const r = mul(pow(mul(p, q), num(-1, 2)), fn("atan", mul(X, pow(div(p, q), num(1, 2)))));
            return log("iAtan", r);
          }
          if (e.n === -1 && e.d === 2 && pv < 0 && qv > 0) {
            const pp = neg(p);
            const r = mul(pow(pp, num(-1, 2)), fn("asin", mul(X, pow(div(pp, q), num(1, 2)))));
            return log("iAsin", r);
          }
        }
      }
      // sec^2, csc^2, sin^2, cos^2 of a linear argument
      if (b.k === "f" && isNum(e) && e.n === 2 && e.d === 1) {
        const L = linear(b.x, v);
        if (L) {
          const u = b.x;
          if (b.f === "sec") return log("iSec2", div(fn("tan", u), L.a));
          if (b.f === "csc") return log("iCsc2", neg(div(fn("cot", u), L.a)));
          if (b.f === "sin") return log("iSin2", sub(div(X, num(2)), div(fn("sin", mul(num(2), u)), mul(num(4), L.a))));
          if (b.f === "cos") return log("iCos2", add(div(X, num(2)), div(fn("sin", mul(num(2), u)), mul(num(4), L.a))));
        }
      }
    }
    if (!has(b, v)) {
      const L = linear(e, v);
      if (L) {
        const note = same(e, X) ? undefined : `u = ${print(e)}`;
        return log(same(b, E) ? "iExp" : "iExpBase", div(g, mul(fn("ln", b), L.a)), note);
      }
    }
    return null;
  }
  if (g.k === "f") {
    const L = linear(g.x, v);
    if (!L) return null;
    const u = g.x;
    const note = same(u, X) ? undefined : `u = ${print(u)}`;
    const over = (r: Node) => div(r, L.a);
    const two = num(2);
    switch (g.f) {
      case "sin":
        return log("iSin", over(neg(fn("cos", u))), note);
      case "cos":
        return log("iCos", over(fn("sin", u)), note);
      case "tan":
        return log("iTan", over(neg(fn("ln", fn("abs", fn("cos", u))))), note);
      case "cot":
        return log("iCot", over(fn("ln", fn("abs", fn("sin", u)))), note);
      case "sec":
        return log("iSec", over(fn("ln", fn("abs", add(fn("sec", u), fn("tan", u))))), note);
      case "csc":
        return log("iCsc", over(neg(fn("ln", fn("abs", add(fn("csc", u), fn("cot", u)))))), note);
      case "sinh":
        return log("iSinh", over(fn("cosh", u)), note);
      case "cosh":
        return log("iCosh", over(fn("sinh", u)), note);
      case "tanh":
        return log("iTanh", over(fn("ln", fn("cosh", u))), note);
      case "ln":
        return log("iLnParts", over(sub(mul(u, fn("ln", u)), u)), note);
      case "atan":
        return log("iAtanParts", over(sub(mul(u, fn("atan", u)), div(fn("ln", add(ONE, pow(u, two))), two))), note);
      case "asin":
        return log("iAsinParts", over(add(mul(u, fn("asin", u)), pow(sub(ONE, pow(u, two)), num(1, 2)))), note);
      case "acos":
        return log("iAcosParts", over(sub(mul(u, fn("acos", u)), pow(sub(ONE, pow(u, two)), num(1, 2)))), note);
      default:
        return null;
    }
  }
  if (g.k === "*" && g.a.length === 2) {
    const [p, q] = g.a;
    // sec u tan u, csc u cot u
    if (p.k === "f" && q.k === "f" && same(p.x, q.x)) {
      const L = linear(p.x, v);
      const names = [p.f, q.f].sort().join(" ");
      if (L && names === "sec tan") return log("iSecTan", div(fn("sec", p.x), L.a));
      if (L && names === "cot csc") return log("iCscCot", neg(div(fn("csc", p.x), L.a)));
    }
    // e^(a x) sin(b x), e^(a x) cos(b x)
    const ex = [p, q].find((f) => f.k === "^" && same(f.b, E));
    const tr = [p, q].find((f) => f.k === "f" && (f.f === "sin" || f.f === "cos"));
    if (ex && tr && ex.k === "^" && tr.k === "f") {
      const A = linear(ex.e, v),
        B = linear(tr.x, v);
      if (A && B) {
        const den = add(pow(A.a, num(2)), pow(B.a, num(2)));
        const s = fn("sin", tr.x),
          c = fn("cos", tr.x);
        const inner = tr.f === "sin" ? sub(mul(A.a, s), mul(B.a, c)) : add(mul(A.a, c), mul(B.a, s));
        return log("iExpTrig", div(mul(ex, inner), den));
      }
    }
  }
  return null;
}

function factorsOf(a: Node): Node[] {
  return a.k === "*" ? a.a : [a];
}

/** Sub-expressions worth trying as u in a u-substitution. */
function candidates(a: Node, v: string): Node[] {
  const out = new Map<string, Node>();
  const walk = (n: Node) => {
    if (n.k === "f") {
      if (has(n.x, v)) out.set(key(n.x), n.x);
      out.set(key(n), n);
      walk(n.x);
    } else if (n.k === "^") {
      if (has(n.b, v) && n.b.k !== "s") out.set(key(n.b), n.b);
      if (has(n.e, v) && n.e.k !== "s") out.set(key(n.e), n.e);
      walk(n.b);
      walk(n.e);
    } else if (n.k === "+" || n.k === "*") n.a.forEach(walk);
  };
  walk(a);
  return [...out.values()].filter((c) => !same(c, sym(v)) && has(c, v));
}

/** LIATE priority for choosing u in integration by parts (lower = choose as u first). */
function liate(f: Node, v: string): number {
  if (f.k === "f" && f.f === "ln") return 0;
  if (f.k === "f" && (f.f === "asin" || f.f === "acos" || f.f === "atan")) return 1;
  if (isPoly(f, v)) return 2;
  if (f.k === "f") return 3;
  return 4;
}

function isPoly(a: Node, v: string): boolean {
  if (!has(a, v)) return true;
  if (a.k === "s") return true;
  if (a.k === "+" || a.k === "*") return a.a.every((x) => isPoly(x, v));
  if (a.k === "^") return isPoly(a.b, v) && isInt(a.e) && nval(a.e as { n: number; d: number }) > 0;
  return false;
}

export function integrate(f: Node, v: string, steps: Step[] = [], depth = 0): IRes {
  MAINV = v;
  if (depth > 9) return null;
  const X = sym(v);
  if (!has(f, v)) {
    const r = mul(f, X);
    steps.push({ rule: "iConstant", expr: f, result: r, depth });
    return r;
  }
  if (f.k === "+") {
    const idx = steps.length;
    const parts: Node[] = [];
    for (const t of f.a) {
      const r = integrate(t, v, steps, depth + 1);
      if (!r) {
        steps.length = idx;
        return integrateExpanded(f, v, steps, depth);
      }
      parts.push(r);
    }
    const r = add(...parts);
    steps.splice(idx, 0, { rule: "iSum", expr: f, result: r, depth });
    return r;
  }
  // Pull out constant factors.
  const fs = factorsOf(f);
  const cs = fs.filter((x) => !has(x, v));
  if (cs.length) {
    const c = mul(...cs),
      g = mul(...fs.filter((x) => has(x, v)));
    const idx = steps.length;
    const r = integrate(g, v, steps, depth + 1);
    if (!r) return null;
    const out = mul(c, r);
    steps.splice(idx, 0, { rule: "iConstantMultiple", expr: f, result: out, depth, note: print(c) });
    return out;
  }
  const t = table(f, v, steps, depth);
  if (t) return t;
  // Polynomials and products of sums: expand, then integrate term by term.
  const ex = integrateExpanded(f, v, steps, depth);
  if (ex) return ex;
  // u-substitution
  for (const u of candidates(f, v)) {
    const du = derivative(u, v);
    if (isZero(du)) continue;
    const ratio = div(f, du);
    const uName = v === "u" ? "w" : "u";
    const U = sym(uName);
    const inU = subst(ratio, u, U);
    if (has(inU, v)) continue;
    const sub2: Step[] = [];
    const r = integrate(inU, uName, sub2, depth + 1);
    MAINV = v;
    if (!r) continue;
    const back = subst(r, U, u);
    steps.push({ rule: "iSubst", expr: f, result: back, depth, note: `${uName} = ${print(u)}, d${uName} = (${print(du)}) d${v} → ∫ ${print(inU)} d${uName} = ${print(r)}` });
    steps.push(...sub2.map((s) => ({ ...s, depth: s.depth + 1 })));
    return back;
  }
  // Integration by parts (LIATE).
  if (f.k === "*" || (f.k === "f" && liate(f, v) <= 1)) {
    const parts = factorsOf(f);
    const order = [...parts].sort((p, q) => liate(p, v) - liate(q, v));
    const u = order[0];
    if (liate(u, v) <= 2) {
      const dv = mul(...parts.filter((x) => x !== u));
      const tmp: Step[] = [];
      const vv = table(dv, v, tmp, depth + 1) ?? (isPoly(dv, v) ? integrateExpanded(dv, v, tmp, depth + 1) : null);
      if (vv) {
        const du = derivative(u, v);
        const rest = expand(mul(vv, du));
        const sub2: Step[] = [];
        const ri = integrate(rest, v, sub2, depth + 1);
        if (ri) {
          const r = sub(mul(u, vv), ri);
          steps.push({ rule: "iParts", expr: f, result: r, depth, note: `u = ${print(u)}, dv = ${print(dv)} d${v}, v = ${print(vv)}` });
          steps.push(...sub2);
          return r;
        }
      }
    }
  }
  return null;
}

function integrateExpanded(f: Node, v: string, steps: Step[], depth: number): IRes {
  const e = expand(f);
  if (same(e, f) || depth > 8) return null;
  const idx = steps.length;
  const r = e.k === "+" ? integrateTerms(e, v, steps, depth + 1) : integrate(e, v, steps, depth + 1);
  if (!r) {
    steps.length = idx;
    return null;
  }
  steps.splice(idx, 0, { rule: "iExpand", expr: f, result: r, depth, note: print(e) });
  return r;
}

function integrateTerms(e: Node & { k: "+" }, v: string, steps: Step[], depth: number): IRes {
  const parts: Node[] = [];
  for (const t of e.a) {
    const r = integrate(t, v, steps, depth + 1);
    if (!r) return null;
    parts.push(r);
  }
  return add(...parts);
}

/** Differentiate F and compare with f at a few points; true when F' = f (up to a constant check tolerance). */
export function checkAntiderivative(F: Node, f: Node, v: string): boolean {
  const dF = derivative(F, v);
  let ok = 0,
    tried = 0;
  for (const x of [0.37, 1.13, 2.71, -0.83, 0.61, 1.9, -1.7, 3.3, 0.05]) {
    const a = evaluate(dF, { [v]: x }),
      b = evaluate(f, { [v]: x });
    if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
    tried++;
    if (Math.abs(a - b) <= 1e-7 * Math.max(1, Math.abs(b))) ok++;
    else return false;
  }
  return tried >= 2 && ok === tried;
}

/* ------------------------------------------------------------------ numeric integration */

const XK = [0.991455371120813, 0.949107912342759, 0.864864423359769, 0.741531185599394, 0.586087235467691, 0.405845151377397, 0.207784955007898, 0];
const WK = [0.022935322010529, 0.063092092629979, 0.104790010322250, 0.140653259715525, 0.169004726639267, 0.190350578064785, 0.204432940075298, 0.209482141084728];
const WG = [0.129484966168870, 0.279705391489277, 0.381830050505119, 0.417959183673469];

function gk15(f: (x: number) => number, a: number, b: number): [number, number] {
  const c = (a + b) / 2,
    h = (b - a) / 2;
  const fc = f(c);
  let k = fc * WK[7],
    g = fc * WG[3];
  for (let i = 0; i < 7; i++) {
    const dx = h * XK[i];
    const s = f(c - dx) + f(c + dx);
    k += WK[i] * s;
    if (i % 2 === 1) g += WG[(i - 1) / 2] * s;
  }
  return [k * h, Math.abs((k - g) * h)];
}

/** Adaptive Gauss-Kronrod (7-15) on [a, b]; infinite limits are mapped to a finite interval. */
export function integrateNumeric(f: (x: number) => number, a: number, b: number, tol = 1e-10): { value: number; error: number; ok: boolean } {
  if (a === b) return { value: 0, error: 0, ok: true };
  if (a > b) {
    const r = integrateNumeric(f, b, a, tol);
    return { ...r, value: -r.value };
  }
  let g = f,
    lo = a,
    hi = b;
  if (!Number.isFinite(a) && !Number.isFinite(b)) {
    g = (t) => {
      const x = t / (1 - t * t);
      return (f(x) * (1 + t * t)) / (1 - t * t) ** 2;
    };
    lo = -1;
    hi = 1;
  } else if (!Number.isFinite(b)) {
    g = (t) => f(a + t / (1 - t)) / (1 - t) ** 2;
    lo = 0;
    hi = 1;
  } else if (!Number.isFinite(a)) {
    g = (t) => f(b - (1 - t) / t) / (t * t);
    lo = 0;
    hi = 1;
  }
  const safe = (x: number) => {
    const y = g(x);
    return Number.isFinite(y) ? y : 0;
  };
  let bad = false;
  const heap: { a: number; b: number; v: number; e: number }[] = [];
  const [v0, e0] = gk15(safe, lo, hi);
  heap.push({ a: lo, b: hi, v: v0, e: e0 });
  let total = v0,
    err = e0;
  for (let it = 0; it < 2000 && err > Math.max(tol, tol * Math.abs(total)); it++) {
    heap.sort((p, q) => q.e - p.e);
    const s = heap.shift()!;
    const m = (s.a + s.b) / 2;
    const [v1, e1] = gk15(safe, s.a, m);
    const [v2, e2] = gk15(safe, m, s.b);
    heap.push({ a: s.a, b: m, v: v1, e: e1 }, { a: m, b: s.b, v: v2, e: e2 });
    total = heap.reduce((x, q) => x + q.v, 0);
    err = heap.reduce((x, q) => x + q.e, 0);
  }
  for (const x of [lo + (hi - lo) * 0.3141, lo + (hi - lo) * 0.7182]) if (!Number.isFinite(g(x))) bad = true;
  return { value: total, error: err, ok: !bad && err <= Math.max(1e-6, 1e-6 * Math.abs(total)) };
}
