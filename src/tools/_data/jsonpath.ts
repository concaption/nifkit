// A small JSONPath engine (Goessner syntax, RFC 9535 style filters) with no eval.
// Supports: $ . ['k'] ["k"] [n] [-n] [*] .* .. [a,b] [start:end:step] [?(<expr>)] and
// filter expressions with @ paths, literals, == != < <= > >= =~ /re/flags, && || ! and parentheses.
// Also length() on strings/arrays inside filters, e.g. [?(length(@.tags) > 1)].

import { pathJoin } from "./json";

export type Match = { path: string; value: unknown };

type Seg =
  | { k: "child"; names: (string | number)[] }
  | { k: "wild" }
  | { k: "desc"; inner: Seg }
  | { k: "slice"; start?: number; end?: number; step?: number }
  | { k: "filter"; expr: Expr };

type Expr =
  | { t: "lit"; v: unknown }
  | { t: "path"; root: "@" | "$"; segs: Seg[] }
  | { t: "re"; re: RegExp }
  | { t: "not"; e: Expr }
  | { t: "bin"; op: string; a: Expr; b: Expr }
  | { t: "fn"; name: string; args: Expr[] };

export class PathError extends Error {
  constructor(msg: string, public pos: number) {
    super(msg);
  }
}

class P {
  i = 0;
  constructor(public s: string) {}
  ws() {
    while (this.i < this.s.length && /\s/.test(this.s[this.i])) this.i++;
  }
  peek(n = 0) {
    return this.s[this.i + n];
  }
  eat(str: string) {
    this.ws();
    if (this.s.startsWith(str, this.i)) {
      this.i += str.length;
      return true;
    }
    return false;
  }
  expect(str: string) {
    if (!this.eat(str)) throw new PathError(`Expected "${str}"`, this.i);
  }
  str(): string {
    const q = this.s[this.i];
    let out = "";
    this.i++;
    while (this.i < this.s.length && this.s[this.i] !== q) {
      if (this.s[this.i] === "\\") {
        const e = this.s[this.i + 1];
        out += e === "n" ? "\n" : e === "t" ? "\t" : e;
        this.i += 2;
      } else out += this.s[this.i++];
    }
    if (this.s[this.i] !== q) throw new PathError("Unclosed string", this.i);
    this.i++;
    return out;
  }
  int(): number | undefined {
    this.ws();
    const m = /^-?\d+/.exec(this.s.slice(this.i));
    if (!m) return undefined;
    this.i += m[0].length;
    return Number(m[0]);
  }
  name(): string {
    const m = /^[^.\[\]\s()=!<>&|,]+/.exec(this.s.slice(this.i));
    if (!m) throw new PathError("Expected a key name", this.i);
    this.i += m[0].length;
    return m[0];
  }

  segments(inFilter = false): Seg[] {
    const segs: Seg[] = [];
    while (this.i < this.s.length) {
      const c = this.s[this.i];
      if (c === "." && this.s[this.i + 1] === ".") {
        this.i += 2;
        if (this.s[this.i] === "[") segs.push({ k: "desc", inner: this.bracket() });
        else if (this.s[this.i] === "*") {
          this.i++;
          segs.push({ k: "desc", inner: { k: "wild" } });
        } else segs.push({ k: "desc", inner: { k: "child", names: [this.name()] } });
      } else if (c === ".") {
        this.i++;
        if (this.s[this.i] === "*") {
          this.i++;
          segs.push({ k: "wild" });
        } else segs.push({ k: "child", names: [this.name()] });
      } else if (c === "[") segs.push(this.bracket());
      else if (inFilter) break;
      else if (/\s/.test(c)) this.i++;
      else throw new PathError(`Unexpected "${c}"`, this.i);
    }
    return segs;
  }

  bracket(): Seg {
    this.expect("[");
    this.ws();
    if (this.eat("*")) {
      this.expect("]");
      return { k: "wild" };
    }
    if (this.peek() === "?") {
      this.i++;
      this.ws();
      const paren = this.eat("(");
      const expr = this.or();
      if (paren) this.expect(")");
      this.expect("]");
      return { k: "filter", expr };
    }
    // slice or list
    const names: (string | number)[] = [];
    const save = this.i;
    const a = this.int();
    this.ws();
    if (this.peek() === ":") {
      this.i++;
      const b = this.int();
      this.ws();
      let step: number | undefined;
      if (this.peek() === ":") {
        this.i++;
        step = this.int();
      }
      this.expect("]");
      return { k: "slice", start: a, end: b, step };
    }
    this.i = save;
    while (true) {
      this.ws();
      const c = this.peek();
      if (c === "'" || c === '"') names.push(this.str());
      else {
        const n = this.int();
        if (n === undefined) {
          if (c === "*") throw new PathError("Use [*] alone", this.i);
          names.push(this.name());
        } else names.push(n);
      }
      this.ws();
      if (this.eat(",")) continue;
      this.expect("]");
      break;
    }
    return { k: "child", names };
  }

