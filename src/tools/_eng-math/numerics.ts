// Numerical methods with full iteration records: roots, quadrature, ODEs, interpolation, least squares.
import { fmtNum } from "./field";

type F1 = (x: number) => number;

// ---------------- polynomials (coefficients low to high) ----------------
export const polyEval = (c: number[], x: number) => c.reduceRight((s, v) => s * x + v, 0);
export function polyMul(a: number[], b: number[]) {
  const r = Array(a.length + b.length - 1).fill(0);
  a.forEach((x, i) => b.forEach((y, j) => (r[i + j] += x * y)));
  return r;
}
export function polyAdd(a: number[], b: number[]) {
  const r = Array(Math.max(a.length, b.length)).fill(0);
  a.forEach((x, i) => (r[i] += x));
  b.forEach((x, i) => (r[i] += x));
  return r;
}
/** "2x^3 - x + 0.5" from low-to-high coefficients. */
export function polyStr(c: number[], d = 6, v = "x"): string {
  const parts: string[] = [];
  for (let i = c.length - 1; i >= 0; i--) {
    const val = c[i];
    const s = fmtNum(Math.abs(val), d);
    if (s === "0") continue;
    const coef = i > 0 && s === "1" ? "" : s;
    const term = i === 0 ? s : i === 1 ? `${coef}${v}` : `${coef}${v}^${i}`;
    parts.push(parts.length ? `${val < 0 ? "-" : "+"} ${term}` : `${val < 0 ? "-" : ""}${term}`);
  }
  return parts.length ? parts.join(" ") : "0";
}

// ---------------- root finding ----------------
export type RootRow = Record<string, number>;
export type RootResult = { rows: RootRow[]; root: number; converged: boolean; reason: "tol" | "exact" | "maxIter" | "bracket" | "deriv" | "nan" };

export function bisection(f: F1, a: number, b: number, tol: number, maxIt: number, falsePos = false): RootResult {
  let fa = f(a), fb = f(b);
  const rows: RootRow[] = [];
  if (!(fa * fb <= 0)) return { rows, root: NaN, converged: false, reason: "bracket" };
  if (fa === 0) return { rows, root: a, converged: true, reason: "exact" };
  if (fb === 0) return { rows, root: b, converged: true, reason: "exact" };
  let prev = NaN, c = NaN;
  for (let n = 1; n <= maxIt; n++) {
    c = falsePos ? b - (fb * (b - a)) / (fb - fa) : (a + b) / 2;
    const fc = f(c);
    if (!Number.isFinite(fc)) return { rows, root: c, converged: false, reason: "nan" };
    const err = falsePos ? (Number.isNaN(prev) ? Math.abs(b - a) : Math.abs(c - prev)) : (b - a) / 2;
    rows.push({ n, a, b, fa, fb, c, fc, err });
    if (fc === 0 || err < tol) return { rows, root: c, converged: true, reason: fc === 0 ? "exact" : "tol" };
    if (fa * fc < 0) {
      b = c;
      fb = fc;
    } else {
      a = c;
      fa = fc;
    }
    prev = c;
  }
  return { rows, root: c, converged: false, reason: "maxIter" };
}

export function newton(f: F1, df: F1, x0: number, tol: number, maxIt: number): RootResult {
  const rows: RootRow[] = [];
  let x = x0;
  for (let n = 1; n <= maxIt; n++) {
    const fx = f(x), dfx = df(x);
    if (!Number.isFinite(fx) || !Number.isFinite(dfx)) return { rows, root: x, converged: false, reason: "nan" };
    if (dfx === 0) return { rows, root: x, converged: false, reason: "deriv" };
    const xn = x - fx / dfx;
    const err = Math.abs(xn - x);
    rows.push({ n, x, fx, dfx, xn, err });
    if (fx === 0) return { rows, root: x, converged: true, reason: "exact" };
    x = xn;
    if (err < tol) return { rows, root: x, converged: true, reason: "tol" };
  }
  return { rows, root: x, converged: false, reason: "maxIter" };
}

