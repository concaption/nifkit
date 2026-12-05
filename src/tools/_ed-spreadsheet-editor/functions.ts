// Formula evaluator and the built-in function library.
import type { Node } from "./formula";
import { formatValue, generalNumber, nowSerial, partsToSerial, serialToParts, textToNumber } from "./numfmt";
import { ERR, isErr, type Err, type Scalar } from "./types";

export type RangeV = { k: "rng"; sid: number; r1: number; c1: number; r2: number; c2: number };
export type V = Scalar | RangeV;

export interface Ctx {
  sid: number;
  r: number;
  c: number;
  sheetId(name?: string): number | null;
  cell(sid: number, r: number, c: number): Scalar;
  /** Rows/cols in use, to clamp whole-column and whole-row ranges. */
  extent(sid: number): { rows: number; cols: number };
}

export const isRange = (v: unknown): v is RangeV => typeof v === "object" && v !== null && (v as RangeV).k === "rng";

function each(rv: RangeV, ctx: Ctx, fn: (v: Scalar, r: number, c: number) => void | boolean) {
  for (let r = rv.r1; r <= rv.r2; r++) for (let c = rv.c1; c <= rv.c2; c++) if (fn(ctx.cell(rv.sid, r, c), r, c) === false) return;
}

/** Range in a single-value position: 1x1 gives the cell, otherwise implicit intersection with the formula's row/column. */
export function scalar(v: V, ctx: Ctx): Scalar {
  if (!isRange(v)) return v;
  if (v.r1 === v.r2 && v.c1 === v.c2) return ctx.cell(v.sid, v.r1, v.c1);
  if (v.c1 === v.c2 && ctx.r >= v.r1 && ctx.r <= v.r2) return ctx.cell(v.sid, ctx.r, v.c1);
  if (v.r1 === v.r2 && ctx.c >= v.c1 && ctx.c <= v.c2) return ctx.cell(v.sid, v.r1, ctx.c);
  return ERR.value;
}

export function toNum(v: Scalar): number | Err {
  if (v === null) return 0;
  if (typeof v === "number") return v;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (typeof v === "string") {
    if (v.trim() === "") return 0;
    const n = textToNumber(v);
    return n === null ? ERR.value : n;
  }
  return v;
}

export function toStr(v: Scalar): string | Err {
  if (v === null) return "";
  if (typeof v === "string") return v;
  if (typeof v === "number") return generalNumber(v);
  if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
  return v;
}

export function toBool(v: Scalar): boolean | Err {
  if (v === null) return false;
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v !== 0;
  if (typeof v === "string") {
    const u = v.toUpperCase();
    if (u === "TRUE") return true;
    if (u === "FALSE") return false;
    return ERR.value;
  }
  return v;
}

const rank = (v: Scalar) => (typeof v === "number" ? 0 : typeof v === "string" ? 1 : typeof v === "boolean" ? 2 : 3);

/** Excel comparison: numbers < text < booleans; text is case-insensitive. Empty compares as 0 or "". */
export function compare(a: Scalar, b: Scalar): number {
  if (a === null) a = typeof b === "string" ? "" : typeof b === "boolean" ? false : 0;
  if (b === null) b = typeof a === "string" ? "" : typeof a === "boolean" ? false : 0;
  const ra = rank(a);
  const rb = rank(b);
  if (ra !== rb) return ra - rb;
  if (typeof a === "string") {
    const x = a.toLowerCase();
    const y = (b as string).toLowerCase();
    return x < y ? -1 : x > y ? 1 : 0;
  }
  const x = Number(a);
  const y = Number(b);
  return x < y ? -1 : x > y ? 1 : 0;
}

const num = (n: number): number | Err => (isFinite(n) ? n : ERR.num);

