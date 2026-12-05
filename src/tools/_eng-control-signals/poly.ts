// Real polynomials as coefficient arrays, highest power first ([1, 3, 2] = s^2 + 3s + 2), and a root finder
// (Aberth-Ehrlich simultaneous iteration with cluster averaging for repeated roots).
import { type C, cabs, cadd, cdiv, cmul, csub, cx, num } from "./complex";

export type Poly = number[];

export function ptrim(p: Poly): Poly {
  if (!p.length) return [0];
  const mx = Math.max(...p.map(Math.abs));
  if (mx === 0) return [0];
  let i = 0;
  while (i < p.length - 1 && Math.abs(p[i]) <= mx * 1e-14) i++;
  return p.slice(i);
}
export const pdeg = (p: Poly) => ptrim(p).length - 1;
export const isZero = (p: Poly) => p.every((c) => c === 0);

export function padd(a: Poly, b: Poly): Poly {
  const n = Math.max(a.length, b.length);
  const out = new Array(n).fill(0);
  for (let i = 0; i < a.length; i++) out[n - a.length + i] += a[i];
  for (let i = 0; i < b.length; i++) out[n - b.length + i] += b[i];
  return ptrim(out);
}
export const pscale = (p: Poly, k: number): Poly => p.map((c) => c * k);
export const psub = (a: Poly, b: Poly): Poly => padd(a, pscale(b, -1));
export function pmul(a: Poly, b: Poly): Poly {
  const out = new Array(a.length + b.length - 1).fill(0);
  for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) out[i + j] += a[i] * b[j];
  return ptrim(out);
}
export function ppow(p: Poly, n: number): Poly {
  let r: Poly = [1];
  for (let i = 0; i < n; i++) r = pmul(r, p);
  return r;
}
export function pderiv(p: Poly): Poly {
  const n = p.length - 1;
  if (n < 1) return [0];
  return p.slice(0, -1).map((c, i) => c * (n - i));
}
export function pval(p: Poly, x: number): number {
  let r = 0;
  for (const c of p) r = r * x + c;
  return r;
}
export function pvalC(p: readonly number[] | readonly C[], z: C): C {
  let r = cx(0);
  for (const c of p) r = cadd(cmul(r, z), typeof c === "number" ? cx(c) : c);
  return r;
}
/** Long division a / b = q remainder r. */
export function pdiv(a: Poly, b: Poly): { q: Poly; r: Poly } {
  a = ptrim(a);
  b = ptrim(b);
  if (isZero(b)) throw new Error("division by zero polynomial");
  if (a.length < b.length) return { q: [0], r: a };
  const r = a.slice();
  const q = new Array(a.length - b.length + 1).fill(0);
  for (let i = 0; i < q.length; i++) {
    const f = r[i] / b[0];
    q[i] = f;
    for (let j = 0; j < b.length; j++) r[i + j] -= f * b[j];
  }
  return { q, r: ptrim(r.slice(q.length)) };
}
export function peq(a: Poly, b: Poly): boolean {
  a = ptrim(a);
  b = ptrim(b);
  return a.length === b.length && a.every((c, i) => c === b[i]);
}

/** Real polynomial with the given roots (complex roots should come in conjugate pairs). */
export function pfromRoots(rs: C[], k = 1): Poly {
  let p: C[] = [cx(1)];
  for (const r of rs) {
    const out: C[] = new Array(p.length + 1).fill(0).map(() => cx(0));
    for (let i = 0; i < p.length; i++) {
      out[i] = cadd(out[i], p[i]);
      out[i + 1] = csub(out[i + 1], cmul(p[i], r));
    }
    p = out;
  }
  return p.map((c) => c.re * k);
}

const sortRoots = (rs: C[]) => rs.sort((a, b) => a.re - b.re || a.im - b.im);

/**
 * All complex roots of a real polynomial. `init` (same count) warm-starts the iteration (root locus tracking).
 * Repeated roots (scattered by rounding) are replaced by their mean, which is far more accurate.
 */
