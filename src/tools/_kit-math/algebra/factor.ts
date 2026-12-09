// Factoring over the rationals with explained steps: common factor, special products, ac method,
// sum/difference of cubes, substitution, rational root theorem, two-variable homogeneous forms, grouping.
import { Q, bgcd, divisors, isqrt, qSqrt } from "./rational";
import {
  type Poly,
  type UPoly,
  monoPoly,
  pCoeffsIn,
  pConst,
  pContent,
  pDegIn,
  pDivMono,
  pFromCoeffsIn,
  pIsConst,
  pLead,
  pMonoGcd,
  pMul,
  pPow,
  pScale,
  pTex,
  pText,
  pTermCount,
  pTotalDeg,
  pVar,
  pVars,
  isHomogeneous,
  synthetic,
  uEval,
  uFromPoly,
  uToPoly,
  uTrim,
} from "./poly";
import { Steps } from "./steps";

export type Factor = { p: Poly; e: number };
export type Factored = { c: Q; fs: Factor[]; partial: boolean };

const key = (p: Poly) => pText(p);

/** Make p primitive with integer coefficients and a positive leading term; returns [content, primitive]. */
export function primitive(p: Poly): [Q, Poly] {
  const c = pContent(p);
  return [c, pScale(p, c.inv())];
}

function factorTexOne(f: Factor, order?: string[]): string {
  const body = pTex(f.p, order);
  const wrap = pTermCount(f.p) > 1 || pLead(f.p).sign() < 0 || (f.e > 1 && !/^[a-z]$/i.test(body) && pTermCount(f.p) === 1 && !/^[a-zA-Z\\{}_0-9]+$/.test(body));
  const b = wrap && (pTermCount(f.p) > 1 || f.e > 1) ? `\\left(${body}\\right)` : body;
  return f.e > 1 ? `${b}^{${f.e}}` : b;
}

export function factoredTex(F: Factored, order?: string[]): string {
  const fs = sortFactors(F.fs);
  if (!fs.length) return F.c.toTex();
  let s = F.c.isOne() ? "" : F.c.eq(Q.ONE.neg()) ? "-" : F.c.toTex();
  // A single multi-term factor with exponent 1 and no coefficient: print it bare.
  if (fs.length === 1 && fs[0].e === 1 && F.c.isOne()) return pTex(fs[0].p, order);
  for (const f of fs) s += factorTexOne(f, order);
  return s;
}
export function factoredText(F: Factored): string {
  const fs = sortFactors(F.fs);
  if (fs.length === 1 && fs[0].e === 1 && F.c.isOne()) return pText(fs[0].p);
  const parts = fs.map((f) => {
    const b = pTermCount(f.p) > 1 ? `(${pText(f.p)})` : pText(f.p);
    return f.e > 1 ? `${b}^${f.e}` : b;
  });
  const c = F.c.isOne() ? "" : F.c.eq(Q.ONE.neg()) ? "-" : F.c.isInt() ? F.c.toString() : `(${F.c.toString()})`;
  if (!parts.length) return F.c.toString();
  return c + (c && c !== "-" ? "*" : "") + parts.join("*");
}
export function factoredPoly(F: Factored): Poly {
  let r = pConst(F.c);
  for (const f of F.fs) r = pMul(r, pPow(f.p, f.e));
  return r;
}

function sortFactors(fs: Factor[]): Factor[] {
  return fs.slice().sort((a, b) => {
    const ta = pTermCount(a.p) === 1 ? 0 : 1;
    const tb = pTermCount(b.p) === 1 ? 0 : 1;
    if (ta !== tb) return ta - tb;
    const da = pTotalDeg(a.p);
    const db = pTotalDeg(b.p);
    if (da !== db) return da - db;
    return key(a.p) < key(b.p) ? -1 : 1;
  });
}

export function mergeFactors(fs: Factor[]): Factor[] {
  const m = new Map<string, Factor>();
  for (const f of fs) {
    if (pIsConst(f.p)) continue;
    const k = key(f.p);
    const cur = m.get(k);
    if (cur) cur.e += f.e;
    else m.set(k, { p: f.p, e: f.e });
  }
  return [...m.values()];
}