export function evaluate(n: Node, ctx: Ctx): V {
  switch (n.k) {
    case "num":
      return n.v;
    case "str":
      return n.v;
    case "bool":
      return n.v;
    case "err":
      return { e: n.v };
    case "empty":
      return null;
    case "name":
      return ERR.name;
    case "ref":
    case "range": {
      const sid = ctx.sheetId(n.sheet);
      if (sid === null) return ERR.ref;
      if (n.k === "ref") return { k: "rng", sid, r1: n.r, c1: n.c, r2: n.r, c2: n.c };
      const ext = ctx.extent(sid);
      const r2 = Math.max(n.r1, Math.min(n.r2, ext.rows - 1));
      const c2 = Math.max(n.c1, Math.min(n.c2, ext.cols - 1));
      return { k: "rng", sid, r1: n.r1, c1: n.c1, r2, c2 };
    }
    case "neg": {
      const x = toNum(scalar(evaluate(n.x, ctx), ctx));
      return isErr(x) ? x : -x;
    }
    case "pct": {
      const x = toNum(scalar(evaluate(n.x, ctx), ctx));
      return isErr(x) ? x : x / 100;
    }
    case "bin": {
      const a = scalar(evaluate(n.a, ctx), ctx);
      const b = scalar(evaluate(n.b, ctx), ctx);
      if (isErr(a)) return a;
      if (isErr(b)) return b;
      switch (n.op) {
        case "&": {
          return (toStr(a) as string) + (toStr(b) as string);
        }
        case "=":
          return compare(a, b) === 0;
        case "<>":
          return compare(a, b) !== 0;
        case "<":
          return compare(a, b) < 0;
        case ">":
          return compare(a, b) > 0;
        case "<=":
          return compare(a, b) <= 0;
        case ">=":
          return compare(a, b) >= 0;
      }
      const x = toNum(a);
      const y = toNum(b);
      if (isErr(x)) return x;
      if (isErr(y)) return y;
      switch (n.op) {
        case "+":
          return num(x + y);
        case "-":
          return num(x - y);
        case "*":
          return num(x * y);
        case "/":
          return y === 0 ? ERR.div0 : num(x / y);
        case "^":
          if (x === 0 && y < 0) return ERR.div0;
          return num(Math.pow(x, y));
      }
      return ERR.value;
    }
    case "fn": {
      const f = FN[n.name];
      if (!f) return ERR.name;
      return f(
        n.args.map((a) => evaluate(a, ctx)),
        ctx,
      );
    }
  }
}

// ---- helpers for the library ----

type Fn = (a: V[], ctx: Ctx) => V;

/** Numbers from args the SUM way: ranges give only numbers; direct args are coerced. */
function numbers(args: V[], ctx: Ctx, out: number[]): Err | null {
  for (const a of args) {
    if (isRange(a)) {
      let err: Err | null = null;
      each(a, ctx, (v) => {
        if (typeof v === "number") out.push(v);
        else if (isErr(v)) {
          err = v;
          return false;
        }
      });
      if (err) return err;
    } else {
      const n = toNum(a);
      if (isErr(n)) return n;
      out.push(n);
    }
  }
  return null;
}

function flat(args: V[], ctx: Ctx): Scalar[] {
  const out: Scalar[] = [];
  for (const a of args) {
    if (isRange(a)) each(a, ctx, (v) => void out.push(v));
    else out.push(a);
  }
  return out;
}

function argNum(a: V | undefined, ctx: Ctx, def?: number): number | Err {
  if (a === undefined || a === null) return def ?? 0;
  return toNum(scalar(a, ctx));
}

function argStr(a: V | undefined, ctx: Ctx): string | Err {
  if (a === undefined) return "";
  return toStr(scalar(a, ctx));
}

function wildcard(p: string): RegExp {
  let s = "";
  for (let i = 0; i < p.length; i++) {
    const ch = p[i];
    if (ch === "~" && (p[i + 1] === "*" || p[i + 1] === "?" || p[i + 1] === "~")) {
      s += "\\" + p[++i];
    } else if (ch === "*") s += "[\\s\\S]*";
    else if (ch === "?") s += "[\\s\\S]";
    else s += ch.replace(/[.+^${}()|[\]\\/]/g, "\\$&");
  }
  return new RegExp("^" + s + "$", "i");
}

/** COUNTIF-style criterion: 5, ">=10", "<>x", "a*", "" (empty). */
export function criterion(c: Scalar): (v: Scalar) => boolean {
  if (typeof c === "number") return (v) => (typeof v === "number" ? v === c : typeof v === "string" && textToNumber(v) === c);
  if (typeof c === "boolean") return (v) => v === c;
  if (c === null) return (v) => v === null || v === "";
  if (isErr(c)) return (v) => isErr(v) && v.e === c.e;
  const m = /^(<=|>=|<>|=|<|>)?([\s\S]*)$/.exec(c)!;
  const op = m[1] ?? "";
  const rest = m[2];
  const n = rest.trim() === "" ? null : textToNumber(rest);
  if (rest === "") {
    if (op === "<>") return (v) => v !== null && v !== "";
    return (v) => v === null || v === "";
  }
  if (/^(TRUE|FALSE)$/i.test(rest) && (op === "" || op === "=" || op === "<>")) {
    const b = rest.toUpperCase() === "TRUE";
    return op === "<>" ? (v) => v !== b : (v) => v === b;
  }
  if (n !== null) {
    switch (op) {
      case "":
      case "=":
        return (v) => (typeof v === "number" ? v === n : typeof v === "string" && textToNumber(v) === n);
      case "<>":
        return (v) => !(typeof v === "number" && v === n);
      case "<":
        return (v) => typeof v === "number" && v < n;
      case ">":
        return (v) => typeof v === "number" && v > n;
      case "<=":
        return (v) => typeof v === "number" && v <= n;
      case ">=":
        return (v) => typeof v === "number" && v >= n;
    }
  }
  const low = rest.toLowerCase();
  if (op === "" || op === "=" || op === "<>") {
    const re = /[*?~]/.test(rest) ? wildcard(rest) : null;
    const eq = (v: Scalar) => typeof v === "string" && (re ? re.test(v) : v.toLowerCase() === low);
    return op === "<>" ? (v) => !eq(v) : eq;
  }
  return (v) => {
    if (typeof v !== "string") return false;
    const x = v.toLowerCase();
    return op === "<" ? x < low : op === ">" ? x > low : op === "<=" ? x <= low : x >= low;
  };
}

