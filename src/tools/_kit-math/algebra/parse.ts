// Tokenizer + Pratt parser for school algebra: 2x^2 - 3(x+1) = 5/x, x <= 4, sqrt(2)x, |x|.
// Implicit multiplication (2x, 3(x+1), (x+1)(x-1), xy), unicode operators (², √, π, ≤, ≥, ≠, −, ×, ÷).
import { Q } from "./rational";

export type Node =
  | { k: "num"; v: Q }
  | { k: "var"; n: string }
  | { k: "const"; n: "pi" | "e" | "i" }
  | { k: "bin"; op: "+" | "-" | "*" | "/" | "^"; a: Node; b: Node; implicit?: boolean }
  | { k: "neg"; a: Node }
  | { k: "fn"; n: string; a: Node };

export type RelOp = "=" | "<" | ">" | "<=" | ">=" | "!=";
export type Relation = { lhs: Node; rhs: Node; op: RelOp };
export type Parsed = { kind: "expr"; expr: Node } | { kind: "rel"; rel: Relation } | { kind: "system"; rels: Relation[] };

export class ParseError extends Error {
  constructor(
    public code: string,
    public pos = -1,
  ) {
    super(code);
  }
}

export const FUNCS = new Set(["sqrt", "cbrt", "abs", "sin", "cos", "tan", "asin", "acos", "atan", "ln", "log", "exp", "sec", "csc", "cot"]);
const GREEK = ["alpha", "beta", "gamma", "delta", "theta", "lambda", "mu", "sigma", "phi", "omega", "rho", "tau"];

type Tok = { t: "num"; v: string; p: number } | { t: "id"; v: string; p: number } | { t: "op"; v: string; p: number };

const SUP: Record<string, string> = { "⁰": "0", "¹": "1", "²": "2", "³": "3", "⁴": "4", "⁵": "5", "⁶": "6", "⁷": "7", "⁸": "8", "⁹": "9" };

export function normalizeInput(s: string): string {
  return s
    .replace(/[−–—]/g, "-")
    .replace(/[×·∙⋅]/g, "*")
    .replace(/÷/g, "/")
    .replace(/≤|=</g, "<=")
    .replace(/≥|=>/g, ">=")
    .replace(/≠|<>/g, "!=")
    .replace(/π/g, "pi")
    .replace(/√/g, "sqrt")
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (m) => "^" + [...m].map((ch) => SUP[ch]).join(""))
    .replace(/\*\*/g, "^");
}

function tokenize(src: string): Tok[] {
  const s = normalizeInput(src);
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
      // "2e" followed by a letter is 2*e, not an exponent: the regex only takes e when digits follow.
      out.push({ t: "num", v: m[0], p: i });
      i += m[0].length;
      continue;
    }
    if (/[a-zA-Z]/.test(ch)) {
      const m = /^[a-zA-Z]+(_?\d+)?/.exec(s.slice(i))!;
      out.push({ t: "id", v: m[0], p: i });
      i += m[0].length;
      continue;
    }
    const two = s.slice(i, i + 2);
    if (two === "<=" || two === ">=" || two === "!=") {
      out.push({ t: "op", v: two, p: i });
      i += 2;
      continue;
    }
    if ("+-*/^()[]{}=<>|,;".includes(ch)) {
      out.push({ t: "op", v: ch === "[" || ch === "{" ? "(" : ch === "]" || ch === "}" ? ")" : ch, p: i });
      i++;
      continue;
    }
    throw new ParseError("badChar", i);
  }
  return out;
}

/** Split an identifier run into names: "sqrt" stays, "xy" -> x, y, "2pi" handled by the tokenizer, "theta" stays. */
function splitId(v: string): string[] {
  if (FUNCS.has(v) || v === "pi" || GREEK.includes(v) || /^[a-zA-Z]_?\d+$/.test(v)) return [v];
  const out: string[] = [];
  let rest = v;
  while (rest) {
    const f = [...FUNCS, "pi", ...GREEK].sort((a, b) => b.length - a.length).find((w) => rest.startsWith(w));
    if (f) {
      out.push(f);
      rest = rest.slice(f.length);
      continue;
    }
    const m = /^[a-zA-Z](_?\d+)?/.exec(rest)!;
    out.push(m[0]);
    rest = rest.slice(m[0].length);
  }
  return out;
}

