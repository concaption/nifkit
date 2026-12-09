// Multivariate polynomials with exact rational coefficients, plus univariate helpers.
import { Q, bgcd, blcm } from "./rational";
import { varTex } from "./parse";

/** Monomial key: "x^2*y" style, variables sorted, "" for the constant term. */
export type Mono = Record<string, number>;
export type Poly = Map<string, Q>;

export function monoKey(m: Mono): string {
  return Object.keys(m)
    .filter((v) => m[v] > 0)
    .sort()
    .map((v) => (m[v] === 1 ? v : `${v}^${m[v]}`))
    .join("*");
}
export function monoOf(key: string): Mono {
  const m: Mono = {};
  if (!key) return m;
  for (const part of key.split("*")) {
    const [v, e] = part.split("^");
    m[v] = e ? parseInt(e, 10) : 1;
  }
  return m;
}
const monoDeg = (key: string) => Object.values(monoOf(key)).reduce((a, b) => a + b, 0);

export const pZero = (): Poly => new Map();
export const pConst = (q: Q): Poly => (q.isZero() ? new Map() : new Map([["", q]]));
export const pVar = (v: string): Poly => new Map([[v, Q.ONE]]);

function put(p: Poly, k: string, q: Q) {
  const cur = p.get(k);
  const nv = cur ? cur.add(q) : q;
  if (nv.isZero()) p.delete(k);
  else p.set(k, nv);
}
export function pAdd(a: Poly, b: Poly): Poly {
  const r = new Map(a);
  for (const [k, q] of b) put(r, k, q);
  return r;
}
export const pNeg = (a: Poly): Poly => new Map([...a].map(([k, q]) => [k, q.neg()]));
export const pSub = (a: Poly, b: Poly) => pAdd(a, pNeg(b));
export function pScale(a: Poly, s: Q): Poly {
  if (s.isZero()) return new Map();
  return new Map([...a].map(([k, q]) => [k, q.mul(s)]));
}
function monoMul(a: string, b: string): string {
  if (!a) return b;
  if (!b) return a;
  const m = monoOf(a);
  for (const [v, e] of Object.entries(monoOf(b))) m[v] = (m[v] ?? 0) + e;
  return monoKey(m);
}
export function pMul(a: Poly, b: Poly): Poly {
  const r: Poly = new Map();
  for (const [ka, qa] of a) for (const [kb, qb] of b) put(r, monoMul(ka, kb), qa.mul(qb));
  return r;
}
export function pPow(a: Poly, k: number): Poly {
  if (k > 64) throw new Error("tooBig");
  let r = pConst(Q.ONE);
  let base = a;
  while (k > 0) {
    if (k & 1) r = pMul(r, base);
    base = pMul(base, base);
    k >>= 1;
  }
  return r;
}
export const pIsZero = (a: Poly) => a.size === 0;
export const pIsConst = (a: Poly) => a.size === 0 || (a.size === 1 && a.has(""));
export const pConstVal = (a: Poly): Q => a.get("") ?? Q.ZERO;
export function pVars(a: Poly): string[] {
  const s = new Set<string>();
  for (const k of a.keys()) for (const v of Object.keys(monoOf(k))) s.add(v);
  return [...s].sort();
}
export function pDegIn(a: Poly, v: string): number {
  let d = 0;
  for (const k of a.keys()) d = Math.max(d, monoOf(k)[v] ?? 0);
  return a.size ? d : -1;
}
export function pTotalDeg(a: Poly): number {
  let d = -1;
  for (const k of a.keys()) d = Math.max(d, monoDeg(k));
  return d;
}
export function pEq(a: Poly, b: Poly) {
  return pIsZero(pSub(a, b));
}
/** Coefficients of a as a polynomial in v: result[i] = coefficient of v^i (a polynomial in the other variables). */
export function pCoeffsIn(a: Poly, v: string): Poly[] {
  const out: Poly[] = [];
  for (const [k, q] of a) {
    const m = monoOf(k);
    const e = m[v] ?? 0;
    delete m[v];
    while (out.length <= e) out.push(new Map());
    put(out[e], monoKey(m), q);
  }
  return out;
}
export function pFromCoeffsIn(cs: Poly[], v: string): Poly {
  let r: Poly = new Map();
  cs.forEach((c, i) => {
    if (!pIsZero(c)) r = pAdd(r, pMul(c, i ? new Map([[i === 1 ? v : `${v}^${i}`, Q.ONE]]) : pConst(Q.ONE)));
  });
  return r;
}
export function pSubst(a: Poly, v: string, by: Poly): Poly {
  const cs = pCoeffsIn(a, v);
  let r: Poly = new Map();
  for (let i = cs.length - 1; i >= 0; i--) r = pAdd(pMul(r, by), cs[i]);
  return r;
}
export function pEval(a: Poly, vals: Record<string, number>): number {
  let s = 0;
  for (const [k, q] of a) {
    let t = q.toNumber();
    for (const [v, e] of Object.entries(monoOf(k))) t *= Math.pow(vals[v] ?? NaN, e);
    s += t;
  }
  return s;
}
export function pEvalQ(a: Poly, vals: Record<string, Q>): Q {
  let s = Q.ZERO;
  for (const [k, q] of a) {
    let t = q;
    for (const [v, e] of Object.entries(monoOf(k))) t = t.mul(vals[v].pow(e));
    s = s.add(t);
  }
  return s;
}