export function secant(f: F1, x0: number, x1: number, tol: number, maxIt: number): RootResult {
  const rows: RootRow[] = [];
  let a = x0, b = x1, fa = f(a), fb = f(b);
  for (let n = 1; n <= maxIt; n++) {
    if (!Number.isFinite(fa) || !Number.isFinite(fb)) return { rows, root: b, converged: false, reason: "nan" };
    if (fb === fa) return { rows, root: b, converged: fb === 0, reason: fb === 0 ? "exact" : "deriv" };
    const xn = b - (fb * (b - a)) / (fb - fa);
    const err = Math.abs(xn - b);
    rows.push({ n, x0: a, x1: b, f0: fa, f1: fb, xn, err });
    a = b;
    fa = fb;
    b = xn;
    fb = f(b);
    if (err < tol || fb === 0) return { rows, root: b, converged: true, reason: fb === 0 ? "exact" : "tol" };
  }
  return { rows, root: b, converged: false, reason: "maxIter" };
}

/** Sign changes of f on [a, b] sampled at n points (brackets for every simple root). */
export function brackets(f: F1, a: number, b: number, n = 600): [number, number][] {
  const out: [number, number][] = [];
  let x0 = a, f0 = f(a);
  for (let i = 1; i <= n; i++) {
    const x1 = a + ((b - a) * i) / n, f1 = f(x1);
    if (Number.isFinite(f0) && Number.isFinite(f1)) {
      if (f0 === 0) out.push([x0, x0]);
      else if (f0 * f1 < 0 && Math.abs(f1 - f0) < 1e6 * (Math.abs(f0) + Math.abs(f1) + 1)) out.push([x0, x1]);
    }
    x0 = x1;
    f0 = f1;
  }
  if (f0 === 0) out.push([b, b]);
  return out;
}
/** Refine a bracket to machine precision (bisection then a final check that it is not a pole). */
export function refineRoot(f: F1, a: number, b: number): number | null {
  if (a === b) return a;
  let fa = f(a);
  for (let i = 0; i < 200; i++) {
    const m = (a + b) / 2, fm = f(m);
    if (fm === 0) return m;
    if (fa * fm < 0) b = m;
    else {
      a = m;
      fa = fm;
    }
    if (Math.abs(b - a) < 1e-15 * Math.max(1, Math.abs(a))) break;
  }
  const r = (a + b) / 2;
  return Math.abs(f(r)) < 1e-6 * Math.max(1, Math.abs(f(r + 1e-3)) + Math.abs(f(r - 1e-3))) ? r : null;
}

/** Estimated order of convergence from the last three errors. */
export function convergenceOrder(errs: number[]): number | null {
  const e = errs.filter((v) => v > 0 && Number.isFinite(v));
  if (e.length < 3) return null;
  const [a, b, c] = e.slice(-3);
  const p = Math.log(c / b) / Math.log(b / a);
  return Number.isFinite(p) ? p : null;
}

// ---------------- quadrature ----------------
const glCache = new Map<number, { x: number[]; w: number[] }>();
/** Gauss-Legendre nodes and weights on [-1, 1] (Newton on P_n). */
export function gaussLegendre(n: number) {
  const hit = glCache.get(n);
  if (hit) return hit;
  const x: number[] = Array(n), w: number[] = Array(n);
  for (let i = 0; i < Math.ceil(n / 2); i++) {
    let z = Math.cos((Math.PI * (i + 0.75)) / (n + 0.5));
    let pp = 0;
    for (let it = 0; it < 100; it++) {
      let p1 = 1, p2 = 0;
      for (let j = 1; j <= n; j++) {
        const p3 = p2;
        p2 = p1;
        p1 = ((2 * j - 1) * z * p2 - (j - 1) * p3) / j;
      }
      pp = (n * (z * p1 - p2)) / (z * z - 1);
      const z1 = z;
      z = z1 - p1 / pp;
      if (Math.abs(z - z1) < 1e-15) break;
    }
    x[i] = -z;
    x[n - 1 - i] = z;
    w[i] = w[n - 1 - i] = 2 / ((1 - z * z) * pp * pp);
  }
  const r = { x, w };
  glCache.set(n, r);
  return r;
}

