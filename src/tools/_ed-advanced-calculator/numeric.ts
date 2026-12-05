// Numeric helpers with no dependencies: root finding, integration, limits, polynomial roots,
// row reduction, least-squares fits and descriptive statistics.

export type F1 = (x: number) => number;

/** Bisection/secant hybrid (Illinois) on a bracket where f changes sign. */
export function bracketRoot(f: F1, a: number, b: number, fa = f(a), fb = f(b)): number | null {
  if (!isFinite(fa) || !isFinite(fb)) return null;
  if (fa === 0) return a;
  if (fb === 0) return b;
  if (fa * fb > 0) return null;
  let side = 0;
  let c = a;
  for (let i = 0; i < 100; i++) {
    c = (fa * b - fb * a) / (fa - fb);
    if (!isFinite(c) || c <= Math.min(a, b) || c >= Math.max(a, b)) c = (a + b) / 2;
    const fc = f(c);
    if (!isFinite(fc)) return null;
    if (Math.abs(fc) < 1e-14 || Math.abs(b - a) < 1e-13 * Math.max(1, Math.abs(c))) return c;
    if (fc * fb > 0) {
      b = c;
      fb = fc;
      if (side === -1) fa /= 2;
      side = -1;
    } else {
      a = c;
      fa = fc;
      if (side === 1) fb /= 2;
      side = 1;
    }
  }
  return c;
}

/** All roots of f on [lo, hi] found by scanning n steps for sign changes (and touching zeros). */
export function findRoots(f: F1, lo: number, hi: number, n = 2000): number[] {
  const out: number[] = [];
  const h = (hi - lo) / n;
  let x0 = lo;
  let y0 = f(x0);
  for (let i = 1; i <= n; i++) {
    const x1 = lo + i * h;
    const y1 = f(x1);
    if (isFinite(y0) && isFinite(y1)) {
      if (y0 === 0) out.push(x0);
      else if (y0 * y1 < 0) {
        const r = bracketRoot(f, x0, x1, y0, y1);
        // Reject sign changes at poles: |f| should be small at a real root.
        if (r !== null && Math.abs(f(r)) < 1e-6 * Math.max(1, Math.abs(y0), Math.abs(y1))) out.push(r);
      }
    }
    x0 = x1;
    y0 = y1;
  }
  if (y0 === 0) out.push(x0);
  return dedupe(out, Math.abs(h) / 2);
}

function dedupe(xs: number[], tol: number) {
  xs.sort((a, b) => a - b);
  const out: number[] = [];
  for (const x of xs) if (!out.length || Math.abs(x - out[out.length - 1]) > tol) out.push(x);
  return out;
}

/** Newton's method from a guess (numeric derivative). */
export function newton(f: F1, x0: number): number | null {
  let x = x0;
  for (let i = 0; i < 100; i++) {
    const y = f(x);
    if (!isFinite(y)) return null;
    if (Math.abs(y) < 1e-14) return x;
    const h = 1e-6 * Math.max(1, Math.abs(x));
    const d = (f(x + h) - f(x - h)) / (2 * h);
    if (!isFinite(d) || d === 0) return null;
    const nx = x - y / d;
    if (Math.abs(nx - x) < 1e-14 * Math.max(1, Math.abs(x))) return nx;
    x = nx;
  }
  return Math.abs(f(x)) < 1e-8 ? x : null;
}

/** Local extrema of f on [lo, hi]: where the slope changes sign. */
export function findExtrema(f: F1, lo: number, hi: number, n = 800): { x: number; y: number; max: boolean }[] {
  const h = (hi - lo) / n;
  const out: { x: number; y: number; max: boolean }[] = [];
  let ym = f(lo);
  let y = f(lo + h);
  for (let i = 2; i <= n; i++) {
    const yp = f(lo + i * h);
    if ([ym, y, yp].every(isFinite)) {
      const isMax = y > ym && y >= yp;
      const isMin = y < ym && y <= yp;
      if (isMax || isMin) {
        // Golden-section refinement on [x-h, x+h].
        let a = lo + (i - 2) * h;
        let b = lo + i * h;
        const g = (Math.sqrt(5) - 1) / 2;
        const sgn = isMax ? -1 : 1;
        for (let k = 0; k < 60; k++) {
          const c = b - g * (b - a);
          const d = a + g * (b - a);
          if (sgn * f(c) < sgn * f(d)) b = d;
          else a = c;
        }
        const x = (a + b) / 2;
        const fx = f(x);
        if (isFinite(fx) && Math.abs(yp - ym) < 1e6 * Math.max(1, Math.abs(y))) out.push({ x, y: fx, max: isMax });
      }
    }
    ym = y;
    y = yp;
  }
  return out;
}

