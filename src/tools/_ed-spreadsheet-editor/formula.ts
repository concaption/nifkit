// Formula tokenizer, parser and reference rewriting (copy/fill shifting, row/column insert and delete, sheet rename).
import { MAXC, MAXR, colIndex, colName, quoteSheet, type Rect } from "./addr";

export type RefPart = { r: number | null; c: number | null; ar: boolean; ac: boolean };

export type Tok =
  | { t: "num"; s: string; v: number }
  | { t: "str"; s: string; v: string }
  | { t: "bool"; s: string; v: boolean }
  | { t: "err"; s: string; v: string }
  | { t: "ref"; s: string; sheet?: string; sheetRaw?: string; a: RefPart; b?: RefPart; at: number }
  | { t: "func"; s: string; name: string }
  | { t: "name"; s: string }
  | { t: "op"; s: string }
  | { t: "("; s: string }
  | { t: ")"; s: string }
  | { t: ","; s: string }
  | { t: "ws"; s: string };

export class FormulaError extends Error {}

const SHEET_RE = /(?:'((?:[^']|'')+)'|([\p{L}_][\p{L}\p{N}_.]*))!/uy;
const CELL_RE = /(\$?)([A-Za-z]{1,3})(\$?)(\d{1,7})(?::(\$?)([A-Za-z]{1,3})(\$?)(\d{1,7}))?/y;
const COLR_RE = /(\$?)([A-Za-z]{1,3}):(\$?)([A-Za-z]{1,3})/y;
const ROWR_RE = /(\$?)(\d{1,7}):(\$?)(\d{1,7})/y;
const IDENT_RE = /[\p{L}_\\][\p{L}\p{N}_.]*/uy;
const NUM_RE = /(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y;
const ERR_RE = /#(?:NULL!|DIV\/0!|VALUE!|REF!|NAME\?|NUM!|N\/A|CIRC!|ERROR!|SPILL!|CALC!)/iy;
const AFTER_REF = /[\p{L}\p{N}_.(!$]/u;
const afterRef = (ch: string) => (ch < "\x80" ? /[A-Za-z0-9_.(!$]/.test(ch) : AFTER_REF.test(ch));

function cellPart(dc: string, col: string, dr: string, row: string): RefPart | null {
  const c = colIndex(col);
  const r = +row - 1;
  if (c < 0 || c >= MAXC || r < 0 || r >= MAXR) return null;
  return { r, c, ar: dr === "$", ac: dc === "$" };
}

/** Try to read a reference body (A1, A1:B2, A:B, 1:3) at position i. */
function refAt(s: string, i: number): { a: RefPart; b?: RefPart; end: number } | null {
  let m: RegExpExecArray | null;
  CELL_RE.lastIndex = i;
  if ((m = CELL_RE.exec(s))) {
    const end = CELL_RE.lastIndex;
    if (end >= s.length || !afterRef(s[end])) {
      const a = cellPart(m[1], m[2], m[3], m[4]);
      const b = m[6] ? cellPart(m[5], m[6], m[7], m[8]) : undefined;
      if (a && (b || !m[6])) return { a, b: b ?? undefined, end };
    }
  }
  COLR_RE.lastIndex = i;
  if ((m = COLR_RE.exec(s))) {
    const end = COLR_RE.lastIndex;
    if (end >= s.length || !afterRef(s[end])) {
      const c1 = colIndex(m[2]);
      const c2 = colIndex(m[4]);
      if (c1 < MAXC && c2 < MAXC) return { a: { r: null, c: c1, ar: false, ac: m[1] === "$" }, b: { r: null, c: c2, ar: false, ac: m[3] === "$" }, end };
    }
  }
  ROWR_RE.lastIndex = i;
  if ((m = ROWR_RE.exec(s))) {
    const end = ROWR_RE.lastIndex;
    if (end >= s.length || !afterRef(s[end])) {
      const r1 = +m[2] - 1;
      const r2 = +m[4] - 1;
      if (r1 >= 0 && r2 >= 0 && r1 < MAXR && r2 < MAXR) return { a: { r: r1, c: null, ar: m[1] === "$", ac: false }, b: { r: r2, c: null, ar: m[3] === "$", ac: false }, end };
    }
  }
  return null;
}

const isWs = (ch: string) => ch === " " || ch === "\t" || ch === "\n" || ch === "\r";
const isAZ = (ch: string) => (ch >= "A" && ch <= "Z") || (ch >= "a" && ch <= "z");
const isDigit = (ch: string) => ch >= "0" && ch <= "9";
const isLetter = (ch: string) => isAZ(ch) || ch === "_" || (ch > "\x7f" && /\p{L}/u.test(ch));

export function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const ch = src[i];
    if (isWs(ch)) {
      let j = i + 1;
      while (j < n && isWs(src[j])) j++;
      out.push({ t: "ws", s: src.slice(i, j) });
      i = j;
      continue;
    }
    if (ch === '"') {
      let j = i + 1;
      let v = "";
      for (;;) {
        if (j >= n) throw new FormulaError("Unclosed text");
        if (src[j] === '"') {
          if (src[j + 1] === '"') {
            v += '"';
            j += 2;
            continue;
          }
          break;
        }
        v += src[j++];
      }
      out.push({ t: "str", s: src.slice(i, j + 1), v });
      i = j + 1;
      continue;
    }
    if (ch === "#") {
      ERR_RE.lastIndex = i;
      const m = ERR_RE.exec(src);
      if (!m) throw new FormulaError("Bad error literal");
      out.push({ t: "err", s: m[0], v: m[0].toUpperCase() });
      i = ERR_RE.lastIndex;
      continue;
    }
    // sheet-qualified reference
    if (ch === "'" || (isLetter(ch) && src.indexOf("!", i) > 0)) {
      SHEET_RE.lastIndex = i;
      const sm = SHEET_RE.exec(src);
      if (sm) {
        const r = refAt(src, SHEET_RE.lastIndex);
        if (r) {
          const sheet = sm[1] !== undefined ? sm[1].replace(/''/g, "'") : sm[2];
          out.push({ t: "ref", s: src.slice(i, r.end), sheet, sheetRaw: sm[0], a: r.a, b: r.b, at: i });
          i = r.end;
          continue;
        }
        // Sheet!#REF!
        ERR_RE.lastIndex = SHEET_RE.lastIndex;
        const em = ERR_RE.exec(src);
        if (em) {
          out.push({ t: "err", s: src.slice(i, ERR_RE.lastIndex), v: em[0].toUpperCase() });
          i = ERR_RE.lastIndex;
          continue;
        }
      }
      if (ch === "'") throw new FormulaError("Bad sheet reference");
    }
    if (ch === "$" || isAZ(ch) || isDigit(ch)) {
      const r = refAt(src, i);
      if (r) {
        // A bare number like "12" is not a row range; refAt only matches "1:2" for rows.
        out.push({ t: "ref", s: src.slice(i, r.end), a: r.a, b: r.b, at: i });
        i = r.end;
        continue;
      }
    }
    if (isDigit(ch) || ch === ".") {
      NUM_RE.lastIndex = i;
      const m = NUM_RE.exec(src);
      if (!m) throw new FormulaError("Bad number");
      out.push({ t: "num", s: m[0], v: parseFloat(m[0]) });
      i = NUM_RE.lastIndex;
      continue;
    }
    if (isLetter(ch) || ch === "\\") {
      IDENT_RE.lastIndex = i;
      const m = IDENT_RE.exec(src)!;
      const j = IDENT_RE.lastIndex;
      let k = j;
      while (k < n && isWs(src[k])) k++;
      if (src[k] === "(") {
        out.push({ t: "func", s: m[0], name: m[0].toUpperCase().replace(/^_XL(FN|WS)\./, "").replace(/^_XLFN\._XLWS\./, "") });
      } else if (/^(TRUE|FALSE)$/i.test(m[0])) out.push({ t: "bool", s: m[0], v: m[0].toUpperCase() === "TRUE" });
      else out.push({ t: "name", s: m[0] });
      i = j;
      continue;
    }
    const two = src.slice(i, i + 2);
    if (two === "<=" || two === ">=" || two === "<>") {
      out.push({ t: "op", s: two });
      i += 2;
      continue;
    }
    if ("+-*/^&=<>%".includes(ch)) {
      out.push({ t: "op", s: ch });
      i++;
      continue;
    }
    if (ch === "(" || ch === ")") {
      out.push({ t: ch, s: ch });
      i++;
      continue;
    }
    if (ch === "," || ch === ";") {
      out.push({ t: ",", s: ch });
      i++;
      continue;
    }
    throw new FormulaError(`Unexpected "${ch}"`);
  }
  return out;
}

export type Node =
  | { k: "num"; v: number }
  | { k: "str"; v: string }
  | { k: "bool"; v: boolean }
  | { k: "err"; v: string }
  | { k: "ref"; sheet?: string; r: number; c: number }
  | { k: "range"; sheet?: string; r1: number; c1: number; r2: number; c2: number }
  | { k: "fn"; name: string; args: Node[] }
  | { k: "neg"; x: Node }
  | { k: "pct"; x: Node }
  | { k: "bin"; op: string; a: Node; b: Node }
  | { k: "name"; v: string }
  | { k: "empty" };

const BP: Record<string, number> = { "=": 1, "<>": 1, "<": 1, ">": 1, "<=": 1, ">=": 1, "&": 2, "+": 3, "-": 3, "*": 4, "/": 4, "^": 5 };

function refNode(t: Extract<Tok, { t: "ref" }>): Node {
  const { a, b } = t;
  if (!b) return { k: "ref", sheet: t.sheet, r: a.r!, c: a.c! };
  const r1 = a.r ?? 0;
  const r2 = b.r ?? MAXR - 1;
  const c1 = a.c ?? 0;
  const c2 = b.c ?? MAXC - 1;
  const rr1 = a.r === null ? 0 : Math.min(r1, r2);
  const rr2 = a.r === null ? MAXR - 1 : Math.max(r1, r2);
  const cc1 = a.c === null ? 0 : Math.min(c1, c2);
  const cc2 = a.c === null ? MAXC - 1 : Math.max(c1, c2);
  if (rr1 === rr2 && cc1 === cc2) return { k: "ref", sheet: t.sheet, r: rr1, c: cc1 };
  return { k: "range", sheet: t.sheet, r1: rr1, c1: cc1, r2: rr2, c2: cc2 };
}

/** Parse a formula (without the leading "="). Throws FormulaError on bad syntax. */
export function parse(src: string): Node {
  const toks = tokenize(src).filter((t) => t.t !== "ws");
  let p = 0;
  const peek = () => toks[p];
  const next = () => toks[p++];
  function primary(): Node {
    const t = next();
    if (!t) throw new FormulaError("Unexpected end");
    switch (t.t) {
      case "num":
        return { k: "num", v: t.v };
      case "str":
        return { k: "str", v: t.v };
      case "bool":
        return { k: "bool", v: t.v };
      case "err":
        return { k: "err", v: t.v.replace(/^.*!/, "") };
      case "ref":
        return refNode(t);
      case "name":
        return { k: "name", v: t.s };
      case "func": {
        const open = next();
        if (!open || open.t !== "(") throw new FormulaError("Expected (");
        const args: Node[] = [];
        if (peek()?.t === ")") {
          p++;
          return { k: "fn", name: t.name, args };
        }
        for (;;) {
          const q = peek();
          if (!q) throw new FormulaError("Missing )");
          if (q.t === "," || q.t === ")") args.push({ k: "empty" });
          else args.push(expr(0));
          const sep = next();
          if (!sep) throw new FormulaError("Missing )");
          if (sep.t === ")") break;
          if (sep.t !== ",") throw new FormulaError("Expected , or )");
        }
        return { k: "fn", name: t.name, args };
      }
      case "(": {
        const e = expr(0);
        const c = next();
        if (!c || c.t !== ")") throw new FormulaError("Missing )");
        return e;
      }
      case "op":
        if (t.s === "-") return { k: "neg", x: expr(6) };
        if (t.s === "+") return expr(6);
        throw new FormulaError(`Unexpected ${t.s}`);
      default:
        throw new FormulaError(`Unexpected ${t.s}`);
    }
  }
  function expr(min: number): Node {
    let left = primary();
    for (;;) {
      const t = peek();
      if (!t || t.t !== "op") break;
      if (t.s === "%") {
        p++;
        left = { k: "pct", x: left };
        continue;
      }
      const bp = BP[t.s];
      if (bp === undefined || bp < min) break;
      p++;
      const right = expr(bp + 1);
      left = { k: "bin", op: t.s, a: left, b: right };
    }
    return left;
  }
  if (!toks.length) throw new FormulaError("Empty formula");
  const n = expr(0);
  if (p < toks.length) throw new FormulaError(`Unexpected ${toks[p].s}`);
  return n;
}

// ---- reference rewriting ----

function partText(p: RefPart): string {
  return (p.c !== null ? (p.ac ? "$" : "") + colName(p.c) : "") + (p.r !== null ? (p.ar ? "$" : "") + (p.r + 1) : "");
}

function refText(t: Extract<Tok, { t: "ref" }>, a: RefPart, b?: RefPart): string {
  return (t.sheetRaw ?? "") + partText(a) + (b ? ":" + partText(b) : "");
}

function rewrite(src: string, fn: (t: Extract<Tok, { t: "ref" }>) => string | null): string {
  let toks: Tok[];
  try {
    toks = tokenize(src);
  } catch {
    return src;
  }
  let out = "";
  for (const t of toks) {
    if (t.t === "ref") {
      const r = fn(t);
      out += r ?? t.s;
    } else out += t.s;
  }
  return out;
}

/** Copy/fill adjustment: move relative parts by (dr, dc). Out-of-sheet refs become #REF!. */
export function shiftFormula(src: string, dr: number, dc: number): string {
  if (!dr && !dc) return src;
  return rewrite(src, (t) => {
    const sh = (p: RefPart): RefPart | null => {
      const r = p.r === null || p.ar ? p.r : p.r + dr;
      const c = p.c === null || p.ac ? p.c : p.c + dc;
      if ((r !== null && (r < 0 || r >= MAXR)) || (c !== null && (c < 0 || c >= MAXC))) return null;
      return { ...p, r, c };
    };
    const a = sh(t.a);
    const b = t.b ? sh(t.b) : undefined;
    if (!a || b === null) return "#REF!";
    return refText(t, a, b);
  });
}

/**
 * Rows or columns inserted (n > 0) or deleted (n < 0) at index `at` of sheet `target`.
 * `host` is the sheet the formula lives in (used for refs without a sheet name).
 */
export function adjustFormula(src: string, host: string, target: string, axis: "r" | "c", at: number, n: number): string {
  const tl = target.toLowerCase();
  const max = axis === "r" ? MAXR : MAXC;
  return rewrite(src, (t) => {
    if ((t.sheet ?? host).toLowerCase() !== tl) return null;
    const get = (p: RefPart) => (axis === "r" ? p.r : p.c);
    const set = (p: RefPart, v: number): RefPart => (axis === "r" ? { ...p, r: v } : { ...p, c: v });
    if (!t.b) {
      const x = get(t.a)!;
      if (n > 0) {
        if (x < at) return null;
        if (x + n >= max) return "#REF!";
        return refText(t, set(t.a, x + n));
      }
      const end = at - n;
      if (x < at) return null;
      if (x < end) return "#REF!";
      return refText(t, set(t.a, x + n));
    }
    const xa = get(t.a);
    const xb = get(t.b);
    if (xa === null || xb === null) return null; // whole row/col on the other axis
    let lo = Math.min(xa, xb);
    let hi = Math.max(xa, xb);
    const loP = xa <= xb ? t.a : t.b;
    const hiP = xa <= xb ? t.b : t.a;
    if (n > 0) {
      if (hi < at) return null;
      if (lo >= at) lo += n;
      hi = Math.min(hi + n, max - 1);
    } else {
      const end = at - n;
      if (hi < at) return null;
      if (lo >= at && hi < end) return "#REF!";
      lo = lo < at ? lo : lo < end ? at : lo + n;
      hi = hi < end ? at - 1 : hi + n;
    }
    return refText(t, set(loP, lo), set(hiP, hi));
  });
}

/** Rename a sheet inside a formula; `to === null` turns refs to that sheet into #REF!. */
export function renameSheetRefs(src: string, from: string, to: string | null): string {
  const fl = from.toLowerCase();
  return rewrite(src, (t) => {
    if (!t.sheet || t.sheet.toLowerCase() !== fl) return null;
    if (to === null) return "#REF!";
    return quoteSheet(to) + "!" + partText(t.a) + (t.b ? ":" + partText(t.b) : "");
  });
}

/** Upper-case function names, references and booleans like Excel does after you press Enter. */
export function normalizeFormula(src: string): string {
  let toks: Tok[];
  try {
    toks = tokenize(src);
  } catch {
    return src;
  }
  let open = 0;
  let out = "";
  for (const t of toks) {
    if (t.t === "func") out += t.s.toUpperCase();
    else if (t.t === "ref") out += (t.sheetRaw ?? "") + t.s.slice((t.sheetRaw ?? "").length).toUpperCase();
    else if (t.t === "bool" || t.t === "err") out += t.s.toUpperCase();
    else out += t.s;
    if (t.t === "(") open++;
    if (t.t === ")") open--;
  }
  return out + ")".repeat(Math.max(0, open));
}

/** References in a (possibly incomplete) formula, with their text positions, for colour highlighting. */
export function formulaRefs(src: string): { sheet?: string; rect: Rect; start: number; end: number }[] {
  let toks: Tok[];
  try {
    toks = tokenize(src);
  } catch {
    return [];
  }
  const out: { sheet?: string; rect: Rect; start: number; end: number }[] = [];
  for (const t of toks) {
    if (t.t !== "ref") continue;
    const n = refNode(t);
    const rect = n.k === "ref" ? { r1: n.r, c1: n.c, r2: n.r, c2: n.c } : n.k === "range" ? { r1: n.r1, c1: n.c1, r2: n.r2, c2: n.c2 } : null;
    if (rect) out.push({ sheet: t.sheet, rect, start: t.at, end: t.at + t.s.length });
  }
  return out;
}

/** Function names used in a parsed formula. */
export function walk(n: Node, fn: (n: Node) => void) {
  fn(n);
  if (n.k === "fn") n.args.forEach((a) => walk(a, fn));
  else if (n.k === "neg" || n.k === "pct") walk(n.x, fn);
  else if (n.k === "bin") {
    walk(n.a, fn);
    walk(n.b, fn);
  }
}
