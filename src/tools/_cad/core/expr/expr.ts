// Expressions for every numeric field and parameter (plan 2.2, 2.7): "120 mm", "width / 2 + 3", "atan(h / w)".
// Our own small Pratt parser, no eval. Values carry a dimension so "10 mm + 2 in" works and "10 mm + 30 deg" is an
// error. Lengths are computed in millimetres and angles in degrees, then converted to the field's unit.
//
// Rules
// - A bare number has no unit. In a sum with a length (or angle) it is read in the document unit (or degrees):
//   "width / 2 + 3" in an mm document adds 3 mm. A field's final unitless result is read the same way.
// - Units follow a number literal or a closing parenthesis: "120 mm", "(a + b) in", "30deg".
// - Multiplying two lengths gives an area, which is an error in a length field (as is anything not a length).
// - Trig functions take angles; a bare number is read in degrees. Inverse trig returns degrees.
// - Identifiers are params (case-sensitive) plus the constants pi and e.
import type { Units } from "../doc/schema";

export type FieldKind = "length" | "angle" | "none";

/** Dimension: exponent of length and of angle. {0,0} = unitless. */
type Dim = { l: number; a: number };
export type Quantity = { v: number; d: Dim };

export class ExprError extends Error {
  constructor(
    message: string,
    /** Character offset in the source where the problem starts. */
    readonly pos: number,
    /** Stable code for the UI string lookup. */
    readonly code: ExprErrorCode,
    readonly detail?: string,
  ) {
    super(message);
  }
}
export type ExprErrorCode = "empty" | "syntax" | "unknownName" | "unknownUnit" | "unknownFn" | "args" | "units" | "divZero" | "domain" | "cycle" | "notFinite";

const LENGTH_MM: Record<string, number> = { mm: 1, cm: 10, m: 1000, in: 25.4, inch: 25.4, ft: 304.8, um: 0.001 };
const ANGLE_DEG: Record<string, number> = { deg: 1, "°": 1, rad: 180 / Math.PI, turn: 360 };
export const DOC_UNIT_MM: Record<Units, number> = { mm: 1, cm: 10, m: 1000, in: 25.4 };

/* ------------------------------------------------------------------ lexer */

type Tok =
  | { k: "num"; v: number; p: number }
  | { k: "id"; v: string; p: number }
  | { k: "op"; v: string; p: number }
  | { k: "end"; p: number };

function lex(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/u.test(c)) {
      i++;
      continue;
    }
    if (/[0-9.]/u.test(c)) {
      const m = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/u.exec(src.slice(i));
      if (!m) throw new ExprError("bad number", i, "syntax");
      out.push({ k: "num", v: Number(m[0]), p: i });
      i += m[0].length;
      continue;
    }
    if (/[A-Za-z_°]/u.test(c)) {
      const m = /^(?:[A-Za-z_][A-Za-z0-9_]*|°)/u.exec(src.slice(i))!;
      out.push({ k: "id", v: m[0], p: i });
      i += m[0].length;
      continue;
    }
    if ("+-*/^(),".includes(c)) {
      out.push({ k: "op", v: c, p: i });
      i++;
      continue;
    }
    if (c === "×" || c === "−" || c === "÷") {
      out.push({ k: "op", v: c === "×" ? "*" : c === "−" ? "-" : "/", p: i });
      i++;
      continue;
    }
    throw new ExprError(`unexpected "${c}"`, i, "syntax", c);
  }
  out.push({ k: "end", p: src.length });
  return out;
}

/* ------------------------------------------------------------------ AST */

export type Ast =
  | { t: "num"; v: number; p: number }
  | { t: "unit"; e: Ast; u: string; p: number }
  | { t: "id"; name: string; p: number }
  | { t: "neg"; e: Ast; p: number }
  | { t: "bin"; op: "+" | "-" | "*" | "/" | "^"; a: Ast; b: Ast; p: number }
  | { t: "call"; fn: string; args: Ast[]; p: number };

const isUnit = (s: string) => s in LENGTH_MM || s in ANGLE_DEG;

