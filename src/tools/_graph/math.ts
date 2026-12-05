// Expression language for the graphing calculator. Text in, closures out.
//   2x, 3(x+1), (x-1)(x+1), xy, 2πr  implicit multiplication; "xy" splits into x·y unless it is a name
//   x^2, x², √x, |x|, n!, sin x, sin^2(x), log_2(x), e, π, τ
//   y = f(x) · x = g(y) · r = f(θ) · (f(t), g(t)) · (a, b) · y < f(x) · x^2 + y^2 = 9 · a = 2 (slider)
//   f(x) = x^2 defines a function usable in other rows.

export type Node =
  | { k: "n"; v: number }
  | { k: "v"; n: string }
  | { k: "neg"; a: Node }
  | { k: "fact"; a: Node }
  | { k: "b"; op: "+" | "-" | "*" | "/" | "^"; a: Node; b: Node }
  | { k: "c"; f: string; args: Node[]; pow?: Node }
  | { k: "t"; items: Node[] };

export type Rel = "=" | "<" | ">" | "<=" | ">=";
export class MathError extends Error {
  constructor(
    public code: string,
    public arg = "",
  ) {
    super(code);
  }
}

// ------------------------------------------------------------------ builtins

const lanczos = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
function gamma(z: number): number {
  if (z < 0.5) return Math.PI / (Math.sin(Math.PI * z) * gamma(1 - z));
  z -= 1;
  let a = lanczos[0];
  const t = z + 7.5;
  for (let i = 1; i < 9; i++) a += lanczos[i] / (z + i);
  return Math.sqrt(2 * Math.PI) * Math.pow(t, z + 0.5) * Math.exp(-t) * a;
}
export function factorial(n: number) {
  if (Number.isInteger(n)) {
    if (n < 0) return NaN;
    if (n > 170) return Infinity;
    let r = 1;
    for (let i = 2; i <= n; i++) r *= i;
    return r;
  }
  return gamma(n + 1);
}
const gcd = (a: number, b: number): number => {
  a = Math.abs(Math.round(a));
  b = Math.abs(Math.round(b));
  while (b) [a, b] = [b, a % b];
  return a;
};

type Builtin = { n: number; f: (...a: number[]) => number; trig?: "in" | "out" };
const B: Record<string, Builtin> = {
  sin: { n: 1, f: Math.sin, trig: "in" },
  cos: { n: 1, f: Math.cos, trig: "in" },
  tan: { n: 1, f: Math.tan, trig: "in" },
  sec: { n: 1, f: (x) => 1 / Math.cos(x), trig: "in" },
  csc: { n: 1, f: (x) => 1 / Math.sin(x), trig: "in" },
  cot: { n: 1, f: (x) => 1 / Math.tan(x), trig: "in" },
  asin: { n: 1, f: Math.asin, trig: "out" },
  acos: { n: 1, f: Math.acos, trig: "out" },
  atan: { n: 1, f: Math.atan, trig: "out" },
  atan2: { n: 2, f: Math.atan2, trig: "out" },
  sinh: { n: 1, f: Math.sinh },
  cosh: { n: 1, f: Math.cosh },
  tanh: { n: 1, f: Math.tanh },
  asinh: { n: 1, f: Math.asinh },
  acosh: { n: 1, f: Math.acosh },
  atanh: { n: 1, f: Math.atanh },
  sqrt: { n: 1, f: Math.sqrt },
  cbrt: { n: 1, f: Math.cbrt },
  abs: { n: 1, f: Math.abs },
  ln: { n: 1, f: Math.log },
  log: { n: 1, f: Math.log10 },
  exp: { n: 1, f: Math.exp },
  floor: { n: 1, f: Math.floor },
  ceil: { n: 1, f: Math.ceil },
  round: { n: 1, f: Math.round },
  sign: { n: 1, f: Math.sign },
  min: { n: -1, f: Math.min },
  max: { n: -1, f: Math.max },
  mod: { n: 2, f: (a, b) => ((a % b) + b) % b },
  gcd: { n: 2, f: gcd },
  lcm: { n: 2, f: (a, b) => Math.abs(Math.round(a) * Math.round(b)) / gcd(a, b) },
  nCr: { n: 2, f: (n, r) => factorial(n) / (factorial(r) * factorial(n - r)) },
  nPr: { n: 2, f: (n, r) => factorial(n) / factorial(n - r) },
  gamma: { n: 1, f: gamma },
};
const ALIAS: Record<string, string> = {
  pi: "π",
  tau: "τ",
  theta: "θ",
  phi: "φ",
  alpha: "α",
  beta: "β",
  arcsin: "asin",
  arccos: "acos",
  arctan: "atan",
  sgn: "sign",
  log10: "log",
  ncr: "nCr",
  npr: "nPr",
};
const CONSTS: Record<string, number> = { π: Math.PI, τ: 2 * Math.PI, e: Math.E };
export const isBuiltin = (n: string) => n in B || /^log_\w+$/.test(n);
/** Names that are variables of a curve, never user constants. */
export const RESERVED = new Set(["x", "y", "r", "θ", "t"]);