/** Terms in display order: higher total degree first, then by variable order with higher powers first. */
export function pTerms(a: Poly, order?: string[]): [string, Q][] {
  const vars = order ?? pVars(a);
  return [...a].sort(([ka], [kb]) => {
    const da = monoDeg(ka);
    const db = monoDeg(kb);
    if (da !== db) return db - da;
    const ma = monoOf(ka);
    const mb = monoOf(kb);
    for (const v of vars) {
      const x = (mb[v] ?? 0) - (ma[v] ?? 0);
      if (x) return x;
    }
    return 0;
  });
}
/** Leading coefficient in display order. */
export const pLead = (a: Poly): Q => (a.size ? pTerms(a)[0][1] : Q.ZERO);

function monoTex(k: string): string {
  return Object.entries(monoOf(k))
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([v, e]) => (e === 1 ? varTex(v) : `${varTex(v)}^{${e}}`))
    .join(" ");
}
function monoText(k: string): string {
  return Object.entries(monoOf(k))
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([v, e]) => (e === 1 ? v : `${v}^${e}`))
    .join("*");
}

export function pTex(a: Poly, order?: string[]): string {
  if (!a.size) return "0";
  let s = "";
  pTerms(a, order).forEach(([k, q], i) => {
    const neg = q.sign() < 0;
    const abs = q.abs();
    const body = k ? (abs.isOne() ? monoTex(k) : abs.isInt() ? `${abs.toTex()}${monoTex(k)}` : `${abs.toTex()}${monoTex(k)}`) : abs.toTex();
    s += i === 0 ? (neg ? `-${body}` : body) : neg ? ` - ${body}` : ` + ${body}`;
  });
  return s;
}
export function pText(a: Poly, order?: string[]): string {
  if (!a.size) return "0";
  let s = "";
  pTerms(a, order).forEach(([k, q], i) => {
    const neg = q.sign() < 0;
    const abs = q.abs();
    const coef = abs.isInt() ? abs.toString() : `(${abs.toString()})`;
    const body = k ? (abs.isOne() ? monoText(k) : `${coef}*${monoText(k)}`) : abs.toString();
    s += i === 0 ? (neg ? `-${body}` : body) : neg ? ` - ${body}` : ` + ${body}`;
  });
  return s;
}
/** Number of terms (for deciding when to wrap in parentheses). */
export const pTermCount = (a: Poly) => a.size;

/** Rational content: c such that a / c has integer, coprime coefficients and a positive leading term. */
export function pContent(a: Poly): Q {
  if (!a.size) return Q.ONE;
  let g = 0n;
  let l = 1n;
  for (const q of a.values()) {
    g = bgcd(g, q.n);
    l = blcm(l, q.d);
  }
  const c = new Q(g, l);
  return pLead(a).sign() < 0 ? c.neg() : c;
}
/** Common monomial factor (lowest power of each variable present in every term). */
export function pMonoGcd(a: Poly): Mono {
  const keys = [...a.keys()];
  if (!keys.length) return {};
  const m = monoOf(keys[0]);
  for (const k of keys.slice(1)) {
    const o = monoOf(k);
    for (const v of Object.keys(m)) m[v] = Math.min(m[v], o[v] ?? 0);
  }
  for (const v of Object.keys(m)) if (!m[v]) delete m[v];
  return m;
}
export function pDivMono(a: Poly, m: Mono): Poly {
  const r: Poly = new Map();
  for (const [k, q] of a) {
    const o = monoOf(k);
    for (const [v, e] of Object.entries(m)) o[v] -= e;
    r.set(monoKey(o), q);
  }
  return r;
}
export const monoPoly = (m: Mono): Poly => new Map([[monoKey(m), Q.ONE]]);
export function isHomogeneous(a: Poly): boolean {
  const ds = new Set([...a.keys()].map(monoDeg));
  return ds.size === 1;
}

/* ---------------------------------------------------------------- univariate (Q[] by power) */

