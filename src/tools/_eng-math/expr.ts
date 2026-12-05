// Safe math expression parser for user functions: no eval, no Function constructor.
// Grammar: + - * / ^ (right associative), unary minus, implicit multiplication (2x, 3(x+1), x sin(x)),
// postfix !, functions with parentheses (or a single following term: sin x), constants pi and e.
// compile() turns the tree into closures; derive() gives a symbolic derivative; show() prints it back.

export type Node =
  | { k: "num"; v: number }
  | { k: "var"; n: string }
  | { k: "neg"; a: Node }
  | { k: "bin"; op: "+" | "-" | "*" | "/" | "^"; a: Node; b: Node }
  | { k: "call"; f: string; args: Node[] };

const F1: Record<string, (x: number) => number> = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  sec: (x) => 1 / Math.cos(x),
  csc: (x) => 1 / Math.sin(x),
  cot: (x) => 1 / Math.tan(x),
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
  sinh: Math.sinh,
  cosh: Math.cosh,
  tanh: Math.tanh,
  asinh: Math.asinh,
  acosh: Math.acosh,
  atanh: Math.atanh,
  exp: Math.exp,
  ln: Math.log,
  log: Math.log10,
  log10: Math.log10,
  log2: Math.log2,
  sqrt: Math.sqrt,
  cbrt: Math.cbrt,
  abs: Math.abs,
  sign: Math.sign,
  floor: Math.floor,
  ceil: Math.ceil,
  round: Math.round,
  fact: factorial,
  gamma: gammaFn,
};
const ALIAS: Record<string, string> = { arcsin: "asin", arccos: "acos", arctan: "atan", sgn: "sign", lg: "log10" };
const FN: Record<string, (...a: number[]) => number> = {
  min: Math.min,
  max: Math.max,
  pow: Math.pow,
  atan2: Math.atan2,
  hypot: Math.hypot,
  mod: (a, b) => ((a % b) + b) % b,
  logb: (x, b) => Math.log(x) / Math.log(b),
};
const CONST: Record<string, number> = { pi: Math.PI, π: Math.PI, e: Math.E, tau: 2 * Math.PI };

export const FUNCTION_NAMES = [...Object.keys(F1), ...Object.keys(FN)];

function gammaFn(x: number): number {
  if (x < 0.5) return Math.PI / (Math.sin(Math.PI * x) * gammaFn(1 - x));
  const g = 7;
  const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  x -= 1;
  let a = c[0];
  const t = x + g + 0.5;
  for (let i = 1; i < g + 2; i++) a += c[i] / (x + i);
  return Math.sqrt(2 * Math.PI) * t ** (x + 0.5) * Math.exp(-t) * a;
}
function factorial(n: number): number {
  if (Number.isInteger(n) && n >= 0 && n <= 170) {
    let r = 1;
    for (let i = 2; i <= n; i++) r *= i;
    return r;
  }
  return gammaFn(n + 1);
}

export class ExprError extends Error {
  pos: number;
  constructor(msg: string, pos: number) {
    super(msg);
    this.pos = pos;
  }
}

type Tok = { t: "num"; v: number; p: number } | { t: "id"; v: string; p: number } | { t: "op"; v: string; p: number };

