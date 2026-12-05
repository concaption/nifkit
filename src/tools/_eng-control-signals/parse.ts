// Safe expression parser (no eval / Function). One grammar, two back ends:
//  - toRational: rational functions in one variable (transfer functions like "10/(s^2+2s+10)", "(s+1)(s+2)")
//  - compileReal: real functions of named variables (signals like "sin(2pi 5t) + 0.5u(t-1)")
// Supports + - * / ^, parentheses, implicit multiplication ("2s", "s(s+2)", "2pi t") and unknown run-on names
// split into known ones ("pit" -> pi t).
import { type Poly, isZero, padd, peq, pmul, pscale, ptrim } from "./poly";

export class ParseError extends Error {
  constructor(
    public code: string,
    public detail = "",
  ) {
    super(code + (detail ? ": " + detail : ""));
  }
}

type Tok = { k: "num"; v: number; p: number } | { k: "id"; v: string; p: number } | { k: "op"; v: string; p: number };
export type Node =
  | { t: "n"; v: number }
  | { t: "v"; name: string }
  | { t: "neg"; a: Node }
  | { t: "b"; op: "+" | "-" | "*" | "/" | "^"; a: Node; b: Node }
  | { t: "f"; name: string; args: Node[] };

function splitName(id: string, known: Set<string>): string[] {
  if (known.has(id)) return [id];
  // Greedy longest-prefix split into known names (with digits allowed after a known name).
  const out: string[] = [];
  let rest = id;
  while (rest) {
    let hit = "";
    for (let l = rest.length; l > 0; l--) {
      if (known.has(rest.slice(0, l))) {
        hit = rest.slice(0, l);
        break;
      }
    }
    if (!hit) return [id];
    out.push(hit);
    rest = rest.slice(hit.length);
  }
  return out;
}

function tokenize(src: string, known: Set<string>): Tok[] {
  const s = src.replace(/[−–]/g, "-").replace(/[·×]/g, "*").replace(/\*\*/g, "^").replace(/π/g, "pi");
  const out: Tok[] = [];
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    const m = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(s.slice(i));
    if (m) {
      out.push({ k: "num", v: parseFloat(m[0]), p: i });
      i += m[0].length;
      continue;
    }
    const id = /^[A-Za-z_][A-Za-z0-9_]*/.exec(s.slice(i));
    if (id) {
      for (const part of splitName(id[0], known)) out.push({ k: "id", v: part, p: i });
      i += id[0].length;
      continue;
    }
    if ("+-*/^(),".includes(ch)) {
      out.push({ k: "op", v: ch, p: i });
      i++;
      continue;
    }
    throw new ParseError("char", ch);
  }
  return out;
}

export function parseExpr(src: string, known: Set<string>, funcs: Set<string>): Node {
  if (!src.trim()) throw new ParseError("empty");
  const toks = tokenize(src, known);
  let i = 0;
  const peek = () => toks[i];
  const isOp = (v: string) => toks[i]?.k === "op" && toks[i].v === v;
  const expect = (v: string) => {
    if (!isOp(v)) throw new ParseError("expected", v);
    i++;
  };
  function expr(): Node {
    let a = term();
    while (isOp("+") || isOp("-")) {
      const op = toks[i++].v as "+" | "-";
      a = { t: "b", op, a, b: term() };
    }
    return a;
  }
  function term(): Node {
    let a = unary();
    for (;;) {
      if (isOp("*") || isOp("/")) {
        const op = toks[i++].v as "*" | "/";
        a = { t: "b", op, a, b: unary() };
      } else if (peek() && (peek().k === "num" || peek().k === "id" || isOp("("))) {
        a = { t: "b", op: "*", a, b: power() };
      } else return a;
    }
  }
  function unary(): Node {
    if (isOp("-")) {
      i++;
      return { t: "neg", a: unary() };
    }
    if (isOp("+")) {
      i++;
      return unary();
    }
    return power();
  }
  function power(): Node {
    const a = atom();
    if (isOp("^")) {
      i++;
      return { t: "b", op: "^", a, b: unary() };
    }
    return a;
  }
  function atom(): Node {
    const tk = peek();
    if (!tk) throw new ParseError("end");
    if (tk.k === "num") {
      i++;
      return { t: "n", v: tk.v };
    }
    if (tk.k === "id") {
      i++;
      if (funcs.has(tk.v) && isOp("(")) {
        i++;
        const args = [expr()];
        while (isOp(",")) {
          i++;
          args.push(expr());
        }
        expect(")");
        return { t: "f", name: tk.v, args };
      }
      return { t: "v", name: tk.v };
    }
    if (isOp("(")) {
      i++;
      const e = expr();
      expect(")");
      return e;
    }
    throw new ParseError("unexpected", tk.v as string);
  }
  const root = expr();
  if (i < toks.length) throw new ParseError("unexpected", String(toks[i].v));
  return root;
}