export function proots(p0: Poly, init?: C[], cluster = 10): C[] {
  let p = ptrim(p0);
  const out: C[] = [];
  while (p.length > 1 && p[p.length - 1] === 0) {
    out.push(cx(0));
    p = p.slice(0, -1);
  }
  const n = p.length - 1;
  if (n < 1) return out;
  const a = p.map((c) => c / p[0]);
  if (n === 1) return sortRoots([...out, cx(-a[1])]);
  if (n === 2) {
    const b = a[1], c = a[2], disc = b * b - 4 * c;
    if (disc >= 0) {
      const q = -(b + (b >= 0 ? 1 : -1) * Math.sqrt(disc)) / 2;
      const r1 = q, r2 = q !== 0 ? c / q : -b - q;
      return sortRoots([...out, cx(r1), cx(r2)]);
    }
    const s = Math.sqrt(-disc) / 2;
    return sortRoots([...out, cx(-b / 2, -s), cx(-b / 2, s)]);
  }
  const da = pderiv(a);
  let z: C[];
  if (init && init.length === n && init.every((c) => Number.isFinite(c.re) && Number.isFinite(c.im))) {
    z = init.map((c, i) => cx(c.re + 1e-7 * Math.cos(i * 2.1 + 0.3) * Math.max(1, cabs(c)), c.im + 1e-7 * Math.sin(i * 2.1 + 0.3) * Math.max(1, cabs(c))));
  } else {
    let r = 0;
    for (let i = 1; i <= n; i++) r = Math.max(r, Math.abs(a[i]) ** (1 / i));
    r = r || 1;
    z = Array.from({ length: n }, (_, k) => cx(r * Math.cos((2 * Math.PI * k) / n + 0.4), r * Math.sin((2 * Math.PI * k) / n + 0.4)));
  }
  for (let iter = 0; iter < 800; iter++) {
    let maxStep = 0;
    for (let k = 0; k < n; k++) {
      const pv = pvalC(a, z[k]);
      if (pv.re === 0 && pv.im === 0) continue;
      const ratio = cdiv(pvalC(da, z[k]), pv);
      let sum = cx(0);
      for (let j = 0; j < n; j++) {
        if (j === k) continue;
        const d = csub(z[k], z[j]);
        if (d.re === 0 && d.im === 0) continue;
        sum = cadd(sum, cdiv(cx(1), d));
      }
      const den = csub(ratio, sum);
      if (!Number.isFinite(den.re) || (den.re === 0 && den.im === 0)) continue;
      const w = cdiv(cx(1), den);
      if (!Number.isFinite(w.re) || !Number.isFinite(w.im)) continue;
      z[k] = csub(z[k], w);
      maxStep = Math.max(maxStep, cabs(w) / Math.max(1, cabs(z[k])));
    }
    if (maxStep < 1e-15) break;
  }
  return sortRoots([...out, ...tidyRoots(z, cluster, a)]);
}

/**
 * Average clusters, then force conjugate symmetry and snap near-real roots to the real axis. A root of
 * multiplicity k computed in double precision scatters by about eps^(1/k), so a group of k roots is merged
 * when its radius is within `factor` times that spread.
 */