export type QuadRow = { i: number; x: number; fx: number; w: number; term: number };
export type QuadMethod = "left" | "right" | "mid" | "trap" | "simp13" | "simp38" | "gauss";

/** Composite rule with one row per evaluation point. For "gauss", n = points per panel and m = panels. */
export function quad(f: F1, a: number, b: number, method: QuadMethod, n: number, m = 1): { value: number; rows: QuadRow[]; h: number } {
  const rows: QuadRow[] = [];
  const h = (b - a) / n;
  const push = (x: number, w: number) => {
    const fx = f(x);
    rows.push({ i: rows.length, x, fx, w, term: w * fx });
  };
  if (method === "left") for (let i = 0; i < n; i++) push(a + i * h, h);
  else if (method === "right") for (let i = 1; i <= n; i++) push(a + i * h, h);
  else if (method === "mid") for (let i = 0; i < n; i++) push(a + (i + 0.5) * h, h);
  else if (method === "trap") for (let i = 0; i <= n; i++) push(a + i * h, i === 0 || i === n ? h / 2 : h);
  else if (method === "simp13") for (let i = 0; i <= n; i++) push(a + i * h, ((i === 0 || i === n ? 1 : i % 2 ? 4 : 2) * h) / 3);
  else if (method === "simp38") for (let i = 0; i <= n; i++) push(a + i * h, ((i === 0 || i === n ? 3 : i % 3 ? 9 : 6) * h) / 8);
  else {
    const { x, w } = gaussLegendre(n);
    const H = (b - a) / m;
    for (let k = 0; k < m; k++) {
      const lo = a + k * H, half = H / 2, mid = lo + half;
      for (let i = 0; i < n; i++) push(mid + half * x[i], half * w[i]);
    }
    return { value: rows.reduce((s, r) => s + r.term, 0), rows, h: H };
  }
  return { value: rows.reduce((s, r) => s + r.term, 0), rows, h };
}

/** High-accuracy reference: adaptive 10-point Gauss-Legendre (never evaluates the end points). */
export function integrateAdaptive(f: F1, a: number, b: number, tol = 1e-13): number {
  const g = (lo: number, hi: number) => {
    const { x, w } = gaussLegendre(10);
    const h = (hi - lo) / 2, c = lo + h;
    let s = 0;
    for (let i = 0; i < 10; i++) s += w[i] * f(c + h * x[i]);
    return s * h;
  };
  let evals = 0;
  const rec = (lo: number, hi: number, whole: number, depth: number): number => {
    const mid = (lo + hi) / 2;
    const l = g(lo, mid), r = g(mid, hi);
    evals += 20;
    if (depth > 40 || evals > 400000 || Math.abs(l + r - whole) <= tol * Math.max(1, Math.abs(l + r))) return l + r;
    return rec(lo, mid, l, depth + 1) + rec(mid, hi, r, depth + 1);
  };
  return rec(a, b, g(a, b), 0);
}

// ---------------- ODEs ----------------
export type OdeMethod = "euler" | "heun" | "midpoint" | "rk4";
export type OdeRow = { n: number; x: number; y: number; k: number[]; yNext: number };

export function odeSolve(f: (x: number, y: number) => number, x0: number, y0: number, h: number, steps: number, method: OdeMethod): OdeRow[] {
  const rows: OdeRow[] = [];
  let x = x0, y = y0;
  for (let n = 0; n < steps; n++) {
    let k: number[], yn: number;
    if (method === "euler") {
      k = [f(x, y)];
      yn = y + h * k[0];
    } else if (method === "heun") {
      const k1 = f(x, y), k2 = f(x + h, y + h * k1);
      k = [k1, k2];
      yn = y + (h / 2) * (k1 + k2);
    } else if (method === "midpoint") {
      const k1 = f(x, y), k2 = f(x + h / 2, y + (h / 2) * k1);
      k = [k1, k2];
      yn = y + h * k2;
    } else {
      const k1 = f(x, y), k2 = f(x + h / 2, y + (h / 2) * k1), k3 = f(x + h / 2, y + (h / 2) * k2), k4 = f(x + h, y + h * k3);
      k = [k1, k2, k3, k4];
      yn = y + (h / 6) * (k1 + 2 * k2 + 2 * k3 + k4);
    }
    rows.push({ n, x, y, k, yNext: yn });
    x = x0 + (n + 1) * h;
    y = yn;
    if (!Number.isFinite(y)) break;
  }
  return rows;
}

