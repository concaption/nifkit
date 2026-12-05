// Linear algebra with recorded steps, generic over an exact (fraction) or float field.
import type { Field } from "./field";

export type Mat<T> = T[][];
export type RowOp<T> = { type: "swap"; i: number; j: number } | { type: "scale"; i: number; k: T } | { type: "add"; i: number; j: number; k: T };
export type Step<T> = { op?: RowOp<T>[]; note?: string; m: Mat<T> };

export const clone = <T>(A: Mat<T>): Mat<T> => A.map((r) => r.slice());
export const zeros = <T>(F: Field<T>, r: number, c: number): Mat<T> => Array.from({ length: r }, () => Array.from({ length: c }, () => F.zero));
export const identity = <T>(F: Field<T>, n: number): Mat<T> => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => (i === j ? F.one : F.zero)));

export function opText<T>(F: Field<T>, o: RowOp<T>, d: number): string {
  const s = (k: T) => {
    const t = F.str(k, d);
    return t.includes("/") || t.startsWith("-") ? `(${t})` : t;
  };
  if (o.type === "swap") return `R${o.i + 1} ↔ R${o.j + 1}`;
  if (o.type === "scale") return `R${o.i + 1} → ${s(o.k)}·R${o.i + 1}`;
  const neg = F.num(o.k) < 0;
  const k = neg ? F.neg(o.k) : o.k;
  const coef = F.isOne(k) ? "" : `${s(k)}·`;
  return `R${o.i + 1} → R${o.i + 1} ${neg ? "-" : "+"} ${coef}R${o.j + 1}`;
}

function pickPivot<T>(F: Field<T>, M: Mat<T>, col: number, from: number): number {
  let best = -1;
  if (F.exact) {
    for (let r = from; r < M.length; r++) if (!F.isZero(M[r][col])) return r;
    return -1;
  }
  let bv = 0;
  for (let r = from; r < M.length; r++) {
    const v = Math.abs(F.num(M[r][col]));
    if (!F.isZero(M[r][col]) && v > bv) {
      bv = v;
      best = r;
    }
  }
  return best;
}

function apply<T>(F: Field<T>, M: Mat<T>, o: RowOp<T>) {
  if (o.type === "swap") [M[o.i], M[o.j]] = [M[o.j], M[o.i]];
  else if (o.type === "scale") M[o.i] = M[o.i].map((v) => F.mul(v, o.k));
  else M[o.i] = M[o.i].map((v, c) => F.add(v, F.mul(o.k, M[o.j][c])));
  // Snap tiny float noise to zero so later steps stay readable.
  if (!F.exact && o.type !== "swap") M[o.i] = M[o.i].map((v) => (F.isZero(v) ? F.zero : v));
}

/**
 * Row reduce. `cols` limits pivot search to the first `cols` columns (for augmented matrices).
 * `full` = reduced row echelon form (Gauss-Jordan); otherwise row echelon form with pivots kept as is.
 */
export function rowReduce<T>(F: Field<T>, A: Mat<T>, opts: { cols?: number; full?: boolean; normalize?: boolean } = {}) {
  const M = clone(A);
  const rows = M.length;
  const cols = opts.cols ?? (M[0]?.length || 0);
  const full = opts.full ?? true;
  const normalize = opts.normalize ?? full;
  const steps: Step<T>[] = [];
  const pivots: number[] = [];
  let swaps = 0;
  let scale = F.one; // product of scale factors applied (for det tracking)
  let r = 0;
  for (let c = 0; c < cols && r < rows; c++) {
    const p = pickPivot(F, M, c, r);
    if (p < 0) continue;
    if (p !== r) {
      const o: RowOp<T> = { type: "swap", i: r, j: p };
      apply(F, M, o);
      swaps++;
      steps.push({ op: [o], m: clone(M) });
    }
    if (normalize && !F.isOne(M[r][c])) {
      const k = F.div(F.one, M[r][c]);
      const o: RowOp<T> = { type: "scale", i: r, k };
      scale = F.mul(scale, k);
      apply(F, M, o);
      M[r][c] = F.one;
      steps.push({ op: [o], m: clone(M) });
    }
    const ops: RowOp<T>[] = [];
    for (let i = full ? 0 : r + 1; i < rows; i++) {
      if (i === r || F.isZero(M[i][c])) continue;
      const k = F.neg(F.div(M[i][c], M[r][c]));
      const o: RowOp<T> = { type: "add", i, j: r, k };
      apply(F, M, o);
      M[i][c] = F.zero;
      ops.push(o);
    }
    if (ops.length) steps.push({ op: ops, m: clone(M) });
    pivots.push(c);
    r++;
  }
  return { M, steps, pivots, swaps, scale };
}