// ------------------------------------------------------------------ tokens

type Tok = { t: "num"; v: number } | { t: "id"; v: string } | { t: "op"; v: string };
const LETTER = /[A-Za-zͰ-Ͽ]/;

export function normalize(s: string) {
  return s
    .replace(/\*\*/g, "^")
    .replace(/[×·⋅∙]/g, "*")
    .replace(/÷/g, "/")
    .replace(/[−–]/g, "-")
    .replace(/≤/g, "<=")
    .replace(/≥/g, ">=")
    .replace(/²/g, "^2")
    .replace(/³/g, "^3");
}

function tokenize(src: string, userNames: Set<string>): Tok[] {
  const s = normalize(src);
  const out: Tok[] = [];
  // longest known names first, for splitting runs like "sinx" or "2pir"
  const known = [...Object.keys(B), ...Object.keys(ALIAS), ...userNames].filter((n) => n.length > 1).sort((a, b) => b.length - a.length);
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    const num = /^(\d+\.?\d*|\.\d+)/.exec(s.slice(i));
    if (num) {
      out.push({ t: "num", v: parseFloat(num[1]) });
      i += num[1].length;
      continue;
    }
    if (LETTER.test(ch)) {
      let j = i;
      while (j < s.length && LETTER.test(s[j])) j++;
      let run = s.slice(i, j);
      let sub = "";
      if (s[j] === "_") {
        const m = /^_(\{[A-Za-z0-9]+\}|[A-Za-z0-9]+)/.exec(s.slice(j));
        if (m) {
          sub = m[1].replace(/[{}]/g, "");
          j += m[0].length;
        }
      }
      i = j;
      const pieces: string[] = [];
      let k = 0;
      while (k < run.length) {
        const rest = run.slice(k);
        const hit = known.find((n) => rest.startsWith(n));
        if (hit) {
          pieces.push(hit);
          k += hit.length;
        } else {
          pieces.push(run[k]);
          k++;
        }
      }
      if (sub) pieces[pieces.length - 1] += "_" + sub;
      for (const p of pieces) out.push({ t: "id", v: ALIAS[p] ?? p });
      run = "";
      continue;
    }
    const two = s.slice(i, i + 2);
    if (two === "<=" || two === ">=") {
      out.push({ t: "op", v: two });
      i += 2;
      continue;
    }
    if ("+-*/^()[],|!√=<>".includes(ch)) {
      out.push({ t: "op", v: ch === "[" ? "(" : ch === "]" ? ")" : ch });
      i++;
      continue;
    }
    throw new MathError("char", ch);
  }
  return out;
}

// ------------------------------------------------------------------ parser

class Parser {
  i = 0;
  abs = 0;
  constructor(
    private toks: Tok[],
    private userFns: Set<string>,
  ) {}
  peek() {
    return this.toks[this.i];
  }
  isOp(v: string) {
    const t = this.peek();
    return !!t && t.t === "op" && t.v === v;
  }
  eat(v: string) {
    if (!this.isOp(v)) throw new MathError(this.peek() ? "unexpected" : "incomplete", this.peek() ? String(this.peek().v) : "");
    this.i++;
  }
  isFn(n: string) {
    return isBuiltin(n) || this.userFns.has(n);
  }
  done() {
    return this.i >= this.toks.length;
  }

