// Numeric eigenvalues and eigenvectors. Symmetric: cyclic Jacobi. General: Hessenberg reduction + shifted QR (hqr),
// eigenvectors from the null space of (A - λI) for real λ and complex inverse iteration otherwise.
import { makeR } from "./field";
import { nullSpace } from "./linalg";

export type C = { re: number; im: number };
export type Eig = { value: C; vectors: C[][] };

const cadd = (a: C, b: C): C => ({ re: a.re + b.re, im: a.im + b.im });
const csub = (a: C, b: C): C => ({ re: a.re - b.re, im: a.im - b.im });
const cmul = (a: C, b: C): C => ({ re: a.re * b.re - a.im * b.im, im: a.re * b.im + a.im * b.re });
const cdiv = (a: C, b: C): C => {
  const d = b.re * b.re + b.im * b.im;
  return { re: (a.re * b.re + a.im * b.im) / d, im: (a.im * b.re - a.re * b.im) / d };
};
const cabs = (a: C) => Math.hypot(a.re, a.im);

function isSymmetric(A: number[][]) {
  const n = A.length;
  const s = Math.max(1e-300, ...A.flat().map(Math.abs));
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (Math.abs(A[i][j] - A[j][i]) > 1e-12 * s) return false;
  return true;
}

function jacobi(A0: number[][]): Eig[] {
  const n = A0.length;
  const A = A0.map((r) => r.slice());
  const V: number[][] = A.map((_, i) => A.map((__, j) => (i === j ? 1 : 0)));
  for (let sweep = 0; sweep < 100; sweep++) {
    let off = 0;
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) off += A[i][j] * A[i][j];
    if (off < 1e-30) break;
    for (let p = 0; p < n; p++)
      for (let q = p + 1; q < n; q++) {
        if (Math.abs(A[p][q]) < 1e-300) continue;
        const theta = (A[q][q] - A[p][p]) / (2 * A[p][q]);
        const t = Math.sign(theta || 1) / (Math.abs(theta) + Math.sqrt(theta * theta + 1));
        const c = 1 / Math.sqrt(t * t + 1), s = t * c;
        for (let k = 0; k < n; k++) {
          const akp = A[k][p], akq = A[k][q];
          A[k][p] = c * akp - s * akq;
          A[k][q] = s * akp + c * akq;
        }
        for (let k = 0; k < n; k++) {
          const apk = A[p][k], aqk = A[q][k];
          A[p][k] = c * apk - s * aqk;
          A[q][k] = s * apk + c * aqk;
        }
        for (let k = 0; k < n; k++) {
          const vkp = V[k][p], vkq = V[k][q];
          V[k][p] = c * vkp - s * vkq;
          V[k][q] = s * vkp + c * vkq;
        }
      }
  }
  const out = A.map((_, i) => ({ value: { re: A[i][i], im: 0 }, vectors: [V.map((r) => ({ re: r[i], im: 0 }))] }));
  return groupRepeated(out);
}

function groupRepeated(list: Eig[]): Eig[] {
  const scale = Math.max(1, ...list.map((e) => cabs(e.value)));
  const res: Eig[] = [];
  for (const e of list) {
    const g = res.find((r) => cabs(csub(r.value, e.value)) < 1e-8 * scale);
    if (g) g.vectors.push(...e.vectors);
    else res.push({ value: e.value, vectors: [...e.vectors] });
  }
  return res;
}

