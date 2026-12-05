// Boolean algebra core for the eng-computer pack: expression parser, evaluator, truth tables,
// Quine-McCluskey with a branch-and-bound search for every minimal cover, and SOP / POS / NAND / NOR formatting.
// Pure module (no imports) so it can be verified with node directly.

export type BOp = "and" | "or" | "xor" | "xnor" | "nand" | "nor" | "imp" | "iff";
export type BNode = { k: "var"; i: number } | { k: "const"; v: 0 | 1 } | { k: "not"; a: BNode } | { k: "bin"; op: BOp; a: BNode; b: BNode };
export type Notation = "prime" | "math" | "code";

type Tok = { t: "var"; name: string } | { t: "const"; v: 0 | 1 } | { t: "op"; op: BOp } | { t: "not" } | { t: "post" } | { t: "(" } | { t: ")" };

const KEYWORDS: Record<string, Tok> = {
  AND: { t: "op", op: "and" },
  OR: { t: "op", op: "or" },
  XOR: { t: "op", op: "xor" },
  XNOR: { t: "op", op: "xnor" },
  NAND: { t: "op", op: "nand" },
  NOR: { t: "op", op: "nor" },
  NOT: { t: "not" },
  TRUE: { t: "const", v: 1 },
  FALSE: { t: "const", v: 0 },
};

export class BoolError extends Error {
  code: string;
  pos: number;
  constructor(code: string, pos: number) {
    super(code);
    this.code = code;
    this.pos = pos;
  }
}

function tokenize(src: string, multiLetter: boolean): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    const rest = src.slice(i);
    const sym = (s: string[], tok: Tok) => {
      for (const x of s)
        if (rest.startsWith(x)) {
          out.push(tok);
          i += x.length;
          return true;
        }
      return false;
    };
    if (sym(["<->", "<=>", "↔", "⇔", "=="], { t: "op", op: "iff" })) continue;
    if (sym(["->", "=>", "→", "⇒"], { t: "op", op: "imp" })) continue;
    if (sym(["&&", "&", "*", "·", "∧", "."], { t: "op", op: "and" })) continue;
    if (sym(["||", "|", "+", "∨"], { t: "op", op: "or" })) continue;
    if (sym(["^", "⊕"], { t: "op", op: "xor" })) continue;
    if (sym(["⊙"], { t: "op", op: "xnor" })) continue;
    if (sym(["!", "~", "¬"], { t: "not" })) continue;
    if (sym(["'", "’", "′"], { t: "post" })) continue;
    if (ch === "(" || ch === "[") {
      out.push({ t: "(" });
      i++;
      continue;
    }
    if (ch === ")" || ch === "]") {
      out.push({ t: ")" });
      i++;
      continue;
    }
    if (ch === "0" || ch === "1") {
      if (/[0-9]/.test(src[i + 1] ?? "")) throw new BoolError("badConst", i);
      out.push({ t: "const", v: ch === "1" ? 1 : 0 });
      i++;
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      const word = /^[A-Za-z_][A-Za-z0-9_]*/.exec(rest)![0];
      const kw = KEYWORDS[word.toUpperCase()];
      if (kw && word.length > 1) {
        out.push(kw);
        i += word.length;
        continue;
      }
      if (multiLetter) {
        out.push({ t: "var", name: word });
        i += word.length;
        continue;
      }
      // Single-letter names: "AB" is A AND B; digits / underscores stick to the letter before them (x1, x_2).
      const m = /^[A-Za-z_](?:[0-9]+|_[0-9A-Za-z]+)?/.exec(rest)![0];
      out.push({ t: "var", name: m });
      i += m.length;
      continue;
    }
    throw new BoolError("badChar", i);
  }
  return out;
}

export type Parsed = { ast: BNode; vars: string[] };