class P {
  i = 0;
  toks: Tok[];
  constructor(toks: Tok[]) {
    // Expand identifier runs.
    const t: Tok[] = [];
    for (const k of toks) {
      if (k.t === "id") for (const n of splitId(k.v)) t.push({ t: "id", v: n, p: k.p });
      else t.push(k);
    }
    this.toks = t;
  }
  peek() {
    return this.toks[this.i];
  }
  next() {
    return this.toks[this.i++];
  }
  isOp(v: string) {
    const k = this.peek();
    return !!k && k.t === "op" && k.v === v;
  }
  expect(v: string) {
    if (!this.isOp(v)) throw new ParseError(v === ")" ? "unbalanced" : "expected", this.peek()?.p ?? -1);
    this.i++;
  }
  // expr := term (('+'|'-') term)*
  expr(): Node {
    let a = this.term();
    while (this.isOp("+") || this.isOp("-")) {
      const op = this.next().v as "+" | "-";
      a = { k: "bin", op, a, b: this.term() };
    }
    return a;
  }
  startsFactor() {
    const k = this.peek();
    if (!k) return false;
    if (k.t === "num" || k.t === "id") return true;
    return k.t === "op" && (k.v === "(" || (k.v === "|" && !this.inAbs));
  }
  inAbs = 0;
  // term := unary (('*'|'/'|implicit) unary)*
  term(): Node {
    let a = this.unary();
    for (;;) {
      if (this.isOp("*") || this.isOp("/")) {
        const op = this.next().v as "*" | "/";
        a = { k: "bin", op, a, b: this.unary() };
      } else if (this.startsFactor()) {
        a = { k: "bin", op: "*", a, b: this.power(), implicit: true };
      } else break;
    }
    return a;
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
    const base = this.atom();
    if (this.isOp("^")) {
      this.i++;
      // Right associative; allow a unary minus in the exponent: x^-2.
      const exp = this.isOp("-") ? (this.i++, { k: "neg", a: this.power() } as Node) : this.power();
      return { k: "bin", op: "^", a: base, b: exp };
    }
    return base;
  }
  atom(): Node {
    const k = this.next();
    if (!k) throw new ParseError("unexpectedEnd");
    if (k.t === "num") return { k: "num", v: Q.parse(k.v) };
    if (k.t === "id") {
      if (FUNCS.has(k.v)) {
        // sqrt x, sqrt(x), sqrt 2x (takes one power-level factor when there are no parentheses).
        let arg: Node;
        if (this.isOp("(")) {
          this.i++;
          arg = this.expr();
          this.expect(")");
        } else arg = this.power();
        return { k: "fn", n: k.v, a: arg };
      }
      if (k.v === "pi") return { k: "const", n: "pi" };
      return { k: "var", n: k.v };
    }
    if (k.v === "(") {
      const e = this.expr();
      this.expect(")");
      return e;
    }
    if (k.v === "|") {
      this.inAbs++;
      const e = this.expr();
      this.inAbs--;
      this.expect("|");
      return { k: "fn", n: "abs", a: e };
    }
    throw new ParseError(k.v === ")" ? "unbalanced" : "unexpected", k.p);
  }
}

const REL = new Set(["=", "<", ">", "<=", ">=", "!="]);

function parseOne(src: string): { kind: "expr"; expr: Node } | { kind: "rel"; rel: Relation } | { kind: "chain"; rels: Relation[] } {
  const p = new P(tokenize(src));
  if (!p.toks.length) throw new ParseError("empty");
  const first = p.expr();
  const parts: Node[] = [first];
  const ops: RelOp[] = [];
  while (p.peek() && p.peek().t === "op" && REL.has(p.peek().v)) {
    ops.push(p.next().v as RelOp);
    parts.push(p.expr());
  }
  if (p.peek()) throw new ParseError(p.peek().v === ")" ? "unbalanced" : "unexpected", p.peek().p);
  if (!ops.length) return { kind: "expr", expr: first };
  if (ops.length === 1) return { kind: "rel", rel: { lhs: parts[0], rhs: parts[1], op: ops[0] } };
  // Compound inequality a < x < b -> two relations.
  return { kind: "chain", rels: ops.map((op, i) => ({ lhs: parts[i], rhs: parts[i + 1], op })) };
}

/** Split on newlines, ';' and top-level ',' (only when every part is a relation). */
export function parse(src: string): Parsed {
  const lines = src
    .split(/[\n;]/)
    .map((s) => s.trim())
    .filter(Boolean);
  let pieces: string[] = [];
  for (const line of lines) {
    const parts: string[] = [];
    let depth = 0;
    let cur = "";
    for (const ch of line) {
      if (ch === "(" || ch === "[" || ch === "{") depth++;
      if (ch === ")" || ch === "]" || ch === "}") depth--;
      if (ch === "," && depth === 0) {
        parts.push(cur);
        cur = "";
      } else cur += ch;
    }
    parts.push(cur);
    if (parts.length > 1 && parts.every((x) => /[=<>≤≥≠]/.test(x))) pieces.push(...parts.map((x) => x.trim()));
    else pieces.push(line);
  }
  pieces = pieces.filter(Boolean);
  if (!pieces.length) throw new ParseError("empty");
  if (pieces.length === 1) {
    const r = parseOne(pieces[0]);
    if (r.kind === "chain") return { kind: "system", rels: r.rels };
    return r;
  }
  const rels: Relation[] = [];
  for (const piece of pieces) {
    const r = parseOne(piece);
    if (r.kind === "expr") throw new ParseError("systemNeedsEquations");
    if (r.kind === "chain") rels.push(...r.rels);
    else rels.push(r.rel);
  }
  return { kind: "system", rels };
}