function tokenize(src: string, vars: string[]): Tok[] {
  const s = src.replace(/[−–]/g, "-").replace(/[×·∙]/g, "*").replace(/÷/g, "/").replace(/\*\*/g, "^").replace(/√/g, "sqrt");
  const out: Tok[] = [];
  let i = 0;
  const known = new Set([...Object.keys(F1), ...Object.keys(FN), ...Object.keys(ALIAS), ...Object.keys(CONST), ...vars]);
  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    const num = /^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(s.slice(i));
    if (num) {
      // "2e" followed by non-digit is 2*e: the regex only takes the exponent when digits follow.
      out.push({ t: "num", v: parseFloat(num[0]), p: i });
      i += num[0].length;
      continue;
    }
    const id = /^[A-Za-zπ_][A-Za-z0-9_]*/.exec(s.slice(i));
    if (id) {
      const word = id[0];
      if (known.has(word)) out.push({ t: "id", v: word, p: i });
      else {
        // Split run-together names: "xsin" -> x, sin; "pix" -> pi, x; "xy" -> x, y.
        let j = 0;
        while (j < word.length) {
          let found = "";
          for (let len = word.length - j; len > 0; len--) {
            const part = word.slice(j, j + len);
            if (known.has(part)) {
              found = part;
              break;
            }
          }
          if (!found && /\d/.test(word[j])) {
            const digits = /^\d+/.exec(word.slice(j))![0];
            out.push({ t: "num", v: parseFloat(digits), p: i + j });
            j += digits.length;
            continue;
          }
          if (!found) throw new ExprError(`unknown:${word.slice(j)}`, i + j);
          out.push({ t: "id", v: found, p: i + j });
          j += found.length;
        }
      }
      i += word.length;
      continue;
    }
    if ("+-*/^(),!|".includes(ch)) {
      out.push({ t: "op", v: ch === "|" ? "|" : ch, p: i });
      i++;
      continue;
    }
    if (ch === "[" || ch === "{") {
      out.push({ t: "op", v: "(", p: i });
      i++;
      continue;
    }
    if (ch === "]" || ch === "}") {
      out.push({ t: "op", v: ")", p: i });
      i++;
      continue;
    }
    throw new ExprError(`char:${ch}`, i);
  }
  return out;
}

export function parse(src: string, vars: string[] = ["x"]): Node {
  const toks = tokenize(src, vars);
  if (!toks.length) throw new ExprError("empty", 0);
  let i = 0;
  let absDepth = 0;
  const peek = () => toks[i];
  const isOp = (v: string) => peek()?.t === "op" && peek().v === v;
  const expect = (v: string) => {
    if (!isOp(v)) throw new ExprError(`expected:${v}`, peek()?.p ?? src.length);
    i++;
  };
  const startsTerm = () => {
    const t = peek();
    if (!t) return false;
    if (t.t === "num" || t.t === "id") return true;
    if (t.t === "op" && t.v === "(") return true;
    if (t.t === "op" && t.v === "|" && absDepth === 0) return true;
    return false;
  };

  function expr(): Node {
    let a = term();
    while (isOp("+") || isOp("-")) {
      const op = toks[i++].v as "+" | "-";
      a = { k: "bin", op, a, b: term() };
    }
    return a;
  }
  function term(): Node {
    let a = unary();
    for (;;) {
      if (isOp("*") || isOp("/")) {
        const op = toks[i++].v as "*" | "/";
        a = { k: "bin", op, a, b: unary() };
      } else if (startsTerm()) {
        a = { k: "bin", op: "*", a, b: power() };
      } else break;
    }
    return a;
  }
  function unary(): Node {
    if (isOp("-")) {
      i++;
      return { k: "neg", a: unary() };
    }
    if (isOp("+")) {
      i++;
      return unary();
    }
    return power();
  }
  function power(): Node {
    const base = postfix();
    if (isOp("^")) {
      i++;
      return { k: "bin", op: "^", a: base, b: unary() };
    }
    return base;
  }
  function postfix(): Node {
    let a = atom();
    while (isOp("!")) {
      i++;
      a = { k: "call", f: "fact", args: [a] };
    }
    return a;
  }
  function atom(): Node {
    const t = peek();
    if (!t) throw new ExprError("end", src.length);
    if (t.t === "num") {
      i++;
      return { k: "num", v: t.v };
    }
    if (t.t === "op" && t.v === "(") {
      i++;
      const e = expr();
      expect(")");
      return e;
    }
    if (t.t === "op" && t.v === "|") {
      i++;
      absDepth++;
      const e = expr();
      absDepth--;
      expect("|");
      return { k: "call", f: "abs", args: [e] };
    }
    if (t.t === "id") {
      i++;
      const name = ALIAS[t.v] ?? t.v;
      if (vars.includes(name)) return { k: "var", n: name };
      if (name in CONST) return { k: "num", v: CONST[name] };
      if (name in F1 || name in FN) {
        let args: Node[];
        if (isOp("(")) {
          i++;
          args = [expr()];
          while (isOp(",")) {
            i++;
            args.push(expr());
          }
          expect(")");
        } else if (name in F1 && (isOp("^") || startsTerm())) {
          // sin^2 x -> (sin x)^2
          if (isOp("^")) {
            i++;
            const ex = unary();
            const arg = power();
            return { k: "bin", op: "^", a: { k: "call", f: name, args: [arg] }, b: ex };
          }
          args = [power()];
        } else throw new ExprError(`expected:(`, peek()?.p ?? src.length);
        if (name in F1 && args.length !== 1) throw new ExprError(`args:${name}`, t.p);
        if (name in FN && name !== "min" && name !== "max" && name !== "hypot" && args.length !== 2) throw new ExprError(`args:${name}`, t.p);
        return { k: "call", f: name, args };
      }
      throw new ExprError(`unknown:${t.v}`, t.p);
    }
    throw new ExprError(`unexpected:${t.v}`, t.p);
  }

  const e = expr();
  if (i < toks.length) throw new ExprError(`unexpected:${(toks[i] as Tok).v}`, toks[i].p);
  return e;
}