/** Parse a Boolean expression. Variables are ordered alphabetically (natural order) unless `order` is "appearance". */
export function parseBool(src: string, opts: { multiLetter?: boolean; order?: "alpha" | "appearance"; vars?: string[] } = {}): Parsed {
  const toks = tokenize(src, !!opts.multiLetter);
  if (!toks.length) throw new BoolError("empty", 0);
  const names: string[] = [];
  for (const t of toks) if (t.t === "var" && !names.includes(t.name)) names.push(t.name);
  let vars = opts.vars ? [...opts.vars] : names.slice();
  if (opts.vars) for (const n of names) if (!vars.includes(n)) vars.push(n);
  if (!opts.vars && opts.order !== "appearance") vars.sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  let p = 0;
  const peek = () => toks[p];
  const isOp = (...ops: BOp[]) => {
    const t = peek();
    return t && t.t === "op" && ops.includes(t.op);
  };
  const startsPrimary = () => {
    const t = peek();
    return !!t && (t.t === "var" || t.t === "const" || t.t === "(" || t.t === "not");
  };
  function primary(): BNode {
    const t = toks[p];
    if (!t) throw new BoolError("unexpectedEnd", p);
    let node: BNode;
    if (t.t === "not") {
      p++;
      return { k: "not", a: primary() };
    } else if (t.t === "var") {
      p++;
      node = { k: "var", i: vars.indexOf(t.name) };
    } else if (t.t === "const") {
      p++;
      node = { k: "const", v: t.v };
    } else if (t.t === "(") {
      p++;
      node = iff();
      if (toks[p]?.t !== ")") throw new BoolError("missingParen", p);
      p++;
    } else throw new BoolError("unexpected", p);
    while (toks[p]?.t === "post") {
      p++;
      node = { k: "not", a: node };
    }
    return node;
  }
  function and(): BNode {
    let a = primary();
    for (;;) {
      if (isOp("and", "nand")) {
        const op = (toks[p++] as { op: BOp }).op;
        a = { k: "bin", op, a, b: primary() };
      } else if (startsPrimary()) a = { k: "bin", op: "and", a, b: primary() };
      else return a;
    }
  }
  function xor(): BNode {
    let a = and();
    while (isOp("xor", "xnor")) {
      const op = (toks[p++] as { op: BOp }).op;
      a = { k: "bin", op, a, b: and() };
    }
    return a;
  }
  function or(): BNode {
    let a = xor();
    while (isOp("or", "nor")) {
      const op = (toks[p++] as { op: BOp }).op;
      a = { k: "bin", op, a, b: xor() };
    }
    return a;
  }
  function imp(): BNode {
    const a = or();
    if (isOp("imp")) {
      p++;
      return { k: "bin", op: "imp", a, b: imp() };
    }
    return a;
  }
  function iff(): BNode {
    let a = imp();
    while (isOp("iff")) {
      p++;
      a = { k: "bin", op: "iff", a, b: imp() };
    }
    return a;
  }
  const ast = iff();
  if (p < toks.length) throw new BoolError(toks[p].t === ")" ? "extraParen" : "unexpected", p);
  return { ast, vars };
}

/** Compile to a function of the row index (variable 0 is the most significant bit). */
export function compile(ast: BNode, n: number): (row: number) => 0 | 1 {
  const f = (node: BNode): ((r: number) => number) => {
    switch (node.k) {
      case "var": {
        const sh = n - 1 - node.i;
        return (r) => (r >> sh) & 1;
      }
      case "const":
        return () => node.v;
      case "not": {
        const a = f(node.a);
        return (r) => 1 - a(r);
      }
      case "bin": {
        const a = f(node.a), b = f(node.b);
        switch (node.op) {
          case "and": return (r) => a(r) & b(r);
          case "or": return (r) => a(r) | b(r);
          case "xor": return (r) => a(r) ^ b(r);
          case "xnor": return (r) => 1 - (a(r) ^ b(r));
          case "nand": return (r) => 1 - (a(r) & b(r));
          case "nor": return (r) => 1 - (a(r) | b(r));
          case "imp": return (r) => (1 - a(r)) | b(r);
          case "iff": return (r) => 1 - (a(r) ^ b(r));
        }
      }
    }
  };
  const g = f(ast);
  return (r) => (g(r) ? 1 : 0);
}

export function popcount(x: number) {
  let c = 0;
  while (x) {
    x &= x - 1;
    c++;
  }
  return c;
}

export const bits = (x: number, n: number) => x.toString(2).padStart(n, "0");

/** Parse "0, 1, 5-7 9" into sorted unique numbers below `limit`. Throws on garbage. */
export function parseList(s: string, limit: number): number[] {
  const out = new Set<number>();
  for (const part of s.split(/[\s,;]+/).filter(Boolean)) {
    const m = /^(\d+)(?:-(\d+))?$/.exec(part);
    if (!m) throw new BoolError("badList", 0);
    const a = +m[1], b = m[2] ? +m[2] : a;
    if (b < a || b >= limit) throw new BoolError("outOfRange", 0);
    for (let i = a; i <= b; i++) out.add(i);
  }
  return [...out].sort((x, y) => x - y);
}

