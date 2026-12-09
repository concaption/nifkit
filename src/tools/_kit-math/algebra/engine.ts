// The step engine: solve (linear, quadratic, polynomial, rational, literal), inequalities with a sign chart,
// linear systems by Gauss-Jordan, simplify / expand / factor rational expressions, and exact arithmetic.
// Pure functions, no DOM: unit-tested with node and reusable by other kit-math tools.
import { Q, blcm, isqrt, splitSquare } from "./rational";
import { type Node, type Parsed, type Relation, type RelOp, nodeTex, nodeText, parse, relTex, varTex, varsOf } from "./parse";
import {
  type Poly,
  pCoeffsIn,
  pConst,
  pConstVal,
  pDegIn,
  pEvalQ,
  pIsConst,
  pIsZero,
  pLead,
  pMul,
  pNeg,
  pScale,
  pSub,
  pTex,
  pText,
  pTotalDeg,
  pVars,
  pTermCount,
  uEvalF,
  uFromPoly,
  uRootsNumeric,
  pEval,
  pAdd,
} from "./poly";
import { type Factor, type Factored, factorPoly, factoredPoly, factoredTex, factoredText, mergeFactors, primitive } from "./factor";
import { type Rat, Unsupported, addTerms, fromNode, isExpandedTerm, rAsPoly, rIsPoly, rSub } from "./ratexpr";
import { type SignTable, type Step, Steps } from "./steps";

export type Mode = "auto" | "solve" | "simplify" | "expand" | "factor";

export type Interval = { lo: number; hi: number; loIn: boolean; hiIn: boolean; loTex: string; hiTex: string };
export type Extra = { key: string; tex: string; text: string };

export type Result = {
  kind: "solve" | "inequality" | "system" | "simplify" | "expand" | "factor" | "evaluate";
  inputTex: string;
  answerTex: string;
  answerText: string;
  steps: Step[];
  extras: Extra[];
  /** Notes keys for the UI ("partial", "complex", "noReal", ...). */
  notes: string[];
  variable?: string;
  /** Number line for inequalities. */
  intervals?: Interval[];
  points?: { x: number; tex: string; filled: boolean }[];
  /** Expressions for the graphing calculator link (y = ...). */
  graph?: string[];
};

export type EngineError = { error: string; pos?: number; fallback?: boolean };

const isEq = (op: RelOp) => op === "=";

/* ---------------------------------------------------------------- roots */

type Root = { tex: string; text: string; re: number; im: number; exact: boolean };

function qRoot(q: Q): Root {
  return { tex: q.toTex(), text: q.toString(), re: q.toNumber(), im: 0, exact: true };
}

/** Roots of a x^2 + b x + c (rational coefficients), exact with simplified radicals. */
function quadRoots(a: Q, b: Q, c: Q): Root[] {
  const D = b.mul(b).sub(Q.of(4).mul(a).mul(c));
  const twoA = a.mul(Q.of(2));
  if (D.isZero()) return [qRoot(b.neg().div(twoA))];
  // sqrt(D) = sqrt(Dn * Dd) / Dd = k sqrt(m) / Dd
  const neg = D.sign() < 0;
  const absD = D.abs();
  const [k, m] = splitSquare(absD.n * absD.d);
  const rad = new Q(k, absD.d); // coefficient of sqrt(m)
  const p = b.neg().div(twoA); // real part
  const s = rad.div(twoA).abs(); // coefficient of sqrt(m) (and i)
  const out: Root[] = [];
  for (const sign of [1, -1]) {
    const pv = p.toNumber();
    const sv = s.toNumber() * Math.sqrt(Number(m));
    if (m === 1n && !neg) {
      const r = sign > 0 ? p.add(s) : p.sub(s);
      out.push(qRoot(r));
      continue;
    }
    // Common denominator form: (P ± K sqrt(m) [i]) / L
    const L = blcm(p.d, s.d);
    const P = p.mul(Q.of(L));
    const K = s.mul(Q.of(L));
    const radTex = `${K.isOne() ? "" : K.toTex()}${m === 1n ? "" : `\\sqrt{${m}}`}${neg ? (m === 1n ? "i" : "\\,i") : ""}` || "1";
    const radText = `${K.isOne() ? "" : K.toString()}${m === 1n ? "" : `sqrt(${m})`}${neg ? (m === 1n ? "i" : "*i") : ""}` || "1";
    const op = sign > 0 ? "+" : "-";
    const numTex = P.isZero() ? `${sign > 0 ? "" : "-"}${radTex}` : `${P.toTex()} ${op} ${radTex}`;
    const numText = P.isZero() ? `${sign > 0 ? "" : "-"}${radText}` : `${P.toString()} ${op} ${radText}`;
    const tex = L === 1n ? numTex : `\\frac{${numTex}}{${L}}`;
    const text = L === 1n ? numText : `(${numText})/${L}`;
    out.push({ tex, text, re: neg ? pv : pv + sign * sv, im: neg ? sign * sv : 0, exact: true });
  }
  return out;
}

const fmtNum = (x: number) => {
  if (!Number.isFinite(x)) return String(x);
  const r = Number(x.toPrecision(10));
  return Math.abs(r) < 1e-12 ? "0" : String(r);
};

function numericRoots(u: Q[]): Root[] {
  return uRootsNumeric(u).map((z) => {
    const re = fmtNum(z.re);
    const im = fmtNum(Math.abs(z.im));
    const text = z.im === 0 ? re : `${re === "0" ? "" : re + (z.im > 0 ? " + " : " - ")}${re === "0" && z.im < 0 ? "-" : ""}${im}i`;
    return { tex: `\\approx ${text.replace(/i$/, "\\,i")}`, text: `≈ ${text}`, re: z.re, im: z.im, exact: false };
  });
}

/** Roots of a factored univariate polynomial (distinct). */
function rootsOfFactors(fs: Factor[], v: string): Root[] {
  const out: Root[] = [];
  for (const f of fs) {
    const u = uFromPoly(f.p, v);
    if (!u) continue;
    const d = u.length - 1;
    if (d === 1) out.push(qRoot(u[0].neg().div(u[1])));
    else if (d === 2) out.push(...quadRoots(u[2], u[1], u[0]));
    else if (d > 2) out.push(...numericRoots(u));
  }
  const seen = new Set<string>();
  return out.filter((r) => (seen.has(r.text) ? false : (seen.add(r.text), true)));
}

const sortRoots = (rs: Root[]) => rs.slice().sort((a, b) => (a.im === 0) === (b.im === 0) ? a.re - b.re || a.im - b.im : a.im === 0 ? -1 : 1);

/* ---------------------------------------------------------------- helpers */