export function compile(n: Node, vars: string[] = ["x"]): (...args: number[]) => number {
  const idx = (name: string) => vars.indexOf(name);
  const go = (n: Node): ((a: number[]) => number) => {
    switch (n.k) {
      case "num": {
        const v = n.v;
        return () => v;
      }
      case "var": {
        const j = idx(n.n);
        return (a) => a[j];
      }
      case "neg": {
        const f = go(n.a);
        return (a) => -f(a);
      }
      case "bin": {
        const f = go(n.a), g = go(n.b);
        switch (n.op) {
          case "+":
            return (a) => f(a) + g(a);
          case "-":
            return (a) => f(a) - g(a);
          case "*":
            return (a) => f(a) * g(a);
          case "/":
            return (a) => f(a) / g(a);
          case "^":
            return (a) => {
              const b = f(a), e = g(a);
              // Real odd roots of negative numbers: (-8)^(1/3) = -2.
              if (b < 0 && !Number.isInteger(e)) {
                const inv = 1 / e;
                if (Math.abs(inv - Math.round(inv)) < 1e-9 && Math.round(inv) % 2 !== 0) return -((-b) ** e);
              }
              return b ** e;
            };
        }
      }
      // falls through (unreachable)
      case "call": {
        const fs = n.args.map(go);
        if (n.f in F1) {
          const fn = F1[n.f], f0 = fs[0];
          return (a) => fn(f0(a));
        }
        const fn = FN[n.f];
        return (a) => fn(...fs.map((f) => f(a)));
      }
    }
  };
  const f = go(n);
  return (...args: number[]) => f(args);
}

/** Parse and compile in one go; throws ExprError. */
export function makeFn(src: string, vars: string[] = ["x"]) {
  const node = parse(src, vars);
  return { node, fn: compile(node, vars) };
}

// ---------- simplification and symbolic derivative ----------
const num = (v: number): Node => ({ k: "num", v });
const isNum = (n: Node, v?: number) => n.k === "num" && (v === undefined || n.v === v);