function lookupEq(a: Scalar, b: Scalar, wild: boolean): boolean {
  if (typeof b === "string" && typeof a === "string") {
    if (wild && /[*?~]/.test(b)) return wildcard(b).test(a);
    return a.toLowerCase() === b.toLowerCase();
  }
  if (a === null || b === null) return false;
  return rank(a) === rank(b) && compare(a, b) === 0;
}

function rangeArg(a: V | undefined): RangeV | null {
  return isRange(a) ? a : null;
}

function round(x: number, d: number, mode: "half" | "up" | "down"): number {
  const p = Math.pow(10, d);
  const a = Math.abs(x) * p;
  const fixed = +a.toPrecision(15);
  const r = mode === "half" ? Math.round(fixed) : mode === "up" ? Math.ceil(fixed) : Math.floor(fixed);
  return (Math.sign(x) * r) / p;
}

function dateOf(a: V | undefined, ctx: Ctx): number | Err {
  const n = argNum(a, ctx);
  if (isErr(n)) return n;
  if (n < 0) return ERR.num;
  return n;
}

function errOf(...vals: unknown[]): Err | null {
  for (const v of vals) if (isErr(v)) return v;
  return null;
}

/** Map the shape of `base` onto a range starting at `other`'s top-left (SUMIF sum_range rule). */
function sameShape(base: RangeV, other: RangeV): RangeV {
  return { k: "rng", sid: other.sid, r1: other.r1, c1: other.c1, r2: other.r1 + (base.r2 - base.r1), c2: other.c1 + (base.c2 - base.c1) };
}

function ifs(range: RangeV, crit: Scalar, sum: RangeV | null, ctx: Ctx): { sum: number; count: number; err: Err | null } {
  const test = criterion(crit);
  const sr = sum ? sameShape(range, sum) : range;
  let s = 0;
  let count = 0;
  let err: Err | null = null;
  each(range, ctx, (v, r, c) => {
    if (!test(v)) return;
    count++;
    const x = sum ? ctx.cell(sr.sid, sr.r1 + (r - range.r1), sr.c1 + (c - range.c1)) : v;
    if (typeof x === "number") s += x;
    else if (isErr(x)) {
      err = x;
      return false;
    }
  });
  return { sum: s, count, err };
}

function vlookup(args: V[], ctx: Ctx, horizontal: boolean): V {
  const lv = scalar(args[0], ctx);
  const tbl = rangeArg(args[1]);
  const idx = argNum(args[2], ctx);
  const approxV = args[3] === undefined || args[3] === null ? true : toBool(scalar(args[3], ctx));
  const e = errOf(lv, idx, approxV);
  if (e) return e;
  if (!tbl) return ERR.value;
  const i = Math.trunc(idx as number);
  const size = horizontal ? tbl.r2 - tbl.r1 + 1 : tbl.c2 - tbl.c1 + 1;
  if (i < 1) return ERR.value;
  if (i > size) return ERR.ref;
  const n = horizontal ? tbl.c2 - tbl.c1 + 1 : tbl.r2 - tbl.r1 + 1;
  const keyAt = (k: number) => (horizontal ? ctx.cell(tbl.sid, tbl.r1, tbl.c1 + k) : ctx.cell(tbl.sid, tbl.r1 + k, tbl.c1));
  const valAt = (k: number) => (horizontal ? ctx.cell(tbl.sid, tbl.r1 + i - 1, tbl.c1 + k) : ctx.cell(tbl.sid, tbl.r1 + k, tbl.c1 + i - 1));
  if (!approxV) {
    for (let k = 0; k < n; k++) if (lookupEq(keyAt(k), lv as Scalar, true)) return valAt(k);
    return ERR.na;
  }
  let best = -1;
  for (let k = 0; k < n; k++) {
    const v = keyAt(k);
    if (v === null || rank(v) !== rank(lv as Scalar)) continue;
    const cmp = compare(v, lv as Scalar);
    if (cmp <= 0) best = k;
    else break;
  }
  return best < 0 ? ERR.na : valAt(best);
}