/** Eigenvalues of a general real matrix (Numerical Recipes elmhes + hqr, 1-indexed internally). */
export function eigenvalues(A0: number[][]): C[] {
  const n = A0.length;
  const a: number[][] = [[]];
  for (let i = 0; i < n; i++) a.push([0, ...A0[i]]);
  // elmhes
  for (let m = 2; m < n; m++) {
    let x = 0, i = m;
    for (let j = m; j <= n; j++)
      if (Math.abs(a[j][m - 1]) > Math.abs(x)) {
        x = a[j][m - 1];
        i = j;
      }
    if (i !== m) {
      for (let j = m - 1; j <= n; j++) [a[i][j], a[m][j]] = [a[m][j], a[i][j]];
      for (let j = 1; j <= n; j++) [a[j][i], a[j][m]] = [a[j][m], a[j][i]];
    }
    if (x)
      for (i = m + 1; i <= n; i++) {
        let y = a[i][m - 1];
        if (y !== 0) {
          y /= x;
          a[i][m - 1] = y;
          for (let j = m; j <= n; j++) a[i][j] -= y * a[m][j];
          for (let j = 1; j <= n; j++) a[j][m] += y * a[j][i];
        }
      }
  }
  for (let i = 1; i <= n; i++) for (let j = 1; j < i - 1; j++) a[i][j] = 0;
  // hqr
  const wr = Array(n + 1).fill(0), wi = Array(n + 1).fill(0);
  let anorm = 0;
  for (let i = 1; i <= n; i++) for (let j = Math.max(i - 1, 1); j <= n; j++) anorm += Math.abs(a[i][j]);
  let nn = n, t = 0;
  let p = 0, q = 0, r = 0, s = 0, w = 0, x = 0, y = 0, z = 0;
  while (nn >= 1) {
    let its = 0, l: number;
    do {
      for (l = nn; l >= 2; l--) {
        s = Math.abs(a[l - 1][l - 1]) + Math.abs(a[l][l]);
        if (s === 0) s = anorm;
        if (Math.abs(a[l][l - 1]) + s === s) {
          a[l][l - 1] = 0;
          break;
        }
      }
      x = a[nn][nn];
      if (l === nn) {
        wr[nn] = x + t;
        wi[nn--] = 0;
      } else {
        y = a[nn - 1][nn - 1];
        w = a[nn][nn - 1] * a[nn - 1][nn];
        if (l === nn - 1) {
          p = 0.5 * (y - x);
          q = p * p + w;
          z = Math.sqrt(Math.abs(q));
          x += t;
          if (q >= 0) {
            z = p + (p >= 0 ? Math.abs(z) : -Math.abs(z));
            wr[nn - 1] = wr[nn] = x + z;
            if (z) wr[nn] = x - w / z;
            wi[nn - 1] = wi[nn] = 0;
          } else {
            wr[nn - 1] = wr[nn] = x + p;
            wi[nn - 1] = -(wi[nn] = z);
          }
          nn -= 2;
        } else {
          if (its === 60) throw new Error("no convergence");
          if (its === 10 || its === 20 || its === 40) {
            t += x;
            for (let i = 1; i <= nn; i++) a[i][i] -= x;
            s = Math.abs(a[nn][nn - 1]) + Math.abs(a[nn - 1][nn - 2]);
            y = x = 0.75 * s;
            w = -0.4375 * s * s;
          }
          ++its;
          let m: number;
          for (m = nn - 2; m >= l; m--) {
            z = a[m][m];
            r = x - z;
            s = y - z;
            p = (r * s - w) / a[m + 1][m] + a[m][m + 1];
            q = a[m + 1][m + 1] - z - r - s;
            r = a[m + 2][m + 1];
            s = Math.abs(p) + Math.abs(q) + Math.abs(r);
            p /= s;
            q /= s;
            r /= s;
            if (m === l) break;
            const u = Math.abs(a[m][m - 1]) * (Math.abs(q) + Math.abs(r));
            const v = Math.abs(p) * (Math.abs(a[m - 1][m - 1]) + Math.abs(z) + Math.abs(a[m + 1][m + 1]));
            if (u + v === v) break;
          }
          for (let i = m + 2; i <= nn; i++) {
            a[i][i - 2] = 0;
            if (i !== m + 2) a[i][i - 3] = 0;
          }
          for (let k = m; k <= nn - 1; k++) {
            if (k !== m) {
              p = a[k][k - 1];
              q = a[k + 1][k - 1];
              r = 0;
              if (k !== nn - 1) r = a[k + 2][k - 1];
              if ((x = Math.abs(p) + Math.abs(q) + Math.abs(r)) !== 0) {
                p /= x;
                q /= x;
                r /= x;
              }
            }
            const sq = Math.sqrt(p * p + q * q + r * r);
            s = p >= 0 ? sq : -sq;
            if (s !== 0) {
              if (k === m) {
                if (l !== m) a[k][k - 1] = -a[k][k - 1];
              } else a[k][k - 1] = -s * x;
              p += s;
              x = p / s;
              y = q / s;
              z = r / s;
              q /= p;
              r /= p;
              for (let j = k; j <= nn; j++) {
                p = a[k][j] + q * a[k + 1][j];
                if (k !== nn - 1) {
                  p += r * a[k + 2][j];
                  a[k + 2][j] -= p * z;
                }
                a[k + 1][j] -= p * y;
                a[k][j] -= p * x;
              }
              const mmin = nn < k + 3 ? nn : k + 3;
              for (let i = l; i <= mmin; i++) {
                p = x * a[i][k] + y * a[i][k + 1];
                if (k !== nn - 1) {
                  p += z * a[i][k + 2];
                  a[i][k + 2] -= p * r;
                }
                a[i][k + 1] -= p * q;
                a[i][k] -= p;
              }
            }
          }
        }
      }
    } while (l < nn - 1);
  }
  const out: C[] = [];
  for (let i = 1; i <= n; i++) out.push({ re: wr[i], im: wi[i] });
  return out;
}

