// Root locus of 1 + K G(s) = 0 for K >= 0: branches, asymptotes, breakaway points, imaginary-axis crossings,
// departure / arrival angles and the gain for a given damping ratio.
import { type C, cabs, carg, cdiv, cneg, csub, cx } from "./complex";
import { type Poly, padd, pderiv, pdeg, pmul, proots, pscale, psub, ptrim, pval, pvalC } from "./poly";
import { type TF, normTf } from "./tf";

export type LocusPoint = { K: number; roots: C[] };
export type Locus = {
  samples: LocusPoint[];
  branches: [number, number][][];
  poles: C[];
  zeros: C[];
  n: number;
  m: number;
  centroid: number | null;
  angles: number[];
  breakaway: { s: C; K: number }[];
  jw: { w: number; K: number }[];
  departure: { at: C; angle: number }[];
  arrival: { at: C; angle: number }[];
  view: { x: [number, number]; y: [number, number] };
};

const gainAt = (tf: TF, s: C): C => cneg(cdiv(pvalC(tf.den, s), pvalC(tf.num, s)));

function match(prev: C[], next: C[]): C[] {
  const n = prev.length;
  const pairs: [number, number, number][] = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < next.length; j++) pairs.push([cabs(csub(prev[i], next[j])), i, j]);
  pairs.sort((a, b) => a[0] - b[0]);
  const out: C[] = new Array(n);
  const ui = new Array(n).fill(false), uj = new Array(next.length).fill(false);
  for (const [, i, j] of pairs) {
    if (ui[i] || uj[j]) continue;
    out[i] = next[j];
    ui[i] = uj[j] = true;
  }
  return out;
}

/** Split a real polynomial in s evaluated at s = jw into real and imaginary polynomials in w. */
export function jwParts(p: Poly): [Poly, Poly] {
  const n = p.length - 1;
  const re = new Array(n + 1).fill(0), im = new Array(n + 1).fill(0);
  p.forEach((c, i) => {
    const k = n - i;
    if (k % 4 === 0) re[i] += c;
    else if (k % 4 === 1) im[i] += c;
    else if (k % 4 === 2) re[i] -= c;
    else im[i] -= c;
  });
  return [ptrim(re), ptrim(im)];
}

const deg = (r: number) => (r * 180) / Math.PI;
const wrap = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180;