function vector(rv: RangeV): { n: number; at: (k: number) => [number, number] } | null {
  if (rv.r1 === rv.r2) return { n: rv.c2 - rv.c1 + 1, at: (k) => [rv.r1, rv.c1 + k] };
  if (rv.c1 === rv.c2) return { n: rv.r2 - rv.r1 + 1, at: (k) => [rv.r1 + k, rv.c1] };
  return null;
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export const FN: Record<string, Fn> = {
  SUM(a, ctx) {
    const xs: number[] = [];
    const e = numbers(a, ctx, xs);
    if (e) return e;
    let s = 0;
    for (const x of xs) s += x;
    return num(s);
  },
  PRODUCT(a, ctx) {
    const xs: number[] = [];
    const e = numbers(a, ctx, xs);
    if (e) return e;
    if (!xs.length) return 0;
    return num(xs.reduce((p, x) => p * x, 1));
  },
  AVERAGE(a, ctx) {
    const xs: number[] = [];
    const e = numbers(a, ctx, xs);
    if (e) return e;
    if (!xs.length) return ERR.div0;
    return num(xs.reduce((p, x) => p + x, 0) / xs.length);
  },
  MIN(a, ctx) {
    const xs: number[] = [];
    const e = numbers(a, ctx, xs);
    if (e) return e;
    let m = Infinity;
    for (const x of xs) if (x < m) m = x;
    return xs.length ? m : 0;
  },
  MAX(a, ctx) {
    const xs: number[] = [];
    const e = numbers(a, ctx, xs);
    if (e) return e;
    let m = -Infinity;
    for (const x of xs) if (x > m) m = x;
    return xs.length ? m : 0;
  },
  MEDIAN(a, ctx) {
    const xs: number[] = [];
    const e = numbers(a, ctx, xs);
    if (e) return e;
    return xs.length ? median(xs) : ERR.num;
  },
  COUNT(a, ctx) {
    let n = 0;
    for (const x of a) {
      if (isRange(x)) each(x, ctx, (v) => void (typeof v === "number" && n++));
      else if (typeof x === "number" || typeof x === "boolean" || (typeof x === "string" && textToNumber(x) !== null)) n++;
    }
    return n;
  },
  COUNTA(a, ctx) {
    let n = 0;
    for (const x of a) {
      if (isRange(x)) each(x, ctx, (v) => void (v !== null && n++));
      else if (x !== null) n++;
    }
    return n;
  },
  COUNTBLANK(a, ctx) {
    let n = 0;
    const r = rangeArg(a[0]);
    if (!r) return ERR.value;
    each(r, ctx, (v) => void ((v === null || v === "") && n++));
    return n;
  },
  COUNTIF(a, ctx) {
    const r = rangeArg(a[0]);
    if (!r) return ERR.value;
    const crit = scalar(a[1] ?? null, ctx);
    const t = criterion(crit);
    let n = 0;
    each(r, ctx, (v) => void (t(v) && n++));
    return n;
  },
  SUMIF(a, ctx) {
    const r = rangeArg(a[0]);
    if (!r) return ERR.value;
    const res = ifs(r, scalar(a[1] ?? null, ctx), rangeArg(a[2]), ctx);
    return res.err ?? num(res.sum);
  },
  AVERAGEIF(a, ctx) {
    const r = rangeArg(a[0]);
    if (!r) return ERR.value;
    const sr = rangeArg(a[2]);
    const test = criterion(scalar(a[1] ?? null, ctx));
    const base = sr ? sameShape(r, sr) : r;
    let s = 0;
    let n = 0;
    let err: Err | null = null;
    each(r, ctx, (v, rr, cc) => {
      if (!test(v)) return;
      const x = ctx.cell(base.sid, base.r1 + rr - r.r1, base.c1 + cc - r.c1);
      if (typeof x === "number") {
        s += x;
        n++;
      } else if (isErr(x)) {
        err = x;
        return false;
      }
    });
    if (err) return err;
    return n ? num(s / n) : ERR.div0;
  },
  IF(a, ctx) {
    const c = toBool(scalar(a[0] ?? null, ctx));
    if (isErr(c)) return c;
    if (c) return a.length < 2 ? true : (a[1] ?? 0);
    return a.length < 3 ? false : (a[2] ?? 0);
  },
  IFS(a, ctx) {
    for (let i = 0; i + 1 < a.length; i += 2) {
      const c = toBool(scalar(a[i], ctx));
      if (isErr(c)) return c;
      if (c) return a[i + 1] ?? 0;
    }
    return ERR.na;
  },
  IFERROR(a, ctx) {
    const v = scalar(a[0] ?? null, ctx);
    if (isErr(v)) return a[1] === undefined ? "" : scalar(a[1], ctx);
    return v;
  },
  IFNA(a, ctx) {
    const v = scalar(a[0] ?? null, ctx);
    if (isErr(v) && v.e === "#N/A") return a[1] === undefined ? "" : scalar(a[1], ctx);
    return v;
  },
  ISBLANK: (a, ctx) => scalar(a[0] ?? null, ctx) === null,
  ISNUMBER: (a, ctx) => typeof scalar(a[0] ?? null, ctx) === "number",
  ISTEXT: (a, ctx) => typeof scalar(a[0] ?? null, ctx) === "string",
  ISERROR: (a, ctx) => isErr(scalar(a[0] ?? null, ctx)),
  AND(a, ctx) {
    let seen = false;
    for (const v of flat(a, ctx)) {
      if (isErr(v)) return v;
      if (typeof v === "boolean" || typeof v === "number") {
        seen = true;
        if (!v) return false;
      } else if (typeof v === "string" && !a.some(isRange)) {
        const b = toBool(v);
        if (isErr(b)) return b;
        seen = true;
        if (!b) return false;
      }
    }
    return seen ? true : ERR.value;
  },
  OR(a, ctx) {
    let seen = false;
    let any = false;
    for (const v of flat(a, ctx)) {
      if (isErr(v)) return v;
      if (typeof v === "boolean" || typeof v === "number") {
        seen = true;
        if (v) any = true;
      } else if (typeof v === "string" && !a.some(isRange)) {
        const b = toBool(v);
        if (isErr(b)) return b;
        seen = true;
        if (b) any = true;
      }
    }
    return seen ? any : ERR.value;
  },
  NOT(a, ctx) {
    const b = toBool(scalar(a[0] ?? null, ctx));
    return isErr(b) ? b : !b;
  },
  TRUE: () => true,
  FALSE: () => false,
  ROUND(a, ctx) {
    const x = argNum(a[0], ctx);
    const d = argNum(a[1], ctx);
    return errOf(x, d) ?? round(x as number, Math.trunc(d as number), "half");
  },
  ROUNDUP(a, ctx) {
    const x = argNum(a[0], ctx);
    const d = argNum(a[1], ctx);
    return errOf(x, d) ?? round(x as number, Math.trunc(d as number), "up");
  },
  ROUNDDOWN(a, ctx) {
    const x = argNum(a[0], ctx);
    const d = argNum(a[1], ctx);
    return errOf(x, d) ?? round(x as number, Math.trunc(d as number), "down");
  },
  ABS(a, ctx) {
    const x = argNum(a[0], ctx);
    return isErr(x) ? x : Math.abs(x);
  },
  INT(a, ctx) {
    const x = argNum(a[0], ctx);
    return isErr(x) ? x : Math.floor(x);
  },
  MOD(a, ctx) {
    const x = argNum(a[0], ctx);
    const d = argNum(a[1], ctx);
    const e = errOf(x, d);
    if (e) return e;
    if (d === 0) return ERR.div0;
    return num((x as number) - (d as number) * Math.floor((x as number) / (d as number)));
  },
  POWER(a, ctx) {
    const x = argNum(a[0], ctx);
    const y = argNum(a[1], ctx);
    const e = errOf(x, y);
    if (e) return e;
    if (x === 0 && (y as number) < 0) return ERR.div0;
    return num(Math.pow(x as number, y as number));
  },
  SQRT(a, ctx) {
    const x = argNum(a[0], ctx);
    if (isErr(x)) return x;
    return x < 0 ? ERR.num : Math.sqrt(x);
  },
  PI: () => Math.PI,
  CONCAT(a, ctx) {
    let s = "";
    for (const v of flat(a, ctx)) {
      if (isErr(v)) return v;
      s += toStr(v) as string;
    }
    return s;
  },
  CONCATENATE(a, ctx) {
    let s = "";
    for (const x of a) {
      const v = toStr(scalar(x, ctx));
      if (isErr(v)) return v;
      s += v;
    }
    return s;
  },
  TEXTJOIN(a, ctx) {
    const d = argStr(a[0], ctx);
    const ig = toBool(scalar(a[1] ?? true, ctx));
    const e = errOf(d, ig);
    if (e) return e;
    const parts: string[] = [];
    for (const v of flat(a.slice(2), ctx)) {
      if (isErr(v)) return v;
      const s = toStr(v) as string;
      if (ig && s === "") continue;
      parts.push(s);
    }
    return parts.join(d as string);
  },
  LEFT(a, ctx) {
    const s = argStr(a[0], ctx);
    const n = argNum(a[1], ctx, 1);
    const e = errOf(s, n);
    if (e) return e;
    if ((n as number) < 0) return ERR.value;
    return (s as string).slice(0, Math.trunc(n as number));
  },
  RIGHT(a, ctx) {
    const s = argStr(a[0], ctx);
    const n = argNum(a[1], ctx, 1);
    const e = errOf(s, n);
    if (e) return e;
    if ((n as number) < 0) return ERR.value;
    const k = Math.trunc(n as number);
    return k === 0 ? "" : (s as string).slice(-k);
  },
  MID(a, ctx) {
    const s = argStr(a[0], ctx);
    const st = argNum(a[1], ctx);
    const n = argNum(a[2], ctx);
    const e = errOf(s, st, n);
    if (e) return e;
    if ((st as number) < 1 || (n as number) < 0) return ERR.value;
    const i = Math.trunc(st as number) - 1;
    return (s as string).slice(i, i + Math.trunc(n as number));
  },
  LEN(a, ctx) {
    const s = argStr(a[0], ctx);
    return isErr(s) ? s : s.length;
  },
  UPPER(a, ctx) {
    const s = argStr(a[0], ctx);
    return isErr(s) ? s : s.toUpperCase();
  },
  LOWER(a, ctx) {
    const s = argStr(a[0], ctx);
    return isErr(s) ? s : s.toLowerCase();
  },
  PROPER(a, ctx) {
    const s = argStr(a[0], ctx);
    return isErr(s) ? s : s.toLowerCase().replace(/(^|[^\p{L}])(\p{L})/gu, (_, p, ch) => p + ch.toUpperCase());
  },
  TRIM(a, ctx) {
    const s = argStr(a[0], ctx);
    return isErr(s) ? s : s.replace(/ +/g, " ").trim();
  },
  SUBSTITUTE(a, ctx) {
    const s = argStr(a[0], ctx);
    const o = argStr(a[1], ctx);
    const nw = argStr(a[2], ctx);
    const e = errOf(s, o, nw);
    if (e) return e;
    const str = s as string;
    const old = o as string;
    if (!old) return str;
    if (a[3] === undefined) return str.split(old).join(nw as string);
    const inst = argNum(a[3], ctx);
    if (isErr(inst)) return inst;
    if (inst < 1) return ERR.value;
    let idx = -1;
    for (let k = 0; k < inst; k++) {
      idx = str.indexOf(old, idx + 1);
      if (idx < 0) return str;
    }
    return str.slice(0, idx) + nw + str.slice(idx + old.length);
  },
  REPT(a, ctx) {
    const s = argStr(a[0], ctx);
    const n = argNum(a[1], ctx);
    const e = errOf(s, n);
    if (e) return e;
    if ((n as number) < 0) return ERR.value;
    return (s as string).repeat(Math.trunc(n as number));
  },
  FIND(a, ctx) {
    const f = argStr(a[0], ctx);
    const s = argStr(a[1], ctx);
    const st = argNum(a[2], ctx, 1);
    const e = errOf(f, s, st);
    if (e) return e;
    const start = Math.trunc(st as number);
    if (start < 1 || start > (s as string).length + 1) return ERR.value;
    const i = (s as string).indexOf(f as string, start - 1);
    return i < 0 ? ERR.value : i + 1;
  },
  SEARCH(a, ctx) {
    const f = argStr(a[0], ctx);
    const s = argStr(a[1], ctx);
    const st = argNum(a[2], ctx, 1);
    const e = errOf(f, s, st);
    if (e) return e;
    const start = Math.trunc(st as number);
    const str = s as string;
    if (start < 1 || start > str.length + 1) return ERR.value;
    const re = new RegExp(wildcard(f as string).source.slice(1, -1), "i");
    const m = re.exec(str.slice(start - 1));
    return m ? m.index + start : ERR.value;
  },
  VLOOKUP: (a, ctx) => vlookup(a, ctx, false),
  HLOOKUP: (a, ctx) => vlookup(a, ctx, true),
  XLOOKUP(a, ctx) {
    const lv = scalar(a[0] ?? null, ctx);
    if (isErr(lv)) return lv;
    const look = rangeArg(a[1]);
    const ret = rangeArg(a[2]);
    if (!look || !ret) return ERR.value;
    const vec = vector(look);
    if (!vec) return ERR.value;
    const mode = argNum(a[4], ctx, 0);
    const smode = argNum(a[5], ctx, 1);
    const e = errOf(mode, smode);
    if (e) return e;
    const vertical = look.c1 === look.c2 && look.r1 !== look.r2;
    const pick = (k: number): V => {
      if (vertical) return ctx.cell(ret.sid, ret.r1 + k, ret.c1);
      return ctx.cell(ret.sid, ret.r1, ret.c1 + k);
    };
    const order = Array.from({ length: vec.n }, (_, k) => k);
    if ((smode as number) < 0) order.reverse();
    let best = -1;
    for (const k of order) {
      const [r, c] = vec.at(k);
      const v = ctx.cell(look.sid, r, c);
      if (lookupEq(v, lv, mode === 2)) return pick(k);
      if (mode === -1 || mode === 1) {
        if (v === null || rank(v) !== rank(lv)) continue;
        const cmp = compare(v, lv);
        if (mode === -1 && cmp < 0 && (best < 0 || compare(v, ctx.cell(look.sid, ...vec.at(best))) > 0)) best = k;
        if (mode === 1 && cmp > 0 && (best < 0 || compare(v, ctx.cell(look.sid, ...vec.at(best))) < 0)) best = k;
      }
    }
    if (best >= 0) return pick(best);
    return a[3] !== undefined && a[3] !== null ? scalar(a[3], ctx) : ERR.na;
  },
  MATCH(a, ctx) {
    const lv = scalar(a[0] ?? null, ctx);
    if (isErr(lv)) return lv;
    const rv = rangeArg(a[1]);
    if (!rv) return ERR.na;
    const vec = vector(rv);
    if (!vec) return ERR.na;
    const type = argNum(a[2], ctx, 1);
    if (isErr(type)) return type;
    let best = -1;
    for (let k = 0; k < vec.n; k++) {
      const v = ctx.cell(rv.sid, ...vec.at(k));
      if (type === 0) {
        if (lookupEq(v, lv, true)) return k + 1;
        continue;
      }
      if (v === null || rank(v) !== rank(lv)) continue;
      const cmp = compare(v, lv);
      if (type > 0) {
        if (cmp <= 0) best = k;
        else break;
      } else {
        if (cmp >= 0) best = k;
        else break;
      }
    }
    return best < 0 ? ERR.na : best + 1;
  },
  INDEX(a, ctx) {
    const rv = rangeArg(a[0]);
    if (!rv) return a[0] !== undefined && !isRange(a[0]) ? scalar(a[0], ctx) : ERR.value;
    let row = argNum(a[1], ctx, 0);
    let col = a.length > 2 ? argNum(a[2], ctx, 0) : null;
    const e = errOf(row, col);
    if (e) return e;
    const h = rv.r2 - rv.r1 + 1;
    const w = rv.c2 - rv.c1 + 1;
    if (col === null) {
      if (h === 1) {
        col = row;
        row = 1;
      } else col = 1;
    }
    let r = Math.trunc(row as number);
    let c = Math.trunc(col as number);
    if (r === 0 && h === 1) r = 1;
    if (c === 0 && w === 1) c = 1;
    if (r < 0 || c < 0) return ERR.value;
    if (r === 0 || c === 0) return ERR.value;
    if (r > h || c > w) return ERR.ref;
    return { k: "rng", sid: rv.sid, r1: rv.r1 + r - 1, c1: rv.c1 + c - 1, r2: rv.r1 + r - 1, c2: rv.c1 + c - 1 };
  },
  ROW(a, ctx) {
    const rv = rangeArg(a[0]);
    return (rv ? rv.r1 : ctx.r) + 1;
  },
  COLUMN(a, ctx) {
    const rv = rangeArg(a[0]);
    return (rv ? rv.c1 : ctx.c) + 1;
  },
  ROWS(a) {
    const rv = rangeArg(a[0]);
    return rv ? rv.r2 - rv.r1 + 1 : 1;
  },
  COLUMNS(a) {
    const rv = rangeArg(a[0]);
    return rv ? rv.c2 - rv.c1 + 1 : 1;
  },
  TODAY: () => Math.floor(nowSerial(false)),
  NOW: () => nowSerial(true),
  DATE(a, ctx) {
    let y = argNum(a[0], ctx);
    const m = argNum(a[1], ctx);
    const d = argNum(a[2], ctx);
    const e = errOf(y, m, d);
    if (e) return e;
    y = Math.trunc(y as number);
    if (y < 1900) y += 1900;
    const s = partsToSerial(y, Math.trunc(m as number), Math.trunc(d as number));
    return s < 0 ? ERR.num : s;
  },
  YEAR(a, ctx) {
    const s = dateOf(a[0], ctx);
    return isErr(s) ? s : serialToParts(s).y;
  },
  MONTH(a, ctx) {
    const s = dateOf(a[0], ctx);
    return isErr(s) ? s : serialToParts(s).m;
  },
  DAY(a, ctx) {
    const s = dateOf(a[0], ctx);
    return isErr(s) ? s : serialToParts(s).d;
  },
  WEEKDAY(a, ctx) {
    const s = dateOf(a[0], ctx);
    return isErr(s) ? s : serialToParts(s).dow + 1;
  },
  TEXT(a, ctx) {
    const v = scalar(a[0] ?? null, ctx);
    const f = argStr(a[1], ctx);
    const e = errOf(v, f);
    if (e) return e;
    let x: Scalar = v;
    if (typeof x === "string") {
      const n = textToNumber(x);
      if (n !== null) x = n;
    }
    return formatValue(x, (f as string) || "General").text;
  },
  VALUE(a, ctx) {
    const v = scalar(a[0] ?? null, ctx);
    if (isErr(v)) return v;
    if (typeof v === "number") return v;
    if (v === null) return 0;
    const n = textToNumber(String(v));
    return n === null ? ERR.value : n;
  },
};

/** Short signatures for the function list and the formula hint. */
export const SIGS: Record<string, string> = {
  SUM: "SUM(number1, [number2], ...)",
  AVERAGE: "AVERAGE(number1, [number2], ...)",
  MIN: "MIN(number1, [number2], ...)",
  MAX: "MAX(number1, [number2], ...)",
  COUNT: "COUNT(value1, [value2], ...)",
  COUNTA: "COUNTA(value1, [value2], ...)",
  COUNTBLANK: "COUNTBLANK(range)",
  COUNTIF: "COUNTIF(range, criterion)",
  SUMIF: "SUMIF(range, criterion, [sum_range])",
  AVERAGEIF: "AVERAGEIF(range, criterion, [average_range])",
  IF: "IF(test, value_if_true, [value_if_false])",
  IFS: "IFS(test1, value1, [test2, value2], ...)",
  IFERROR: "IFERROR(value, value_if_error)",
  IFNA: "IFNA(value, value_if_na)",
  AND: "AND(logical1, [logical2], ...)",
  OR: "OR(logical1, [logical2], ...)",
  NOT: "NOT(logical)",
  ISBLANK: "ISBLANK(value)",
  ISNUMBER: "ISNUMBER(value)",
  ISTEXT: "ISTEXT(value)",
  ISERROR: "ISERROR(value)",
  ROUND: "ROUND(number, digits)",
  ROUNDUP: "ROUNDUP(number, digits)",
  ROUNDDOWN: "ROUNDDOWN(number, digits)",
  ABS: "ABS(number)",
  INT: "INT(number)",
  MOD: "MOD(number, divisor)",
  POWER: "POWER(number, power)",
  SQRT: "SQRT(number)",
  PI: "PI()",
  PRODUCT: "PRODUCT(number1, [number2], ...)",
  MEDIAN: "MEDIAN(number1, [number2], ...)",
  CONCAT: "CONCAT(text1, [text2], ...)",
  CONCATENATE: "CONCATENATE(text1, [text2], ...)",
  TEXTJOIN: "TEXTJOIN(delimiter, ignore_empty, text1, ...)",
  LEFT: "LEFT(text, [count])",
  RIGHT: "RIGHT(text, [count])",
  MID: "MID(text, start, count)",
  LEN: "LEN(text)",
  UPPER: "UPPER(text)",
  LOWER: "LOWER(text)",
  PROPER: "PROPER(text)",
  TRIM: "TRIM(text)",
  SUBSTITUTE: "SUBSTITUTE(text, old, new, [instance])",
  REPT: "REPT(text, times)",
  FIND: "FIND(find, within, [start])",
  SEARCH: "SEARCH(find, within, [start])",
  VLOOKUP: "VLOOKUP(value, table, column, [approximate])",
  HLOOKUP: "HLOOKUP(value, table, row, [approximate])",
  XLOOKUP: "XLOOKUP(value, lookup_range, return_range, [if_not_found], [match_mode], [search_mode])",
  INDEX: "INDEX(range, row, [column])",
  MATCH: "MATCH(value, range, [type])",
  ROW: "ROW([cell])",
  COLUMN: "COLUMN([cell])",
  ROWS: "ROWS(range)",
  COLUMNS: "COLUMNS(range)",
  TODAY: "TODAY()",
  NOW: "NOW()",
  DATE: "DATE(year, month, day)",
  YEAR: "YEAR(date)",
  MONTH: "MONTH(date)",
  DAY: "DAY(date)",
  WEEKDAY: "WEEKDAY(date)",
  TEXT: "TEXT(value, format)",
  VALUE: "VALUE(text)",
};

export const VOLATILE = new Set(["TODAY", "NOW"]);
/** Functions newer than Excel 2007 need an _xlfn. prefix inside xlsx files. */
export const XLFN = new Set(["XLOOKUP", "IFS", "CONCAT", "TEXTJOIN", "IFNA"]);