function relSides(rel: Relation): [Rat, Rat] {
  return [fromNode(rel.lhs), fromNode(rel.rhs)];
}
const ratTex = (r: Rat, order?: string[]) => (pIsConst(r.d) && pConstVal(r.d).isOne() ? pTex(r.n, order) : rIsPoly(r) ? pTex(rAsPoly(r), order) : `\\frac{${pTex(r.n, order)}}{${pTex(r.d, order)}}`);

function chooseVar(vars: string[], want?: string): string {
  if (want && vars.includes(want)) return want;
  for (const v of ["x", "y", "z", "t", "n", "a"]) if (vars.includes(v)) return v;
  return vars[0];
}

/** Variable order: the solve variable first, then x y z..., then the rest alphabetically. */
function orderVars(vars: string[], first?: string): string[] {
  const pri = ["x", "y", "z", "w", "t"];
  return vars.slice().sort((a, b) => {
    if (a === first) return -1;
    if (b === first) return 1;
    const ia = pri.indexOf(a);
    const ib = pri.indexOf(b);
    if (ia >= 0 || ib >= 0) return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    return a < b ? -1 : 1;
  });
}

/** Least common multiple of denominators (factored, content 1). */
function lcmOf(dens: Poly[]): Factored {
  const m = new Map<string, Factor>();
  for (const d of dens) {
    if (pIsConst(d)) continue;
    const F = factorPoly(d);
    for (const f of F.fs) {
      const k = pText(f.p);
      const cur = m.get(k);
      if (!cur || cur.e < f.e) m.set(k, { p: f.p, e: f.e });
    }
  }
  return { c: Q.ONE, fs: [...m.values()], partial: false };
}

/** Clear fractions: L, R (rational) -> polynomials NL = NR with the multiplier used. */
function clearDenominators(L: Rat, R: Rat): { NL: Poly; NR: Poly; lcd: Factored | null; coefLcd: bigint } {
  if (rIsPoly(L) && rIsPoly(R)) {
    const pl = rAsPoly(L);
    const pr = rAsPoly(R);
    let l = 1n;
    for (const q of [...pl.values(), ...pr.values()]) l = blcm(l, q.d);
    if (l === 1n) return { NL: pl, NR: pr, lcd: null, coefLcd: 1n };
    return { NL: pScale(pl, Q.of(l)), NR: pScale(pr, Q.of(l)), lcd: null, coefLcd: l };
  }
  const lcd = lcmOf([L.d, R.d]);
  return { NL: timesLcd(L, lcd), NR: timesLcd(R, lcd), lcd, coefLcd: 1n };
}

/** r * LCD as a polynomial (LCD must be a multiple of r.d). */
function timesLcd(r: Rat, lcd: Factored): Poly {
  const F = factorPoly(r.d);
  const rem = lcd.fs.map((f) => ({ p: f.p, e: f.e - (F.fs.find((g) => pText(g.p) === pText(f.p))?.e ?? 0) })).filter((f) => f.e > 0);
  return pMul(r.n, factoredPoly({ c: F.c.inv(), fs: rem, partial: false }));
}

/* ---------------------------------------------------------------- solve one equation */