export function det<T>(F: Field<T>, A: Mat<T>) {
  const n = A.length;
  const { M, steps, swaps } = rowReduce(F, A, { full: false, normalize: false });
  let d = swaps % 2 ? F.neg(F.one) : F.one;
  for (let i = 0; i < n; i++) d = F.mul(d, M[i][i]);
  if (!F.exact && F.isZero(d)) d = F.zero;
  return { value: d, steps, upper: M, swaps };
}

export function inverse<T>(F: Field<T>, A: Mat<T>) {
  const n = A.length;
  const aug = A.map((row, i) => [...row, ...identity(F, n)[i]]);
  const res = rowReduce(F, aug, { cols: n, full: true });
  const ok = res.pivots.length === n && res.pivots.every((p, i) => p === i);
  return { ok, inv: ok ? res.M.map((r) => r.slice(n)) : null, steps: res.steps, start: aug };
}

export function rank<T>(F: Field<T>, A: Mat<T>) {
  return rowReduce(F, A, { full: true }).pivots.length;
}

/** PA = LU (Doolittle). Exact: first non-zero pivot; float: partial pivoting. */
export function lu<T>(F: Field<T>, A: Mat<T>) {
  const n = A.length;
  const U = clone(A);
  const L = zeros(F, n, n);
  const perm = Array.from({ length: n }, (_, i) => i);
  const steps: { text: { k: number; i?: number; j?: number; l?: T; swap?: [number, number] }; L: Mat<T>; U: Mat<T> }[] = [];
  let singular = false;
  for (let k = 0; k < n; k++) {
    const p = pickPivot(F, U, k, k);
    if (p < 0) {
      singular = true;
      continue;
    }
    if (p !== k) {
      [U[k], U[p]] = [U[p], U[k]];
      [L[k], L[p]] = [L[p], L[k]];
      [perm[k], perm[p]] = [perm[p], perm[k]];
      steps.push({ text: { k, swap: [k, p] }, L: clone(L), U: clone(U) });
    }
    for (let i = k + 1; i < n; i++) {
      if (F.isZero(U[i][k])) continue;
      const l = F.div(U[i][k], U[k][k]);
      L[i][k] = l;
      U[i] = U[i].map((v, c) => (c < k ? v : F.sub(v, F.mul(l, U[k][c]))));
      U[i][k] = F.zero;
      steps.push({ text: { k, i, l }, L: clone(L), U: clone(U) });
    }
  }
  for (let i = 0; i < n; i++) L[i][i] = F.one;
  const P = perm.map((pi) => Array.from({ length: n }, (_, j) => (j === pi ? F.one : F.zero)));
  return { L, U, P, steps, singular, pivoted: perm.some((v, i) => v !== i) };
}

export function mul<T>(F: Field<T>, A: Mat<T>, B: Mat<T>): Mat<T> {
  return A.map((row) => B[0].map((_, j) => row.reduce((s, v, k) => F.add(s, F.mul(v, B[k][j])), F.zero)));
}
export const transpose = <T>(A: Mat<T>): Mat<T> => A[0].map((_, j) => A.map((r) => r[j]));
export const addM = <T>(F: Field<T>, A: Mat<T>, B: Mat<T>, sign = 1): Mat<T> => A.map((r, i) => r.map((v, j) => (sign > 0 ? F.add(v, B[i][j]) : F.sub(v, B[i][j]))));
export const scaleM = <T>(F: Field<T>, A: Mat<T>, k: T): Mat<T> => A.map((r) => r.map((v) => F.mul(v, k)));
export const trace = <T>(F: Field<T>, A: Mat<T>): T => A.reduce((s, r, i) => F.add(s, r[i]), F.zero);

/** Characteristic polynomial det(λI - A) by Faddeev-LeVerrier. Returns coefficients c[0..n] (c[k] multiplies λ^k). */
export function charPoly<T>(F: Field<T>, A: Mat<T>): T[] {
  const n = A.length;
  const c: T[] = Array(n + 1).fill(F.zero);
  c[n] = F.one;
  let M = zeros(F, n, n);
  for (let k = 1; k <= n; k++) {
    const AM = mul(F, A, M);
    M = AM.map((r, i) => r.map((v, j) => (i === j ? F.add(v, c[n - k + 1]) : v)));
    const tr = trace(F, mul(F, A, M));
    c[n - k] = F.neg(F.div(tr, F.fromInt(k)));
  }
  return c;
}

/** Basis of the null space from a reduced row echelon form. */
export function nullSpace<T>(F: Field<T>, A: Mat<T>): T[][] {
  const cols = A[0].length;
  const { M, pivots } = rowReduce(F, A, { full: true });
  const free = Array.from({ length: cols }, (_, i) => i).filter((c) => !pivots.includes(c));
  return free.map((f) => {
    const v = Array(cols).fill(F.zero) as T[];
    v[f] = F.one;
    pivots.forEach((pc, r) => (v[pc] = F.neg(M[r][f])));
    return v;
  });
}