export type UPoly = Q[];
export const uTrim = (a: UPoly): UPoly => {
  const r = a.slice();
  while (r.length && r[r.length - 1].isZero()) r.pop();
  return r;
};
export const uDeg = (a: UPoly) => uTrim(a).length - 1;
export function uFromPoly(a: Poly, v: string): UPoly | null {
  const cs = pCoeffsIn(a, v);
  const out: UPoly = [];
  for (const c of cs) {
    if (!pIsConst(c)) return null;
    out.push(pConstVal(c));
  }
  return uTrim(out);
}
export function uToPoly(a: UPoly, v: string): Poly {
  return pFromCoeffsIn(
    a.map((q) => pConst(q)),
    v,
  );
}
export function uEval(a: UPoly, x: Q): Q {
  let r = Q.ZERO;
  for (let i = a.length - 1; i >= 0; i--) r = r.mul(x).add(a[i]);
  return r;
}
export function uEvalF(a: UPoly, x: number): number {
  let r = 0;
  for (let i = a.length - 1; i >= 0; i--) r = r * x + a[i].toNumber();
  return r;
}
export function uDivmod(a: UPoly, b: UPoly): [UPoly, UPoly] {
  let r = uTrim(a);
  const d = uTrim(b);
  if (!d.length) throw new Error("div0");
  const q: UPoly = Array.from({ length: Math.max(0, r.length - d.length + 1) }, () => Q.ZERO);
  while (r.length >= d.length && r.length) {
    const s = r.length - d.length;
    const c = r[r.length - 1].div(d[d.length - 1]);
    q[s] = c;
    r = uTrim(r.map((x, i) => (i >= s && i - s < d.length ? x.sub(c.mul(d[i - s])) : x)));
  }
  return [uTrim(q), r];
}
export function uGcd(a: UPoly, b: UPoly): UPoly {
  let x = uTrim(a);
  let y = uTrim(b);
  while (y.length) [x, y] = [y, uDivmod(x, y)[1]];
  if (!x.length) return x;
  const lc = x[x.length - 1];
  return x.map((q) => q.div(lc));
}
export function uDeriv(a: UPoly): UPoly {
  return uTrim(a.slice(1).map((q, i) => q.mul(Q.of(i + 1))));
}

/** Synthetic division of a by (x - r): quotient and remainder, plus the working row for steps. */
export function synthetic(a: UPoly, r: Q): { quotient: UPoly; rem: Q; row: Q[] } {
  const cs = uTrim(a).slice().reverse(); // highest first
  const row: Q[] = [];
  let acc = Q.ZERO;
  for (const c of cs) {
    acc = acc.mul(r).add(c);
    row.push(acc);
  }
  const rem = row.pop()!;
  return { quotient: row.slice().reverse(), rem, row };
}

/** Numeric roots (complex) of a univariate polynomial by Aberth iteration. */
export function uRootsNumeric(a: UPoly): { re: number; im: number }[] {
  const p = uTrim(a).map((q) => q.toNumber());
  const n = p.length - 1;
  if (n < 1) return [];
  const lc = p[n];
  const c = p.map((x) => x / lc);
  // Initial guesses on a circle of the Cauchy bound.
  const bound = 1 + Math.max(...c.slice(0, n).map(Math.abs));
  let z = Array.from({ length: n }, (_, k) => ({ re: bound * 0.5 * Math.cos((2 * Math.PI * k) / n + 0.4), im: bound * 0.5 * Math.sin((2 * Math.PI * k) / n + 0.4) }));
  const mul = (x: { re: number; im: number }, y: { re: number; im: number }) => ({ re: x.re * y.re - x.im * y.im, im: x.re * y.im + x.im * y.re });
  const div = (x: { re: number; im: number }, y: { re: number; im: number }) => {
    const d = y.re * y.re + y.im * y.im || 1e-300;
    return { re: (x.re * y.re + x.im * y.im) / d, im: (x.im * y.re - x.re * y.im) / d };
  };
  const evalP = (x: { re: number; im: number }, cs: number[]) => {
    let r = { re: 0, im: 0 };
    for (let i = cs.length - 1; i >= 0; i--) r = { re: mul(r, x).re + cs[i], im: mul(r, x).im };
    return r;
  };
  const dc = c.slice(1).map((x, i) => x * (i + 1));
  for (let it = 0; it < 500; it++) {
    let moved = 0;
    const nz = z.map((zi, i) => {
      const ratio = div(evalP(zi, c), evalP(zi, dc));
      let s = { re: 0, im: 0 };
      z.forEach((zj, j) => {
        if (j !== i) {
          const inv = div({ re: 1, im: 0 }, { re: zi.re - zj.re, im: zi.im - zj.im });
          s = { re: s.re + inv.re, im: s.im + inv.im };
        }
      });
      const w = div(ratio, { re: 1 - mul(ratio, s).re, im: -mul(ratio, s).im });
      moved = Math.max(moved, Math.hypot(w.re, w.im));
      return { re: zi.re - w.re, im: zi.im - w.im };
    });
    z = nz;
    if (moved < 1e-14) break;
  }
  return z.map((x) => ({ re: Math.abs(x.re) < 1e-12 ? 0 : x.re, im: Math.abs(x.im) < 1e-10 ? 0 : x.im }));
}
