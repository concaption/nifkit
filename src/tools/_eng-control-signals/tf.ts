// Transfer functions: building from user input, frequency response and margins, partial fractions and the
// inverse Laplace transform, state-space conversion and exact (zero-order-hold) time simulation.
import { type C, cabs, cadd, carg, cconj, cdiv, cmul, csub, cx, num } from "./complex";
import { ParseError, parseRat, toRational } from "./parse";
import { type Poly, type RootM, padd, pdeg, pdiv, pfromRoots, pmul, proots, pscale, ptrim, pval, pvalC, rootsMult } from "./poly";

export type TF = { num: Poly; den: Poly };

/* ---------- Input ---------- */

export type TfMode = "expr" | "poly" | "zpk";
export type TfState = { mode: TfMode; expr: string; num: string; den: string; zeros: string; poles: string; gain: string };
export const tfState = (expr: string, num = "", den = "", zeros = "", poles = "", gain = "1"): TfState => ({ mode: "expr", expr, num, den, zeros, poles, gain });

/** "-1, -2+3j" or "-1 -2±3j": complex numbers with i or j; "a±bj" expands to the pair. Conjugates are added. */
export function parseComplexList(src: string): C[] {
  const s = src.replace(/[−–]/g, "-").replace(/\s+([+-])\s+/g, "$1").trim();
  if (!s) return [];
  const parts = s.includes(",") || s.includes(";") ? s.split(/[,;]/) : s.split(/\s+/);
  const out: C[] = [];
  for (const raw of parts) {
    const p = raw.replace(/\s+/g, "");
    if (!p) continue;
    const pm = /^([-+]?[\d.]+(?:e[-+]?\d+)?)?±([\d.]*(?:e[-+]?\d+)?)\*?[ij]$/i.exec(p);
    if (pm) {
      const re = pm[1] ? parseFloat(pm[1]) : 0, im = pm[2] ? parseFloat(pm[2]) : 1;
      if (!Number.isFinite(re) || !Number.isFinite(im)) throw new ParseError("complex", raw);
      out.push(cx(re, im), cx(re, -im));
      continue;
    }
    const m = /^([-+]?[\d.]+(?:e[-+]?\d+)?)?(?:([-+])([\d.]*(?:e[-+]?\d+)?)\*?[ij])?$/i.exec(p);
    const mi = /^([-+]?)([\d.]*(?:e[-+]?\d+)?)\*?[ij]$/i.exec(p);
    if (mi) {
      const im = (mi[1] === "-" ? -1 : 1) * (mi[2] ? parseFloat(mi[2]) : 1);
      if (!Number.isFinite(im)) throw new ParseError("complex", raw);
      out.push(cx(0, im));
      continue;
    }
    if (!m || (!m[1] && !m[2])) throw new ParseError("complex", raw);
    const re = m[1] ? parseFloat(m[1]) : 0;
    const im = m[2] ? (m[2] === "-" ? -1 : 1) * (m[3] ? parseFloat(m[3]) : 1) : 0;
    if (!Number.isFinite(re) || !Number.isFinite(im)) throw new ParseError("complex", raw);
    out.push(cx(re, im));
  }
  // Add missing conjugates.
  const res = out.slice();
  for (const z of out) {
    if (z.im === 0) continue;
    const want = res.filter((w) => w.re === z.re && w.im === -z.im).length;
    const have = res.filter((w) => w.re === z.re && w.im === z.im).length;
    for (let k = want; k < have; k++) res.push(cconj(z));
  }
  return res;
}

export function tfFromState(st: TfState, v = "s", consts: Record<string, number> = {}): TF {
  if (st.mode === "expr") {
    const r = toRational(st.expr, v, consts);
    return normTf({ num: r.n, den: r.d });
  }
  if (st.mode === "poly") {
    const n = parseRat(st.num, v, consts), d = parseRat(st.den || "1", v, consts);
    if (ptrim(d.n).every((c) => c === 0)) throw new ParseError("divZero");
    return normTf({ num: pmul(n.n, d.d), den: pmul(n.d, d.n) });
  }
  const z = parseComplexList(st.zeros), p = parseComplexList(st.poles);
  const k = toRational(st.gain || "1", v, consts);
  if (ptrim(k.n).length !== 1 || ptrim(k.d).length !== 1) throw new ParseError("gain");
  const kv = ptrim(k.n)[0] / ptrim(k.d)[0];
  return { num: pfromRoots(z, kv), den: pfromRoots(p) };
}