/** Factor a polynomial. Steps are recorded into `st` when given. */
export function factorPoly(p: Poly, st: Steps = new Steps(false), order?: string[]): Factored {
  if (pIsConst(p)) return { c: p.get("") ?? Q.ZERO, fs: [], partial: false };
  const [c, prim] = primitive(p);
  const m = pMonoGcd(prim);
  const rest = pDivMono(prim, m);
  const monoFs: Factor[] = Object.entries(m).map(([v, e]) => ({ p: pVar(v), e }));
  if ((!c.isOne() || monoFs.length) && pTermCount(rest) > 1) {
    const gcfTex = factoredTex({ c, fs: monoFs, partial: false }, order);
    st.add("gcf", `${pTex(p, order)} = ${gcfTex === "-" ? "-" : gcfTex}\\left(${pTex(rest, order)}\\right)`, { gcf: gcfTex === "-" ? "-1" : "" });
  }
  const inner = factorPrimitive(rest, st, order);
  const F: Factored = { c, fs: mergeFactors([...monoFs, ...inner.fs]), partial: inner.partial };
  // Fix any leftover constant so the product equals p exactly.
  const prod = factoredPoly(F);
  const ratio = pLead(p).div(pLead(prod));
  if (!ratio.isOne()) F.c = F.c.mul(ratio);
  return F;
}

function factorPrimitive(P: Poly, st: Steps, order?: string[]): { fs: Factor[]; partial: boolean } {
  if (pIsConst(P)) return { fs: [], partial: false };
  const vars = pVars(P);
  if (vars.length === 1) return factorUni(P, vars[0], st, order);
  if (vars.length === 2 && isHomogeneous(P)) {
    const [x, y] = order ? vars.slice().sort((a, b) => order.indexOf(a) - order.indexOf(b)) : vars;
    // Set y = 1 (dehomogenise), factor in x, then put y back.
    const u: Poly = new Map();
    for (const [k, q] of P) {
      const nk = k
        .split("*")
        .filter((part) => part.split("^")[0] !== y)
        .join("*");
      u.set(nk, (u.get(nk) ?? Q.ZERO).add(q));
    }
    const sub = new Steps(false);
    const r = factorUni(u, x, sub, order);
    if (r.fs.length > 1 || (r.fs[0] && r.fs[0].e > 1)) {
      const fs = r.fs.map((f) => ({ p: homogenize(f.p, x, y), e: f.e }));
      const res = { fs, partial: r.partial };
      const label = sub.list.find((s) => ["diffSquares", "perfectSquare", "acMethod", "sumCubes", "diffCubes"].includes(s.key))?.key ?? "pattern";
      st.add(label, `${pTex(P, order)} = ${factoredTex({ c: Q.ONE, fs, partial: false }, order)}`, sub.list.find((s) => s.key === label)?.vars);
      return res;
    }
  }
  // Grouping: P = A v + B with a common factor G of A and B.
  for (const v of order ? order.filter((x) => vars.includes(x)) : vars) {
    if (pDegIn(P, v) !== 1) continue;
    const [B, A] = pCoeffsIn(P, v);
    if (!A || !B || pIsConst(A) || pIsConst(B)) continue;
    const fa = factorPoly(A);
    const fb = factorPoly(B);
    const common: Factor[] = [];
    for (const f of fa.fs) {
      const g = fb.fs.find((h) => key(h.p) === key(f.p));
      if (g) common.push({ p: f.p, e: Math.min(f.e, g.e) });
    }
    if (!common.length) continue;
    const G = factoredPoly({ c: Q.ONE, fs: common, partial: false });
    const remove = (F: Factored) => factoredPoly({ c: F.c, fs: F.fs.map((f) => ({ p: f.p, e: f.e - (common.find((c) => key(c.p) === key(f.p))?.e ?? 0) })).filter((f) => f.e > 0), partial: false });
    const A2 = remove(fa);
    const B2 = remove(fb);
    const other = pFromCoeffsIn([B2, A2], v);
    st.add("grouping", [
      `${pTex(P, order)} = ${pTex(pMul(pVar(v), A), order)} + ${wrapNeg(pTex(B, order))}`,
      `= ${factoredTex({ c: Q.ONE, fs: [{ p: pVar(v), e: 1 }], partial: false })}\\left(${pTex(A, order)}\\right) + ${factoredTex(fb, order)}`,
      `= \\left(${pTex(G, order)}\\right)\\left(${pTex(other, order)}\\right)`,
    ]);
    const sub = factorPrimitive(primitive(other)[1], st, order);
    return { fs: mergeFactors([...common, ...sub.fs]), partial: sub.partial };
  }
  return { fs: [{ p: P, e: 1 }], partial: pTotalDeg(P) >= 2 };
}