export function parseExpr(src: string): Ast {
  if (!src.trim()) throw new ExprError("empty", 0, "empty");
  const toks = lex(src);
  let i = 0;
  const peek = () => toks[i];
  const next = () => toks[i++];
  const expectOp = (v: string) => {
    const t = next();
    if (t.k !== "op" || t.v !== v) throw new ExprError(`expected "${v}"`, t.p, "syntax", v);
  };

  const BP: Record<string, number> = { "+": 10, "-": 10, "*": 20, "/": 20, "^": 30 };

  function postfixUnit(e: Ast): Ast {
    const t = peek();
    if (t.k === "id" && isUnit(t.v)) {
      next();
      return { t: "unit", e, u: t.v, p: t.p };
    }
    return e;
  }

  function prefix(): Ast {
    const t = next();
    if (t.k === "num") return postfixUnit({ t: "num", v: t.v, p: t.p });
    if (t.k === "op" && t.v === "-") return { t: "neg", e: expr(25), p: t.p };
    if (t.k === "op" && t.v === "+") return expr(25);
    if (t.k === "op" && t.v === "(") {
      const e = expr(0);
      expectOp(")");
      return postfixUnit(e);
    }
    if (t.k === "id") {
      if (isUnit(t.v)) throw new ExprError(`unit "${t.v}" needs a number before it`, t.p, "syntax", t.v);
      const n = peek();
      if (n.k === "op" && n.v === "(") {
        next();
        const args: Ast[] = [];
        if (!(peek().k === "op" && (peek() as { v: string }).v === ")")) {
          for (;;) {
            args.push(expr(0));
            const s = peek();
            if (s.k === "op" && s.v === ",") {
              next();
              continue;
            }
            break;
          }
        }
        expectOp(")");
        return postfixUnit({ t: "call", fn: t.v, args, p: t.p });
      }
      return { t: "id", name: t.v, p: t.p };
    }
    if (t.k === "end") throw new ExprError("unexpected end", t.p, "syntax");
    throw new ExprError(`unexpected "${(t as { v: string }).v}"`, t.p, "syntax", (t as { v: string }).v);
  }

  function expr(minBp: number): Ast {
    let left = prefix();
    for (;;) {
      const t = peek();
      if (t.k === "end") break;
      if (t.k === "op" && t.v in BP) {
        const bp = BP[t.v];
        if (bp < minBp || (bp === minBp && t.v !== "^")) break;
        next();
        // ^ is right-associative.
        const right = expr(t.v === "^" ? bp : bp + 1);
        left = { t: "bin", op: t.v as "+", a: left, b: right, p: t.p };
        continue;
      }
      // Implicit multiplication is not allowed ("2 width"): say so clearly.
      if (t.k === "num" || t.k === "id" || (t.k === "op" && t.v === "(")) throw new ExprError("missing operator", t.p, "syntax");
      break;
    }
    return left;
  }

  const ast = expr(0);
  const end = peek();
  if (end.k !== "end") throw new ExprError("unexpected input", end.p, "syntax");
  return ast;
}

/** Param names an expression refers to (constants and functions excluded). Throws on syntax errors. */
export function identifiers(src: string): string[] {
  const out = new Set<string>();
  const walk = (a: Ast) => {
    if (a.t === "id") {
      if (!(a.name in CONSTS)) out.add(a.name);
    } else if (a.t === "unit" || a.t === "neg") walk(a.e);
    else if (a.t === "bin") {
      walk(a.a);
      walk(a.b);
    } else if (a.t === "call") a.args.forEach(walk);
  };
  walk(parseExpr(src));
  return [...out];
}

/** Like identifiers(), but returns [] for unparsable input (dependency scans must not throw). */
export function identifiersSafe(src: string): string[] {
  try {
    return identifiers(src);
  } catch {
    return [];
  }
}

/* ------------------------------------------------------------------ evaluation */

const CONSTS: Record<string, number> = { pi: Math.PI, PI: Math.PI, e: Math.E };
const NONE: Dim = { l: 0, a: 0 };
const LEN: Dim = { l: 1, a: 0 };
const ANG: Dim = { l: 0, a: 1 };
const same = (x: Dim, y: Dim) => x.l === y.l && x.a === y.a;
const unitless = (d: Dim) => d.l === 0 && d.a === 0;