  expr(): Node {
    let a = this.term();
    while (this.isOp("+") || this.isOp("-")) {
      const op = (this.toks[this.i++] as { v: string }).v as "+" | "-";
      a = { k: "b", op, a, b: this.term() };
    }
    return a;
  }
  startsOperand() {
    const t = this.peek();
    if (!t) return false;
    if (t.t !== "op") return true;
    return t.v === "(" || t.v === "√" || (t.v === "|" && this.abs === 0);
  }
  term(): Node {
    let a = this.unary();
    for (;;) {
      if (this.isOp("*") || this.isOp("/")) {
        const op = (this.toks[this.i++] as { v: string }).v as "*" | "/";
        a = { k: "b", op, a, b: this.unary() };
      } else if (this.startsOperand()) {
        a = { k: "b", op: "*", a, b: this.power() };
      } else return a;
    }
  }
  unary(): Node {
    if (this.isOp("-")) {
      this.i++;
      return { k: "neg", a: this.unary() };
    }
    if (this.isOp("+")) {
      this.i++;
      return this.unary();
    }
    return this.power();
  }
  power(): Node {
    const base = this.postfix();
    if (this.isOp("^")) {
      this.i++;
      return { k: "b", op: "^", a: base, b: this.unary() };
    }
    return base;
  }
  postfix(): Node {
    let a = this.primary();
    while (this.isOp("!")) {
      this.i++;
      a = { k: "fact", a };
    }
    return a;
  }
  /** Argument of a function written without parentheses: "sin 2x" is sin(2x), "sin x cos x" is sin(x)cos(x). */
  bareArg(): Node {
    let a = this.unary();
    for (;;) {
      const t = this.peek();
      if (t && (t.t === "num" || (t.t === "id" && !this.isFn(t.v)))) a = { k: "b", op: "*", a, b: this.power() };
      else return a;
    }
  }
  primary(): Node {
    const t = this.peek();
    if (!t) throw new MathError("incomplete");
    if (t.t === "num") {
      this.i++;
      return { k: "n", v: t.v };
    }
    if (t.t === "id") {
      this.i++;
      if (this.isFn(t.v)) {
        let pow: Node | undefined;
        if (this.isOp("^")) {
          this.i++;
          pow = this.unary();
        }
        let args: Node[];
        if (this.isOp("(")) {
          this.i++;
          const save = this.abs;
          this.abs = 0;
          args = [this.expr()];
          while (this.isOp(",")) {
            this.i++;
            args.push(this.expr());
          }
          this.abs = save;
          this.eat(")");
        } else args = [this.bareArg()];
        return { k: "c", f: t.v, args, pow };
      }
      return { k: "v", n: t.v };
    }
    if (t.v === "(") {
      this.i++;
      const save = this.abs;
      this.abs = 0;
      const items = [this.expr()];
      while (this.isOp(",")) {
        this.i++;
        items.push(this.expr());
      }
      this.abs = save;
      this.eat(")");
      return items.length > 1 ? { k: "t", items } : items[0];
    }
    if (t.v === "|") {
      this.i++;
      this.abs++;
      const a = this.expr();
      this.abs--;
      this.eat("|");
      return { k: "c", f: "abs", args: [a] };
    }
    if (t.v === "√") {
      this.i++;
      return { k: "c", f: "sqrt", args: [this.power()] };
    }
    throw new MathError("unexpected", t.v);
  }
}

/** Parse one row: an expression, or two sides joined by one relation. */
export function parseRow(src: string, userFns: Set<string>): { lhs: Node; rel?: Rel; rhs?: Node } {
  const toks = tokenize(src, userFns);
  let depth = 0,
    at = -1;
  toks.forEach((t, i) => {
    if (t.t !== "op") return;
    if (t.v === "(") depth++;
    else if (t.v === ")") depth--;
    else if (depth === 0 && ["=", "<", ">", "<=", ">="].includes(t.v)) {
      if (at >= 0) throw new MathError("twoRel");
      at = i;
    }
  });
  const whole = (ts: Tok[]) => {
    if (!ts.length) throw new MathError("incomplete");
    const p = new Parser(ts, userFns);
    const n = p.expr();
    if (!p.done()) throw new MathError("unexpected", String(p.peek().v));
    return n;
  };
  if (at < 0) return { lhs: whole(toks) };
  return { lhs: whole(toks.slice(0, at)), rel: (toks[at] as { v: string }).v as Rel, rhs: whole(toks.slice(at + 1)) };
}

// ------------------------------------------------------------------ analysis + compile

