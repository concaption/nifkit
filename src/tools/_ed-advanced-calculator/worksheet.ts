// Evaluates a worksheet (one expression per line) top to bottom with a shared scope.
// Symbolic calls (integrate, solve, factor, expand, limit, diff) are sent to the CAS worker; their
// results come back through `casCache`, so evaluation itself stays synchronous and cheap.
import { explain } from "./errors";
import { format, trimZeros, type FormatOpts, type Shown } from "./format";
import { FloatScope, type M, type NumMode } from "./math";
import { integrate as numIntegrate, findRoots, newton, numericLimit, polyRoots, type F1 } from "./numeric";
import type { CasItem, CasOp } from "./cas";

/* eslint-disable @typescript-eslint/no-explicit-any */

export type Line = { id: string; src: string };
export type CasReq = { key: string; op: CasOp; args: (string | number)[] };
export type CasEntry = { items?: CasItem[]; error?: string };
export type LineResult =
  | { kind: "empty" }
  | { kind: "comment" }
  | { kind: "value"; shown: Shown; value: unknown; approx?: boolean; name?: string }
  | { kind: "func"; text: string; tex?: string }
  | { kind: "cas"; items: { text: string; tex?: string; note?: string }[]; pending?: boolean; note?: string }
  | { kind: "error"; error: string };

export type Def = { params: string[]; body: any };

export const CAS_FUNCS = ["integrate", "solve", "factor", "expand", "limit", "diff", "derivative", "simplify", "rationalize", "roots", "nsolve", "nintegrate"];