const wrapNeg = (s: string) => (s.startsWith("-") ? `\\left(${s}\\right)` : s);

function homogenize(f: Poly, x: string, y: string): Poly {
  const u = uFromPoly(f, x)!;
  const d = u.length - 1;
  let r: Poly = new Map();
  u.forEach((q, i) => {
    if (q.isZero()) return;
    const m: Record<string, number> = {};
    if (i) m[x] = i;
    if (d - i) m[y] = d - i;
    r = new Map([...r, ...pScale(monoPoly(m), q)]);
  });
  return primitive(r)[1];
}

const icbrt = (n: bigint): bigint | null => {
  const neg = n < 0n;
  const a = neg ? -n : n;
  let r = BigInt(Math.round(Math.cbrt(Number(a))));
  while (r * r * r > a) r--;
  while ((r + 1n) * (r + 1n) * (r + 1n) <= a) r++;
  return r * r * r === a ? (neg ? -r : r) : null;
};

/** Univariate, integer-coefficient, primitive, not divisible by x. */
function factorUni(P: Poly, v: string, st: Steps, order?: string[]): { fs: Factor[]; partial: boolean } {
  const u = uFromPoly(P, v)!;
  const deg = u.length - 1;
  if (deg <= 1) return { fs: [{ p: P, e: 1 }], partial: false };
  const X = (s: string) => `${pTex(P, order)} = ${s}`;

  // Quadratic: name the method.
  if (deg === 2) {
    const [c, b, a] = u;
    const D = b.mul(b).sub(Q.of(4).mul(a).mul(c));
    const s = qSqrt(D);
    if (!s) {
      st.add(D.sign() < 0 ? "irreducibleNeg" : "irreducible", `\\Delta = b^2 - 4ac = ${D.toTex()}`, { d: D.toString() });
      return { fs: [{ p: P, e: 1 }], partial: false };
    }
    const r1 = b.neg().add(s).div(a.mul(Q.of(2)));
    const r2 = b.neg().sub(s).div(a.mul(Q.of(2)));
    const fs = mergeFactors([linFromRoot(r1, v), linFromRoot(r2, v)]);
    const F: Factored = { c: Q.ONE, fs, partial: false };
    const lc = pLead(P).div(pLead(factoredPoly(F)));
    F.c = lc;
    const out = factoredTex(F, order);
    if (b.isZero()) {
      const sa = qSqrt(a)!;
      const sc = qSqrt(c.neg())!;
      const sq = pTex(pScale(pVar(v), sa), order);
      st.add("diffSquares", [`${pTex(P, order)} = ${sq.length > 1 ? `\\left(${sq}\\right)` : sq}^2 - ${sc.isInt() ? sc.toTex() : `\\left(${sc.toTex()}\\right)`}^2`, `= ${out}`]);
    } else if (D.isZero()) {
      st.add("perfectSquare", X(out));
    } else {
      // ac method: m * n = ac, m + n = b.
      const ac = a.mul(c);
      const m = r1.mul(a).neg(); // -(a r1)
      const n = r2.mul(a).neg();
      if (a.isInt() && b.isInt() && c.isInt() && m.isInt() && n.isInt()) {
        const [m1, n1] = m.cmp(n) <= 0 ? [m, n] : [n, m];
        if (!a.isOne()) {
          const split = `${pTex(pScale(pPow(pVar(v), 2), a), order)} ${sgn(m1)} ${pTex(pScale(pVar(v), m1.abs()), order)} ${sgn(n1)} ${pTex(pScale(pVar(v), n1.abs()), order)} ${sgn(c)} ${c.abs().toTex()}`;
          st.add("acMethod", [X(split), `= ${out}`], { ac: ac.toString(), b: b.toString(), m: m1.toString(), n: n1.toString() });
        } else st.add("sumProduct", X(out), { c: c.toString(), b: b.toString(), m: m1.toString(), n: n1.toString() });
      } else st.add("quadRoots", X(out));
    }
    return { fs, partial: false };
  }

  // Two terms a x^n + c.
  const nz = u.map((q, i) => [q, i] as const).filter(([q]) => !q.isZero());
  if (nz.length === 2 && nz[0][1] === 0) {
    const a = nz[1][0];
    const c = nz[0][0];
    if (deg % 2 === 0 && c.sign() < 0 && qSqrt(a) && qSqrt(c.neg())) {
      const sa = qSqrt(a)!;
      const sc = qSqrt(c.neg())!;
      const h = deg / 2;
      const f1 = uToPoly(polyFrom(sa, h, sc.neg()), v);
      const f2 = uToPoly(polyFrom(sa, h, sc), v);
      st.add("diffSquares", [X(`\\left(${pTex(f1, order)}\\right)\\left(${pTex(f2, order)}\\right)`)]);
      const r1 = factorPrimitive(primitive(f1)[1], st, order);
      const r2 = factorPrimitive(primitive(f2)[1], st, order);
      return { fs: mergeFactors([...r1.fs, ...r2.fs]), partial: r1.partial || r2.partial };
    }
    if (deg % 3 === 0 && a.isInt() && c.isInt() && icbrt(a.n) !== null && icbrt(c.n) !== null) {
      const ca = Q.of(icbrt(a.n)!);
      const cc = Q.of(icbrt(c.n)!);
      const h = deg / 3;
      const lin = uToPoly(polyFrom(ca, h, cc), v);
      // a^3 + b^3 = (a + b)(a^2 - ab + b^2)
      const quad = uToPoly(uTrim(Array.from({ length: 2 * h + 1 }, (_, i) => (i === 0 ? cc.mul(cc) : i === h ? ca.mul(cc).neg() : i === 2 * h ? ca.mul(ca) : Q.ZERO))), v);
      st.add(c.sign() > 0 ? "sumCubes" : "diffCubes", [X(`\\left(${pTex(lin, order)}\\right)\\left(${pTex(quad, order)}\\right)`)]);
      const r1 = factorPrimitive(primitive(lin)[1], st, order);
      const r2 = factorPrimitive(primitive(quad)[1], st, order);
      return { fs: mergeFactors([...r1.fs, ...r2.fs]), partial: r1.partial || r2.partial };
    }
  }

  // Substitution u = x^k when every exponent is a multiple of k.
  let g = 0;
  nz.forEach(([, i]) => (g = Number(bgcd(BigInt(g), BigInt(i)))));
  if (g >= 2 && deg / g >= 2) {
    const w = `${v}__u`;
    const red = uToPoly(
      Array.from({ length: deg / g + 1 }, (_, i) => u[i * g] ?? Q.ZERO),
      w,
    );
    const sub = new Steps(false);
    const r = factorUni(red, w, sub, order);
    if (r.fs.length > 1 || r.fs[0].e > 1) {
      const back = r.fs.map((f) => ({ p: substPow(f.p, w, v, g), e: f.e }));
      st.add("substitution", [`${pTex(P, order)}`, `= ${factoredTex({ c: Q.ONE, fs: back, partial: false }, order)}`], { k: String(g), v });
      const fs: Factor[] = [];
      let partial = false;
      for (const f of back) {
        const rr = factorPrimitive(primitive(f.p)[1], st, order);
        partial ||= rr.partial;
        for (const h of rr.fs) fs.push({ p: h.p, e: h.e * f.e });
      }
      return { fs: mergeFactors(fs), partial };
    }
  }

  // Rational root theorem.
  const roots = rationalRoots(u);
  if (roots.length) {
    const r = roots[0];
    const { quotient, row } = synthetic(u, r);
    const lin = linFromRoot(r, v);
    const qp = uToPoly(quotient, v);
    const cand = candidateText(u);
    st.add(
      "rationalRoot",
      [
        `${v} = ${r.toTex()}:\\quad ${pTex(P, order).replace(/^/, "")}\\big|_{${v}=${r.toTex()}} = 0`,
        `${pTex(P, order)} = \\left(${pTex(lin.p, order)}\\right)\\left(${pTex(pScale(qp, r.d === 1n ? Q.ONE : Q.ONE.div(Q.of(r.d))), order)}\\right)`,
      ],
      { root: r.toString(), cands: cand, row: row.map((q) => q.toString()).join(", ") },
    );
    const rest = factorPrimitive(primitive(qp)[1], st, order);
    return { fs: mergeFactors([lin, ...rest.fs]), partial: rest.partial };
  }
  if (deg >= 3) st.add("noRationalRoots", undefined, { cands: candidateText(u) });
  return { fs: [{ p: P, e: 1 }], partial: deg >= 4 };
}