function solveEquation(rel: Relation, want: string | undefined, st: Steps): Result {
  const allVars = [...varsOf(rel.lhs), ...varsOf(rel.rhs)].filter((v, i, a) => a.indexOf(v) === i);
  const inputTex = `${nodeTex(rel.lhs)} ${relTex[rel.op]} ${nodeTex(rel.rhs)}`;
  const [L, R] = relSides(rel);
  if (!allVars.length) {
    const diff = rAsPoly(rSub(L, R));
    const ok = pIsZero(diff);
    st.add(ok ? "trueStatement" : "falseStatement", `${ratTex(L)} ${ok ? "=" : "\\ne"} ${ratTex(R)}`);
    return base("solve", inputTex, ok ? "\\text{true}" : "\\text{false}", ok ? "true" : "false", st, { notes: [ok ? "isTrue" : "isFalse"] });
  }
  const v = chooseVar(allVars, want);
  const order = orderVars(allVars, v);
  const others = allVars.filter((x) => x !== v);
  const V = varTex(v);

  // Domain: values that make a denominator zero (univariate only).
  const badRoots: Root[] = [];
  for (const d of [L.d, R.d]) {
    if (pIsConst(d) || others.some((o) => pDegIn(d, o) > 0)) continue;
    const F = factorPoly(d);
    for (const r of rootsOfFactors(F.fs, v)) if (r.im === 0) badRoots.push(r);
  }
  if (badRoots.length) st.add("domain", `${V} \\ne ${uniqueRoots(badRoots).map((r) => r.tex).join(",\\ ")}`);

  const { NL, NR, lcd, coefLcd } = clearDenominators(L, R);
  if (lcd && lcd.fs.length) {
    st.add("multiplyLcd", [`\\text{LCD} = ${factoredTex(lcd, order)}`, `${pTex(NL, order)} = ${pTex(NR, order)}`]);
  } else if (coefLcd > 1n) {
    st.add("clearFractions", `${pTex(NL, order)} = ${pTex(NR, order)}`, { n: coefLcd.toString() });
  } else {
    const was = `${nodeTex(rel.lhs)} = ${nodeTex(rel.rhs)}`;
    const now = `${pTex(NL, order)} = ${pTex(NR, order)}`;
    const expanded = addTerms(rel.lhs).every((t) => isExpandedTerm(t.n)) && addTerms(rel.rhs).every((t) => isExpandedTerm(t.n));
    if (!expanded && was !== now) st.add("expandSides", now);
  }

  const F = pSub(NL, NR);
  const deg = pDegIn(F, v);
  const out = (answerTex: string, answerText: string, rest: Partial<Result> = {}) =>
    base("solve", inputTex, answerTex, answerText, st, { variable: v, graph: others.length ? undefined : [nodeText(rel.lhs), nodeText(rel.rhs)], ...rest });

  if (pIsZero(F)) {
    st.add("identity", "0 = 0");
    return out(badRoots.length ? `${V} \\in \\mathbb{R},\\ ${V} \\ne ${uniqueRoots(badRoots).map((r) => r.tex).join(",\\ ")}` : `${V} \\in \\mathbb{R}`, "all real numbers", { notes: ["allReals"] });
  }
  if (deg <= 0) {
    if (others.length) {
      st.add("noVariable", undefined, { v });
      return out("\\text{-}", "", { notes: ["noVariable"] });
    }
    st.add("contradiction", `${pTex(F, order)} = 0`);
    return out("\\varnothing", "no solution", { notes: ["noSolution"] });
  }

  if (deg === 1) {
    // a v + b = 0 with a, b free of v (polynomials in the other variables).
    let [b, a] = pCoeffsIn(F, v);
    b ??= new Map();
    let negated = false;
    // Keep the coefficient of v positive in the final division (y = m x + b -> x = (y - b)/m).
    if (!pIsConst(a) && pLead(a).sign() < 0) {
      a = pNeg(a);
      b = pNeg(b);
      negated = true;
    }
    const aL = pCoeffsIn(NL, v)[1] ?? new Map();
    const aR = pCoeffsIn(NR, v)[1] ?? new Map();
    const bL = pCoeffsIn(NL, v)[0] ?? new Map();
    const bR = pCoeffsIn(NR, v)[0] ?? new Map();
    const vPoly = (c: Poly) => pMul(c, new Map([[v, Q.ONE]]));
    let moved = "";
    if (!pIsZero(aR) || !pIsZero(bL)) {
      moved = `${pTex(pSub(vPoly(aL), vPoly(aR)), order) || "0"} = ${pTex(pSub(bR, bL), order)}`;
      st.add("moveTerms", [moved]);
    }
    if (negated) {
      moved = `${pTex(vPoly(a), order)} = ${pTex(pNeg(b), order)}`;
      st.add("timesMinusOne", moved);
    }
    const lhsTex = pTex(vPoly(a), order);
    const rhs = pNeg(b ?? new Map());
    if (pTermCount(a) > 1 || !pIsConst(a)) {
      if (pTermCount(a) > 1) st.add("factorOut", `${pTex(a.size > 1 ? a : a, order).length ? `\\left(${pTex(a, order)}\\right)${V}` : lhsTex} = ${pTex(rhs, order)}`, { v });
    } else if ((!pIsZero(aR) || !pIsZero(bL)) && moved !== `${lhsTex} = ${pTex(rhs, order)}`) st.add("combine", `${lhsTex} = ${pTex(rhs, order)}`);
    // v = rhs / a
    const num = rhs;
    if (pIsConst(a)) {
      const av = pConstVal(a);
      const res = pScale(num, av.inv());
      if (!av.isOne()) st.add("divide", `${V} = ${pIsConst(num) ? `\\frac{${pConstVal(num).toTex()}}{${av.toTex()}}` : `\\frac{${pTex(num, order)}}{${av.toTex()}}`}`, { a: av.toString() });
      if (!others.length) {
        const r = pConstVal(res);
        if (badRoots.some((x) => Math.abs(x.re - r.toNumber()) < 1e-12)) {
          st.add("extraneous", `${V} = ${r.toTex()}`);
          return out("\\varnothing", "no solution", { notes: ["noSolution"] });
        }
        const extras: Extra[] = r.isInt() ? [] : [{ key: "decimal", tex: `${V} \\approx ${fmtNum(r.toNumber())}`, text: fmtNum(r.toNumber()) }];
        return out(`${V} = ${r.toTex()}`, `${v} = ${r.toString()}`, { extras });
      }
      return out(`${V} = ${pTex(res, order)}`, `${v} = ${pText(res)}`);
    }
    // Literal equation: simplify num / a by cancelling common factors.
    const simp = cancelRat({ n: num, d: a }, order);
    const ansTex = `${V} = ${simp.tex}`;
    st.add("divide", ansTex, { a: pText(a) });
    return out(ansTex, `${v} = ${simp.text}`, { notes: ["assumeNonZero"], extras: [{ key: "condition", tex: `${pTex(a, order)} \\ne 0`, text: `${pText(a)} != 0` }] });
  }

  if (others.length) throw new FallbackNeeded();

  // Polynomial of degree >= 2 in one variable: standard form, then factor or the quadratic formula.
  const lc = pLead(F);
  const G = lc.sign() < 0 ? pNeg(F) : F;
  st.add("standardForm", `${pTex(G, order)} = 0`);
  const u = uFromPoly(G, v)!;
  let roots: Root[];
  let notes: string[] = [];
  if (deg === 2) {
    const [c, b, a] = u;
    const D = b.mul(b).sub(Q.of(4).mul(a).mul(c));
    const fs = factorPoly(G);
    const factorsNice = fs.fs.length > 1 || (fs.fs[0]?.e ?? 0) > 1;
    if (factorsNice && !b.isZero()) {
      const sub = new Steps(true);
      factorPoly(G, sub, order);
      st.list.push(...sub.list);
      st.add("zeroProduct", fs.fs.map((f) => `${pTex(f.p, order)} = 0`).join("\\quad\\text{or}\\quad "));
    } else if (b.isZero() && !c.isZero()) {
      // a v^2 = -c -> v = ± sqrt(-c/a)
      const rhs = c.neg().div(a);
      st.add("isolateSquare", `${V}^2 = ${rhs.toTex()}`);
      st.add("squareRoot", `${V} = \\pm\\sqrt{${rhs.toTex()}}`);
    } else {
      st.add("quadFormula", [`${V} = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}`, `a = ${a.toTex()},\\ b = ${b.toTex()},\\ c = ${c.toTex()}`]);
      st.add(D.sign() < 0 ? "discriminantNeg" : D.isZero() ? "discriminantZero" : "discriminant", `\\Delta = ${wrapT(b.toTex())}^2 - 4\\cdot ${wrapT(a.toTex())}\\cdot ${wrapT(c.toTex())} = ${D.toTex()}`, { d: D.toString() });
      st.add("substitute", `${V} = \\frac{${b.neg().toTex()} \\pm \\sqrt{${D.toTex()}}}{${a.mul(Q.of(2)).toTex()}}`);
    }
    roots = quadRoots(a, b, c);
    if (D.sign() < 0) notes = ["complex"];
  } else {
    const sub = new Steps(true);
    const fs = factorPoly(G, sub, order);
    st.list.push(...sub.list);
    if (fs.fs.length > 1 || fs.fs.some((f) => f.e > 1)) {
      st.add("factored", `${factoredTex(fs, order)} = 0`);
      st.add("zeroProduct", mergeFactors(fs.fs).map((f) => `${pTex(f.p, order)} = 0`).join("\\quad\\text{or}\\quad "));
    }
    roots = rootsOfFactors(fs.fs, v);
    if (roots.some((r) => !r.exact)) notes.push("numeric");
    if (roots.some((r) => r.im !== 0)) notes.push("complex");
  }

  roots = sortRoots(roots);
  // Extraneous roots of a rational equation.
  const bad = roots.filter((r) => r.im === 0 && badRoots.some((b) => Math.abs(b.re - r.re) < 1e-9));
  if (bad.length) {
    st.add("extraneous", bad.map((r) => `${V} = ${r.tex}`).join(",\\quad "));
    roots = roots.filter((r) => !bad.includes(r));
  }
  const real = roots.filter((r) => r.im === 0);
  if (!roots.length) return out("\\varnothing", "no solution", { notes: ["noSolution", ...notes] });
  if (!real.length) notes.push("noReal");
  const ansTex = roots.map((r) => `${V} ${r.exact ? "= " : ""}${r.tex}`).join(",\\quad ");
  const ansText = roots.map((r) => `${v} ${r.exact ? "= " : ""}${r.text}`).join(", ");
  const extras: Extra[] = [];
  const approx = roots.filter((r) => r.exact && !/^-?\d+$/.test(r.text));
  if (approx.length)
    extras.push({
      key: "decimal",
      tex: approx.map((r) => `${V} \\approx ${fmtNum(r.re)}${r.im ? ` ${r.im > 0 ? "+" : "-"} ${fmtNum(Math.abs(r.im))}\\,i` : ""}`).join(",\\quad "),
      text: approx.map((r) => `${fmtNum(r.re)}${r.im ? ` ${r.im > 0 ? "+" : "-"} ${fmtNum(Math.abs(r.im))}i` : ""}`).join(", "),
    });
  return out(ansTex, ansText, { extras, notes });
}