/** Split "a, b(c, d), [e, f]" at top-level commas. */
export function splitArgs(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of s) {
    if ("([{".includes(ch)) depth++;
    else if (")]}".includes(ch)) depth--;
    if (ch === "," && depth === 0) {
      out.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/** Remove a trailing // comment (mathjs already treats # as a comment). */
export function stripComment(src: string) {
  const i = src.indexOf("//");
  return i >= 0 ? src.slice(0, i) : src;
}

function matchCall(src: string): { fn: string; args: string[] } | null {
  const m = src.trim().match(/^([a-zA-Z]+)\s*\(([\s\S]*)\)\s*$/);
  if (!m || !CAS_FUNCS.includes(m[1])) return null;
  // Make sure the outer parentheses belong together.
  let depth = 0;
  const inner = m[2];
  for (const ch of inner) {
    if (ch === "(") depth++;
    else if (ch === ")" && --depth < 0) return null;
  }
  return { fn: m[1], args: splitArgs(inner) };
}

const isNumLike = (m: M, v: unknown) => ["number", "BigNumber", "Fraction"].includes((m as any).typeOf(v));

/** Substitute known numeric variables and user functions into an expression, so the CAS sees plain math. */
export function prepare(m: M, src: string, scope: Map<string, unknown>, defs: Map<string, Def>, keep: string[]): string {
  const mm = m as any;
  const sub = (node: any, depth = 0): any =>
    node.transform((n: any) => {
      if (depth > 20) return n;
      if (n.isFunctionNode && defs.has(n.fn?.name)) {
        const d = defs.get(n.fn.name)!;
        const map = new Map<string, any>();
        d.params.forEach((p, i) => map.set(p, n.args[i] ? sub(n.args[i], depth + 1) : new mm.SymbolNode(p)));
        const body = d.body.transform((x: any) => (x.isSymbolNode && map.has(x.name) ? new mm.ParenthesisNode(map.get(x.name)) : x));
        return new mm.ParenthesisNode(sub(body, depth + 1));
      }
      if (n.isSymbolNode && !keep.includes(n.name) && scope.has(n.name)) {
        const v = scope.get(n.name);
        if (isNumLike(m, v)) {
          const t = mm.typeOf(v);
          const s = t === "Fraction" ? `${(v as any).s < 0 ? "-" : ""}${(v as any).n}/${(v as any).d}` : trimZeros(mm.format(v, { precision: 17, notation: "fixed" }));
          return mm.parse(`(${s})`);
        }
      }
      return n;
    });
  let node = mm.parse(src);
  node = sub(node);
  return node
    .toString({ implicit: "show", parenthesis: "keep" })
    .replace(/\bln\(/g, "log(")
    .replace(/\blog10\(/g, "log10(");
}

/** Compile an expression in one variable to a fast float function. */
export function compile1(m: M, src: string, v: string, scope?: Map<string, unknown>): F1 {
  const code = (m as any).compile(src);
  const sc = new Map<string, unknown>(scope ?? []);
  return (x: number) => {
    sc.set(v, x);
    try {
      const r = code.evaluate(sc);
      return typeof r === "number" ? r : r && typeof r.toNumber === "function" ? r.toNumber() : r && typeof r.re === "number" && Math.abs(r.im) < 1e-12 ? r.re : NaN;
    } catch {
      return NaN;
    }
  };
}

/** Pick the main variable of an expression: x if present, else the first unknown symbol. */
export function mainVar(m: M, src: string, scope: Map<string, unknown>): string {
  const syms: string[] = [];
  try {
    (m as any).parse(src.replace(/=/g, "-")).traverse((n: any, _p: any, parent: any) => {
      if (n.isSymbolNode && !(parent?.isFunctionNode && parent.fn === n) && !scope.has(n.name) && !(n.name in (m as any)) && !syms.includes(n.name)) syms.push(n.name);
    });
  } catch {}
  return syms.includes("x") ? "x" : (syms[0] ?? "x");
}

export type EvalOut = { results: LineResult[]; requests: CasReq[]; scope: Map<string, unknown>; defs: Map<string, Def>; lastValue: unknown };

export function evaluateSheet(
  m: M,
  mFloat: M,
  num: NumMode,
  lines: Line[],
  opts: FormatOpts,
  t: Record<string, string>,
  casCache: Map<string, CasEntry>,
): EvalOut {
  const mm = m as any;
  const scope = new Map<string, unknown>();
  const defs = new Map<string, Def>();
  const results: LineResult[] = [];
  const requests: CasReq[] = [];
  let last: unknown = undefined;
  scope.set("ans", 0);

  for (const line of lines) {
    const raw = line.src;
    const trimmed = raw.trim();
    if (!trimmed) {
      results.push({ kind: "empty" });
      continue;
    }
    if (trimmed.startsWith("#") || trimmed.startsWith("//")) {
      results.push({ kind: "comment" });
      continue;
    }
    const src = stripComment(raw).replace(/#.*$/, "").trim();
    if (!src) {
      results.push({ kind: "comment" });
      continue;
    }
    try {
      const call = matchCall(src);
      if (call) {
        results.push(casLine(m, mFloat, call, scope, defs, t, casCache, requests, opts));
        continue;
      }
      // User function definitions are remembered for the CAS and graph.
      let node: any = null;
      try {
        node = mm.parse(src);
      } catch {}
      if (node?.isFunctionAssignmentNode) {
        node.compile().evaluate(scope);
        // Keep the body parsed with plain numbers, so exact-mode constants do not print as "2/1".
        const plain = (mFloat as any).parse(src);
        defs.set(node.name, { params: node.params, body: plain.expr });
        const head = `${node.name}(${node.params.join(", ")})`;
        results.push({ kind: "func", text: `${head} = ${plain.expr.toString()}`, tex: `${head} = ${plain.expr.toTex({ parenthesis: "auto", implicit: "hide" })}` });
        continue;
      }
      let value: unknown;
      let approx = false;
      try {
        value = node ? node.compile().evaluate(scope) : mm.evaluate(src, scope);
      } catch (e) {
        if (num === "float") throw e;
        // Exact fractions and BigNumbers do not cover every function: retry with ordinary floats.
        value = (mFloat as any).evaluate(src, new FloatScope(scope, mFloat));
        approx = true;
      }
      if (mm.typeOf(value) === "ResultSet") value = (value as any).entries[(value as any).entries.length - 1];
      if (typeof value === "function") {
        results.push({ kind: "func", text: (value as any).syntax ?? src });
        continue;
      }
      if (value === undefined) {
        results.push({ kind: "comment" });
        continue;
      }
      const name = node?.isAssignmentNode ? node.object?.name : undefined;
      last = value;
      scope.set("ans", value);
      results.push({ kind: "value", shown: format(approx ? mFloat : m, value, opts), value, approx, name });
    } catch (e) {
      results.push({ kind: "error", error: explain(e, t) });
    }
  }
  return { results, requests, scope, defs, lastValue: last };
}

function casLine(
  m: M,
  mFloat: M,
  call: { fn: string; args: string[] },
  scope: Map<string, unknown>,
  defs: Map<string, Def>,
  t: Record<string, string>,
  cache: Map<string, CasEntry>,
  requests: CasReq[],
  opts: FormatOpts,
): LineResult {
  const { fn, args } = call;
  const mm = m as any;
  const num = (s: string) => {
    const v = (mFloat as any).evaluate(prepare(mFloat, s, scope, defs, []).replace(/\binf(inity)?\b/gi, "Infinity"));
    return typeof v === "number" ? v : Number((mFloat as any).number(v));
  };
  const fmtN = (x: number) => format(mFloat, x, opts).text;
  if (!args.length) throw new Error("Too few arguments in function " + fn);

  // mathjs symbolic helpers (synchronous). They take the expression itself, not a string.
  if (fn === "rationalize") {
    const expr = prepare(mFloat, args[0], scope, defs, ["x", "y", "z", "t"]);
    const node = (mFloat as any).rationalize(expr);
    return { kind: "value", shown: format(mFloat, node, opts), value: node };
  }
  if (fn === "derivative") {
    const v = args[1] ?? "x";
    const expr = prepare(mFloat, args[0], scope, defs, [v]);
    const node = (mFloat as any).derivative(expr, v);
    return { kind: "value", shown: format(mFloat, node, opts), value: node };
  }
  // Numeric helpers run right here.
  if (fn === "roots") {
    const expr = prepare(mFloat, args[0], scope, defs, []);
    const v = args[1] ?? mainVar(m, expr, scope);
    const r = (mFloat as any).rationalize(expr, {}, true);
    const coef: number[] = (r.coefficients as any[]).map((c) => Number(c));
    if (!coef.length || r.variables.length > 1) throw new Error(t.errNotPolynomial);
    const roots = polyRoots(coef);
    if (!roots.length) return { kind: "cas", items: [{ text: t.noRoots }] };
    return {
      kind: "cas",
      items: roots.map((z) => {
        const s = z.im === 0 ? fmtN(z.re) : format(mFloat, mm.complex(z.re, z.im), opts).text;
        return { text: `${v} = ${s}`, tex: `${v} = ${s.replace(/i$/, "i")}` };
      }),
    };
  }
  if (fn === "nsolve") {
    const eq = args[0].includes("=") ? args[0].split("=").map((s) => `(${s})`).join("-") : args[0];
    const expr = prepare(mFloat, eq, scope, defs, []);
    const v = args[1] && /^[a-zA-Z_]\w*$/.test(args[1]) ? args[1] : mainVar(m, expr, scope);
    const f = compile1(mFloat, expr, v);
    const rest = args.slice(args[1] && /^[a-zA-Z_]\w*$/.test(args[1]) ? 2 : 1).map(num);
    let roots: number[];
    if (rest.length >= 2) roots = findRoots(f, rest[0], rest[1], 4000);
    else if (rest.length === 1) {
      const r = newton(f, rest[0]);
      roots = r === null ? [] : [r];
    } else roots = findRoots(f, -100, 100, 20000);
    if (!roots.length) return { kind: "cas", items: [{ text: t.noRealRoots }] };
    return { kind: "cas", items: roots.slice(0, 50).map((r) => ({ text: `${v} ≈ ${fmtN(r)}` })), note: t.numericNote };
  }
  if (fn === "nintegrate") {
    const expr = prepare(mFloat, args[0], scope, defs, []);
    const v = args.length >= 4 ? args[1] : mainVar(m, expr, scope);
    const [a, b] = (args.length >= 4 ? args.slice(2, 4) : args.slice(1, 3)).map(num);
    const val = numIntegrate(compile1(mFloat, expr, v), a, b);
    return { kind: "cas", items: [{ text: `≈ ${fmtN(val)}` }], note: t.numericNote };
  }

  // Symbolic: build a request.
  let op: CasOp;
  let reqArgs: (string | number)[];
  let numericFallback: (() => string) | null = null;
  if (fn === "solve") {
    const eqs = args.filter((a) => a.includes("="));
    const vars = args.filter((a) => !a.includes("=") && /^[a-zA-Z_]\w*$/.test(a));
    const keepV = vars.length ? vars : ["x", "y", "z"];
    const prepEq = (e: string) => {
      const [l, r] = e.split("=");
      return `${prepare(mFloat, l, scope, defs, keepV)}=${prepare(mFloat, r || "0", scope, defs, keepV)}`;
    };
    if (eqs.length > 1) {
      op = "system";
      reqArgs = [eqs.map(prepEq).join("\n")];
    } else {
      const e = eqs[0] ?? `${args[0]}=0`;
      const pe = prepEq(e);
      const v = vars[0] ?? mainVar(m, pe, scope);
      op = "solve";
      reqArgs = [pe, v];
      numericFallback = () => {
        const [l, r] = pe.split("=");
        const f = compile1(mFloat, `(${l})-(${r})`, v);
        const roots = findRoots(f, -100, 100, 20000);
        return roots.length ? roots.slice(0, 20).map((x) => `${v} ≈ ${fmtN(x)}`).join("\n") : t.noRealRoots;
      };
    }
  } else if (fn === "factor" || fn === "expand" || fn === "simplify") {
    op = fn;
    reqArgs = [prepare(mFloat, args[0], scope, defs, ["x", "y", "z", "t"])];
  } else if (fn === "diff") {
    const expr = prepare(mFloat, args[0], scope, defs, [args[1] ?? "x"]);
    op = "diff";
    reqArgs = [expr, args[1] ?? mainVar(m, expr, scope), args[2] ? num(args[2]) : 1];
  } else if (fn === "integrate") {
    const v = args[1] && /^[a-zA-Z_]\w*$/.test(args[1]) ? args[1] : null;
    const expr = prepare(mFloat, args[0], scope, defs, [v ?? "x"]);
    const vv = v ?? mainVar(m, expr, scope);
    const bounds = args.slice(v ? 2 : 1);
    if (bounds.length >= 2) {
      const a = num(bounds[0]);
      const b = num(bounds[1]);
      op = "defint";
      reqArgs = [expr, vv, isFinite(a) ? a : a > 0 ? "Infinity" : "-Infinity", isFinite(b) ? b : b > 0 ? "Infinity" : "-Infinity"];
      numericFallback = () => `≈ ${fmtN(numIntegrate(compile1(mFloat, expr, vv), a, b))}`;
    } else {
      op = "integrate";
      reqArgs = [expr, vv];
    }
  } else {
    // limit(expr, x, point)
    const v = args[1] ?? "x";
    const expr = prepare(mFloat, args[0], scope, defs, [v]);
    const pt = args[2] ?? "0";
    op = "limit";
    const p = num(pt);
    reqArgs = [expr, v, isFinite(p) ? p : p > 0 ? "Infinity" : "-Infinity"];
    numericFallback = () => {
      const { left: l, right: r } = numericLimit(compile1(mFloat, expr, v), p);
      if (!isFinite(p)) return `≈ ${fmtN(p > 0 ? r : l)}`;
      if (l === r || Math.abs(l - r) < 1e-6 * Math.max(1, Math.abs(l))) return `≈ ${fmtN((l + r) / 2)}`;
      return `${t.limitLeft} ≈ ${fmtN(l)}, ${t.limitRight} ≈ ${fmtN(r)}`;
    };
  }
  const key = `${op}|${reqArgs.join("|")}`;
  const hit = cache.get(key);
  if (!hit) {
    requests.push({ key, op, args: reqArgs });
    return { kind: "cas", items: [], pending: true };
  }
  const fallback = (): LineResult | null => {
    if (fn === "simplify") {
      // The CAS could not do it: fall back to mathjs' rule-based simplifier.
      const node = (mFloat as any).simplify(reqArgs[0]);
      return { kind: "value", shown: format(mFloat, node, opts), value: node };
    }
    if (numericFallback) return { kind: "cas", items: numericFallback().split("\n").map((text) => ({ text })), note: t.numericNote };
    return null;
  };
  if (hit.error || !hit.items) return fallback() ?? { kind: "error", error: explain(hit.error ?? "", t) };
  let items = hit.items;
  if (items.some((i) => i.unevaluated)) return fallback() ?? { kind: "error", error: t.errNoClosedForm };
  const digits = Math.min(15, opts.digits);
  if (op === "solve") {
    // Numeric solutions from the CAS can include stray values: keep the ones that satisfy the equation.
    const [l, r] = String(reqArgs[0]).split("=");
    const f = compile1(mFloat, `(${l})-(${r ?? 0})`, String(reqArgs[1]));
    items = items.filter((it) => {
      if (!isUgly(it.text) || !it.decimal) return true;
      const x = Number(it.decimal);
      if (!isFinite(x)) return true;
      const y = f(x);
      return isFinite(y) && Math.abs(y) < 1e-6 * Math.max(1, Math.abs(x));
    });
    if (items.length > 12) items = items.sort((a, b) => Math.abs(Number(a.decimal ?? 0)) - Math.abs(Number(b.decimal ?? 0))).slice(0, 12);
    items.sort((a, b) => (a.decimal && b.decimal ? Number(a.decimal) - Number(b.decimal) : 0));
  }
  if (!items.length) return fallback() ?? { kind: "cas", items: [{ text: op === "solve" || op === "system" ? t.noSolutions : "" }] };
  const v = op === "solve" ? String(reqArgs[1]) : "";
  return { kind: "cas", items: items.map((i) => toShown(mFloat, i, v, digits)) };
}

const isUgly = (s: string) => /\d{6,}\s*\/\s*\d{4,}/.test(s) || /\d{16,}/.test(s);
const roundDec = (d: string, digits: number) => {
  const n = Number(d);
  return isFinite(n) && !/i/.test(d) ? trimZeros(n.toPrecision(digits)).replace(/\.?0+e/, "e") : d;
};

/** Prefer mathjs TeX (parsed from the CAS text) and decimals for long rational approximations. */
export function toShown(m: M, i: CasItem, v = "", digits = 12): { text: string; tex?: string; note?: string } {
  const ugly = isUgly(i.text) && !!i.decimal;
  const body = ugly ? roundDec(i.decimal!, digits) : i.text;
  let tex = i.tex;
  try {
    tex = (m as any).parse(body.replace(/^[a-zA-Z_]\w*\s*=\s*/, "")).toTex({ parenthesis: "auto", implicit: "hide" });
    const lhs = body.match(/^([a-zA-Z_]\w*)\s*=/);
    if (lhs) tex = `${lhs[1]} = ${tex}`;
  } catch {}
  const rel = ugly ? "≈" : "=";
  return {
    text: v ? `${v} ${rel} ${body}` : ugly ? `≈ ${body}` : body,
    tex: v ? `${v} ${ugly ? "\\approx" : "="} ${tex}` : ugly ? `\\approx ${tex}` : tex,
    note: !ugly && i.decimal && i.decimal !== body ? `≈ ${roundDec(i.decimal, digits)}` : undefined,
  };
}