// ---------- Quine-McCluskey ----------

/** An implicant: `v` = fixed bit values, `m` = mask of eliminated (dash) bits. Covers x when (x & ~m) === v. */
export type Imp = { v: number; m: number };
export type QmRow = { v: number; m: number; mins: number[]; used: boolean };
export type QmResult = {
  n: number;
  columns: QmRow[][];
  primes: Imp[];
  primeMins: number[][];
  essential: number[];
  /** Every minimal cover (indices into primes), lexicographic cost (terms, then literals). */
  solutions: number[][];
  truncated: boolean;
};

export const covers = (p: Imp, x: number) => (x & ~p.m) === p.v;
export const literalCount = (p: Imp, n: number) => n - popcount(p.m);
export const pattern = (p: Imp, n: number) => {
  let s = "";
  for (let b = n - 1; b >= 0; b--) s += (p.m >> b) & 1 ? "-" : (p.v >> b) & 1 ? "1" : "0";
  return s;
};

export function qm(n: number, ones: number[], dcs: number[] = [], maxSolutions = 64): QmResult {
  const oneSet = new Set(ones);
  const all = [...new Set([...ones, ...dcs])].sort((a, b) => a - b);
  let col: QmRow[] = all.map((x) => ({ v: x, m: 0, mins: [x], used: false }));
  const columns: QmRow[][] = [];
  const primesRows: QmRow[] = [];
  while (col.length) {
    columns.push(col);
    const next: QmRow[] = [];
    const seen = new Set<string>();
    for (let i = 0; i < col.length; i++)
      for (let j = i + 1; j < col.length; j++) {
        const a = col[i], b = col[j];
        if (a.m !== b.m) continue;
        const d = a.v ^ b.v;
        if (popcount(d) !== 1) continue;
        a.used = b.used = true;
        const v = a.v & ~d, m = a.m | d;
        const key = v + ":" + m;
        if (seen.has(key)) continue;
        seen.add(key);
        next.push({ v, m, mins: [...a.mins, ...b.mins].sort((x, y) => x - y), used: false });
      }
    for (const r of col) if (!r.used) primesRows.push(r);
    // Stable display order: by number of ones then value.
    next.sort((a, b) => popcount(a.v) - popcount(b.v) || a.mins[0] - b.mins[0]);
    col = next;
  }
  const primes = primesRows.map((r) => ({ v: r.v, m: r.m }));
  const primeMins = primesRows.map((r) => r.mins);
  // Prime implicant chart over the true minterms only.
  const essential: number[] = [];
  for (const x of ones) {
    const c = primes.map((p, i) => (covers(p, x) ? i : -1)).filter((i) => i >= 0);
    if (c.length === 1 && !essential.includes(c[0])) essential.push(c[0]);
  }
  const covered = new Set<number>();
  for (const e of essential) for (const x of ones) if (covers(primes[e], x)) covered.add(x);
  const remaining = ones.filter((x) => !covered.has(x));
  const cands = primes.map((_, i) => i).filter((i) => !essential.includes(i) && remaining.some((x) => covers(primes[i], x)));
  const lit = primes.map((p) => literalCount(p, n));
  let best: [number, number] = [Infinity, Infinity];
  let sols: number[][] = [];
  const keys = new Set<string>();
  let nodes = 0;
  let truncated = false;
  const cmp = (a: [number, number], b: [number, number]) => a[0] - b[0] || a[1] - b[1];
  const rec = (chosen: number[], unc: number[], cost: [number, number]) => {
    if (++nodes > 400000) {
      truncated = true;
      return;
    }
    if (cmp(cost, best) > 0) return;
    if (!unc.length) {
      if (cmp(cost, best) < 0) {
        best = cost;
        sols = [];
        keys.clear();
      }
      const s = [...chosen].sort((a, b) => a - b);
      const k = s.join(",");
      if (!keys.has(k) && sols.length < maxSolutions) {
        keys.add(k);
        sols.push(s);
      }
      return;
    }
    // Lower bound: at least one more term.
    if (cost[0] + 1 > best[0]) return;
    let pick = unc[0], opts: number[] = [];
    let fewest = Infinity;
    for (const x of unc) {
      const o = cands.filter((i) => !chosen.includes(i) && covers(primes[i], x));
      if (o.length < fewest) {
        fewest = o.length;
        pick = x;
        opts = o;
      }
    }
    void pick;
    opts.sort((a, b) => lit[a] - lit[b]);
    for (const i of opts) rec([...chosen, i], unc.filter((x) => !covers(primes[i], x)), [cost[0] + 1, cost[1] + lit[i]]);
  };
  rec([], remaining, [0, 0]);
  const solutions = sols.map((s) => [...essential, ...s].sort((a, b) => lit[a] - lit[b] || primes[b].v - primes[a].v || a - b));
  void oneSet;
  return { n, columns, primes, primeMins, essential, solutions: solutions.length ? solutions : [essential.slice()], truncated };
}