/** Solve (M) x = b for complex M with partial pivoting. */
function csolve(M: C[][], b: C[]): C[] | null {
  const n = M.length;
  const A = M.map((r, i) => [...r.map((v) => ({ ...v })), { ...b[i] }]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) if (cabs(A[r][c]) > cabs(A[p][c])) p = r;
    if (cabs(A[p][c]) === 0) return null;
    [A[c], A[p]] = [A[p], A[c]];
    for (let r = c + 1; r < n; r++) {
      const f = cdiv(A[r][c], A[c][c]);
      for (let k = c; k <= n; k++) A[r][k] = csub(A[r][k], cmul(f, A[c][k]));
    }
  }
  const x: C[] = Array(n);
  for (let r = n - 1; r >= 0; r--) {
    let s = A[r][n];
    for (let k = r + 1; k < n; k++) s = csub(s, cmul(A[r][k], x[k]));
    x[r] = cdiv(s, A[r][r]);
  }
  return x;
}

/** Scale a vector so its largest-magnitude component is 1 (real part positive). */
export function normalizeVec(v: C[]): C[] {
  let big = v[0];
  for (const c of v) if (cabs(c) > cabs(big) + 1e-12) big = c;
  if (cabs(big) === 0) return v;
  return v.map((c) => {
    const r = cdiv(c, big);
    return { re: Math.abs(r.re) < 1e-12 ? 0 : r.re, im: Math.abs(r.im) < 1e-12 ? 0 : r.im };
  });
}

function inverseIteration(A: number[][], lam: C): C[] {
  const n = A.length;
  const norm = Math.max(1, ...A.flat().map(Math.abs));
  const shift = cadd(lam, { re: 1e-10 * norm, im: 1e-10 * norm });
  const M = A.map((r, i) => r.map((v, j) => (i === j ? csub({ re: v, im: 0 }, shift) : { re: v, im: 0 })));
  let x: C[] = Array.from({ length: n }, (_, i) => ({ re: 1 + i * 0.1, im: 0 }));
  for (let it = 0; it < 4; it++) {
    const y = csolve(M, x);
    if (!y) break;
    const m = Math.max(...y.map(cabs));
    x = y.map((c) => ({ re: c.re / m, im: c.im / m }));
  }
  return normalizeVec(x);
}

export function eigen(A: number[][]): Eig[] {
  if (isSymmetric(A)) return jacobi(A).map((e) => ({ value: e.value, vectors: e.vectors.map(normalizeVec) })).sort((a, b) => b.value.re - a.value.re);
  const vals = eigenvalues(A);
  const scale = Math.max(1, ...A.flat().map(Math.abs));
  const list: Eig[] = [];
  for (const v of vals) {
    if (Math.abs(v.im) < 1e-10 * scale) v.im = 0;
    if (list.some((e) => cabs(csub(e.value, v)) < 1e-7 * scale)) continue;
    let vectors: C[][] = [];
    if (v.im === 0) {
      for (const tol of [1e-9, 1e-7, 1e-5]) {
        const F = makeR(tol * scale);
        const ns = nullSpace(F, A.map((r, i) => r.map((x, j) => (i === j ? x - v.re : x))));
        if (ns.length) {
          vectors = ns.map((vec) => normalizeVec(vec.map((x) => ({ re: x, im: 0 }))));
          break;
        }
      }
    }
    if (!vectors.length) vectors = [inverseIteration(A, v)];
    list.push({ value: v, vectors });
  }
  return list.sort((a, b) => b.value.re - a.value.re || b.value.im - a.value.im);
}

/** Multiplicity of each eigenvalue in the raw list. */
export function algebraicMultiplicity(vals: C[], v: C, scale: number) {
  return vals.filter((w) => cabs(csub(w, v)) < 1e-6 * scale).length;
}