/** Make the denominator monic and drop common s factors. */
export function normTf(tf: TF): TF {
  let n = ptrim(tf.num), d = ptrim(tf.den);
  if (d.every((c) => c === 0)) throw new ParseError("divZero");
  while (n.length > 1 && d.length > 1 && n[n.length - 1] === 0 && d[d.length - 1] === 0) {
    n = n.slice(0, -1);
    d = d.slice(0, -1);
  }
  const a = d[0];
  return { num: ptrim(n.map((c) => c / a)), den: d.map((c) => c / a) };
}

export const tfMul = (a: TF, b: TF): TF => normTf({ num: pmul(a.num, b.num), den: pmul(a.den, b.den) });
/** Unity negative feedback: G / (1 + G). */
export const feedback = (g: TF): TF => normTf({ num: g.num, den: padd(g.den, g.num) });

export const isProper = (tf: TF) => pdeg(tf.num) <= pdeg(tf.den);
export const isStrictlyProper = (tf: TF) => pdeg(tf.num) < pdeg(tf.den);
export const evalTf = (tf: TF, s: C): C => cdiv(pvalC(tf.num, s), pvalC(tf.den, s));
/** DC gain G(0) (Infinity for an integrator). */
export function dcGain(tf: TF): number {
  const d = pval(tf.den, 0), n = pval(tf.num, 0);
  if (d === 0) return n === 0 ? NaN : n > 0 ? Infinity : -Infinity;
  return n / d;
}

/* ---------- Zeros, poles, gain ---------- */

export type Zpk = { z: C[]; p: C[]; k: number };
export function zpk(tf: TF): Zpk {
  const n = ptrim(tf.num), d = ptrim(tf.den);
  return { z: n.length > 1 ? proots(n) : [], p: d.length > 1 ? proots(d) : [], k: n[0] / d[0] };
}

/** Natural frequency and damping ratio of a continuous-time pole. */
export function wnZeta(p: C): { wn: number; zeta: number } {
  const wn = cabs(p);
  return { wn, zeta: wn === 0 ? 1 : -p.re / wn };
}

/* ---------- Frequency response ---------- */

export function autoRange(tf: TF): [number, number] {
  const rs = [...(pdeg(tf.num) > 0 ? proots(tf.num) : []), ...(pdeg(tf.den) > 0 ? proots(tf.den) : [])].map(cabs).filter((m) => m > 1e-9);
  if (!rs.length) return [0.01, 100];
  const lo = Math.max(1e-6, 10 ** (Math.floor(Math.log10(Math.min(...rs))) - 1));
  const hi = Math.min(1e9, 10 ** (Math.ceil(Math.log10(Math.max(...rs))) + 1));
  return [lo, Math.max(hi, lo * 1000)];
}

export const logspace = (a: number, b: number, n: number) => Array.from({ length: n }, (_, i) => 10 ** (Math.log10(a) + ((Math.log10(b) - Math.log10(a)) * i) / (n - 1)));

/** Magnitude (dB) and continuous phase (deg) built from the factored form, so no unwrapping is needed. */
export function makeFreq(tf: TF, delay = 0) {
  const { z, p, k } = zpk(tf);
  const k0 = Math.abs(k);
  const ph0 = k < 0 ? -180 : 0;
  const mag = (w: number) => {
    const s = cx(0, w);
    let m = k0;
    for (const zz of z) m *= cabs(csub(s, zz));
    for (const pp of p) m /= cabs(csub(s, pp));
    return m;
  };
  const phase = (w: number) => {
    const s = cx(0, w);
    let a = 0;
    for (const zz of z) a += carg(csub(s, zz));
    for (const pp of p) a -= carg(csub(s, pp));
    return ph0 + ((a - w * delay) * 180) / Math.PI;
  };
  const db = (w: number) => 20 * Math.log10(mag(w));
  return { mag, phase, db, zeros: z, poles: p, k };
}