function simp(n: Node): Node {
  switch (n.k) {
    case "num":
    case "var":
      return n;
    case "neg": {
      const a = simp(n.a);
      if (a.k === "num") return num(-a.v);
      if (a.k === "neg") return a.a;
      return { k: "neg", a };
    }
    case "call": {
      const args = n.args.map(simp);
      if (args.every((a) => a.k === "num") && n.f in F1) {
        const v = F1[n.f]((args[0] as { v: number }).v);
        if (Number.isFinite(v) && Math.abs(v - Math.round(v)) < 1e-12) return num(Math.round(v));
      }
      return { k: "call", f: n.f, args };
    }
    case "bin": {
      const a = simp(n.a), b = simp(n.b);
      if (a.k === "num" && b.k === "num" && n.op !== "/" && n.op !== "^") {
        const v = n.op === "+" ? a.v + b.v : n.op === "-" ? a.v - b.v : a.v * b.v;
        return num(v);
      }
      switch (n.op) {
        case "+":
          if (isNum(a, 0)) return b;
          if (isNum(b, 0)) return a;
          if (b.k === "neg") return simp({ k: "bin", op: "-", a, b: b.a });
          if (b.k === "num" && b.v < 0) return { k: "bin", op: "-", a, b: num(-b.v) };
          break;
        case "-":
          if (isNum(b, 0)) return a;
          if (isNum(a, 0)) return simp({ k: "neg", a: b });
          if (b.k === "neg") return simp({ k: "bin", op: "+", a, b: b.a });
          break;
        case "*":
          if (isNum(a, 0) || isNum(b, 0)) return num(0);
          if (isNum(a, 1)) return b;
          if (isNum(b, 1)) return a;
          if (isNum(a, -1)) return simp({ k: "neg", a: b });
          if (isNum(b, -1)) return simp({ k: "neg", a });
          if (b.k === "num" && a.k !== "num") return simp({ k: "bin", op: "*", a: b, b: a });
          if (a.k === "num" && b.k === "bin" && b.op === "*" && b.a.k === "num") return simp({ k: "bin", op: "*", a: num(a.v * b.a.v), b: b.b });
          if (a.k === "bin" && a.op === "/" && isNum(a.a, 1)) return simp({ k: "bin", op: "/", a: b, b: a.b });
          if (b.k === "bin" && b.op === "/" && isNum(b.a, 1)) return simp({ k: "bin", op: "/", a, b: b.b });
          if (a.k === "neg") return simp({ k: "neg", a: { k: "bin", op: "*", a: a.a, b } });
          if (b.k === "neg") return simp({ k: "neg", a: { k: "bin", op: "*", a, b: b.a } });
          break;
        case "/":
          if (isNum(a, 0)) return num(0);
          if (isNum(b, 1)) return a;
          if (show(a) === show(b)) return num(1);
          if (a.k === "neg") return simp({ k: "neg", a: { k: "bin", op: "/", a: a.a, b } });
          if (a.k === "num" && b.k === "num" && Number.isInteger(a.v / b.v)) return num(a.v / b.v);
          break;
        case "^":
          if (isNum(b, 0)) return num(1);
          if (isNum(b, 1)) return a;
          if (a.k === "num" && b.k === "num" && Number.isInteger(a.v) && Number.isInteger(b.v) && b.v > 0 && b.v < 10) return num(a.v ** b.v);
          break;
      }
      return { k: "bin", op: n.op, a, b };
    }
  }
}

const B = (op: "+" | "-" | "*" | "/" | "^", a: Node, b: Node): Node => ({ k: "bin", op, a, b });
const call = (f: string, a: Node): Node => ({ k: "call", f, args: [a] });
const dependsOn = (n: Node, v: string): boolean => {
  switch (n.k) {
    case "num":
      return false;
    case "var":
      return n.n === v;
    case "neg":
      return dependsOn(n.a, v);
    case "bin":
      return dependsOn(n.a, v) || dependsOn(n.b, v);
    case "call":
      return n.args.some((a) => dependsOn(a, v));
  }
};