/** Adaptive Simpson integration. Infinite bounds are mapped with x = t/(1-t^2). */
export function integrate(f: F1, a: number, b: number, tol = 1e-10): number {
  if (a === b) return 0;
  if (a > b) return -integrate(f, b, a, tol);
  if (!isFinite(a) || !isFinite(b)) {
    const g: F1 = (t) => {
      const d = 1 - t * t;
      return (f(t / d) * (1 + t * t)) / (d * d);
    };
    const ta = isFinite(a) ? solveMap(a) : -1 + 1e-9;
    const tb = isFinite(b) ? solveMap(b) : 1 - 1e-9;
    return integrate(g, ta, tb, tol);
  }
  const simpson = (fa: number, fm: number, fb: number, w: number) => (w / 6) * (fa + 4 * fm + fb);
  let evals = 0;
  const rec = (a: number, b: number, fa: number, fm: number, fb: number, whole: number, tol: number, depth: number): number => {
    const m = (a + b) / 2;
    const lm = (a + m) / 2;
    const rm = (m + b) / 2;
    const flm = f(lm);
    const frm = f(rm);
    evals += 2;
    const left = simpson(fa, flm, fm, m - a);
    const right = simpson(fm, frm, fb, b - m);
    const delta = left + right - whole;
    if (depth <= 0 || evals > 2e6 || Math.abs(delta) <= 15 * tol) return left + right + delta / 15;
    return rec(a, m, fa, flm, fm, left, tol / 2, depth - 1) + rec(m, b, fm, frm, fb, right, tol / 2, depth - 1);
  };
  // Nudge endpoints off singularities like 1/sqrt(x) at 0.
  const safe = (x: number, toward: number) => {
    const y = f(x);
    return isFinite(y) ? y : f(x + (toward - x) * 1e-12);
  };
  const fa = safe(a, b);
  const fb = safe(b, a);
  const m = (a + b) / 2;
  const fm = f(m);
  return rec(a, b, fa, fm, fb, simpson(fa, fm, fb, b - a), tol, 50);
}
function solveMap(x: number) {
  // inverse of x = t/(1-t^2) on (-1,1)
  if (x === 0) return 0;
  return (-1 + Math.sqrt(1 + 4 * x * x)) / (2 * x);
}

/** Numeric limit from both sides. Returns { left, right } (Richardson-extrapolated). */
export function numericLimit(f: F1, x0: number): { left: number; right: number } {
  const side = (dir: number) => {
    if (!isFinite(x0)) {
      // Assume an error that shrinks like 1/x and extrapolate from x and 2x.
      const s = Math.sign(x0);
      const a = f(s * 1e6);
      const b = f(s * 2e6);
      if (isFinite(a) && isFinite(b)) {
        if (Math.abs(b) > 1e10 && Math.abs(b) > Math.abs(a)) return Math.sign(b) * Infinity;
        return 2 * b - a;
      }
      return f(s * 1e8);
    }
    const hs = [1e-3, 1e-4, 1e-5, 1e-6, 1e-7];
    const ys = hs.map((h) => f(x0 + dir * h * Math.max(1, Math.abs(x0))));
    const good = ys.filter(isFinite);
    if (!good.length) return NaN;
    const last = ys[ys.length - 1];
    const prev = ys[ys.length - 2];
    if (Math.abs(last) > 1e10 && Math.abs(last) > Math.abs(prev)) return Math.sign(last) * Infinity;
    // Richardson on the last two points (linear convergence in h).
    const r = last + (last - prev) / 9;
    return Math.abs(r - last) < 1e-6 * Math.max(1, Math.abs(last)) ? last : r;
  };
  return { left: side(-1), right: side(1) };
}