export type Crossing = { w: number; value: number };
export type Margins = { gc: Crossing[]; pc: Crossing[]; gm: number; wpc: number; pm: number; wgc: number };
const wrap180 = (x: number) => ((((x + 180) % 360) + 360) % 360) - 180;

function bisect(f: (lw: number) => number, a: number, b: number) {
  let fa = f(a);
  for (let i = 0; i < 60; i++) {
    const m = (a + b) / 2, fm = f(m);
    if ((fm > 0) === (fa > 0)) {
      a = m;
      fa = fm;
    } else b = m;
  }
  return (a + b) / 2;
}

/** Gain crossovers (|G| = 1, with phase margin) and phase crossovers (phase = -180 + k 360, with gain margin). */
export function margins(tf: TF, range?: [number, number], delay = 0): Margins {
  const fr = makeFreq(tf, delay);
  const [lo, hi] = range ?? autoRange(tf);
  const a = Math.log10(lo) - 2, b = Math.log10(hi) + 2, N = delay > 0 ? 6000 : 3000;
  const gc: Crossing[] = [], pc: Crossing[] = [];
  let pw = a, pdb = fr.db(10 ** a), pph = fr.phase(10 ** a);
  for (let i = 1; i <= N; i++) {
    const lw = a + ((b - a) * i) / N, d = fr.db(10 ** lw), ph = fr.phase(10 ** lw);
    if (Number.isFinite(d) && Number.isFinite(pdb) && (d > 0) !== (pdb > 0)) {
      const x = bisect((t) => fr.db(10 ** t), pw, lw), w = 10 ** x;
      gc.push({ w, value: wrap180(fr.phase(w) + 180) });
    }
    if (Math.abs(ph - pph) < 90) {
      const k1 = Math.floor((pph + 180) / 360), k2 = Math.floor((ph + 180) / 360);
      if (k1 !== k2) {
        const L = -180 + 360 * Math.max(k1, k2);
        const x = bisect((t) => fr.phase(10 ** t) - L, pw, lw), w = 10 ** x;
        pc.push({ w, value: -fr.db(w) });
      }
    }
    pw = lw;
    pdb = d;
    pph = ph;
  }
  const pmBest = gc.reduce<Crossing | null>((m, c) => (!m || c.value < m.value ? c : m), null);
  const gmBest = pc.reduce<Crossing | null>((m, c) => (!m || Math.abs(c.value) < Math.abs(m.value) ? c : m), null);
  return { gc, pc, pm: pmBest ? pmBest.value : Infinity, wgc: pmBest ? pmBest.w : NaN, gm: gmBest ? gmBest.value : Infinity, wpc: gmBest ? gmBest.w : NaN };
}

/* ---------- Partial fractions and inverse Laplace ---------- */

type CPoly = C[];
function cpmul(a: CPoly, b: CPoly): CPoly {
  const out: CPoly = new Array(a.length + b.length - 1).fill(0).map(() => cx(0));
  for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) out[i + j] = cadd(out[i + j], cmul(a[i], b[j]));
  return out;
}
/** First m Taylor coefficients of polynomial P (descending) about point p. */
function taylorAt(P: CPoly, p: C, m: number): C[] {
  const out: C[] = [];
  let q = P.slice();
  for (let k = 0; k < m; k++) {
    if (!q.length) {
      out.push(cx(0));
      continue;
    }
    const nq: CPoly = [];
    let acc = cx(0);
    for (const c of q) {
      acc = cadd(cmul(acc, p), c);
      nq.push(acc);
    }
    out.push(nq.pop()!);
    q = nq;
  }
  return out;
}

export type PfTerm = { pole: C; mult: number; coefs: C[] }; // coefs[k] multiplies 1/(s - pole)^(k+1)
export type Pf = { direct: Poly; terms: PfTerm[]; poles: RootM[]; remainder: Poly; den: Poly };