const sgn = (q: Q) => (q.sign() < 0 ? "-" : "+");
function polyFrom(a: Q, h: number, c: Q): UPoly {
  const r: UPoly = Array.from({ length: h + 1 }, () => Q.ZERO);
  r[0] = c;
  r[h] = a;
  return r;
}
function substPow(f: Poly, w: string, v: string, g: number): Poly {
  const u = uFromPoly(f, w)!;
  const out: UPoly = [];
  u.forEach((q, i) => (out[i * g] = q));
  for (let i = 0; i < out.length; i++) out[i] ??= Q.ZERO;
  return uToPoly(out, v);
}

/** (q x - p) for root p/q, primitive with positive leading coefficient. */
function linFromRoot(r: Q, v: string): Factor {
  return { p: uToPoly([Q.of(-r.n), Q.of(r.d)], v), e: 1 };
}

/** All rational roots (with multiplicity) of an integer polynomial. */
export function rationalRoots(u0: UPoly): Q[] {
  let u = uTrim(u0);
  // Clear denominators.
  let l = 1n;
  for (const q of u) l = (l * q.d) / bgcd(l, q.d);
  u = u.map((q) => q.mul(Q.of(l)));
  const out: Q[] = [];
  while (u.length > 1 && u[0].isZero()) {
    out.push(Q.ZERO);
    u = u.slice(1);
  }
  if (u.length < 2) return out;
  const ps = divisors(u[0].n);
  const qs = divisors(u[u.length - 1].n);
  if (ps.length > 4000 || qs.length > 4000) return out;
  const cands: Q[] = [];
  const seen = new Set<string>();
  for (const p of ps)
    for (const q of qs) {
      for (const s of [1n, -1n]) {
        const r = new Q(s * p, q);
        const k = r.toString();
        if (!seen.has(k)) {
          seen.add(k);
          cands.push(r);
        }
      }
    }
  cands.sort((a, b) => a.abs().cmp(b.abs()) || b.cmp(a));
  for (const r of cands) {
    while (u.length > 1 && uEval(u, r).isZero()) {
      out.push(r);
      u = synthetic(u, r).quotient;
    }
  }
  return out;
}

function candidateText(u: UPoly): string {
  let l = 1n;
  for (const q of u) l = (l * q.d) / bgcd(l, q.d);
  const ints = u.map((q) => q.mul(Q.of(l)));
  const ps = divisors(ints[0].n).slice(0, 8);
  const qs = divisors(ints[ints.length - 1].n).slice(0, 6);
  const set = new Set<string>();
  for (const p of ps) for (const q of qs) set.add(new Q(p, q).toString());
  const list = [...set].slice(0, 12);
  return list.map((x) => `±${x}`).join(", ") + (set.size > 12 ? ", ..." : "");
}

export { isqrt };