const wrapT = (s: string) => (s.startsWith("-") ? `\\left(${s}\\right)` : s);
function uniqueRoots(rs: Root[]): Root[] {
  const seen = new Set<string>();
  return sortRoots(rs).filter((r) => (seen.has(r.text) ? false : (seen.add(r.text), true)));
}

export class FallbackNeeded extends Error {
  constructor() {
    super("fallback");
  }
}

/* ---------------------------------------------------------------- inequalities */

type Crit = { x: number; tex: string; zeroOfNum: boolean; zeroOfDen: boolean };

function solveInequalities(rels: Relation[], want: string | undefined, st: Steps): Result {
  const allVars = [...new Set(rels.flatMap((r) => [...varsOf(r.lhs), ...varsOf(r.rhs)]))];
  if (allVars.length !== 1) throw new EngineFail("ineqOneVar");
  const v = allVars[0];
  const V = varTex(v);
  const inputTex = rels.length === 2 && nodeTex(rels[0].rhs) === nodeTex(rels[1].lhs) ? `${nodeTex(rels[0].lhs)} ${relTex[rels[0].op]} ${nodeTex(rels[0].rhs)} ${relTex[rels[1].op]} ${nodeTex(rels[1].rhs)}` : rels.map((r) => `${nodeTex(r.lhs)} ${relTex[r.op]} ${nodeTex(r.rhs)}`).join(",\\ ");
  if (rels.length > 1) st.add("splitCompound", rels.map((r) => `${nodeTex(r.lhs)} ${relTex[r.op]} ${nodeTex(r.rhs)}`).join("\\quad\\text{and}\\quad"));
  let sets: Interval[] | null = null;
  for (const rel of rels) {
    const one = oneInequality(rel, v, st);
    sets = sets ? intersect(sets, one) : one;
  }
  const ivs = mergeIntervals(sets ?? []);
  if (rels.length > 1) st.add("intersect", intervalsTex(ivs, V));
  const ans = intervalsTex(ivs, V);
  const pts: { x: number; tex: string; filled: boolean }[] = [];
  for (const iv of ivs) {
    if (Number.isFinite(iv.lo)) pts.push({ x: iv.lo, tex: iv.loTex, filled: iv.loIn });
    if (Number.isFinite(iv.hi) && iv.hi !== iv.lo) pts.push({ x: iv.hi, tex: iv.hiTex, filled: iv.hiIn });
  }
  const extras: Extra[] = ivs.length ? [{ key: "setBuilder", tex: setBuilder(ivs, V), text: "" }] : [];
  return base("inequality", inputTex, ans, intervalsText(ivs), st, {
    variable: v,
    intervals: ivs,
    points: pts,
    extras,
    graph: rels.length === 1 ? [nodeText(rels[0].lhs), nodeText(rels[0].rhs)] : undefined,
    notes: ivs.length ? [] : ["noSolution"],
  });
}

export class EngineFail extends Error {}

function oneInequality(rel: Relation, v: string, st: Steps): Interval[] {
  const V = varTex(v);
  const [L, R] = relSides(rel);
  const op = rel.op;
  const diff = rSub(L, R);
  // Linear with a constant denominator: classic steps with the flip rule.
  if (rIsPoly(diff) && pDegIn(rAsPoly(diff), v) <= 1) {
    const { NL, NR, coefLcd } = clearDenominators(L, R);
    if (coefLcd > 1n) st.add("clearFractionsIneq", `${pTex(NL)} ${relTex[op]} ${pTex(NR)}`, { n: coefLcd.toString() });
    const F = pSub(NL, NR);
    const [b0, a0] = pCoeffsIn(F, v);
    const a = a0 ? pConstVal(a0) : Q.ZERO;
    const b = b0 ? pConstVal(b0) : Q.ZERO;
    if (a.isZero()) {
      const ok = test(b.toNumber(), op);
      st.add(ok ? "ineqAlways" : "ineqNever", `${b.toTex()} ${relTex[op]} 0`);
      return ok ? [{ lo: -Infinity, hi: Infinity, loIn: false, hiIn: false, loTex: "-\\infty", hiTex: "\\infty" }] : [];
    }
    st.add("moveTermsIneq", `${pTex(pScale(new Map([[v, Q.ONE]]), a))} ${relTex[op]} ${b.neg().toTex()}`);
    const r = b.neg().div(a);
    const flip = a.sign() < 0;
    const nop = flip ? flipOp(op) : op;
    st.add(flip ? "divideFlip" : "divideIneq", `${V} ${relTex[nop]} ${r.toTex()}`, { a: a.toString() });
    return fromSimple(nop, r.toNumber(), r.toTex());
  }
  // General rational inequality: N/D op 0, sign chart.
  const N = diff.n;
  const D = diff.d;
  const FN = factorPoly(N);
  const FD = factorPoly(D);
  const shown = pIsConst(D) ? factoredTex(FN, [v]) : `\\frac{${factoredTex(FN, [v])}}{${factoredTex(FD, [v])}}`;
  st.add("moveAll", `${shown} ${relTex[op]} 0`);
  const crit: Crit[] = [];
  const addCrit = (fs: Factor[], num: boolean) => {
    for (const r of rootsOfFactors(fs, v)) {
      if (r.im !== 0) continue;
      const hit = crit.find((c) => Math.abs(c.x - r.re) < 1e-9);
      if (hit) {
        if (num) hit.zeroOfNum = true;
        else hit.zeroOfDen = true;
      } else crit.push({ x: r.re, tex: r.tex.replace(/^\\approx /, ""), zeroOfNum: num, zeroOfDen: !num });
    }
  };
  addCrit(FN.fs, true);
  addCrit(FD.fs, false);
  crit.sort((a, b) => a.x - b.x);
  st.add("criticalPoints", crit.length ? crit.map((c) => `${V} = ${c.tex}`).join(",\\quad ") : "\\varnothing");
  // Test points.
  const xs = crit.map((c) => c.x);
  const tests: number[] = [];
  if (!xs.length) tests.push(0);
  else {
    tests.push(xs[0] - 1 - Math.abs(xs[0]) * 0.1);
    for (let i = 0; i + 1 < xs.length; i++) tests.push((xs[i] + xs[i + 1]) / 2);
    tests.push(xs[xs.length - 1] + 1 + Math.abs(xs[xs.length - 1]) * 0.1);
  }
  const uN = uFromPoly(N, v)!;
  const uD = uFromPoly(D, v)!;
  const sgnAt = (x: number) => Math.sign(uEvalF(uN, x)) * Math.sign(uEvalF(uD, x));
  const factorRows = [...FN.fs.map((f) => ({ f, den: false })), ...FD.fs.map((f) => ({ f, den: true }))].filter(({ f }) => pDegIn(f.p, v) > 0);
  const sgnStr = (s: number): "+" | "-" | "0" => (s > 0 ? "+" : s < 0 ? "-" : "0");
  const constSign = FN.c.sign() * FD.c.sign();
  const table: SignTable = {
    points: crit.map((c) => c.tex),
    intervals: tests.map((x) => fmtNum(Number(x.toPrecision(4)))),
    rows: [
      ...factorRows.map(({ f }) => {
        const u = uFromPoly(pScale(f.p, Q.ONE), v)!;
        return {
          label: f.e > 1 ? `\\left(${pTex(f.p, [v])}\\right)^{${f.e}}` : pTex(f.p, [v]),
          signs: tests.map((x) => sgnStr(Math.pow(Math.sign(uEvalF(u, x)), f.e))),
        };
      }),
      ...(constSign < 0 ? [{ label: constSign < 0 ? "-1" : "1", signs: tests.map(() => (constSign < 0 ? "-" : "+") as "+" | "-") }] : []),
      { label: shown, signs: tests.map((x) => sgnStr(sgnAt(x))) },
    ],
  };
  st.add("signChart", undefined, undefined, table);
  // Build the solution set.
  const out: Interval[] = [];
  const okSign = (s: number) => test(s, op);
  for (let i = 0; i < tests.length; i++) {
    if (!okSign(sgnAt(tests[i]))) continue;
    const lo = i === 0 ? -Infinity : xs[i - 1];
    const hi = i === tests.length - 1 ? Infinity : xs[i];
    const loC = i === 0 ? null : crit[i - 1];
    const hiC = i === tests.length - 1 ? null : crit[i];
    out.push({
      lo,
      hi,
      loIn: !!loC && loC.zeroOfNum && !loC.zeroOfDen && (op === "<=" || op === ">="),
      hiIn: !!hiC && hiC.zeroOfNum && !hiC.zeroOfDen && (op === "<=" || op === ">="),
      loTex: loC ? loC.tex : "-\\infty",
      hiTex: hiC ? hiC.tex : "\\infty",
    });
  }
  // Isolated zeros (e.g. (x-1)^2 <= 0 -> x = 1).
  if (op === "<=" || op === ">=")
    for (const c of crit)
      if (c.zeroOfNum && !c.zeroOfDen && !out.some((iv) => (iv.lo < c.x && c.x < iv.hi) || (iv.lo === c.x && iv.loIn) || (iv.hi === c.x && iv.hiIn)))
        out.push({ lo: c.x, hi: c.x, loIn: true, hiIn: true, loTex: c.tex, hiTex: c.tex });
  if (op === "!=") {
    // All x except zeros of N and D.
    return complementPoints(crit);
  }
  return mergeIntervals(out);
}