export type Scope = {
  /** Param name -> quantity. */
  vars: Record<string, Quantity>;
  /** Document unit: bare numbers next to lengths are read in it. */
  docUnits: Units;
};

function adopt(q: Quantity, d: Dim, docUnits: Units): Quantity {
  if (!unitless(q.d) || unitless(d)) return q;
  if (same(d, LEN)) return { v: q.v * DOC_UNIT_MM[docUnits], d: LEN };
  if (same(d, ANG)) return { v: q.v, d: ANG };
  return { v: q.v, d };
}

const toRad = (q: Quantity, p: number, fn: string) => {
  if (!unitless(q.d) && !same(q.d, ANG)) throw new ExprError(`${fn} needs an angle`, p, "units", fn);
  return (q.v * Math.PI) / 180;
};
const plain = (q: Quantity, p: number, fn: string) => {
  if (!unitless(q.d)) throw new ExprError(`${fn} needs a plain number`, p, "units", fn);
  return q.v;
};

const FNS: Record<string, { n: [number, number]; f: (args: Quantity[], p: number, docUnits: Units) => Quantity }> = {
  sin: { n: [1, 1], f: ([x], p) => ({ v: Math.sin(toRad(x, p, "sin")), d: NONE }) },
  cos: { n: [1, 1], f: ([x], p) => ({ v: Math.cos(toRad(x, p, "cos")), d: NONE }) },
  tan: { n: [1, 1], f: ([x], p) => ({ v: Math.tan(toRad(x, p, "tan")), d: NONE }) },
  asin: { n: [1, 1], f: ([x], p) => inv(Math.asin(plain(x, p, "asin")), p) },
  acos: { n: [1, 1], f: ([x], p) => inv(Math.acos(plain(x, p, "acos")), p) },
  atan: { n: [1, 1], f: ([x], p) => inv(Math.atan(plain(x, p, "atan")), p) },
  atan2: {
    n: [2, 2],
    f: ([y, x], p, du) => {
      const [a, b] = [adopt(y, x.d, du), adopt(x, y.d, du)];
      if (!same(a.d, b.d)) throw new ExprError("atan2 needs matching units", p, "units", "atan2");
      return inv(Math.atan2(a.v, b.v), p);
    },
  },
  sqrt: {
    n: [1, 1],
    f: ([x], p) => {
      if (x.v < 0) throw new ExprError("square root of a negative number", p, "domain", "sqrt");
      if (x.d.l % 2 !== 0 || x.d.a % 2 !== 0) throw new ExprError("sqrt needs an area or a plain number", p, "units", "sqrt");
      return { v: Math.sqrt(x.v), d: { l: x.d.l / 2, a: x.d.a / 2 } };
    },
  },
  abs: { n: [1, 1], f: ([x]) => ({ v: Math.abs(x.v), d: x.d }) },
  round: { n: [1, 1], f: ([x]) => ({ v: Math.round(x.v), d: x.d }) },
  floor: { n: [1, 1], f: ([x]) => ({ v: Math.floor(x.v), d: x.d }) },
  ceil: { n: [1, 1], f: ([x]) => ({ v: Math.ceil(x.v), d: x.d }) },
  exp: { n: [1, 1], f: ([x], p) => ({ v: Math.exp(plain(x, p, "exp")), d: NONE }) },
  ln: {
    n: [1, 1],
    f: ([x], p) => {
      const v = plain(x, p, "ln");
      if (v <= 0) throw new ExprError("log of zero or a negative number", p, "domain", "ln");
      return { v: Math.log(v), d: NONE };
    },
  },
  log: {
    n: [1, 1],
    f: ([x], p) => {
      const v = plain(x, p, "log");
      if (v <= 0) throw new ExprError("log of zero or a negative number", p, "domain", "log");
      return { v: Math.log10(v), d: NONE };
    },
  },
  min: { n: [1, 99], f: (xs, p, du) => pick(xs, p, du, "min", Math.min) },
  max: { n: [1, 99], f: (xs, p, du) => pick(xs, p, du, "max", Math.max) },
};