export type C = { re: number; im: number };
/** Durand-Kerner: all complex roots of a polynomial, coefficients from constant term up. */
export function polyRoots(coef: number[]): C[] {
  const c = coef.slice();
  while (c.length > 1 && c[c.length - 1] === 0) c.pop();
  const n = c.length - 1;
  if (n < 1) return [];
  const lead = c[n];
  const a = c.map((x) => x / lead);
  const ev = (z: C): C => {
    let re = 1,
      im = 0;
    for (let k = n - 1; k >= 0; k--) {
      const nr = re * z.re - im * z.im + a[k];
      const ni = re * z.im + im * z.re;
      re = nr;
      im = ni;
    }
    return { re, im };
  };
  const R = 1 + Math.max(...a.slice(0, n).map(Math.abs));
  let z: C[] = Array.from({ length: n }, (_, k) => ({ re: R * Math.cos((2 * Math.PI * k) / n + 0.4), im: R * Math.sin((2 * Math.PI * k) / n + 0.4) }));
  for (let it = 0; it < 2000; it++) {
    let moved = 0;
    const nz = z.map((zi, i) => {
      let dr = 1,
        di = 0;
      for (let j = 0; j < n; j++) {
        if (j === i) continue;
        const xr = zi.re - z[j].re;
        const xi = zi.im - z[j].im;
        const r = dr * xr - di * xi;
        di = dr * xi + di * xr;
        dr = r;
      }
      const p = ev(zi);
      const den = dr * dr + di * di || 1e-300;
      const qr = (p.re * dr + p.im * di) / den;
      const qi = (p.im * dr - p.re * di) / den;
      moved = Math.max(moved, Math.hypot(qr, qi));
      return { re: zi.re - qr, im: zi.im - qi };
    });
    z = nz;
    if (moved < 1e-15 * R) break;
  }
  // Polish with Newton on the original polynomial and clean tiny parts.
  return z
    .map((r) => ({ re: clean(r.re), im: clean(r.im) }))
    .sort((p, q) => p.re - q.re || p.im - q.im);
}
const clean = (x: number) => (Math.abs(x) < 1e-10 ? 0 : Math.abs(x - Math.round(x)) < 1e-10 ? Math.round(x) : x);

/** Reduced row echelon form (partial pivoting). Returns the matrix and its rank. */
export function rref(A: number[][]): { R: number[][]; rank: number; pivots: number[] } {
  const R = A.map((r) => r.slice());
  const rows = R.length;
  const cols = rows ? R[0].length : 0;
  const scale = Math.max(1, ...R.flat().map(Math.abs));
  const eps = 1e-12 * scale;
  let lead = 0;
  const pivots: number[] = [];
  for (let r = 0; r < rows && lead < cols; r++) {
    let i = r;
    let best = r;
    for (; i < rows; i++) if (Math.abs(R[i][lead]) > Math.abs(R[best][lead])) best = i;
    if (Math.abs(R[best][lead]) <= eps) {
      lead++;
      r--;
      continue;
    }
    [R[r], R[best]] = [R[best], R[r]];
    const lv = R[r][lead];
    R[r] = R[r].map((x) => x / lv);
    for (let k = 0; k < rows; k++) {
      if (k === r) continue;
      const f = R[k][lead];
      if (f) R[k] = R[k].map((x, j) => x - f * R[r][j]);
    }
    pivots.push(lead);
    lead++;
  }
  for (const row of R) for (let j = 0; j < row.length; j++) if (Math.abs(row[j]) < eps) row[j] = 0;
  return { R, rank: pivots.length, pivots };
}

/** Solve a small linear system by Gaussian elimination (throws when singular). */
export function solveLinear(A: number[][], b: number[]): number[] {
  const n = A.length;
  const M = A.map((r, i) => [...r, b[i]]);
  const { R, rank, pivots } = rref(M);
  if (rank < n || pivots.includes(n)) throw new Error("singular");
  return R.slice(0, n).map((r) => r[n]);
}

/** Least-squares polynomial fit; coefficients from constant term up. */
export function polyFit(xs: number[], ys: number[], deg: number): number[] {
  const n = deg + 1;
  // Center and scale x for conditioning.
  const mx = xs.reduce((s, x) => s + x, 0) / xs.length;
  const sx = Math.max(1e-12, Math.max(...xs.map((x) => Math.abs(x - mx))));
  const u = xs.map((x) => (x - mx) / sx);
  const A = Array.from({ length: n }, () => new Array(n).fill(0));
  const b = new Array(n).fill(0);
  for (let i = 0; i < u.length; i++) {
    const p = [1];
    for (let k = 1; k < 2 * n; k++) p[k] = p[k - 1] * u[i];
    for (let r = 0; r < n; r++) {
      b[r] += p[r] * ys[i];
      for (let c = 0; c < n; c++) A[r][c] += p[r + c];
    }
  }
  const cu = solveLinear(A, b);
  // Expand sum cu_k ((x-mx)/sx)^k back into powers of x.
  const out = new Array(n).fill(0);
  for (let k = 0; k < n; k++) {
    // (x - mx)^k / sx^k = sum_j C(k,j) x^j (-mx)^(k-j) / sx^k
    let binom = 1;
    for (let j = 0; j <= k; j++) {
      out[j] += (cu[k] * binom * Math.pow(-mx, k - j)) / Math.pow(sx, k);
      binom = (binom * (k - j)) / (j + 1);
    }
  }
  return out;
}
export const polyEval = (c: number[], x: number) => c.reduceRight((s, a) => s * x + a, 0);