export type SysRow = { n: number; t: number; x: number; y: number };
export function odeSystem(f: (t: number, x: number, y: number) => number, g: (t: number, x: number, y: number) => number, t0: number, x0: number, y0: number, h: number, steps: number, method: OdeMethod): SysRow[] {
  const rows: SysRow[] = [{ n: 0, t: t0, x: x0, y: y0 }];
  let t = t0, x = x0, y = y0;
  const F = (t: number, s: [number, number]): [number, number] => [f(t, s[0], s[1]), g(t, s[0], s[1])];
  const add = (s: [number, number], k: [number, number], c: number): [number, number] => [s[0] + c * k[0], s[1] + c * k[1]];
  for (let n = 1; n <= steps; n++) {
    const s: [number, number] = [x, y];
    let next: [number, number];
    if (method === "euler") next = add(s, F(t, s), h);
    else if (method === "heun") {
      const k1 = F(t, s), k2 = F(t + h, add(s, k1, h));
      next = [s[0] + (h / 2) * (k1[0] + k2[0]), s[1] + (h / 2) * (k1[1] + k2[1])];
    } else if (method === "midpoint") {
      const k1 = F(t, s), k2 = F(t + h / 2, add(s, k1, h / 2));
      next = add(s, k2, h);
    } else {
      const k1 = F(t, s), k2 = F(t + h / 2, add(s, k1, h / 2)), k3 = F(t + h / 2, add(s, k2, h / 2)), k4 = F(t + h, add(s, k3, h));
      next = [s[0] + (h / 6) * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]), s[1] + (h / 6) * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1])];
    }
    t = t0 + n * h;
    [x, y] = next;
    rows.push({ n, t, x, y });
    if (!Number.isFinite(x) || !Number.isFinite(y)) break;
  }
  return rows;
}

// ---------------- interpolation ----------------
/** Divided-difference table: table[j][i] = f[x_i, ..., x_{i+j}]. */
export function dividedDifferences(xs: number[], ys: number[]): number[][] {
  const n = xs.length;
  const t: number[][] = [ys.slice()];
  for (let j = 1; j < n; j++) {
    const prev = t[j - 1];
    t.push(Array.from({ length: n - j }, (_, i) => (prev[i + 1] - prev[i]) / (xs[i + j] - xs[i])));
  }
  return t;
}
/** Newton form coefficients -> expanded polynomial (low to high). */
export function newtonToPoly(xs: number[], coef: number[]): number[] {
  let poly = [0];
  let basis = [1];
  coef.forEach((c, k) => {
    poly = polyAdd(poly, basis.map((b) => b * c));
    basis = polyMul(basis, [-xs[k], 1]);
  });
  return poly;
}
export function lagrangeBasis(xs: number[], x: number): number[] {
  return xs.map((xi, i) => xs.reduce((p, xj, j) => (j === i ? p : (p * (x - xj)) / (xi - xj)), 1));
}
export function lagrangeBasisPoly(xs: number[], i: number): number[] {
  let p = [1];
  xs.forEach((xj, j) => {
    if (j !== i) p = polyMul(p, [-xj / (xs[i] - xj), 1 / (xs[i] - xj)]);
  });
  return p;
}