// ---------- formatting ----------

const SYM: Record<Notation, { and: string; or: string; not: (s: string) => string; one: string; zero: string }> = {
  prime: { and: "", or: " + ", not: (s) => s + "'", one: "1", zero: "0" },
  math: { and: "", or: " ∨ ", not: (s) => "¬" + s, one: "1", zero: "0" },
  code: { and: " & ", or: " | ", not: (s) => "!" + s, one: "1", zero: "0" },
};

function andJoin(lits: string[], nt: Notation, vars: string[]) {
  if (nt === "math") return lits.join("∧");
  if (nt === "code") return lits.join(" & ");
  // Prime notation juxtaposes; use a middle dot when variable names are longer than one letter.
  return vars.some((v) => v.length > 1) ? lits.join("·") : lits.join("");
}

/** Product term like A'BC (variable 0 is the MSB). */
export function termStr(p: Imp, vars: string[], nt: Notation): string {
  const n = vars.length;
  const lits: string[] = [];
  for (let i = 0; i < n; i++) {
    const b = n - 1 - i;
    if ((p.m >> b) & 1) continue;
    lits.push((p.v >> b) & 1 ? vars[i] : SYM[nt].not(vars[i]));
  }
  if (!lits.length) return SYM[nt].one;
  return andJoin(lits, nt, vars);
}

/** Sum clause for POS from an implicant of F' (a 1 bit means the variable appears complemented). */
export function clauseStr(p: Imp, vars: string[], nt: Notation): string {
  const n = vars.length;
  const lits: string[] = [];
  for (let i = 0; i < n; i++) {
    const b = n - 1 - i;
    if ((p.m >> b) & 1) continue;
    lits.push((p.v >> b) & 1 ? SYM[nt].not(vars[i]) : vars[i]);
  }
  if (!lits.length) return SYM[nt].zero;
  const s = lits.join(SYM[nt].or);
  return lits.length > 1 ? "(" + s + ")" : s;
}

export function sopStr(terms: Imp[], vars: string[], nt: Notation): string {
  if (!terms.length) return "0";
  return terms.map((t) => termStr(t, vars, nt)).join(SYM[nt].or);
}

export function posStr(clauses: Imp[], vars: string[], nt: Notation): string {
  if (!clauses.length) return "1";
  const parts = clauses.map((t) => clauseStr(t, vars, nt));
  if (nt === "math") return parts.join(" ∧ ");
  if (nt === "code") return parts.join(" & ");
  return parts.join(vars.some((v) => v.length > 1) ? "·" : "");
}

/** NAND-only form of a minimal SOP (two-level NAND-NAND). Returns the text and the 2-input-or-wider gate count. */
export function nandForm(terms: Imp[], vars: string[]): { text: string; gates: number } {
  if (!terms.length) return { text: "0", gates: 0 };
  const n = vars.length;
  let gates = 0;
  const inv = new Map<string, string>();
  const notOf = (v: string) => {
    if (!inv.has(v)) {
      inv.set(v, `NAND(${v}, ${v})`);
      gates++;
    }
    return inv.get(v)!;
  };
  const lit = (i: number, pos: boolean) => (pos ? vars[i] : notOf(vars[i]));
  const nterms: string[] = [];
  for (const p of terms) {
    const lits: string[] = [];
    for (let i = 0; i < n; i++) {
      const b = n - 1 - i;
      if ((p.m >> b) & 1) continue;
      lits.push(lit(i, ((p.v >> b) & 1) === 1));
    }
    if (!lits.length) return { text: "1", gates: 0 };
    if (lits.length === 1) {
      // The outer NAND needs the complement of a single literal.
      const i = vars.findIndex((_, k) => !((p.m >> (n - 1 - k)) & 1));
      const pos = ((p.v >> (n - 1 - i)) & 1) === 1;
      nterms.push(pos ? notOf(vars[i]) : vars[i]);
    } else {
      nterms.push(`NAND(${lits.join(", ")})`);
      gates++;
    }
  }
  if (nterms.length === 1) {
    // F = single product: invert the NAND.
    const t = nterms[0];
    gates++;
    return { text: `NAND(${t}, ${t})`, gates };
  }
  gates++;
  return { text: `NAND(${nterms.join(", ")})`, gates };
}