export function varsOf(n: Node, out = new Set<string>()): Set<string> {
  if (n.k === "var") out.add(n.n);
  else if (n.k === "bin") {
    varsOf(n.a, out);
    varsOf(n.b, out);
  } else if (n.k === "neg" || n.k === "fn") varsOf(n.a, out);
  return out;
}

/* ---------------------------------------------------------------- printing */

const PREC = { "+": 1, "-": 1, "*": 2, "/": 2, neg: 3, "^": 4 } as const;
function prec(n: Node): number {
  if (n.k === "bin") return PREC[n.op];
  if (n.k === "neg") return PREC.neg;
  if (n.k === "num" && n.v.sign() < 0) return PREC.neg;
  if (n.k === "num" && !n.v.isInt()) return 2;
  return 9;
}

export const varTex = (v: string) => {
  const m = /^([a-zA-Z]+)_?(\d+)$/.exec(v);
  const base = m ? m[1] : v;
  const b = base.length > 1 ? `\\${base}` : base;
  return m ? `${b}_{${m[2]}}` : b;
};

export function nodeTex(n: Node): string {
  switch (n.k) {
    case "num":
      return n.v.toTex();
    case "var":
      return varTex(n.n);
    case "const":
      return n.n === "pi" ? "\\pi" : n.n;
    case "neg": {
      const s = nodeTex(n.a);
      return prec(n.a) <= 1 ? `-\\left(${s}\\right)` : `-${s}`;
    }
    case "fn": {
      const s = nodeTex(n.a);
      if (n.n === "sqrt") return `\\sqrt{${s}}`;
      if (n.n === "cbrt") return `\\sqrt[3]{${s}}`;
      if (n.n === "abs") return `\\left|${s}\\right|`;
      const name = ["sin", "cos", "tan", "ln", "log", "exp", "sec", "csc", "cot"].includes(n.n) ? `\\${n.n}` : `\\operatorname{${n.n}}`;
      return `${name}\\left(${s}\\right)`;
    }
    case "bin": {
      const { op, a, b } = n;
      if (op === "/") return `\\frac{${nodeTex(a)}}{${nodeTex(b)}}`;
      if (op === "^") {
        const base = prec(a) < 9 || (a.k === "num" && a.v.sign() < 0) || a.k === "fn" ? `\\left(${nodeTex(a)}\\right)` : nodeTex(a);
        return `${base}^{${nodeTex(b)}}`;
      }
      const pa = prec(a) < PREC[op] ? `\\left(${nodeTex(a)}\\right)` : nodeTex(a);
      const pbNeed = op === "-" ? prec(b) <= 1 : op === "*" ? prec(b) < 2 || prec(b) === 3 : prec(b) < PREC[op];
      const pb = pbNeed ? `\\left(${nodeTex(b)}\\right)` : nodeTex(b);
      if (op === "*") {
        // 2x, 3(x+1), x y; explicit dot between two numbers.
        const numFirst = b.k === "num" || (b.k === "bin" && b.op === "^" && b.a.k === "num") || (b.k === "neg");
        return numFirst ? `${pa} \\cdot ${pb}` : `${pa}${/[a-zA-Z}]$/.test(pa) && /^[a-zA-Z]/.test(pb) ? " " : ""}${pb}`;
      }
      return `${pa} ${op} ${pb}`;
    }
  }
}

export function nodeText(n: Node): string {
  switch (n.k) {
    case "num":
      return n.v.isInt() ? n.v.toString() : `(${n.v.toString()})`;
    case "var":
      return n.n;
    case "const":
      return n.n;
    case "neg":
      return prec(n.a) <= 1 ? `-(${nodeText(n.a)})` : `-${nodeText(n.a)}`;
    case "fn":
      return `${n.n}(${nodeText(n.a)})`;
    case "bin": {
      const { op, a, b } = n;
      const pa = prec(a) < PREC[op] || (op === "^" && prec(a) < 9) ? `(${nodeText(a)})` : nodeText(a);
      const pb = (op === "-" && prec(b) <= 1) || (op === "/" && prec(b) <= 2) || (op === "^" && prec(b) < 9) || prec(b) < PREC[op] ? `(${nodeText(b)})` : nodeText(b);
      return op === "*" ? `${pa}*${pb}` : `${pa}${op === "^" ? "^" : ` ${op} `}${pb}`;
    }
  }
}

export const relTex: Record<RelOp, string> = { "=": "=", "<": "<", ">": ">", "<=": "\\le", ">=": "\\ge", "!=": "\\ne" };