export function computeLocus(tf0: TF): Locus {
  const tf = normTf(tf0);
  const N = tf.num, D = tf.den;
  const n = pdeg(D), m = pdeg(N);
  const poles = n > 0 ? proots(D) : [], zeros = m > 0 ? proots(N) : [];
  const R = Math.max(1, ...poles.map(cabs), ...zeros.map(cabs));
  const Kref = Math.abs(D[0] / N[0]) * R ** Math.max(0, n - m);
  // Special gains.
  const breakaway: { s: C; K: number }[] = [];
  const bp = psub(pmul(pderiv(D), N), pmul(D, pderiv(N)));
  if (pdeg(bp) > 0) for (const s of proots(bp)) {
    if (cabs(pvalC(N, s)) === 0) continue;
    const K = gainAt(tf, s);
    if (K.re > 0 && Math.abs(K.im) <= 1e-6 * Math.max(1, Math.abs(K.re)) && Math.abs(s.im) < 1e-6 * R + 1e-9) breakaway.push({ s: cx(s.re), K: K.re });
    else if (K.re > 0 && Math.abs(K.im) <= 1e-6 * Math.max(1, Math.abs(K.re))) breakaway.push({ s, K: K.re });
  }
  const jw: { w: number; K: number }[] = [];
  const [Dr, Di] = jwParts(D), [Nr, Ni] = jwParts(N);
  const P = psub(pmul(Di, Nr), pmul(Dr, Ni));
  const ws: number[] = [0];
  if (pdeg(P) > 0) for (const r of proots(P)) if (Math.abs(r.im) < 1e-7 * Math.max(1, cabs(r)) && r.re > 1e-12) ws.push(r.re);
  for (const w of ws) {
    const nr = pval(Nr, w), ni = pval(Ni, w), dr = pval(Dr, w), di = pval(Di, w);
    const den = nr * nr + ni * ni;
    if (den === 0) continue;
    const K = -(dr * nr + di * ni) / den;
    if (!(K > 0)) continue;
    const scale = Math.max(cabs(pvalC(D, cx(0, w))), K * cabs(pvalC(N, cx(0, w))), 1e-300);
    if (cabs(pvalC(padd(D, pscale(N, K)), cx(0, w))) <= 1e-6 * scale) jw.push({ w, K });
  }
  // View box from the finite features.
  const fx = [0, ...poles.map((p) => p.re), ...zeros.map((z) => z.re), ...breakaway.map((b) => b.s.re)];
  const fy = [0, ...poles.map((p) => p.im), ...zeros.map((z) => z.im), ...breakaway.map((b) => b.s.im), ...jw.flatMap((j) => [j.w, -j.w])];
  const nm0 = n - m;
  if (nm0 > 0) fx.push((poles.reduce((s, p) => s + p.re, 0) - zeros.reduce((s, z) => s + z.re, 0)) / nm0);
  let x0 = Math.min(...fx), x1 = Math.max(...fx), y0 = Math.min(...fy), y1 = Math.max(...fy);
  const span = Math.max(x1 - x0, y1 - y0, 1e-3 * R, 1e-6);
  const pad = Math.max(0.5 * span, 0.5);
  x0 -= pad;
  x1 += pad;
  y0 = Math.min(y0 - pad, -(y1 + pad));
  y1 = -y0;
  const view = { x: [x0, x1] as [number, number], y: [y0, y1] as [number, number] };
  // Gains to sample.
  const Ks = new Set<number>([0]);
  const steps = 360;
  for (let i = 0; i <= steps; i++) Ks.add(Kref * 10 ** (-5 + (10 * i) / steps));
  for (const b of breakaway) Ks.add(b.K);
  for (const j of jw) Ks.add(j.K);
  const list = [...Ks].filter((k) => Number.isFinite(k) && k >= 0).sort((a, b) => a - b);
  const char = (K: number) => padd(D, pscale(N, K));
  const samples: LocusPoint[] = [];
  const K_done = (r: C[]) => samples.length > 50 && settled(r);
  let prev = proots(D);
  samples.push({ K: 0, roots: prev });
  const tol = 0.015 * span;
  const cxm = (x0 + x1) / 2, w2 = (x1 - x0) / 2, h2 = (y1 - y0) / 2;
  const inView = (z: C, f: number) => Math.abs(z.re - cxm) <= w2 * f && Math.abs(z.im) <= h2 * f;
  const settled = (r: C[]) => r.every((z) => !inView(z, 10) || zeros.some((q) => cabs(csub(q, z)) < 1e-4 * span));
  for (let i = 1; i < list.length; i++) {
    const stack = [list[i]];
    let lastK = samples[samples.length - 1].K;
    let guard = 0;
    while (stack.length && guard++ < 200) {
      const K = stack[stack.length - 1];
      const r = match(prev, proots(char(K), pdeg(char(K)) === prev.length ? prev : undefined));
      const moved = Math.max(0, ...r.map((z, j) => (inView(z, 2) || inView(prev[j], 2) ? cabs(csub(z, prev[j])) : 0)));
      if (moved > tol && K - lastK > 1e-9 * Math.max(1, K) && stack.length < 12) {
        stack.push((K + lastK) / 2);
        continue;
      }
      stack.pop();
      samples.push({ K, roots: r });
      prev = r;
      lastK = K;
    }
    if (K_done(prev)) break;
  }
  const branches: [number, number][][] = Array.from({ length: n }, (_, j) => samples.map((s) => [s.roots[j]?.re ?? NaN, s.roots[j]?.im ?? NaN] as [number, number]));
  const nm = n - m;
  const centroid = nm > 0 ? (poles.reduce((s, p) => s + p.re, 0) - zeros.reduce((s, z) => s + z.re, 0)) / nm : null;
  const angles = nm > 0 ? Array.from({ length: nm }, (_, q) => ((2 * q + 1) * 180) / nm) : [];
  const departure: { at: C; angle: number }[] = [];
  for (const p of poles) {
    if (p.im <= 1e-9) continue;
    if (poles.filter((q) => cabs(csub(q, p)) < 1e-9 * R).length > 1) continue;
    let a = 180;
    for (const z of zeros) a += deg(carg(csub(p, z)));
    for (const q of poles) if (q !== p) a -= deg(carg(csub(p, q)));
    departure.push({ at: p, angle: wrap(a) });
  }
  const arrival: { at: C; angle: number }[] = [];
  for (const z of zeros) {
    if (z.im <= 1e-9) continue;
    if (zeros.filter((q) => cabs(csub(q, z)) < 1e-9 * R).length > 1) continue;
    let a = 180;
    for (const p of poles) a += deg(carg(csub(z, p)));
    for (const q of zeros) if (q !== z) a -= deg(carg(csub(z, q)));
    arrival.push({ at: z, angle: wrap(a) });
  }
  return { samples, branches, poles, zeros, n, m, centroid, angles, breakaway, jw, departure, arrival, view };
}

/** Points on the locus where the damping ratio equals zeta (on the ray s = wn(-zeta + j sqrt(1 - zeta^2))). */
export function gainForZeta(tf0: TF, zeta: number, R: number): { s: C; K: number }[] {
  const tf = normTf(tf0);
  const dir = cx(-zeta, Math.sqrt(Math.max(0, 1 - zeta * zeta)));
  const f = (lw: number) => {
    const w = 10 ** lw;
    return gainAt(tf, cx(dir.re * w, dir.im * w));
  };
  const out: { s: C; K: number }[] = [];
  const a = Math.log10(R) - 4, b = Math.log10(R) + 3, n = 3000;
  let pl = a, pv = f(a);
  for (let i = 1; i <= n; i++) {
    const l = a + ((b - a) * i) / n, v = f(l);
    if (Number.isFinite(v.im) && Number.isFinite(pv.im) && (v.im > 0) !== (pv.im > 0)) {
      let lo = pl, hi = l, flo = pv.im;
      for (let k = 0; k < 60; k++) {
        const mid = (lo + hi) / 2, fm = f(mid).im;
        if ((fm > 0) === (flo > 0)) {
          lo = mid;
          flo = fm;
        } else hi = mid;
      }
      const w = 10 ** ((lo + hi) / 2), K = f((lo + hi) / 2);
      if (K.re > 0 && Math.abs(K.im) < 1e-4 * K.re) out.push({ s: cx(dir.re * w, dir.im * w), K: K.re });
    }
    pl = l;
    pv = v;
  }
  return out;
}