/** NOR-only form of a minimal POS (two-level NOR-NOR). */
export function norForm(clauses: Imp[], vars: string[]): { text: string; gates: number } {
  if (!clauses.length) return { text: "1", gates: 0 };
  const n = vars.length;
  let gates = 0;
  const inv = new Map<string, string>();
  const notOf = (v: string) => {
    if (!inv.has(v)) {
      inv.set(v, `NOR(${v}, ${v})`);
      gates++;
    }
    return inv.get(v)!;
  };
  const nclauses: string[] = [];
  for (const p of clauses) {
    const lits: string[] = [];
    const raw: [number, boolean][] = [];
    for (let i = 0; i < n; i++) {
      const b = n - 1 - i;
      if ((p.m >> b) & 1) continue;
      const pos = ((p.v >> b) & 1) === 0; // clause literal is positive when the F' bit is 0
      raw.push([i, pos]);
      lits.push(pos ? vars[i] : notOf(vars[i]));
    }
    if (!lits.length) return { text: "0", gates: 0 };
    if (lits.length === 1) {
      const [i, pos] = raw[0];
      nclauses.push(pos ? notOf(vars[i]) : vars[i]);
    } else {
      nclauses.push(`NOR(${lits.join(", ")})`);
      gates++;
    }
  }
  if (nclauses.length === 1) {
    const t = nclauses[0];
    gates++;
    return { text: `NOR(${t}, ${t})`, gates };
  }
  gates++;
  return { text: `NOR(${nclauses.join(", ")})`, gates };
}

/** Minimise a function given as minterms + don't cares: minimal SOP covers and minimal POS covers. */
export function minimize(n: number, ones: number[], dcs: number[]) {
  const size = 1 << n;
  const dcSet = new Set(dcs);
  const oneSet = new Set(ones);
  const zeros: number[] = [];
  for (let i = 0; i < size; i++) if (!oneSet.has(i) && !dcSet.has(i)) zeros.push(i);
  const sop = qm(n, ones, dcs);
  const pos = qm(n, zeros, dcs);
  return { sop, pos, zeros };
}

const OPSYM: Record<BOp, string> = { and: "·", or: " + ", xor: " ⊕ ", xnor: " ⊙ ", nand: " NAND ", nor: " NOR ", imp: " → ", iff: " ↔ " };
const PREC: Record<BOp, number> = { iff: 1, imp: 2, or: 3, nor: 3, xor: 4, xnor: 4, and: 5, nand: 5 };

/** Print an AST with minimal brackets (prime notation for NOT). */
export function nodeStr(node: BNode, vars: string[], parent = 0): string {
  switch (node.k) {
    case "var":
      return vars[node.i];
    case "const":
      return String(node.v);
    case "not": {
      const a = node.a;
      const inner = nodeStr(a, vars, 9);
      return a.k === "var" || a.k === "const" || a.k === "not" ? inner + "'" : "(" + nodeStr(a, vars, 0) + ")'";
    }
    case "bin": {
      const p = PREC[node.op];
      const r = node.op === "imp";
      const s = nodeStr(node.a, vars, p + (r ? 0.5 : 0)) + OPSYM[node.op] + nodeStr(node.b, vars, p + (r ? 0 : 0.5));
      return p < parent ? "(" + s + ")" : s;
    }
  }
}

/** Every distinct compound sub-expression in evaluation order (children before parents). */
export function subExprs(ast: BNode, vars: string[]): { node: BNode; text: string }[] {
  const out: { node: BNode; text: string }[] = [];
  const seen = new Set<string>();
  const walk = (n: BNode) => {
    if (n.k === "not") walk(n.a);
    if (n.k === "bin") {
      walk(n.a);
      walk(n.b);
    }
    if (n.k === "var" || n.k === "const") return;
    const text = nodeStr(n, vars);
    if (!seen.has(text)) {
      seen.add(text);
      out.push({ node: n, text });
    }
  };
  walk(ast);
  return out;
}