function complementPoints(crit: Crit[]): Interval[] {
  const out: Interval[] = [];
  let lo = -Infinity;
  let loTex = "-\\infty";
  for (const c of crit) {
    out.push({ lo, hi: c.x, loIn: false, hiIn: false, loTex, hiTex: c.tex });
    lo = c.x;
    loTex = c.tex;
  }
  out.push({ lo, hi: Infinity, loIn: false, hiIn: false, loTex, hiTex: "\\infty" });
  return out;
}

const test = (s: number, op: RelOp) => (op === "<" ? s < 0 : op === ">" ? s > 0 : op === "<=" ? s <= 0 : op === ">=" ? s >= 0 : op === "!=" ? s !== 0 : s === 0);
const flipOp = (op: RelOp): RelOp => ({ "<": ">", ">": "<", "<=": ">=", ">=": "<=", "=": "=", "!=": "!=" })[op] as RelOp;

function fromSimple(op: RelOp, r: number, tex: string): Interval[] {
  const inc = op === "<=" || op === ">=";
  if (op === "<" || op === "<=") return [{ lo: -Infinity, hi: r, loIn: false, hiIn: inc, loTex: "-\\infty", hiTex: tex }];
  if (op === ">" || op === ">=") return [{ lo: r, hi: Infinity, loIn: inc, hiIn: false, loTex: tex, hiTex: "\\infty" }];
  if (op === "!=") return complementPoints([{ x: r, tex, zeroOfNum: true, zeroOfDen: false }]);
  return [{ lo: r, hi: r, loIn: true, hiIn: true, loTex: tex, hiTex: tex }];
}

function intersect(a: Interval[], b: Interval[]): Interval[] {
  const out: Interval[] = [];
  for (const x of a)
    for (const y of b) {
      const loFromX = x.lo > y.lo || (x.lo === y.lo && !x.loIn);
      const lo = loFromX ? x : y;
      const hiFromX = x.hi < y.hi || (x.hi === y.hi && !x.hiIn);
      const hi = hiFromX ? x : y;
      const iv: Interval = { lo: lo.lo, loIn: lo.loIn, loTex: lo.loTex, hi: hi.hi, hiIn: hi.hiIn, hiTex: hi.hiTex };
      if (iv.lo < iv.hi || (iv.lo === iv.hi && iv.loIn && iv.hiIn)) out.push(iv);
    }
  return out;
}
function mergeIntervals(ivs: Interval[]): Interval[] {
  const s = ivs.slice().sort((a, b) => a.lo - b.lo || (a.loIn === b.loIn ? 0 : a.loIn ? -1 : 1));
  const out: Interval[] = [];
  for (const iv of s) {
    const last = out[out.length - 1];
    if (last && (iv.lo < last.hi || (iv.lo === last.hi && (iv.loIn || last.hiIn)))) {
      if (iv.hi > last.hi || (iv.hi === last.hi && iv.hiIn)) {
        last.hi = iv.hi;
        last.hiIn = iv.hiIn || (iv.hi === last.hi && last.hiIn);
        last.hiTex = iv.hiTex;
      }
    } else out.push({ ...iv });
  }
  return out;
}