/** Free variable names of a node (user functions are looked through). */
export function freeVars(n: Node, fnBodies: Map<string, { params: string[]; body: Node }>, out = new Set<string>(), seen = new Set<string>()): Set<string> {
  switch (n.k) {
    case "n":
      break;
    case "v":
      if (!(n.n in CONSTS)) out.add(n.n);
      break;
    case "neg":
    case "fact":
      freeVars(n.a, fnBodies, out, seen);
      break;
    case "b":
      freeVars(n.a, fnBodies, out, seen);
      freeVars(n.b, fnBodies, out, seen);
      break;
    case "c": {
      n.args.forEach((a) => freeVars(a, fnBodies, out, seen));
      if (n.pow) freeVars(n.pow, fnBodies, out, seen);
      const u = fnBodies.get(n.f);
      if (u && !seen.has(n.f)) {
        seen.add(n.f);
        const inner = freeVars(u.body, fnBodies, new Set(), seen);
        for (const v of inner) if (!u.params.includes(v)) out.add(v);
      }
      break;
    }
    case "t":
      n.items.forEach((a) => freeVars(a, fnBodies, out, seen));
      break;
  }
  return out;
}

export type Getter = () => number;
export type Ctx = {
  deg: boolean;
  /** Variable getter, or null when unknown. */
  v: (name: string) => Getter | null;
  /** User function, or null. */
  fn: (name: string) => ((args: number[]) => number) | null;
};

const D2R = Math.PI / 180;
export function compile(n: Node, ctx: Ctx): Getter {
  switch (n.k) {
    case "n": {
      const v = n.v;
      return () => v;
    }
    case "v": {
      if (n.n in CONSTS) {
        const v = CONSTS[n.n];
        return () => v;
      }
      const g = ctx.v(n.n);
      if (!g) throw new MathError("undef", n.n);
      return g;
    }
    case "neg": {
      const a = compile(n.a, ctx);
      return () => -a();
    }
    case "fact": {
      const a = compile(n.a, ctx);
      return () => factorial(a());
    }
    case "b": {
      const a = compile(n.a, ctx),
        b = compile(n.b, ctx);
      switch (n.op) {
        case "+":
          return () => a() + b();
        case "-":
          return () => a() - b();
        case "*":
          return () => a() * b();
        case "/":
          return () => a() / b();
        case "^":
          // odd roots of negatives: (-8)^(1/3) = -2, like a calculator
          return () => {
            const x = a(),
              y = b();
            if (x < 0 && !Number.isInteger(y)) {
              const inv = 1 / y;
              if (Number.isInteger(Math.round(inv * 1e9) / 1e9) && Math.round(inv) % 2 !== 0) return -Math.pow(-x, y);
            }
            return Math.pow(x, y);
          };
      }
      break;
    }
    case "c": {
      const args = n.args.map((a) => compile(a, ctx));
      const pow = n.pow ? compile(n.pow, ctx) : null;
      let call: Getter;
      const user = ctx.fn(n.f);
      if (user) {
        const buf: number[] = new Array(args.length);
        call = () => {
          for (let i = 0; i < args.length; i++) buf[i] = args[i]();
          return user(buf);
        };
      } else if (n.f.startsWith("log_")) {
        const base = n.f.slice(4);
        const bv = /^\d+(\.\d+)?$/.test(base) ? () => Number(base) : ctx.v(base);
        if (!bv) throw new MathError("undef", base);
        if (args.length !== 1) throw new MathError("arity", "log");
        const a = args[0];
        call = () => Math.log(a()) / Math.log(bv());
      } else {
        const b = B[n.f];
        if (!b) throw new MathError("undef", n.f);
        if (b.n >= 0 && args.length !== b.n) throw new MathError("arity", n.f);
        const f = b.f;
        if (b.trig === "in" && ctx.deg) {
          const a = args[0];
          call = () => f(a() * D2R);
        } else if (b.trig === "out" && ctx.deg) {
          call = args.length === 1 ? () => f(args[0]()) / D2R : () => f(args[0](), args[1]()) / D2R;
        } else if (args.length === 1) {
          const a = args[0];
          call = () => f(a());
        } else if (args.length === 2) {
          const a = args[0],
            b2 = args[1];
          call = () => f(a(), b2());
        } else call = () => f(...args.map((g) => g()));
      }
      if (!pow) return call;
      return () => Math.pow(call(), pow());
    }
    case "t":
      throw new MathError("pointExpr");
  }
  throw new MathError("syntax");
}