export function partialFractions(tf0: TF): Pf {
  const tf = normTf(tf0);
  const { q, r } = pdiv(tf.num, tf.den);
  const poles = rootsMult(tf.den);
  const terms: PfTerm[] = [];
  const P: CPoly = r.map((c) => cx(c));
  for (const { r: p, m } of poles) {
    let Q: CPoly = [cx(1)];
    for (const o of poles) {
      if (o.r === p) continue;
      for (let k = 0; k < o.m; k++) Q = cpmul(Q, [cx(1), cx(-o.r.re, -o.r.im)]);
    }
    const a = taylorAt(P, p, m), b = taylorAt(Q, p, m);
    // Series division c = a / b.
    const c: C[] = [];
    for (let k = 0; k < m; k++) {
      let s = a[k];
      for (let j = 1; j <= k; j++) s = csub(s, cmul(b[j], c[k - j]));
      c.push(cdiv(s, b[0]));
    }
    // coefficient of 1/(s-p)^(m-k) is c[k]
    const coefs: C[] = new Array(m);
    for (let k = 0; k < m; k++) coefs[m - 1 - k] = c[k];
    terms.push({ pole: p, mult: m, coefs });
  }
  return { direct: ptrim(q), terms, poles, remainder: r, den: tf.den };
}

const fact = (n: number) => {
  let f = 1;
  for (let i = 2; i <= n; i++) f *= i;
  return f;
};

/** Evaluate the inverse Laplace transform (without impulse terms) at time t >= 0. */
export function invLaplaceAt(pf: Pf, t: number): number {
  let y = 0;
  for (const term of pf.terms) {
    if (term.pole.im < 0) continue; // conjugate counted with its partner
    const ept = cx(Math.exp(term.pole.re * t) * Math.cos(term.pole.im * t), Math.exp(term.pole.re * t) * Math.sin(term.pole.im * t));
    for (let k = 0; k < term.mult; k++) {
      const v = cmul(term.coefs[k], ept);
      const f = (t ** k) / fact(k);
      y += (term.pole.im > 0 ? 2 * v.re : v.re) * f;
    }
  }
  return y;
}

/** Human-readable f(t) from the partial fractions, real form, using u(t) implicitly. */
export function invLaplaceText(pf: Pf, d = 4): { terms: string[]; impulses: string[] } {
  const terms: string[] = [];
  const impulses: string[] = [];
  const dir = pf.direct.slice().reverse(); // ascending
  dir.forEach((c, i) => {
    if (Math.abs(c) < 1e-12) return;
    impulses.push(`${num(c, d)}${i === 0 ? "δ(t)" : `δ${"'".repeat(i)}(t)`}`);
  });
  const tpow = (k: number) => (k === 0 ? "" : k === 1 ? "t" : `t^${k}`);
  const expo = (a: number) => (num(a, d) === "0" ? "" : `e^(${num(Math.abs(a), d) === "1" ? (a < 0 ? "-" : "") : num(a, d)}t)`);
  const freq = (w: number) => (num(w, d) === "1" ? "t" : `${num(w, d)}t`);
  /** coefficient times factors, with 1 and -1 folded into the sign. */
  const prod = (c: number, fs: string[]) => {
    const f = fs.filter(Boolean);
    if (!f.length) return num(c, d);
    const cs = num(Math.abs(c), d) === "1" ? (c < 0 ? "-" : "") : num(c, d) + "·";
    return cs + f.join("·");
  };
  for (const term of pf.terms) {
    const p = term.pole;
    if (p.im < 0) continue;
    for (let k = 0; k < term.mult; k++) {
      const c = term.coefs[k], f = 1 / fact(k);
      const tp = tpow(k), ex = expo(p.re);
      if (p.im === 0) {
        const a = c.re * f;
        if (Math.abs(a) < 1e-12) continue;
        terms.push(prod(a, [tp, ex]));
      } else {
        const A = 2 * c.re * f, B = -2 * c.im * f, w = freq(p.im);
        const big = Math.max(Math.abs(A), Math.abs(B));
        const hasA = Math.abs(A) > 1e-9 * big, hasB = Math.abs(B) > 1e-9 * big;
        if (!big) continue;
        if (hasA && hasB) {
          const inner = `(${prod(A, [`cos(${w})`])} ${B < 0 ? "-" : "+"} ${prod(Math.abs(B), [`sin(${w})`])})`;
          terms.push([tp, ex, inner].filter(Boolean).join("·"));
        } else if (hasA) terms.push(prod(A, [tp, ex, `cos(${w})`]));
        else terms.push(prod(B, [tp, ex, `sin(${w})`]));
      }
    }
  }
  return { terms, impulses };
}