export function intervalsTex(ivs: Interval[], V: string): string {
  if (!ivs.length) return "\\varnothing";
  if (ivs.length === 1 && ivs[0].lo === -Infinity && ivs[0].hi === Infinity) return `${V} \\in \\mathbb{R}`;
  return ivs
    .map((iv) => (iv.lo === iv.hi ? `\\{${iv.loTex}\\}` : `${iv.loIn ? "[" : "("}${iv.loTex}, ${iv.hiTex}${iv.hiIn ? "]" : ")"}`))
    .join(" \\cup ");
}
function intervalsText(ivs: Interval[]): string {
  if (!ivs.length) return "no solution";
  const t = (s: string) => s.replace(/\\infty/g, "∞").replace(/\\frac\{(.+?)\}\{(.+?)\}/g, "$1/$2").replace(/\\sqrt\{(.+?)\}/g, "√$1").replace(/\\,/g, "").replace(/\\/g, "");
  return ivs.map((iv) => (iv.lo === iv.hi ? `{${t(iv.loTex)}}` : `${iv.loIn ? "[" : "("}${t(iv.loTex)}, ${t(iv.hiTex)}${iv.hiIn ? "]" : ")"}`)).join(" ∪ ");
}
function setBuilder(ivs: Interval[], V: string): string {
  return ivs
    .map((iv) => {
      if (iv.lo === iv.hi) return `${V} = ${iv.loTex}`;
      if (iv.lo === -Infinity && iv.hi === Infinity) return `${V} \\in \\mathbb{R}`;
      if (iv.lo === -Infinity) return `${V} ${iv.hiIn ? "\\le" : "<"} ${iv.hiTex}`;
      if (iv.hi === Infinity) return `${V} ${iv.loIn ? "\\ge" : ">"} ${iv.loTex}`;
      return `${iv.loTex} ${iv.loIn ? "\\le" : "<"} ${V} ${iv.hiIn ? "\\le" : "<"} ${iv.hiTex}`;
    })
    .join("\\ \\text{or}\\ ");
}

/* ---------------------------------------------------------------- linear systems */

const matTex = (M: Q[][], nv: number) =>
  `\\left[\\begin{array}{${"r".repeat(nv)}|r}${M.map((row) => row.map((q) => q.toTex()).join(" & ")).join(" \\\\ ")}\\end{array}\\right]`;

function solveSystem(rels: Relation[], st: Steps): Result {
  if (rels.some((r) => r.op !== "=")) return solveInequalities(rels, undefined, st);
  const allVars = orderVars([...new Set(rels.flatMap((r) => [...varsOf(r.lhs), ...varsOf(r.rhs)]))]);
  const inputTex = `\\begin{cases}${rels.map((r) => `${nodeTex(r.lhs)} = ${nodeTex(r.rhs)}`).join(" \\\\ ")}\\end{cases}`;
  const polys = rels.map((r) => {
    const [L, R] = relSides(r);
    const { NL, NR } = clearDenominators(L, R);
    return pSub(NL, NR);
  });
  if (polys.some((p) => pTotalDeg(p) > 1)) throw new FallbackNeeded();
  const nv = allVars.length;
  const M: Q[][] = polys.map((p) => [...allVars.map((v) => pConstVal(pCoeffsIn(p, v)[1] ?? new Map())), (p.get("") ?? Q.ZERO).neg()]);
  st.add("standardSystem", `\\begin{cases}${polys.map((p) => `${pTex(pSub(p, pConst(p.get("") ?? Q.ZERO)), allVars)} = ${(p.get("") ?? Q.ZERO).neg().toTex()}`).join(" \\\\ ")}\\end{cases}`);
  st.add("augmented", matTex(M, nv));
  const rows = M.length;
  const pivots: number[] = [];
  let r = 0;
  const R = (i: number) => `R${i + 1}`;
  for (let col = 0; col < nv && r < rows; col++) {
    let piv = -1;
    for (let i = r; i < rows; i++) if (!M[i][col].isZero()) {
      piv = i;
      break;
    }
    if (piv < 0) continue;
    const ops: string[] = [];
    if (piv !== r) {
      [M[piv], M[r]] = [M[r], M[piv]];
      ops.push(`${R(r)} ↔ ${R(piv)}`);
    }
    const pv = M[r][col];
    if (!pv.isOne()) {
      M[r] = M[r].map((q) => q.div(pv));
      ops.push(`${R(r)} → ${pv.inv().isInt() ? pv.inv().toString() : `(${pv.inv().toString()})`}·${R(r)}`);
    }
    for (let i = 0; i < rows; i++) {
      if (i === r || M[i][col].isZero()) continue;
      const f = M[i][col];
      M[i] = M[i].map((q, j) => q.sub(f.mul(M[r][j])));
      const fa = f.abs();
      ops.push(`${R(i)} → ${R(i)} ${f.sign() > 0 ? "−" : "+"} ${fa.isOne() ? "" : fa.isInt() ? fa.toString() : `(${fa.toString()})`}${R(r)}`);
    }
    if (ops.length) st.add("rowOps", matTex(M, nv), { v: allVars[col], ops: ops.join(",  ") });
    pivots.push(col);
    r++;
  }
  const V = allVars.map(varTex);
  // Inconsistent?
  const bad = M.findIndex((row) => row.slice(0, nv).every((q) => q.isZero()) && !row[nv].isZero());
  if (bad >= 0) {
    st.add("inconsistent", `0 = ${M[bad][nv].toTex()}`);
    return base("system", inputTex, "\\varnothing", "no solution", st, { notes: ["noSolution"] });
  }
  const free = allVars.map((_, i) => i).filter((i) => !pivots.includes(i));
  const lines: string[] = [];
  const texts: string[] = [];
  pivots.forEach((col, i) => {
    let expr: Poly = pConst(M[i][nv]);
    for (const f of free) expr = pAdd(expr, pScale(new Map([[allVars[f], Q.ONE]]), M[i][f].neg()));
    lines.push(`${V[col]} = ${pTex(expr, allVars)}`);
    texts.push(`${allVars[col]} = ${pText(expr, allVars)}`);
  });
  for (const f of free) {
    lines.push(`${V[f]} \\in \\mathbb{R}`);
    texts.push(`${allVars[f]} is any real number`);
  }
  const sorted = allVars.map((_, i) => i).map((i) => lines[pivots.includes(i) ? pivots.indexOf(i) : pivots.length + free.indexOf(i)]);
  const sortedText = allVars.map((_, i) => i).map((i) => texts[pivots.includes(i) ? pivots.indexOf(i) : pivots.length + free.indexOf(i)]);
  if (free.length) {
    st.add("infinite", sorted.join(",\\quad "), { free: free.map((f) => allVars[f]).join(", ") });
    return base("system", inputTex, sorted.join(",\\quad "), sortedText.join(", "), st, { notes: ["infinite"] });
  }
  // Check by substitution.
  const sol: Record<string, Q> = {};
  pivots.forEach((col, i) => (sol[allVars[col]] = M[i][nv]));
  st.add(
    "check",
    rels.map((rel) => {
      const [L, Rr] = relSides(rel);
      const lv = pEvalQ(L.n, sol).div(pEvalQ(L.d, sol));
      const rv = pEvalQ(Rr.n, sol).div(pEvalQ(Rr.d, sol));
      return `${nodeTex(rel.lhs)} = ${lv.toTex()} ${lv.eq(rv) ? "=" : "\\ne"} ${rv.toTex()}\\ \\checkmark`;
    }),
  );
  const nonInt = allVars.filter((v) => !sol[v].isInt());
  const extras: Extra[] = nonInt.length ? [{ key: "decimal", tex: allVars.map((v) => `${varTex(v)} \\approx ${fmtNum(sol[v].toNumber())}`).join(",\\quad "), text: "" }] : [];
  return base("system", inputTex, sorted.join(",\\quad "), sortedText.join(", "), st, {
    extras,
    graph: nv === 2 && allVars.includes("x") && allVars.includes("y") ? rels.map((r) => `${nodeText(r.lhs)} = ${nodeText(r.rhs)}`) : undefined,
  });
}

