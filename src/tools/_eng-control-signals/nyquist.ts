// Nyquist criterion: winding number of 1 + K G(s) e^(-sT) along the D contour (up the imaginary axis with
// small right-hand indentations around imaginary-axis poles, then a large clockwise arc).
import { type C, cabs, cadd, carg, cmul, cpolar, cscale, cx } from "./complex";
import { pdeg, proots, pvalC } from "./poly";
import { type TF, normTf } from "./tf";

export type NyquistResult = {
  P: number;
  N: number;
  Z: number;
  jwPoles: number[];
  closedRhp: number | null;
  minDist: number;
  minDistW: number;
};

export function makeG(tf0: TF, K: number, delay: number) {
  const tf = normTf(tf0);
  return (s: C): C => {
    let g = cmul(cx(K), cdivSafe(pvalC(tf.num, s), pvalC(tf.den, s)));
    if (delay > 0) g = cmul(g, cpolar(Math.exp(-s.re * delay), -s.im * delay));
    return g;
  };
}
function cdivSafe(a: C, b: C): C {
  const d = b.re * b.re + b.im * b.im;
  if (d === 0 || !Number.isFinite(d)) {
    // fall back to a scaled division for huge values
    const m = Math.max(Math.abs(b.re), Math.abs(b.im));
    if (m === 0) return cx(Infinity, Infinity);
    const br = b.re / m, bi = b.im / m, dd = br * br + bi * bi;
    return cx((a.re * br + a.im * bi) / dd / m, (a.im * br - a.re * bi) / dd / m);
  }
  return cx((a.re * b.re + a.im * b.im) / d, (a.im * b.re - a.re * b.im) / d);
}

export function nyquistCriterion(tf0: TF, K: number, delay: number): NyquistResult {
  const tf = normTf(tf0);
  const poles = pdeg(tf.den) > 0 ? proots(tf.den) : [];
  const zeros = pdeg(tf.num) > 0 ? proots(tf.num) : [];
  const R = Math.max(1, ...poles.map(cabs), ...zeros.map(cabs));
  const axisTol = 1e-7 * R;
  const jwPoles = [...new Set(poles.filter((p) => Math.abs(p.re) <= axisTol).map((p) => +p.im.toPrecision(10)))].sort((a, b) => a - b);
  const P = poles.filter((p) => p.re > axisTol).length;
  const G = makeG(tf, K, delay);
  const F = (s: C) => cadd(cx(1), G(s));
  const eps = 1e-4 * R;
  const Rb = 1e5 * R;
  let total = 0;
  let minDist = Infinity, minDistW = NaN;
  const dArg = (a: C, b: C) => {
    let d = carg(b) - carg(a);
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    return d;
  };
  const walk = (path: (u: number) => C, u0: number, u1: number, pieces: number, track = false) => {
    let pu = u0, ps = path(u0), pf = F(ps);
    const step = (u: number, s: C, f: C, depth: number): void => {
      const d = dArg(pf, f);
      if ((Math.abs(d) > 0.3 || !Number.isFinite(d)) && depth < 30) {
        const mu = (pu + u) / 2, ms = path(mu);
        step(mu, ms, F(ms), depth + 1);
        step(u, s, f, depth + 1);
        return;
      }
      if (Number.isFinite(d)) total += d;
      if (track) {
        const dist = cabs(f);
        if (dist < minDist) {
          minDist = dist;
          minDistW = s.im;
        }
      }
      pu = u;
      ps = s;
      pf = f;
    };
    for (let i = 1; i <= pieces; i++) {
      const u = u0 + ((u1 - u0) * i) / pieces, s = path(u);
      step(u, s, F(s), 0);
    }
  };
  // Axis from -j Rb to +j Rb, parameterized by w = R sinh(u), skipping the indentation gaps.
  const cuts: [number, number][] = [];
  let lo = -Rb;
  for (const w of jwPoles) {
    cuts.push([lo, w - eps]);
    lo = w + eps;
  }
  cuts.push([lo, Rb]);
  const axis = (u: number) => cx(0, R * Math.sinh(u));
  const U = (w: number) => Math.asinh(w / R);
  let ci = 0;
  for (const [a, b] of cuts) {
    if (b > a) walk(axis, U(a), U(b), 3000, true);
    // Indentation around the pole that follows this cut: half circle to the right, theta -90 to 90 deg.
    if (ci < jwPoles.length) {
      const w = jwPoles[ci];
      walk((th) => cadd(cx(0, w), cpolar(eps, th)), -Math.PI / 2, Math.PI / 2, 200);
    }
    ci++;
  }
  // Large arc, clockwise from +j Rb to -j Rb (skipped with a delay, where it maps to 0 for strictly proper G).
  if (!(delay > 0)) walk((th) => cscale(cpolar(1, th), Rb), Math.PI / 2, -Math.PI / 2, 400);
  const ccw = Math.round(total / (2 * Math.PI));
  const N = -ccw;
  let closedRhp: number | null = null;
  if (!(delay > 0)) {
    const ch = tf.den.map((c, i) => c + K * (tf.num[i - (tf.den.length - tf.num.length)] ?? 0));
    const rs = proots(ch);
    const Rc = Math.max(1, ...rs.map(cabs));
    closedRhp = rs.filter((r) => r.re > 1e-7 * Rc).length;
  }
  return { P, N, Z: N + P, jwPoles, closedRhp, minDist, minDistW };
}