export type Spline = { xs: number[]; a: number[]; b: number[]; c: number[]; d: number[]; M: number[] };
/** Cubic spline; natural (S'' = 0 at ends) or clamped (given end slopes). Segment i: a + b t + c t^2 + d t^3, t = x - x_i. */
export function cubicSpline(xs: number[], ys: number[], clamped?: [number, number]): Spline {
  const n = xs.length - 1;
  const h = Array.from({ length: n }, (_, i) => xs[i + 1] - xs[i]);
  // Tridiagonal system for second derivatives M_0..M_n.
  const A = Array.from({ length: n + 1 }, () => [0, 0, 0]);
  const r = Array(n + 1).fill(0);
  if (clamped) {
    A[0] = [0, 2 * h[0], h[0]];
    r[0] = 6 * ((ys[1] - ys[0]) / h[0] - clamped[0]);
    A[n] = [h[n - 1], 2 * h[n - 1], 0];
    r[n] = 6 * (clamped[1] - (ys[n] - ys[n - 1]) / h[n - 1]);
  } else {
    A[0] = [0, 1, 0];
    A[n] = [0, 1, 0];
  }
  for (let i = 1; i < n; i++) {
    A[i] = [h[i - 1], 2 * (h[i - 1] + h[i]), h[i]];
    r[i] = 6 * ((ys[i + 1] - ys[i]) / h[i] - (ys[i] - ys[i - 1]) / h[i - 1]);
  }
  // Thomas algorithm.
  const cp = Array(n + 1).fill(0), dp = Array(n + 1).fill(0);
  cp[0] = A[0][2] / A[0][1];
  dp[0] = r[0] / A[0][1];
  for (let i = 1; i <= n; i++) {
    const m = A[i][1] - A[i][0] * cp[i - 1];
    cp[i] = A[i][2] / m;
    dp[i] = (r[i] - A[i][0] * dp[i - 1]) / m;
  }
  const M = Array(n + 1).fill(0);
  M[n] = dp[n];
  for (let i = n - 1; i >= 0; i--) M[i] = dp[i] - cp[i] * M[i + 1];
  const a: number[] = [], b: number[] = [], c: number[] = [], d: number[] = [];
  for (let i = 0; i < n; i++) {
    a.push(ys[i]);
    b.push((ys[i + 1] - ys[i]) / h[i] - (h[i] * (2 * M[i] + M[i + 1])) / 6);
    c.push(M[i] / 2);
    d.push((M[i + 1] - M[i]) / (6 * h[i]));
  }
  return { xs, a, b, c, d, M };
}
export function splineEval(s: Spline, x: number): number {
  const n = s.a.length;
  let i = 0;
  while (i < n - 1 && x > s.xs[i + 1]) i++;
  const t = x - s.xs[i];
  return s.a[i] + t * (s.b[i] + t * (s.c[i] + t * s.d[i]));
}

// ---------------- least squares ----------------
/** Solve the least squares problem min |X b - y| with Householder QR. */
export function lstsq(X: number[][], y: number[]): number[] | null {
  const m = X.length, n = X[0].length;
  const A = X.map((r) => r.slice());
  const b = y.slice();
  for (let k = 0; k < n; k++) {
    let norm = 0;
    for (let i = k; i < m; i++) norm += A[i][k] * A[i][k];
    norm = Math.sqrt(norm);
    if (norm === 0) return null;
    const alpha = A[k][k] > 0 ? -norm : norm;
    const v = Array(m).fill(0);
    v[k] = A[k][k] - alpha;
    for (let i = k + 1; i < m; i++) v[i] = A[i][k];
    const vv = v.reduce((s, x) => s + x * x, 0);
    if (vv === 0) continue;
    for (let j = k; j < n; j++) {
      let s = 0;
      for (let i = k; i < m; i++) s += v[i] * A[i][j];
      s = (2 * s) / vv;
      for (let i = k; i < m; i++) A[i][j] -= s * v[i];
    }
    let s = 0;
    for (let i = k; i < m; i++) s += v[i] * b[i];
    s = (2 * s) / vv;
    for (let i = k; i < m; i++) b[i] -= s * v[i];
  }
  const out = Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let s = b[i];
    for (let j = i + 1; j < n; j++) s -= A[i][j] * out[j];
    if (Math.abs(A[i][i]) < 1e-14 * Math.max(1, Math.abs(A[0][0]))) return null;
    out[i] = s / A[i][i];
  }
  return out;
}