export function joinTerms(ts: string[]): string {
  if (!ts.length) return "0";
  return ts.map((s, i) => (i === 0 ? s : s.startsWith("-") ? ` - ${s.slice(1)}` : ` + ${s}`)).join("");
}

/* ---------- State space and simulation ---------- */

type Mat = number[][];
const zeros = (r: number, c: number): Mat => Array.from({ length: r }, () => new Array(c).fill(0));
function mmul(A: Mat, B: Mat): Mat {
  const n = A.length, m = B[0].length, k = B.length;
  const out = zeros(n, m);
  for (let i = 0; i < n; i++) for (let l = 0; l < k; l++) {
    const a = A[i][l];
    if (a === 0) continue;
    for (let j = 0; j < m; j++) out[i][j] += a * B[l][j];
  }
  return out;
}
/** Matrix exponential by scaling and squaring with a Taylor series. */
export function expm(M: Mat): Mat {
  const n = M.length;
  let norm = 0;
  for (const row of M) norm = Math.max(norm, row.reduce((s, v) => s + Math.abs(v), 0));
  const s = Math.max(0, Math.ceil(Math.log2(norm / 0.25)));
  const A = M.map((r) => r.map((v) => v / 2 ** s));
  let E: Mat = zeros(n, n).map((r, i) => r.map((_, j) => (i === j ? 1 : 0)));
  let T = E.map((r) => r.slice());
  for (let k = 1; k <= 18; k++) {
    T = mmul(T, A).map((r) => r.map((v) => v / k));
    E = E.map((r, i) => r.map((v, j) => v + T[i][j]));
  }
  for (let k = 0; k < s; k++) E = mmul(E, E);
  return E;
}

export type SS = { A: Mat; B: number[]; C: number[]; D: number };
/** Controllable canonical form of a proper transfer function. */
export function tf2ss(tf0: TF): SS {
  const tf = normTf(tf0);
  const a = tf.den, n = a.length - 1;
  if (pdeg(tf.num) > n) throw new ParseError("improper");
  const b = new Array(n + 1 - tf.num.length).fill(0).concat(tf.num);
  const D = b[0];
  const A = zeros(n, n);
  for (let j = 0; j < n; j++) A[0][j] = -a[j + 1];
  for (let i = 1; i < n; i++) A[i][i - 1] = 1;
  const B = new Array(n).fill(0);
  if (n) B[0] = 1;
  const Cc = Array.from({ length: n }, (_, i) => b[i + 1] - D * a[i + 1]);
  return { A, B, C: Cc, D };
}

/** Step response sampled at N+1 points on [0, tEnd], exact for a step input (zero-order-hold discretization). */
export function stepResponse(tf: TF, tEnd: number, N = 1500): { t: number[]; y: number[] } {
  const { A, B, C: Cc, D } = tf2ss(tf);
  const n = A.length, h = tEnd / N;
  const t = Array.from({ length: N + 1 }, (_, i) => i * h);
  if (n === 0) return { t, y: t.map(() => D) };
  const M = zeros(n + 1, n + 1);
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) M[i][j] = A[i][j] * h;
    M[i][n] = B[i] * h;
  }
  const E = expm(M);
  const y: number[] = [];
  let x = new Array(n).fill(0);
  for (let k = 0; k <= N; k++) {
    let yk = D;
    for (let i = 0; i < n; i++) yk += Cc[i] * x[i];
    y.push(yk);
    const nx = new Array(n).fill(0);
    for (let i = 0; i < n; i++) {
      let v = E[i][n];
      for (let j = 0; j < n; j++) v += E[i][j] * x[j];
      nx[i] = v;
    }
    x = nx;
  }
  return { t, y };
}