function tidyRoots(z: C[], factor: number, a: Poly): C[] {
  const n = z.length;
  const res = z.slice();
  const done = new Array(n).fill(false);
  // Greedy: for each root, grow the nearest-neighbour group and accept the largest k that fits its spread.
  for (let i = 0; i < n; i++) {
    if (done[i]) continue;
    const order = z.map((w, j) => ({ j, d: cabs(csub(w, z[i])) })).filter((o) => !done[o.j]).sort((a, b) => a.d - b.d);
    let best = 1, bestC = z[i], bestLim = 0;
    for (let k = 2; k <= order.length; k++) {
      let c = cx(0);
      for (let q = 0; q < k; q++) c = cadd(c, z[order[q].j]);
      c = cx(c.re / k, c.im / k);
      let rad = 0;
      for (let q = 0; q < k; q++) rad = Math.max(rad, cabs(csub(z[order[q].j], c)));
      const lim = factor * Math.pow(1e-15, 1 / k) * Math.max(1, cabs(c));
      if (rad <= lim) {
        best = k;
        bestC = c;
        bestLim = lim;
      } else if (rad > 0.05 * Math.max(1, cabs(c))) break;
    }
    if (best > 1) {
      // Polish: a k-fold root is a simple root of the (k-1)th derivative.
      let q = a;
      for (let k = 1; k < best; k++) q = pderiv(q);
      const dq = pderiv(q);
      let c = Math.abs(bestC.im) <= bestLim ? cx(bestC.re) : bestC;
      for (let it = 0; it < 40; it++) {
        const step = cdiv(pvalC(q, c), pvalC(dq, c));
        if (!Number.isFinite(step.re) || !Number.isFinite(step.im)) break;
        const nc = csub(c, step);
        if (cabs(csub(nc, bestC)) > 2 * bestLim + 1e-12 * Math.max(1, cabs(bestC))) break;
        c = nc;
        if (cabs(step) < 1e-16 * Math.max(1, cabs(c))) break;
      }
      bestC = c;
    }
    for (let q = 0; q < best; q++) {
      res[order[q].j] = bestC;
      done[order[q].j] = true;
    }
  }
  const cluster = 1e-7;
  // Conjugate symmetry.
  const used = new Array(n).fill(false);
  for (let i = 0; i < n; i++) {
    const r = res[i];
    if (Math.abs(r.im) <= Math.max(1e-9, cluster) * Math.max(1, cabs(r))) {
      res[i] = cx(r.re);
      used[i] = true;
    }
  }
  for (let i = 0; i < n; i++) {
    if (used[i] || res[i].im <= 0) continue;
    let best = -1, bd = Infinity;
    for (let j = 0; j < n; j++) {
      if (used[j] || j === i || res[j].im >= 0) continue;
      const d = Math.hypot(res[j].re - res[i].re, res[j].im + res[i].im);
      if (d < bd) {
        bd = d;
        best = j;
      }
    }
    if (best >= 0) {
      const re = (res[i].re + res[best].re) / 2, im = (res[i].im - res[best].im) / 2;
      res[i] = cx(re, im);
      res[best] = cx(re, -im);
      used[i] = used[best] = true;
    }
  }
  return res;
}

export type RootM = { r: C; m: number };
/** Distinct roots with multiplicities. */
export function rootsMult(p: Poly): RootM[] {
  const rs = proots(p);
  const out: RootM[] = [];
  for (const r of rs) {
    const hit = out.find((o) => o.r.re === r.re && o.r.im === r.im);
    if (hit) hit.m++;
    else out.push({ r, m: 1 });
  }
  return out;
}

const SUP: Record<string, string> = { "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹", "-": "⁻" };
export const sup = (n: number) => String(n).split("").map((ch) => SUP[ch] ?? ch).join("");

/** "s^2 + 3s + 2" (plain) or "s² + 3s + 2" (pretty). */
export function fmtPoly(p0: Poly, v = "s", pretty = false, d = 4): string {
  const p = ptrim(p0);
  const n = p.length - 1;
  const parts: string[] = [];
  p.forEach((c, i) => {
    const k = n - i;
    if (Math.abs(c) < 1e-12 * Math.max(...p.map(Math.abs))) return;
    const a = Math.abs(c);
    const coef = k > 0 && Math.abs(a - 1) < 1e-12 ? "" : num(a, d);
    const pow = k === 0 ? "" : k === 1 ? v : pretty ? v + sup(k) : `${v}^${k}`;
    const term = coef && pow && !pretty ? `${coef}${pow}` : coef + pow;
    parts.push((c < 0 ? "-" : "+") + term);
  });
  if (!parts.length) return "0";
  return parts
    .map((s, i) => (i === 0 ? (s[0] === "-" ? "-" + s.slice(1) : s.slice(1)) : ` ${s[0]} ${s.slice(1)}`))
    .join("");
}