function inv(rad: number, p: number): Quantity {
  if (!Number.isFinite(rad)) throw new ExprError("value out of range", p, "domain");
  return { v: (rad * 180) / Math.PI, d: ANG };
}
function pick(xs: Quantity[], p: number, du: Units, fn: string, f: (...n: number[]) => number): Quantity {
  const d = xs.find((x) => !unitless(x.d))?.d ?? NONE;
  const ys = xs.map((x) => adopt(x, d, du));
  if (!ys.every((y) => same(y.d, d))) throw new ExprError(`${fn} needs matching units`, p, "units", fn);
  return { v: f(...ys.map((y) => y.v)), d };
}

export function evalAst(a: Ast, scope: Scope): Quantity {
  const du = scope.docUnits;
  switch (a.t) {
    case "num":
      return { v: a.v, d: NONE };
    case "unit": {
      const q = evalAst(a.e, scope);
      if (!unitless(q.d)) throw new ExprError(`"${a.u}" applied to a value that already has a unit`, a.p, "units", a.u);
      if (a.u in LENGTH_MM) return { v: q.v * LENGTH_MM[a.u], d: LEN };
      return { v: q.v * ANGLE_DEG[a.u], d: ANG };
    }
    case "id": {
      if (a.name in scope.vars) return scope.vars[a.name];
      if (a.name in CONSTS) return { v: CONSTS[a.name], d: NONE };
      throw new ExprError(`unknown name "${a.name}"`, a.p, "unknownName", a.name);
    }
    case "neg": {
      const q = evalAst(a.e, scope);
      return { v: -q.v, d: q.d };
    }
    case "call": {
      const fn = FNS[a.fn];
      if (!fn) throw new ExprError(`unknown function "${a.fn}"`, a.p, "unknownFn", a.fn);
      if (a.args.length < fn.n[0] || a.args.length > fn.n[1]) throw new ExprError(`${a.fn} takes ${fn.n[0] === fn.n[1] ? fn.n[0] : `${fn.n[0]}+`} argument(s)`, a.p, "args", a.fn);
      return fn.f(a.args.map((x) => evalAst(x, scope)), a.p, du);
    }
    case "bin": {
      let x = evalAst(a.a, scope);
      let y = evalAst(a.b, scope);
      switch (a.op) {
        case "+":
        case "-": {
          x = adopt(x, y.d, du);
          y = adopt(y, x.d, du);
          if (!same(x.d, y.d)) throw new ExprError("units don't match", a.p, "units");
          return { v: a.op === "+" ? x.v + y.v : x.v - y.v, d: x.d };
        }
        case "*":
          return { v: x.v * y.v, d: { l: x.d.l + y.d.l, a: x.d.a + y.d.a } };
        case "/":
          if (y.v === 0) throw new ExprError("division by zero", a.p, "divZero");
          return { v: x.v / y.v, d: { l: x.d.l - y.d.l, a: x.d.a - y.d.a } };
        case "^": {
          const e = plain(y, a.b.p, "^");
          const v = Math.pow(x.v, e);
          if (!Number.isFinite(v)) throw new ExprError("value out of range", a.p, "domain");
          return { v, d: { l: x.d.l * e, a: x.d.a * e } };
        }
      }
    }
  }
}

/**
 * Evaluate a field's expression to a number in the field's unit: lengths in the document unit, angles in degrees,
 * plain numbers as is. Throws ExprError.
 */
export function evalField(src: string, kind: FieldKind, scope: Scope): number {
  const q = evalAst(parseExpr(src), scope);
  return toField(q, kind, scope.docUnits, 0);
}

function toField(q: Quantity, kind: FieldKind, du: Units, p: number): number {
  if (!Number.isFinite(q.v)) throw new ExprError("not a finite number", p, "notFinite");
  if (kind === "length") {
    if (unitless(q.d)) return q.v;
    if (!same(q.d, LEN)) throw new ExprError("this field needs a length", p, "units", "length");
    return q.v / DOC_UNIT_MM[du];
  }
  if (kind === "angle") {
    if (unitless(q.d) || same(q.d, ANG)) return q.v;
    throw new ExprError("this field needs an angle", p, "units", "angle");
  }
  if (!unitless(q.d)) throw new ExprError("this field needs a plain number", p, "units", "none");
  return q.v;
}