/* ---------- Rational back end ---------- */

export type Rat = { n: Poly; d: Poly };
const rc = (v: number): Rat => ({ n: [v], d: [1] });
function radd(a: Rat, b: Rat): Rat {
  if (peq(a.d, b.d)) return { n: padd(a.n, b.n), d: a.d };
  return { n: padd(pmul(a.n, b.d), pmul(b.n, a.d)), d: pmul(a.d, b.d) };
}
const rmul = (a: Rat, b: Rat): Rat => ({ n: pmul(a.n, b.n), d: pmul(a.d, b.d) });
function rdiv(a: Rat, b: Rat): Rat {
  if (isZero(ptrim(b.n))) throw new ParseError("divZero");
  return { n: pmul(a.n, b.d), d: pmul(a.d, b.n) };
}
const isConst = (r: Rat) => ptrim(r.n).length === 1 && ptrim(r.d).length === 1;

/** Cancel common factors of s (trailing zeros) and make the result tidy. */
export function ratTidy(r: Rat): Rat {
  let n = ptrim(r.n), d = ptrim(r.d);
  while (n.length > 1 && d.length > 1 && n[n.length - 1] === 0 && d[d.length - 1] === 0) {
    n = n.slice(0, -1);
    d = d.slice(0, -1);
  }
  if (isZero(n)) return { n: [0], d: [1] };
  return { n, d };
}

const CONSTS: Record<string, number> = { pi: Math.PI };

export function toRational(src: string, v = "s", consts: Record<string, number> = {}): Rat {
  const all = { ...CONSTS, ...consts };
  const known = new Set([v, ...Object.keys(all)]);
  const node = parseExpr(src, known, new Set());
  const ev = (nd: Node): Rat => {
    switch (nd.t) {
      case "n":
        return rc(nd.v);
      case "v":
        if (nd.name === v) return { n: [1, 0], d: [1] };
        if (nd.name in all) return rc(all[nd.name]);
        throw new ParseError("name", nd.name);
      case "neg": {
        const a = ev(nd.a);
        return { n: pscale(a.n, -1), d: a.d };
      }
      case "f":
        throw new ParseError("name", nd.name);
      case "b": {
        const a = ev(nd.a);
        if (nd.op === "^") {
          const b = ev(nd.b);
          if (!isConst(b)) throw new ParseError("exponent");
          const e = ptrim(b.n)[0] / ptrim(b.d)[0];
          if (!Number.isInteger(e) || Math.abs(e) > 60) throw new ParseError("exponent");
          if (isConst(a)) return rc((ptrim(a.n)[0] / ptrim(a.d)[0]) ** e);
          let r = rc(1);
          for (let k = 0; k < Math.abs(e); k++) r = rmul(r, a);
          return e < 0 ? rdiv(rc(1), r) : r;
        }
        const b = ev(nd.b);
        if (nd.op === "+") return radd(a, b);
        if (nd.op === "-") return radd(a, { n: pscale(b.n, -1), d: b.d });
        if (nd.op === "*") return rmul(a, b);
        return rdiv(a, b);
      }
    }
  };
  const r = ratTidy(ev(node));
  if (!r.n.every(Number.isFinite) || !r.d.every(Number.isFinite)) throw new ParseError("notFinite");
  return r;
}

/** "1 3 2", "[1, 3, 2]", "1,3,2" -> coefficient list, or null when it is not a plain list. */
export function coefList(src: string): Poly | null {
  const s = src.trim().replace(/^\[|\]$/g, "").trim();
  const parts = s.split(/[\s,;]+/).filter(Boolean);
  if (parts.length < 2) return null;
  const vals = parts.map((p) => (/^[-+]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(p) ? parseFloat(p) : NaN));
  return vals.every(Number.isFinite) ? vals : null;
}