// ------------------------------------------------------------------ rows

export type Vars = { x: number; y: number; t: number; th: number };

export type Kind =
  | { kind: "empty" }
  | { kind: "error"; code: string; arg: string; missing?: string[] }
  | { kind: "slider"; name: string; value: number }
  | { kind: "const"; name: string; value: number }
  | { kind: "value"; value: number }
  | { kind: "fndef"; name: string; f?: (x: number) => number }
  | { kind: "fx"; f: (x: number) => number; rel: Rel }
  | { kind: "fy"; f: (y: number) => number; rel: Rel }
  | { kind: "polar"; f: (th: number) => number }
  | { kind: "param"; fx: (t: number) => number; fy: (t: number) => number }
  | { kind: "point"; x: number; y: number }
  | { kind: "implicit"; F: (x: number, y: number) => number; rel: Rel };

const DEF_RE = /^\s*([A-Za-zͰ-Ͽ](?:_\{?[A-Za-z0-9]+\}?)?)\s*=(?![=<>])/;
const FN_RE = /^\s*([A-Za-zͰ-Ͽ](?:_\{?[A-Za-z0-9]+\}?)?)\s*\(\s*([A-Za-zͰ-Ͽ](?:\s*,\s*[A-Za-zͰ-Ͽ])*)\s*\)\s*=(?![=<>])/;
const flip = (r: Rel): Rel => (r === "<" ? ">" : r === ">" ? "<" : r === "<=" ? ">=" : r === ">=" ? "<=" : r);
const canon = (n: string) => ALIAS[n] ?? n;
const isPlainNumber = (n: Node): number | null => (n.k === "n" ? n.v : n.k === "neg" && n.a.k === "n" ? -n.a.v : null);