function d(n: Node, v: string): Node {
  switch (n.k) {
    case "num":
      return num(0);
    case "var":
      return num(n.n === v ? 1 : 0);
    case "neg":
      return { k: "neg", a: d(n.a, v) };
    case "bin": {
      const { a, b } = n;
      switch (n.op) {
        case "+":
        case "-":
          return B(n.op, d(a, v), d(b, v));
        case "*":
          return B("+", B("*", d(a, v), b), B("*", a, d(b, v)));
        case "/":
          return B("/", B("-", B("*", d(a, v), b), B("*", a, d(b, v))), B("^", b, num(2)));
        case "^":
          if (!dependsOn(b, v)) return B("*", B("*", b, B("^", a, simp(B("-", b, num(1))))), d(a, v));
          if (!dependsOn(a, v)) return B("*", B("*", n, call("ln", a)), d(b, v));
          return B("*", n, B("+", B("*", d(b, v), call("ln", a)), B("/", B("*", b, d(a, v)), a)));
      }
      break;
    }
    case "call": {
      const u = n.args[0];
      const du = d(u, v);
      const chain = (outer: Node) => B("*", outer, du);
      switch (n.f) {
        case "sin":
          return chain(call("cos", u));
        case "cos":
          return chain({ k: "neg", a: call("sin", u) });
        case "tan":
          return chain(B("^", call("sec", u), num(2)));
        case "sec":
          return chain(B("*", call("sec", u), call("tan", u)));
        case "csc":
          return chain({ k: "neg", a: B("*", call("csc", u), call("cot", u)) });
        case "cot":
          return chain({ k: "neg", a: B("^", call("csc", u), num(2)) });
        case "asin":
          return chain(B("/", num(1), call("sqrt", B("-", num(1), B("^", u, num(2))))));
        case "acos":
          return chain({ k: "neg", a: B("/", num(1), call("sqrt", B("-", num(1), B("^", u, num(2))))) });
        case "atan":
          return chain(B("/", num(1), B("+", num(1), B("^", u, num(2)))));
        case "sinh":
          return chain(call("cosh", u));
        case "cosh":
          return chain(call("sinh", u));
        case "tanh":
          return chain(B("-", num(1), B("^", call("tanh", u), num(2))));
        case "asinh":
          return chain(B("/", num(1), call("sqrt", B("+", B("^", u, num(2)), num(1)))));
        case "acosh":
          return chain(B("/", num(1), call("sqrt", B("-", B("^", u, num(2)), num(1)))));
        case "atanh":
          return chain(B("/", num(1), B("-", num(1), B("^", u, num(2)))));
        case "exp":
          return chain(n);
        case "ln":
          return chain(B("/", num(1), u));
        case "log":
        case "log10":
          return chain(B("/", num(1), B("*", u, call("ln", num(10)))));
        case "log2":
          return chain(B("/", num(1), B("*", u, call("ln", num(2)))));
        case "sqrt":
          return chain(B("/", num(1), B("*", num(2), n)));
        case "cbrt":
          return chain(B("/", num(1), B("*", num(3), B("^", n, num(2)))));
        case "abs":
          return chain(call("sign", u));
        case "sign":
        case "floor":
        case "ceil":
        case "round":
          return num(0);
      }
      throw new ExprError(`noderiv:${n.f}`, 0);
    }
  }
  return num(NaN);
}

export function derive(n: Node, v = "x"): Node {
  let r = simp(d(n, v));
  for (let k = 0; k < 3; k++) r = simp(r);
  return r;
}

const PREC: Record<string, number> = { "+": 1, "-": 1, "*": 2, "/": 2, "^": 4 };
export function show(n: Node, parent = 0, right = false): string {
  switch (n.k) {
    case "num": {
      if (n.v === Math.PI) return "pi";
      if (n.v === Math.E) return "e";
      const s = Number.isInteger(n.v) ? String(n.v) : String(+n.v.toPrecision(10));
      return n.v < 0 && parent > 0 ? `(${s})` : s;
    }
    case "var":
      return n.n;
    case "neg": {
      const s = "-" + show(n.a, 3);
      return parent >= 2 ? `(${s})` : s;
    }
    case "call":
      return `${n.f === "fact" ? "fact" : n.f}(${n.args.map((a) => show(a)).join(", ")})`;
    case "bin": {
      const p = PREC[n.op];
      // Prefer "2x" style for number * name.
      let s: string;
      if (n.op === "*" && n.a.k === "num" && n.a.v >= 0 && (n.b.k === "var" || n.b.k === "call" || (n.b.k === "bin" && n.b.op === "^" && n.b.a.k !== "num"))) s = `${show(n.a, p)}${show(n.b, p, true)}`;
      else s = `${show(n.a, p)}${n.op === "*" ? "*" : ` ${n.op} `}${show(n.b, p, true)}`.replace(/ \^ /g, "^");
      const need = p < parent || (p === parent && right && (n.op === "-" || n.op === "/" || n.op === "+" || n.op === "*")) || (n.op === "^" && parent === 4 && !right);
      return need ? `(${s})` : s;
    }
  }
}

/** Numeric derivative (central difference with step scaled to x). */
export function numDeriv(f: (x: number) => number, x: number, h?: number) {
  const s = h ?? 1e-5 * Math.max(1, Math.abs(x));
  return (f(x + s) - f(x - s)) / (2 * s);
}

/** Readable error text key + detail for an ExprError message. */
export function exprErrorParts(e: unknown): { key: string; detail: string } {
  const m = e instanceof Error ? e.message : String(e);
  const [key, ...rest] = m.split(":");
  return { key, detail: rest.join(":") };
}