/** A coefficient list or an expression in `v`. */
export function parseRat(src: string, v = "s", consts: Record<string, number> = {}): Rat {
  const l = coefList(src);
  if (l) return { n: ptrim(l), d: [1] };
  return toRational(src, v, consts);
}

/** A polynomial (coefficient list or polynomial expression). */
export function parsePoly(src: string, v = "s", consts: Record<string, number> = {}): Poly {
  const r = parseRat(src, v, consts);
  const d = ptrim(r.d);
  if (d.length !== 1) throw new ParseError("notPoly");
  return ptrim(pscale(r.n, 1 / d[0]));
}

/* ---------- Real-function back end ---------- */

const F1: Record<string, (x: number) => number> = {
  sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan,
  sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh, exp: Math.exp, ln: Math.log, log: Math.log,
  log10: Math.log10, log2: Math.log2, sqrt: Math.sqrt, abs: Math.abs, sign: Math.sign,
  floor: Math.floor, ceil: Math.ceil, round: Math.round,
  u: (x) => (x >= 0 ? 1 : 0),
  step: (x) => (x >= 0 ? 1 : 0),
  rect: (x) => (Math.abs(x) <= 0.5 ? 1 : 0),
  tri: (x) => Math.max(0, 1 - Math.abs(x)),
  sinc: (x) => (x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x)),
  square: (x) => (((x % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) < Math.PI ? 1 : -1),
  sawtooth: (x) => ((((x % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) / Math.PI) - 1,
  triangle: (x) => {
    const p = (((x % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) / (2 * Math.PI);
    return p < 0.5 ? 4 * p - 1 : 3 - 4 * p;
  },
};
const F2: Record<string, (a: number, b: number) => number> = {
  atan2: Math.atan2,
  pow: Math.pow,
  mod: (a, b) => ((a % b) + b) % b,
};
const FN: Record<string, (...a: number[]) => number> = { min: Math.min, max: Math.max };
export const FUNC_NAMES = [...Object.keys(F1), ...Object.keys(F2), ...Object.keys(FN)];

/** Compile to a closure of the given variables, e.g. compileReal("sin(2pi t)", ["t"])([0.25]) = 1. */
export function compileReal(src: string, vars: string[], consts: Record<string, number> = {}): (x: number[]) => number {
  const all: Record<string, number> = { pi: Math.PI, e: Math.E, tau: 2 * Math.PI, ...consts };
  const funcs = new Set(FUNC_NAMES);
  const known = new Set([...vars, ...Object.keys(all), ...FUNC_NAMES]);
  const node = parseExpr(src, known, funcs);
  type Fn = (x: number[]) => number;
  const comp = (nd: Node): Fn => {
    switch (nd.t) {
      case "n": {
        const v = nd.v;
        return () => v;
      }
      case "v": {
        const k = vars.indexOf(nd.name);
        if (k >= 0) return (x) => x[k];
        if (nd.name in all) {
          const v = all[nd.name];
          return () => v;
        }
        throw new ParseError("name", nd.name);
      }
      case "neg": {
        const a = comp(nd.a);
        return (x) => -a(x);
      }
      case "b": {
        const a = comp(nd.a), b = comp(nd.b);
        switch (nd.op) {
          case "+": return (x) => a(x) + b(x);
          case "-": return (x) => a(x) - b(x);
          case "*": return (x) => a(x) * b(x);
          case "/": return (x) => a(x) / b(x);
          default: return (x) => Math.pow(a(x), b(x));
        }
      }
      case "f": {
        const args = nd.args.map(comp);
        if (nd.name in F1) {
          if (args.length !== 1) throw new ParseError("args", nd.name);
          const f = F1[nd.name], a = args[0];
          return (x) => f(a(x));
        }
        if (nd.name in F2) {
          if (args.length !== 2) throw new ParseError("args", nd.name);
          const f = F2[nd.name], [a, b] = args;
          return (x) => f(a(x), b(x));
        }
        const f = FN[nd.name];
        return (x) => f(...args.map((g) => g(x)));
      }
    }
  };
  return comp(node);
}