/** Turn every row's text into something drawable. Rows can define constants, sliders and functions for each other. */
export function analyze(texts: string[], deg: boolean): { kinds: Kind[]; values: Map<string, number> } {
  const kinds: Kind[] = texts.map(() => ({ kind: "empty" }));
  const fnDefs = new Map<string, { row: number; params: string[]; body: Node }>();
  const constDefs = new Map<string, { row: number; rhs: Node; plain: number | null }>();
  const userFns = new Set<string>();
  const dupes = new Set<string>();
  // pass 1: names of user functions (needed to parse "f(x)" as a call, not f·x)
  texts.forEach((raw) => {
    const m = FN_RE.exec(normalize(raw));
    if (m && !isBuiltin(canon(m[1])) && !RESERVED.has(canon(m[1]))) userFns.add(canon(m[1]));
  });
  const parsed: ({ lhs: Node; rel?: Rel; rhs?: Node } | null)[] = texts.map((raw, i) => {
    if (!raw.trim()) return null;
    try {
      const fm = FN_RE.exec(normalize(raw));
      if (fm && userFns.has(canon(fm[1]))) {
        const name = canon(fm[1]);
        const params = fm[2].split(",").map((p) => canon(p.trim()));
        const body = parseRow(normalize(raw).slice(fm[0].length), userFns);
        if (body.rel) throw new MathError("twoRel");
        if (fnDefs.has(name)) dupes.add(name);
        fnDefs.set(name, { row: i, params, body: body.lhs });
        kinds[i] = { kind: "fndef", name };
        return null;
      }
      const p = parseRow(raw, userFns);
      const dm = DEF_RE.exec(normalize(raw));
      if (dm && p.rel === "=" && p.lhs.k === "v" && !RESERVED.has(p.lhs.n) && !(p.lhs.n in CONSTS)) {
        const name = p.lhs.n;
        if (!freeVars(p.rhs!, new Map()).has(name)) {
          if (constDefs.has(name)) dupes.add(name);
          constDefs.set(name, { row: i, rhs: p.rhs!, plain: isPlainNumber(p.rhs!) });
          return null;
        }
      }
      return p;
    } catch (e) {
      kinds[i] = e instanceof MathError ? { kind: "error", code: e.code, arg: e.arg } : { kind: "error", code: "syntax", arg: "" };
      return null;
    }
  });

  // constants: evaluate in dependency order
  const values = new Map<string, number>();
  const fnBodies = new Map([...fnDefs].map(([k, v]) => [k, { params: v.params, body: v.body }]));
  const fnImpl = new Map<string, (args: number[]) => number>();
  const baseCtx = (extra: (n: string) => Getter | null): Ctx => ({
    deg,
    v: (n) => extra(n) ?? (values.has(n) ? () => values.get(n)! : constDefs.has(n) ? null : null),
    fn: (n) => fnImpl.get(n) ?? null,
  });
  // user functions: compile lazily so they can use constants and each other (no recursion)
  const compiling = new Set<string>();
  const getFn = (name: string): ((args: number[]) => number) | null => {
    if (fnImpl.has(name)) return fnImpl.get(name)!;
    const d = fnDefs.get(name);
    if (!d) return null;
    if (compiling.has(name)) throw new MathError("cycle", name);
    compiling.add(name);
    const slot: number[] = [];
    const ctx: Ctx = {
      deg,
      v: (n) => {
        const k = d.params.indexOf(n);
        if (k >= 0) return () => slot[k];
        return values.has(n) ? () => values.get(n)! : null;
      },
      fn: (n) => getFn(n),
    };
    const body = compile(d.body, ctx);
    const impl = (args: number[]) => {
      if (args.length !== d.params.length) return NaN;
      const save = slot.slice();
      for (let i = 0; i < args.length; i++) slot[i] = args[i];
      const r = body();
      for (let i = 0; i < save.length; i++) slot[i] = save[i];
      return r;
    };
    fnImpl.set(name, impl);
    compiling.delete(name);
    return impl;
  };

  const pending = new Map(constDefs);
  for (let pass = 0; pass <= constDefs.size && pending.size; pass++) {
    for (const [name, d] of [...pending]) {
      const deps = freeVars(d.rhs, fnBodies);
      if ([...deps].some((v) => pending.has(v) && v !== name)) continue;
      pending.delete(name);
      try {
        const g = compile(d.rhs, { deg, v: (n) => (values.has(n) ? () => values.get(n)! : null), fn: (n) => getFn(n) });
        const v = g();
        values.set(name, v);
        kinds[d.row] = d.plain !== null ? { kind: "slider", name, value: v } : { kind: "const", name, value: v };
      } catch (e) {
        const me = e instanceof MathError ? e : new MathError("syntax");
        kinds[d.row] = { kind: "error", code: me.code, arg: me.arg, missing: me.code === "undef" ? [me.arg] : undefined };
      }
    }
  }
  for (const [name, d] of pending) kinds[d.row] = { kind: "error", code: "cycle", arg: name };
  for (const name of dupes) {
    for (const d of [constDefs.get(name), fnDefs.get(name)]) if (d) kinds[d.row] = { kind: "error", code: "dupe", arg: name };
  }

  // function definitions: graph f(x) when its one parameter is x
  for (const [name, d] of fnDefs) {
    if (kinds[d.row].kind === "error") continue;
    try {
      const impl = getFn(name)!;
      const missing = [...freeVars(d.body, fnBodies)].filter((v) => !d.params.includes(v) && !values.has(v));
      if (missing.length) {
        kinds[d.row] = { kind: "error", code: "undef", arg: missing.join(", "), missing };
        continue;
      }
      const buf = [0];
      kinds[d.row] = { kind: "fndef", name, f: d.params.length === 1 && d.params[0] === "x" ? (x) => ((buf[0] = x), impl(buf)) : undefined };
    } catch (e) {
      const me = e instanceof MathError ? e : new MathError("syntax");
      kinds[d.row] = { kind: "error", code: me.code, arg: me.arg };
    }
  }

  // curves
  const V: Vars = { x: 0, y: 0, t: 0, th: 0 };
  const curveCtx = baseCtx((n) => (n === "x" ? () => V.x : n === "y" ? () => V.y : n === "t" ? () => V.t : n === "θ" ? () => V.th : null));
  curveCtx.fn = (n) => getFn(n);
  parsed.forEach((p, i) => {
    if (!p) return;
    try {
      const fv = (n: Node) => freeVars(n, fnBodies);
      const all = new Set([...fv(p.lhs), ...(p.rhs ? fv(p.rhs) : [])]);
      const missing = [...all].filter((v) => !RESERVED.has(v) && !values.has(v));
      if (missing.length) {
        kinds[i] = { kind: "error", code: "undef", arg: missing.join(", "), missing };
        return;
      }
      if (!p.rel) {
        if (p.lhs.k === "t") {
          if (p.lhs.items.length !== 2) throw new MathError("tuple");
          const [a, b] = p.lhs.items.map((n) => compile(n, curveCtx));
          const vs = new Set([...fv(p.lhs.items[0]), ...fv(p.lhs.items[1])]);
          if (vs.has("x") || vs.has("y") || vs.has("θ") || vs.has("r")) throw new MathError("tupleVars");
          if (vs.has("t")) kinds[i] = { kind: "param", fx: (t) => ((V.t = t), a()), fy: (t) => ((V.t = t), b()) };
          else kinds[i] = { kind: "point", x: a(), y: b() };
          return;
        }
        if (all.has("y") || all.has("t") || all.has("r") || all.has("θ")) throw new MathError("needEq");
        const g = compile(p.lhs, curveCtx);
        kinds[i] = all.has("x") ? { kind: "fx", f: (x) => ((V.x = x), g()), rel: "=" } : { kind: "value", value: g() };
        return;
      }
      const L = fv(p.lhs),
        R = fv(p.rhs!);
      const isVar = (n: Node, v: string) => n.k === "v" && n.n === v;
      const rel = p.rel;
      // y = f(x) / f(x) = y
      for (const [a, b, r] of [
        [p.lhs, p.rhs!, rel],
        [p.rhs!, p.lhs, flip(rel)],
      ] as [Node, Node, Rel][]) {
        const bv = a === p.lhs ? R : L;
        if (isVar(a, "y") && !bv.has("y") && !bv.has("r") && !bv.has("θ") && !bv.has("t")) {
          const g = compile(b, curveCtx);
          kinds[i] = { kind: "fx", f: (x) => ((V.x = x), g()), rel: r };
          return;
        }
        if (isVar(a, "x") && !bv.has("x") && !bv.has("r") && !bv.has("θ") && !bv.has("t")) {
          const g = compile(b, curveCtx);
          kinds[i] = { kind: "fy", f: (y) => ((V.y = y), g()), rel: r };
          return;
        }
        if (isVar(a, "r") && r === "=" && !bv.has("x") && !bv.has("y") && !bv.has("r") && !bv.has("t")) {
          const g = compile(b, curveCtx);
          kinds[i] = { kind: "polar", f: (th) => ((V.th = th), g()) };
          return;
        }
      }
      if (all.has("t")) throw new MathError("tOnlyParam");
      // implicit in x, y (r and θ allowed: r = sqrt(x²+y²), θ = atan2(y, x))
      const usesPolar = all.has("r") || all.has("θ");
      const polCtx: Ctx = usesPolar
        ? {
            ...curveCtx,
            v: (n) => (n === "r" ? () => Math.hypot(V.x, V.y) : n === "θ" ? () => (deg ? Math.atan2(V.y, V.x) / D2R : Math.atan2(V.y, V.x)) : curveCtx.v(n)),
          }
        : curveCtx;
      const a = compile(p.lhs, polCtx),
        b = compile(p.rhs!, polCtx);
      if (!all.has("x") && !all.has("y") && !usesPolar) {
        throw new MathError("noVars");
      }
      kinds[i] = { kind: "implicit", F: (x, y) => ((V.x = x), (V.y = y), a() - b()), rel };
    } catch (e) {
      const me = e instanceof MathError ? e : new MathError("syntax");
      kinds[i] = { kind: "error", code: me.code, arg: me.arg, missing: me.code === "undef" ? [me.arg] : undefined };
    }
  });
  return { kinds, values };
}

/** Short number for labels: up to `digits` significant digits, no trailing zeros, no "-0". */
export function fmtNum(v: number, digits = 6) {
  if (!Number.isFinite(v)) return v > 0 ? "∞" : v < 0 ? "-∞" : "undefined";
  if (Math.abs(v) < 1e-12) return "0";
  const a = Math.abs(v);
  if (a >= 1e7 || a < 1e-5) {
    const [m, e] = v.toExponential(digits - 2).split("e");
    return `${m.replace(/\.?0+$/, "")}×10^${Number(e)}`;
  }
  const s = v.toPrecision(digits);
  return s.includes(".") ? s.replace(/\.?0+$/, "") : s;
}