/* ---------------------------------------------------------------- expressions */

function cancelRat(r: Rat, order?: string[]): { tex: string; text: string; n: Poly; d: Poly; cancelled: Factor[]; FN: Factored; FD: Factored } {
  const FN = factorPoly(r.n);
  const FD = factorPoly(r.d);
  const cancelled: Factor[] = [];
  const nfs: Factor[] = [];
  const dfs = FD.fs.map((f) => ({ ...f }));
  for (const f of FN.fs) {
    const g = dfs.find((h) => pText(h.p) === pText(f.p));
    if (g) {
      const k = Math.min(f.e, g.e);
      cancelled.push({ p: f.p, e: k });
      g.e -= k;
      if (f.e > k) nfs.push({ p: f.p, e: f.e - k });
    } else nfs.push(f);
  }
  const dLeft = dfs.filter((f) => f.e > 0);
  let c = FN.c.div(FD.c);
  const multi = nfs.filter((f) => pTermCount(f.p) > 1);
  if (c.sign() < 0 && multi.length === 1 && multi[0].e === 1) {
    const i = nfs.indexOf(multi[0]);
    nfs[i] = { p: pNeg(multi[0].p), e: 1 };
    c = c.neg();
  }
  const n = factoredPoly({ c, fs: nfs, partial: false });
  const d = factoredPoly({ c: Q.ONE, fs: dLeft, partial: false });
  const numF: Factored = { c, fs: nfs, partial: false };
  const denF: Factored = { c: Q.ONE, fs: dLeft, partial: false };
  if (!dLeft.length) return { tex: factoredTex(numF, order), text: factoredText(numF), n, d, cancelled, FN, FD };
  // Keep a leading minus outside the fraction.
  const neg = c.sign() < 0;
  const absNum: Factored = { c: c.abs(), fs: nfs, partial: false };
  const numTex = nfs.length ? factoredTex(absNum, order) : c.abs().toTex();
  const tex = `${neg ? "-" : ""}\\frac{${numTex}}{${factoredTex(denF, order)}}`;
  const wrap = (x: string) => (/^[\w^.]+$/.test(x) ? x : `(${x})`);
  const text = `${neg ? "-" : ""}${wrap(nfs.length ? factoredText(absNum) : c.abs().toString())}/${wrap(factoredText(denF))}`;
  return { tex, text, n, d, cancelled, FN, FD };
}

function simplifyExpr(node: Node, mode: Mode, st: Steps): Result {
  const vars = orderVars([...varsOf(node)]);
  const inputTex = nodeTex(node);
  const r = fromNode(node);
  if (!vars.length) return evaluate(node, r, st);
  const graph = vars.length === 1 && vars[0] === "x" ? [nodeText(node)] : undefined;
  if (rIsPoly(r)) {
    const p = rAsPoly(r);
    const expandedInput = addTerms(node).every((t) => isExpandedTerm(t.n));
    const doFactor = mode === "factor" || (mode === "auto" && expandedInput) || (mode === "simplify" && expandedInput);
    const F = factorPoly(p);
    const extras: Extra[] = [];
    if (doFactor) {
      if (!expandedInput) expandSteps(node, p, vars, st);
      const sub = new Steps(true);
      const FF = factorPoly(p, sub, vars);
      st.list.push(...sub.list);
      const tex = factoredTex(FF, vars);
      const trivial = FF.fs.length <= 1 && (FF.fs[0]?.e ?? 1) === 1 && FF.c.isOne();
      if (trivial && !sub.list.length) st.add("cannotFactor", pTex(p, vars));
      if (!trivial) st.add("factoredResult", `${pTex(p, vars)} = ${tex}`);
      if (!expandedInput) extras.push({ key: "expanded", tex: pTex(p, vars), text: pText(p, vars) });
      addZeros(extras, FF, vars);
      return base("factor", inputTex, tex, factoredText(FF), st, { extras, graph, notes: FF.partial ? ["partial"] : [] });
    }
    expandSteps(node, p, vars, st);
    const tex = pTex(p, vars);
    const ft = factoredTex(F, vars);
    if (ft !== tex) extras.push({ key: "factored", tex: ft, text: factoredText(F) });
    addZeros(extras, F, vars);
    return base("expand", inputTex, tex, pText(p, vars), st, { extras, graph, notes: F.partial ? ["partial"] : [] });
  }
  // Rational expression.
  const terms = addTerms(node);
  let combined = r;
  if (terms.length > 1) {
    const rats = terms.map((t) => fromNode(t.n));
    const lcd = lcmOf(rats.map((x) => x.d));
    let num: Poly = new Map();
    rats.forEach((x, i) => (num = pAdd(num, pScale(timesLcd(x, lcd), Q.of(terms[i].s)))));
    combined = { n: num, d: factoredPoly(lcd) };
    st.add("combineFractions", [`\\text{LCD} = ${factoredTex(lcd, vars)}`, `${inputTex} = \\frac{${pTex(num, vars)}}{${factoredTex(lcd, vars)}}`]);
  }
  const res = cancelRat(combined, vars);
  if (res.cancelled.length) {
    st.add("factorNumDen", `\\frac{${factoredTex(res.FN, vars)}}{${factoredTex(res.FD, vars)}}`);
    st.add("cancel", `= ${res.tex}`, { f: res.cancelled.map((f) => pText(f.p)).join(", ") });
  } else st.add("noCancel", `= ${res.tex}`);
  const extras: Extra[] = [];
  // Excluded values (univariate).
  if (vars.length === 1) {
    const bad = uniqueRoots(rootsOfFactors(res.FD.fs, vars[0]).filter((x) => x.im === 0));
    if (bad.length) extras.push({ key: "excluded", tex: `${varTex(vars[0])} \\ne ${bad.map((b) => b.tex).join(",\\ ")}`, text: bad.map((b) => b.text).join(", ") });
  }
  const exTex = `\\frac{${pTex(res.n, vars)}}{${pTex(res.d, vars)}}`;
  if (!rIsPoly({ n: res.n, d: res.d }) && pTermCount(res.n) > 0 && exTex !== res.tex) extras.push({ key: "expanded", tex: `\\frac{${pTex(res.n, vars)}}{${pTex(res.d, vars)}}`, text: `(${pText(res.n, vars)})/(${pText(res.d, vars)})` });
  return base("simplify", inputTex, res.tex, res.text, st, { extras, graph });
}