export function rSquared(ys: number[], pred: number[]) {
  const mean = ys.reduce((s, y) => s + y, 0) / ys.length;
  let ssr = 0,
    sst = 0;
  ys.forEach((y, i) => {
    ssr += (y - pred[i]) ** 2;
    sst += (y - mean) ** 2;
  });
  return sst === 0 ? 1 : 1 - ssr / sst;
}

/** Quantile with linear interpolation (type 7, as in spreadsheets). */
export function quantile(sorted: number[], p: number) {
  if (!sorted.length) return NaN;
  const h = (sorted.length - 1) * p;
  const lo = Math.floor(h);
  return sorted[lo] + (h - lo) * ((sorted[Math.min(lo + 1, sorted.length - 1)] ?? sorted[lo]) - sorted[lo]);
}

export type Summary = {
  n: number;
  sum: number;
  mean: number;
  median: number;
  modes: number[];
  min: number;
  max: number;
  range: number;
  q1: number;
  q3: number;
  iqr: number;
  varS: number;
  varP: number;
  sdS: number;
  sdP: number;
  sem: number;
  geo: number;
  harm: number;
  skew: number;
  lowFence: number;
  highFence: number;
  outliers: number[];
};

export function summarize(data: number[]): Summary | null {
  const n = data.length;
  if (!n) return null;
  const s = data.slice().sort((a, b) => a - b);
  // Kahan sum for accuracy.
  let sum = 0,
    comp = 0;
  for (const x of s) {
    const y = x - comp;
    const t = sum + y;
    comp = t - sum - y;
    sum = t;
  }
  const mean = sum / n;
  let m2 = 0,
    m3 = 0;
  for (const x of s) {
    m2 += (x - mean) ** 2;
    m3 += (x - mean) ** 3;
  }
  const varP = m2 / n;
  const varS = n > 1 ? m2 / (n - 1) : NaN;
  const counts = new Map<number, number>();
  for (const x of s) counts.set(x, (counts.get(x) ?? 0) + 1);
  const top = Math.max(...counts.values());
  const modes = top > 1 ? [...counts].filter(([, c]) => c === top).map(([x]) => x) : [];
  const q1 = quantile(s, 0.25);
  const q3 = quantile(s, 0.75);
  const iqr = q3 - q1;
  const lowFence = q1 - 1.5 * iqr;
  const highFence = q3 + 1.5 * iqr;
  const pos = s.every((x) => x > 0);
  return {
    n,
    sum,
    mean,
    median: quantile(s, 0.5),
    modes,
    min: s[0],
    max: s[n - 1],
    range: s[n - 1] - s[0],
    q1,
    q3,
    iqr,
    varS,
    varP,
    sdS: Math.sqrt(varS),
    sdP: Math.sqrt(varP),
    sem: Math.sqrt(varS) / Math.sqrt(n),
    geo: pos ? Math.exp(s.reduce((a, x) => a + Math.log(x), 0) / n) : NaN,
    harm: pos ? n / s.reduce((a, x) => a + 1 / x, 0) : NaN,
    skew: varP > 0 ? m3 / n / Math.pow(varP, 1.5) : NaN,
    lowFence,
    highFence,
    outliers: s.filter((x) => x < lowFence || x > highFence),
  };
}

/** Parse a pasted list: numbers separated by commas, spaces, semicolons, tabs or new lines. */
export function parseNumbers(text: string): { values: number[]; bad: string[] } {
  const values: number[] = [];
  const bad: string[] = [];
  for (const tok of text.split(/[\s,;|]+/)) {
    if (!tok) continue;
    const v = Number(tok);
    if (tok.trim() !== "" && isFinite(v)) values.push(v);
    else bad.push(tok);
  }
  return { values, bad };
}

/** Parse x,y pairs: one pair per line ("1, 2" or "1 2" or "1;2"), or two numbers per row of a table. */
export function parsePairs(text: string): { xs: number[]; ys: number[]; bad: number } {
  const xs: number[] = [];
  const ys: number[] = [];
  let bad = 0;
  for (const line of text.split(/\r?\n/)) {
    const parts = line.trim().split(/[\s,;|\t]+/).filter(Boolean);
    if (!parts.length) continue;
    const a = Number(parts[0]);
    const b = Number(parts[1]);
    if (parts.length >= 2 && isFinite(a) && isFinite(b)) {
      xs.push(a);
      ys.push(b);
    } else bad++;
  }
  return { xs, ys, bad };
}