/** Impulse response (the D·δ(t) part, if any, is reported separately). */
export function impulseResponse(tf0: TF, tEnd: number, N = 1500): { t: number[]; y: number[]; delta: number } {
  const tf = normTf(tf0);
  const { q, r } = pdiv(tf.num, tf.den);
  const delta = pdeg(q) === 0 ? q[0] : 0;
  if (pdeg(q) > 0) throw new ParseError("improper");
  const sG = normTf({ num: pmul(r, [1, 0]), den: tf.den });
  const res = stepResponse(sG, tEnd, N);
  return { ...res, delta };
}

/** Ramp response = step response of G/s. */
export const rampResponse = (tf: TF, tEnd: number, N = 1500) => stepResponse({ num: tf.num, den: pmul(tf.den, [1, 0]) }, tEnd, N);

/** A sensible simulation horizon from the slowest stable pole and the fastest oscillation. */
export function autoHorizon(tf: TF): number {
  const ps = pdeg(tf.den) > 0 ? proots(tf.den) : [];
  if (!ps.length) return 10;
  const stable = ps.filter((p) => p.re < -1e-9);
  const scale = Math.max(...ps.map(cabs), 1e-6);
  if (stable.length === ps.length) {
    const sMin = Math.min(...stable.map((p) => -p.re));
    return Math.min(10 / sMin, 400 * (2 * Math.PI) / Math.max(...ps.map((p) => Math.abs(p.im)), 1e-9), 1e6);
  }
  return 20 / Math.max(scale, 0.05);
}

export type StepInfo = { final: number; rise: number; peak: number; peakTime: number; overshoot: number; settling: number; undershoot: number };
/** Rise time (10-90%), peak, overshoot and settling time (band % of final value). */
export function stepInfo(t: number[], y: number[], final: number, band = 0.02): StepInfo {
  const nan = { final, rise: NaN, peak: NaN, peakTime: NaN, overshoot: NaN, settling: NaN, undershoot: NaN };
  if (!Number.isFinite(final) || final === 0) return nan;
  const sgn = Math.sign(final), yn = y.map((v) => (v * sgn) / Math.abs(final));
  const cross = (lvl: number) => {
    for (let i = 1; i < yn.length; i++) if (yn[i] >= lvl && yn[i - 1] < lvl) return t[i - 1] + ((lvl - yn[i - 1]) / (yn[i] - yn[i - 1])) * (t[i] - t[i - 1]);
    return NaN;
  };
  const rise = cross(0.9) - cross(0.1);
  let pk = 0;
  for (let i = 1; i < yn.length; i++) if (yn[i] > yn[pk]) pk = i;
  let settle = 0;
  for (let i = yn.length - 1; i >= 0; i--) {
    if (Math.abs(yn[i] - 1) > band) {
      if (i === yn.length - 1) {
        settle = NaN;
        break;
      }
      // interpolate entry into the band
      const a = Math.abs(yn[i] - 1) - band, b = Math.abs(yn[i + 1] - 1) - band;
      settle = t[i] + (a / (a - b)) * (t[i + 1] - t[i]);
      break;
    }
  }
  const mn = Math.min(...yn);
  return {
    final,
    rise,
    peak: y[pk],
    peakTime: t[pk],
    overshoot: Math.max(0, (yn[pk] - 1) * 100),
    settling: settle,
    undershoot: mn < 0 ? -mn * 100 : 0,
  };
}

/** Closed-loop poles of unity feedback with gain K: roots of den + K num. */
export const closedLoopPoles = (tf: TF, K = 1) => proots(padd(tf.den, pscale(tf.num, K)));

export { cabs, num };