  or(): Expr {
    let a = this.and();
    while (this.eat("||")) a = { t: "bin", op: "||", a, b: this.and() };
    return a;
  }
  and(): Expr {
    let a = this.cmp();
    while (this.eat("&&")) a = { t: "bin", op: "&&", a, b: this.cmp() };
    return a;
  }
  cmp(): Expr {
    const a = this.unary();
    this.ws();
    for (const op of ["==", "!=", "<=", ">=", "=~", "<", ">", "in"]) {
      if (op === "in" ? /^in\s/.test(this.s.slice(this.i)) : this.s.startsWith(op, this.i)) {
        this.i += op.length;
        return { t: "bin", op, a, b: this.unary() };
      }
    }
    return a;
  }
  unary(): Expr {
    this.ws();
    if (this.peek() === "!" && this.peek(1) !== "=") {
      this.i++;
      return { t: "not", e: this.unary() };
    }
    return this.atom();
  }
  atom(): Expr {
    this.ws();
    const c = this.peek();
    if (c === undefined) throw new PathError("Unexpected end of expression", this.i);
    if (c === "(") {
      this.i++;
      const e = this.or();
      this.expect(")");
      return e;
    }
    if (c === "@" || c === "$") {
      this.i++;
      return { t: "path", root: c, segs: this.segments(true) };
    }
    if (c === "'" || c === '"') return { t: "lit", v: this.str() };
    if (c === "/") {
      this.i++;
      let src = "";
      while (this.i < this.s.length && this.s[this.i] !== "/") {
        if (this.s[this.i] === "\\") src += this.s[this.i++];
        src += this.s[this.i++];
      }
      if (this.s[this.i] !== "/") throw new PathError("Unclosed regex", this.i);
      this.i++;
      const fl = /^[gimsuy]*/.exec(this.s.slice(this.i))![0];
      this.i += fl.length;
      try {
        return { t: "re", re: new RegExp(src, fl.replace("g", "")) };
      } catch {
        throw new PathError("Invalid regular expression", this.i);
      }
    }
    if (c === "[") {
      // array literal for "in"
      this.i++;
      const items: unknown[] = [];
      while (!this.eat("]")) {
        const e = this.atom();
        if (e.t !== "lit") throw new PathError("Only literals in a list", this.i);
        items.push(e.v);
        this.eat(",");
      }
      return { t: "lit", v: items };
    }
    const num = /^-?\d+(\.\d+)?([eE][-+]?\d+)?/.exec(this.s.slice(this.i));
    if (num) {
      this.i += num[0].length;
      return { t: "lit", v: Number(num[0]) };
    }
    for (const [w, v] of [["true", true], ["false", false], ["null", null]] as const) {
      if (this.s.startsWith(w, this.i)) {
        this.i += w.length;
        return { t: "lit", v };
      }
    }
    const fn = /^([a-z_]+)\s*\(/i.exec(this.s.slice(this.i));
    if (fn) {
      this.i += fn[0].length;
      const args: Expr[] = [];
      while (!this.eat(")")) {
        args.push(this.or());
        this.eat(",");
        if (this.i >= this.s.length) throw new PathError("Unclosed function call", this.i);
      }
      return { t: "fn", name: fn[1].toLowerCase(), args };
    }
    throw new PathError(`Unexpected "${c}"`, this.i);
  }
}

export function compile(path: string): Seg[] {
  const p = new P(path.trim());
  p.ws();
  if (!p.eat("$")) throw new PathError('A path starts with "$"', 0);
  const segs = p.segments();
  return segs;
}

function children(v: unknown, path: string): Match[] {
  if (Array.isArray(v)) return v.map((x, i) => ({ path: pathJoin(path, i), value: x }));
  if (v && typeof v === "object") return Object.entries(v).map(([k, x]) => ({ path: pathJoin(path, k), value: x }));
  return [];
}

function descendants(m: Match, out: Match[]) {
  out.push(m);
  for (const c of children(m.value, m.path)) descendants(c, out);
}

function applySeg(seg: Seg, nodes: Match[], root: unknown): Match[] {
  const out: Match[] = [];
  for (const n of nodes) {
    const v = n.value;
    switch (seg.k) {
      case "child":
        for (const name of seg.names) {
          if (Array.isArray(v)) {
            const idx = typeof name === "number" ? name : /^-?\d+$/.test(name) ? Number(name) : NaN;
            if (Number.isNaN(idx)) {
              if (name === "length") out.push({ path: `${n.path}.length`, value: v.length });
              continue;
            }
            const j = idx < 0 ? v.length + idx : idx;
            if (j >= 0 && j < v.length) out.push({ path: pathJoin(n.path, j), value: v[j] });
          } else if (v && typeof v === "object") {
            const k = String(name);
            if (Object.prototype.hasOwnProperty.call(v, k)) out.push({ path: pathJoin(n.path, k), value: (v as Record<string, unknown>)[k] });
          }
        }
        break;
      case "wild":
        out.push(...children(v, n.path));
        break;
      case "desc": {
        const all: Match[] = [];
        descendants(n, all);
        out.push(...applySeg(seg.inner, all, root));
        break;
      }
      case "slice": {
        if (!Array.isArray(v)) break;
        const len = v.length;
        const step = seg.step ?? 1;
        if (step === 0) break;
        const norm = (x: number) => (x < 0 ? Math.max(0, len + x) : Math.min(len, x));
        if (step > 0) {
          const s = norm(seg.start ?? 0);
          const e = norm(seg.end ?? len);
          for (let i = s; i < e; i += step) out.push({ path: pathJoin(n.path, i), value: v[i] });
        } else {
          const s = seg.start === undefined ? len - 1 : Math.min(len - 1, seg.start < 0 ? len + seg.start : seg.start);
          const e = seg.end === undefined ? -1 : seg.end < 0 ? len + seg.end : seg.end;
          for (let i = s; i > e; i += step) if (i >= 0) out.push({ path: pathJoin(n.path, i), value: v[i] });
        }
        break;
      }
      case "filter":
        for (const c of children(v, n.path)) if (truthy(evalExpr(seg.expr, c.value, root))) out.push(c);
        break;
    }
  }
  return out;
}

const NOTHING = Symbol("nothing");

function evalExpr(e: Expr, cur: unknown, root: unknown): unknown {
  switch (e.t) {
    case "lit":
      return e.v;
    case "re":
      return e.re;
    case "path": {
      const res = run(e.segs, e.root === "@" ? cur : root);
      if (!res.length) return NOTHING;
      return res[0].value;
    }
    case "not":
      return !truthy(evalExpr(e.e, cur, root));
    case "fn": {
      const a = e.args.map((x) => evalExpr(x, cur, root));
      if (e.name === "length") return typeof a[0] === "string" || Array.isArray(a[0]) ? (a[0] as string).length : a[0] && typeof a[0] === "object" ? Object.keys(a[0] as object).length : NOTHING;
      if (e.name === "count") return Array.isArray(a[0]) ? a[0].length : NOTHING;
      if (e.name === "match" || e.name === "search") {
        if (typeof a[0] !== "string" || typeof a[1] !== "string") return false;
        try {
          return new RegExp(e.name === "match" ? `^(?:${a[1]})$` : a[1]).test(a[0]);
        } catch {
          return false;
        }
      }
      throw new PathError(`Unknown function ${e.name}()`, 0);
    }
    case "bin": {
      if (e.op === "&&") return truthy(evalExpr(e.a, cur, root)) && truthy(evalExpr(e.b, cur, root));
      if (e.op === "||") return truthy(evalExpr(e.a, cur, root)) || truthy(evalExpr(e.b, cur, root));
      const a = evalExpr(e.a, cur, root);
      const b = evalExpr(e.b, cur, root);
      if (e.op === "=~") return typeof a === "string" && b instanceof RegExp && b.test(a);
      if (e.op === "in") return Array.isArray(b) && b.some((x) => deepEq(x, a));
      if (a === NOTHING || b === NOTHING) return e.op === "!=" ? a !== b : e.op === "==" ? a === b : false;
      if (e.op === "==") return deepEq(a, b);
      if (e.op === "!=") return !deepEq(a, b);
      if ((typeof a === "number" && typeof b === "number") || (typeof a === "string" && typeof b === "string")) {
        if (e.op === "<") return a < b;
        if (e.op === "<=") return a <= b;
        if (e.op === ">") return a > b;
        if (e.op === ">=") return a >= b;
      }
      return false;
    }
  }
}

function truthy(v: unknown) {
  return v !== NOTHING && v !== false && v !== null && v !== undefined;
}

export function deepEq(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== typeof b || !a || !b || typeof a !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === (b as unknown[]).length && a.every((x, i) => deepEq(x, (b as unknown[])[i]));
  const ka = Object.keys(a);
  const kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && deepEq((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]));
}

function run(segs: Seg[], root: unknown): Match[] {
  let nodes: Match[] = [{ path: "$", value: root }];
  for (const s of segs) {
    nodes = applySeg(s, nodes, root);
    if (nodes.length > 200_000) nodes = nodes.slice(0, 200_000);
  }
  return nodes;
}

/** Evaluate a JSONPath expression. Throws PathError on a bad expression. */
export function queryJson(data: unknown, path: string): Match[] {
  return run(compile(path), data);
}