/* ------------------------------------------------------------------ parameters */

export type ParamLike = { id: string; name: string; expr: string; unit?: FieldKind };
export type ParamEval = {
  /** name -> value in field units (lengths in document units, angles in degrees). Only params that evaluated. */
  values: Record<string, number>;
  /** name -> quantity (used as the expression scope). */
  scope: Record<string, Quantity>;
  /** param id -> error. */
  errors: Record<string, ExprError>;
  /** Evaluation order (param ids). */
  order: string[];
};

export const NAME_RE = /^[A-Za-z_][A-Za-z0-9_]*$/u;
const RESERVED = new Set([...Object.keys(CONSTS), ...Object.keys(FNS), ...Object.keys(LENGTH_MM), ...Object.keys(ANGLE_DEG)]);

/** "" when the name is usable, otherwise an error code: "syntax" | "reserved" | "duplicate". */
export function checkParamName(name: string, others: string[]): "" | "syntax" | "reserved" | "duplicate" {
  if (!NAME_RE.test(name)) return "syntax";
  if (RESERVED.has(name)) return "reserved";
  if (others.includes(name)) return "duplicate";
  return "";
}

/**
 * Evaluate every param in dependency order. Cycles and errors are reported per param; a param that depends on a
 * failed one fails with "unknownName" pointing at the failed name. A param's unit (length/angle/none) decides how a
 * bare number reads ("width = 120" in an mm document is 120 mm).
 */
export function evalParams(params: ParamLike[], docUnits: Units): ParamEval {
  const byName = new Map(params.map((p) => [p.name, p]));
  const deps = new Map<string, string[]>();
  const errors: Record<string, ExprError> = {};
  for (const p of params) {
    try {
      deps.set(p.id, identifiers(p.expr).filter((n) => byName.has(n)));
    } catch (e) {
      errors[p.id] = e as ExprError;
      deps.set(p.id, []);
    }
  }
  // Cycle detection (Tarjan-lite DFS colouring over names).
  const state = new Map<string, 0 | 1 | 2>();
  const order: string[] = [];
  const inCycle = new Set<string>();
  const visit = (p: ParamLike, stack: string[]) => {
    const s = state.get(p.id);
    if (s === 2) return;
    if (s === 1) {
      const from = stack.indexOf(p.id);
      for (const id of stack.slice(from)) inCycle.add(id);
      return;
    }
    state.set(p.id, 1);
    for (const n of deps.get(p.id) ?? []) visit(byName.get(n)!, [...stack, p.id]);
    state.set(p.id, 2);
    order.push(p.id);
  };
  for (const p of params) visit(p, []);
  const scope: Record<string, Quantity> = {};
  const values: Record<string, number> = {};
  const byId = new Map(params.map((p) => [p.id, p]));
  for (const id of order) {
    const p = byId.get(id)!;
    if (errors[id]) continue;
    if (inCycle.has(id)) {
      errors[id] = new ExprError("circular reference", 0, "cycle", p.name);
      continue;
    }
    try {
      let q = evalAst(parseExpr(p.expr), { vars: scope, docUnits });
      const kind = p.unit ?? "length";
      if (unitless(q.d) && kind === "length") q = { v: q.v * DOC_UNIT_MM[docUnits], d: LEN };
      if (unitless(q.d) && kind === "angle") q = { v: q.v, d: ANG };
      values[p.name] = toField(q, kind, docUnits, 0);
      scope[p.name] = q;
    } catch (e) {
      errors[id] = e instanceof ExprError ? e : new ExprError(String(e), 0, "syntax");
    }
  }
  return { values, scope, errors, order };
}

/** Format a number for a field: up to 6 significant decimals, no trailing zeros. */
export function fmtNum(v: number, digits = 4): string {
  if (!Number.isFinite(v)) return "—";
  const s = v.toFixed(digits);
  return s.includes(".") ? s.replace(/0+$/u, "").replace(/\.$/u, "") : s;
}