function addZeros(extras: Extra[], F: Factored, vars: string[]) {
  if (vars.length !== 1) return;
  const zs = uniqueRoots(rootsOfFactors(F.fs, vars[0]));
  if (!zs.length || zs.length > 8) return;
  extras.push({ key: "zeros", tex: zs.map((z) => `${varTex(vars[0])} ${z.exact ? "= " : ""}${z.tex}`).join(",\\quad "), text: zs.map((z) => z.text).join(", ") });
}

function expandSteps(node: Node, p: Poly, vars: string[], st: Steps) {
  const terms = addTerms(node);
  const lines: string[] = [];
  for (const t of terms) {
    if (isExpandedTerm(t.n)) continue;
    const tp = rAsPoly(fromNode(t.n));
    lines.push(`${nodeTex(t.n)} = ${pTex(tp, vars)}`);
  }
  if (lines.length) st.add(lines.length > 1 ? "expandEach" : "expandOne", lines);
  if (terms.length > 1) st.add("combineLike", `= ${pTex(p, vars)}`);
}

function evaluate(node: Node, r: Rat, st: Steps): Result {
  const q = pConstVal(rAsPoly(r));
  const inputTex = nodeTex(node);
  st.add("arithmetic", `${inputTex} = ${q.toTex()}`);
  const extras: Extra[] = [];
  if (!q.isInt()) {
    extras.push({ key: "decimal", tex: fmtNum(q.toNumber()), text: fmtNum(q.toNumber()) });
    const whole = q.n / q.d;
    if (whole !== 0n) {
      const rem = new Q(q.n - whole * q.d, q.d).abs();
      extras.push({ key: "mixed", tex: `${whole}\\tfrac{${rem.n}}{${rem.d}}`, text: `${whole} ${rem.n}/${rem.d}` });
    }
  }
  return base("evaluate", inputTex, q.toTex(), q.toString(), st, { extras });
}

/** Square-root simplification for sqrt(n) inputs: sqrt(72) = 6 sqrt(2). */
function radicalOnly(node: Node, st: Steps): Result | null {
  if (node.k !== "fn" || node.n !== "sqrt") return null;
  try {
    const r = fromNode(node.a);
    if (!rIsPoly(r) || !pIsConst(r.n)) return null;
    const q = pConstVal(rAsPoly(r));
    if (q.sign() < 0) return null;
    const [k, m] = splitSquare(q.n * q.d);
    const coef = new Q(k, q.d);
    const tex = m === 1n ? coef.toTex() : `${coef.isOne() ? "" : coef.isInt() ? coef.toTex() : coef.toTex()}\\sqrt{${m}}`;
    if (!q.isInt()) st.add("rationalize", `\\sqrt{${q.toTex()}} = \\frac{\\sqrt{${q.n * q.d}}}{${q.d}}`);
    if (k > 1n) st.add("perfectSquareFactor", `\\sqrt{${q.n * q.d}} = \\sqrt{${k * k} \\cdot ${m}} = ${k}\\sqrt{${m}}`, { k: (k * k).toString() });
    else st.add("alreadySimplest", `\\sqrt{${q.n * q.d}}`);
    const extras: Extra[] = [{ key: "decimal", tex: fmtNum(Math.sqrt(q.toNumber())), text: fmtNum(Math.sqrt(q.toNumber())) }];
    void isqrt;
    return base("simplify", nodeTex(node), tex, m === 1n ? coef.toString() : `${coef.isOne() ? "" : coef.toString() + "*"}sqrt(${m})`, st, { extras });
  } catch {
    return null;
  }
}

/* ---------------------------------------------------------------- entry */

function base(kind: Result["kind"], inputTex: string, answerTex: string, answerText: string, st: Steps, rest: Partial<Result> = {}): Result {
  return { kind, inputTex, answerTex, answerText, steps: st.list, extras: [], notes: [], ...rest };
}

export function variablesOf(src: string): string[] {
  try {
    const p = parse(src);
    const nodes = p.kind === "expr" ? [p.expr] : p.kind === "rel" ? [p.rel.lhs, p.rel.rhs] : p.rels.flatMap((r) => [r.lhs, r.rhs]);
    const s = new Set<string>();
    nodes.forEach((n) => varsOf(n, s));
    return orderVars([...s]);
  } catch {
    return [];
  }
}

export function solve(src: string, mode: Mode = "auto", variable?: string): Result | EngineError {
  let parsed: Parsed;
  try {
    parsed = parse(src);
  } catch (e) {
    const pe = e as { code?: string; pos?: number };
    return { error: pe.code ?? "parse", pos: pe.pos };
  }
  const st = new Steps(true);
  try {
    if (parsed.kind === "system") return solveSystem(parsed.rels, st);
    if (parsed.kind === "rel") {
      if (isEq(parsed.rel.op)) {
        if (mode === "simplify" || mode === "expand" || mode === "factor") {
          // Rewrite the equation in standard form, then apply the mode to it.
          return solveEquation(parsed.rel, variable, st);
        }
        return solveEquation(parsed.rel, variable, st);
      }
      return solveInequalities([parsed.rel], variable, st);
    }
    const rad = radicalOnly(parsed.expr, st);
    if (rad) return rad;
    if (mode === "solve") {
      // Solve expr = 0.
      return solveEquation({ lhs: parsed.expr, rhs: { k: "num", v: Q.ZERO }, op: "=" }, variable, st);
    }
    return simplifyExpr(parsed.expr, mode, st);
  } catch (e) {
    if (e instanceof Unsupported) return { error: e.why === "divZero" ? "divZero" : e.why === "bigPower" ? "bigPower" : "unsupported", fallback: e.why !== "divZero" && e.why !== "bigPower" };
    if (e instanceof FallbackNeeded) return { error: "unsupported", fallback: true };
    if (e instanceof EngineFail) return { error: e.message };
    return { error: "internal", fallback: true };
  }
}

export function isError(r: Result | EngineError): r is EngineError {
  return "error" in r;
}

/** Inline preview of the input as TeX (or null while it does not parse). */
export function previewTex(src: string): string | null {
  try {
    const p = parse(src);
    if (p.kind === "expr") return nodeTex(p.expr);
    if (p.kind === "rel") return `${nodeTex(p.rel.lhs)} ${relTex[p.rel.op]} ${nodeTex(p.rel.rhs)}`;
    return `\\begin{cases}${p.rels.map((r) => `${nodeTex(r.lhs)} ${relTex[r.op]} ${nodeTex(r.rhs)}`).join(" \\\\ ")}\\end{cases}`;
  } catch {
    return null;
  }
}

export { pEval, pVars, primitive };
