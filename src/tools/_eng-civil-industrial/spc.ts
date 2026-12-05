// Statistical process control maths for control-chart and process-capability. No imports (testable in node).
// Control chart constants (d2, d3, c4 and the A2/D3/D4/A3/B3/B4 factors) are computed from their definitions
// for a normal population, not copied from printed tables.

/** Standard normal pdf. */
export const phi = (x: number) => Math.exp(-0.5 * x * x) / Math.sqrt(2 * Math.PI);

/** Standard normal CDF (Abramowitz-Stegun 7.1.26 style erf with W. J. Cody accuracy via series/continued fraction). */
export function normCdf(x: number): number {
  // erfc via Numerical Recipes erfcc (relative error < 1.2e-7).
  const z = Math.abs(x) / Math.SQRT2;
  const t = 1 / (1 + 0.5 * z);
  const r =
    t *
    Math.exp(
      -z * z - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))),
    );
  return x >= 0 ? 1 - r / 2 : r / 2;
}

/** Inverse standard normal CDF (Acklam's algorithm, |error| < 1.2e-9 after one Halley step). */
export function normInv(p: number): number {
  if (p <= 0) return -Infinity;
  if (p >= 1) return Infinity;
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const pl = 0.02425;
  let x: number;
  if (p < pl) {
    const q = Math.sqrt(-2 * Math.log(p));
    x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  } else if (p <= 1 - pl) {
    const q = p - 0.5;
    const r = q * q;
    x = ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  } else {
    const q = Math.sqrt(-2 * Math.log(1 - p));
    x = -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  // One Halley refinement step using the CDF.
  const e = normCdf(x) - p;
  const u = e * Math.sqrt(2 * Math.PI) * Math.exp((x * x) / 2);
  return x - u / (1 + (x * u) / 2);
}

/** log Gamma (Lanczos). */
export function lgamma(z: number): number {
  const g = 7;
  const cf = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
  if (z < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * z))) - lgamma(1 - z);
  z -= 1;
  let x = cf[0];
  for (let i = 1; i < g + 2; i++) x += cf[i] / (z + i);
  const t = z + g + 0.5;
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x);
}

/** c4(n): E[s] = c4·σ for samples of size n from a normal population. */
export const c4 = (n: number) => Math.sqrt(2 / (n - 1)) * Math.exp(lgamma(n / 2) - lgamma((n - 1) / 2));

// Grid for numerical integration of range moments (standard normal, x in [-8, 8]).
const GN = 1601;
const GA = -8, GB = 8;
const GH = (GB - GA) / (GN - 1);
let grid: { x: number[]; F: number[] } | null = null;
function g() {
  if (!grid) {
    const x: number[] = [], F: number[] = [];
    for (let i = 0; i < GN; i++) {
      x.push(GA + i * GH);
      F.push(normCdf(GA + i * GH));
    }
    grid = { x, F };
  }
  return grid;
}
const d2Cache = new Map<number, number>();
const d3Cache = new Map<number, number>();

/** d2(n): E[R] = d2·σ. d2 = ∫ [1 - Φ(x)^n - (1 - Φ(x))^n] dx (Simpson's rule). */
export function d2(n: number): number {
  if (n < 2) return NaN;
  const hit = d2Cache.get(n);
  if (hit !== undefined) return hit;
  const { F } = g();
  let s = 0;
  for (let i = 0; i < GN; i++) {
    const f = 1 - F[i] ** n - (1 - F[i]) ** n;
    s += f * (i === 0 || i === GN - 1 ? 1 : i % 2 ? 4 : 2);
  }
  const v = (s * GH) / 3;
  d2Cache.set(n, v);
  return v;
}

/**
 * d3(n): standard deviation of R / σ. Uses E[R²] = 2 ∫∫_{x<y} [1 - Φ(y)^n - (1-Φ(x))^n + (Φ(y) - Φ(x))^n] dx dy
 * (Tippett), integrated with the trapezoidal rule on a coarser grid.
 */
export function d3(n: number): number {
  if (n < 2) return NaN;
  const hit = d3Cache.get(n);
  if (hit !== undefined) return hit;
  const step = 4; // every 4th grid point: h = 0.04
  const { F } = g();
  const idx: number[] = [];
  for (let i = 0; i < GN; i += step) idx.push(i);
  const h = GH * step;
  let s = 0;
  for (let jj = 0; jj < idx.length; jj++) {
    const Fy = F[idx[jj]];
    const Fyn = Fy ** n;
    let inner = 0;
    for (let ii = 0; ii <= jj; ii++) {
      const Fx = F[idx[ii]];
      const f = 1 - Fyn - (1 - Fx) ** n + (Fy - Fx) ** n;
      inner += ii === 0 || ii === jj ? f / 2 : f;
    }
    inner *= h;
    s += jj === 0 || jj === idx.length - 1 ? inner / 2 : inner;
  }
  const ER2 = 2 * s * h;
  const D2 = d2(n);
  const v = Math.sqrt(Math.max(0, ER2 - D2 * D2));
  d3Cache.set(n, v);
  return v;
}

export type Factors = { n: number; d2: number; d3: number; c4: number; A2: number; D3: number; D4: number; A3: number; B3: number; B4: number };
export function factors(n: number): Factors {
  const D2 = d2(n), D3v = d3(n), C4 = c4(n);
  const sq = Math.sqrt(n);
  const k = Math.sqrt(1 - C4 * C4) / C4;
  return {
    n,
    d2: D2,
    d3: D3v,
    c4: C4,
    A2: 3 / (D2 * sq),
    D3: Math.max(0, 1 - (3 * D3v) / D2),
    D4: 1 + (3 * D3v) / D2,
    A3: 3 / (C4 * sq),
    B3: Math.max(0, 1 - 3 * k),
    B4: 1 + 3 * k,
  };
}

export const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
export function sd(a: number[]): number {
  if (a.length < 2) return 0;
  const m = mean(a);
  return Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / (a.length - 1));
}

export type ChartKind = "xbar-r" | "xbar-s" | "imr" | "p" | "np" | "c" | "u";

/** One plotted statistic with its (possibly point-specific) limits. */
export type ChartSeries = { values: number[]; cl: number; ucl: number[]; lcl: number[]; sigma: number[] };

export type ChartResult = {
  /** Location chart (X-bar, individuals, p, np, c, u). */
  main: ChartSeries;
  /** Dispersion chart (R, S, moving range) when applicable. */
  disp?: ChartSeries;
  /** Estimated process sigma (variables charts). */
  sigmaHat?: number;
  n?: number;
  /** Summary numbers for the working section. */
  info: Record<string, number>;
};

/** Variables charts from subgroups. Subgroups must all have the same size n >= 2 (n = 1 for I-MR). */
export function variablesChart(kind: "xbar-r" | "xbar-s" | "imr", groups: number[][], keep?: boolean[]): ChartResult | string {
  const kp = (i: number) => !keep || keep[i] !== false;
  if (kind === "imr") {
    const x = groups.flat();
    if (x.length < 3) return "few";
    const mr = x.slice(1).map((v, i) => Math.abs(v - x[i]));
    const xk = x.filter((_, i) => kp(i));
    const mrk = mr.filter((_, i) => kp(i) && kp(i + 1));
    if (xk.length < 2 || !mrk.length) return "few";
    const xb = mean(xk), mrb = mean(mrk);
    const f = factors(2);
    const s = mrb / f.d2;
    const k = x.length;
    return {
      main: { values: x, cl: xb, ucl: Array(k).fill(xb + 3 * s), lcl: Array(k).fill(xb - 3 * s), sigma: Array(k).fill(s) },
      disp: { values: [NaN, ...mr], cl: mrb, ucl: Array(k).fill(f.D4 * mrb), lcl: Array(k).fill(f.D3 * mrb), sigma: Array(k).fill(f.d3 * s) },
      sigmaHat: s,
      n: 1,
      info: { xbar: xb, mrbar: mrb, d2: f.d2, D3: f.D3, D4: f.D4 },
    };
  }
  if (groups.length < 2) return "few";
  const n = groups[0].length;
  if (n < 2 || groups.some((gr) => gr.length !== n)) return "size";
  if (n > 25) return "big";
  const f = factors(n);
  const xb = groups.map(mean);
  const sel = <T,>(a: T[]) => a.filter((_, i) => kp(i));
  if (sel(xb).length < 2) return "few";
  const xbb = mean(sel(xb));
  const k = groups.length;
  if (kind === "xbar-r") {
    const R = groups.map((gr) => Math.max(...gr) - Math.min(...gr));
    const Rb = mean(sel(R));
    const s = Rb / f.d2;
    return {
      main: { values: xb, cl: xbb, ucl: Array(k).fill(xbb + f.A2 * Rb), lcl: Array(k).fill(xbb - f.A2 * Rb), sigma: Array(k).fill(s / Math.sqrt(n)) },
      disp: { values: R, cl: Rb, ucl: Array(k).fill(f.D4 * Rb), lcl: Array(k).fill(f.D3 * Rb), sigma: Array(k).fill(f.d3 * s) },
      sigmaHat: s,
      n,
      info: { xbarbar: xbb, rbar: Rb, A2: f.A2, D3: f.D3, D4: f.D4, d2: f.d2 },
    };
  }
  const S = groups.map(sd);
  const Sb = mean(sel(S));
  const s = Sb / f.c4;
  return {
    main: { values: xb, cl: xbb, ucl: Array(k).fill(xbb + f.A3 * Sb), lcl: Array(k).fill(xbb - f.A3 * Sb), sigma: Array(k).fill(s / Math.sqrt(n)) },
    disp: { values: S, cl: Sb, ucl: Array(k).fill(f.B4 * Sb), lcl: Array(k).fill(f.B3 * Sb), sigma: Array(k).fill(s * Math.sqrt(1 - f.c4 * f.c4)) },
    sigmaHat: s,
    n,
    info: { xbarbar: xbb, sbar: Sb, A3: f.A3, B3: f.B3, B4: f.B4, c4: f.c4 },
  };
}

/**
 * Attribute charts. `counts` = defectives (p, np) or defects (c, u); `sizes` = sample sizes (p, u; np uses sizes[0]).
 * LCLs below zero are set to zero; zone sigma keeps the unclipped value.
 */
export function attributeChart(kind: "p" | "np" | "c" | "u", counts: number[], sizes: number[], keep?: boolean[]): ChartResult | string {
  const k = counts.length;
  const kp = (i: number) => !keep || keep[i] !== false;
  const sum = (a: number[]) => a.reduce((s, v, i) => s + (kp(i) ? v : 0), 0);
  const cnt = counts.filter((_, i) => kp(i)).length;
  if (cnt < 1) return "few";
  if (k < 2) return "few";
  if (counts.some((v) => v < 0)) return "neg";
  if ((kind === "p" || kind === "u" || kind === "np") && sizes.some((v) => !(v > 0))) return "size";
  if ((kind === "p" || kind === "np") && counts.some((v, i) => v > sizes[i])) return "gt";
  const lim = (cl: number, s: number[]) => ({ ucl: s.map((v) => cl + 3 * v), lcl: s.map((v) => Math.max(0, cl - 3 * v)), sigma: s });
  if (kind === "p") {
    const pb = sum(counts) / sum(sizes);
    const p = counts.map((v, i) => v / sizes[i]);
    const s = sizes.map((n) => Math.sqrt((pb * (1 - pb)) / n));
    return { main: { values: p, cl: pb, ...lim(pb, s) }, info: { pbar: pb, nbar: mean(sizes) } };
  }
  if (kind === "np") {
    const n = sizes[0];
    if (sizes.some((v) => v !== n)) return "npsize";
    const pb = sum(counts) / (n * cnt);
    const s = Array(k).fill(Math.sqrt(n * pb * (1 - pb)));
    return { main: { values: counts, cl: n * pb, ...lim(n * pb, s) }, info: { pbar: pb, n, npbar: n * pb } };
  }
  if (kind === "c") {
    const cb = sum(counts) / cnt;
    const s = Array(k).fill(Math.sqrt(cb));
    return { main: { values: counts, cl: cb, ...lim(cb, s) }, info: { cbar: cb } };
  }
  const ub = sum(counts) / sum(sizes);
  const u = counts.map((v, i) => v / sizes[i]);
  const s = sizes.map((n) => Math.sqrt(ub / n));
  return { main: { values: u, cl: ub, ...lim(ub, s) }, info: { ubar: ub, nbar: mean(sizes) } };
}

export type RuleSet = "we" | "nelson" | "limits";
export type Violation = { i: number; rule: number };

/**
 * Run rules on a series. Western Electric: 1 beyond 3σ, 2 of 3 beyond 2σ, 4 of 5 beyond 1σ (same side),
 * 8 in a row on one side. Nelson: 1 beyond 3σ, 9 on one side, 6 trending, 14 alternating, 2 of 3 beyond 2σ,
 * 4 of 5 beyond 1σ, 15 within 1σ, 8 in a row outside 1σ (either side). Rule numbers follow each set's own order.
 * Points flagged are the last point of each pattern (and every point in it for runs).
 */
export function runRules(s: ChartSeries, set: RuleSet): Violation[] {
  const out: Violation[] = [];
  const v = s.values;
  const z = v.map((x, i) => (Number.isFinite(x) && s.sigma[i] > 0 ? (x - s.cl) / s.sigma[i] : NaN));
  const add = (i: number, rule: number) => out.push({ i, rule });
  // Rule "beyond limits" uses the actual (clipped) limits.
  v.forEach((x, i) => {
    if (Number.isFinite(x) && (x > s.ucl[i] + 1e-12 || x < s.lcl[i] - 1e-12)) add(i, 1);
  });
  if (set === "limits") return out;
  const side = (i: number) => (z[i] > 0 ? 1 : z[i] < 0 ? -1 : 0);
  const kOfM = (k: number, m: number, lim: number, rule: number) => {
    for (let i = m - 1; i < v.length; i++) {
      for (const sg of [1, -1]) {
        let c = 0;
        for (let j = i - m + 1; j <= i; j++) if (sg * z[j] > lim) c++;
        if (c >= k && sg * z[i] > lim) add(i, rule);
      }
    }
  };
  const sameSide = (len: number, rule: number) => {
    let run = 0, sg = 0;
    for (let i = 0; i < v.length; i++) {
      const sd0 = Number.isFinite(z[i]) ? side(i) : 0;
      if (sd0 !== 0 && sd0 === sg) run++;
      else {
        run = sd0 ? 1 : 0;
        sg = sd0;
      }
      if (run >= len) add(i, rule);
    }
  };
  if (set === "we") {
    kOfM(2, 3, 2, 2);
    kOfM(4, 5, 1, 3);
    sameSide(8, 4);
    return dedupe(out);
  }
  sameSide(9, 2);
  // 6 points steadily increasing or decreasing (6 points = 5 consecutive differences of the same sign).
  {
    let run = 0, dir = 0;
    for (let i = 1; i < v.length; i++) {
      const d = v[i] > v[i - 1] ? 1 : v[i] < v[i - 1] ? -1 : 0;
      if (d !== 0 && d === dir) run++;
      else {
        run = d ? 1 : 0;
        dir = d;
      }
      if (run >= 5) add(i, 3);
    }
  }
  // 14 points alternating up and down (13 alternating differences).
  {
    let run = 0, prev = 0;
    for (let i = 1; i < v.length; i++) {
      const d = v[i] > v[i - 1] ? 1 : v[i] < v[i - 1] ? -1 : 0;
      if (d !== 0 && d === -prev) run++;
      else run = d ? 1 : 0;
      prev = d;
      if (run >= 13) add(i, 4);
    }
  }
  kOfM(2, 3, 2, 5);
  kOfM(4, 5, 1, 6);
  {
    let run = 0;
    for (let i = 0; i < v.length; i++) {
      run = Math.abs(z[i]) < 1 ? run + 1 : 0;
      if (run >= 15) add(i, 7);
    }
  }
  {
    let run = 0;
    for (let i = 0; i < v.length; i++) {
      run = Math.abs(z[i]) > 1 ? run + 1 : 0;
      if (run >= 8) add(i, 8);
    }
  }
  return dedupe(out);
}
function dedupe(a: Violation[]): Violation[] {
  const seen = new Set<string>();
  return a.filter((x) => {
    const k = x.i + ":" + x.rule;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

// ---------- Process capability ----------

export type CapInput = { data: number[]; lsl: number | null; usl: number | null; target: number | null; subgroup: number };
export type CapResult = {
  n: number;
  mean: number;
  sdOverall: number;
  sdWithin: number;
  withinMethod: "rbar" | "mr";
  rbar: number;
  d2: number;
  min: number;
  max: number;
  skew: number;
  Cp: number;
  Cpu: number;
  Cpl: number;
  Cpk: number;
  Pp: number;
  Ppu: number;
  Ppl: number;
  Ppk: number;
  Cpm: number;
  ppmWithin: { below: number; above: number; total: number };
  ppmOverall: { below: number; above: number; total: number };
  ppmObserved: { below: number; above: number; total: number };
  cpkCi: [number, number];
  ppkCi: [number, number];
  zBench: number;
};

/** Capability indices. Within sigma: R-bar/d2 over consecutive subgroups of size n (n >= 2), or MR-bar/1.128 for n = 1. */
export function capability(inp: CapInput, conf = 0.95): CapResult | string {
  const x = inp.data.filter(Number.isFinite);
  const n = x.length;
  if (n < 5) return "few";
  if (inp.lsl === null && inp.usl === null) return "spec";
  if (inp.lsl !== null && inp.usl !== null && !(inp.usl > inp.lsl)) return "order";
  const m = mean(x);
  const so = sd(x);
  const sgN = Math.max(1, Math.floor(inp.subgroup));
  let sw: number, rbar: number, D2: number, method: "rbar" | "mr";
  if (sgN === 1) {
    const mr = x.slice(1).map((v, i) => Math.abs(v - x[i]));
    rbar = mean(mr);
    D2 = d2(2);
    method = "mr";
  } else {
    const k = Math.floor(n / sgN);
    if (k < 2) return "subgroup";
    const R: number[] = [];
    for (let i = 0; i < k; i++) {
      const gr = x.slice(i * sgN, (i + 1) * sgN);
      R.push(Math.max(...gr) - Math.min(...gr));
    }
    rbar = mean(R);
    D2 = d2(sgN);
    method = "rbar";
  }
  sw = rbar / D2;
  if (!(sw > 0) || !(so > 0)) return "zero";
  const { lsl, usl, target } = inp;
  const idx = (s: number) => {
    const u = usl !== null ? (usl - m) / (3 * s) : NaN;
    const l = lsl !== null ? (m - lsl) / (3 * s) : NaN;
    const p = usl !== null && lsl !== null ? (usl - lsl) / (6 * s) : NaN;
    const k = usl !== null && lsl !== null ? Math.min(u, l) : usl !== null ? u : l;
    return { p, u, l, k };
  };
  const W = idx(sw), O = idx(so);
  const ppm = (s: number) => {
    const below = lsl !== null ? normCdf((lsl - m) / s) * 1e6 : 0;
    const above = usl !== null ? (1 - normCdf((usl - m) / s)) * 1e6 : 0;
    return { below, above, total: below + above };
  };
  const ob = {
    below: lsl !== null ? (x.filter((v) => v < lsl).length / n) * 1e6 : 0,
    above: usl !== null ? (x.filter((v) => v > usl).length / n) * 1e6 : 0,
    total: 0,
  };
  ob.total = ob.below + ob.above;
  const T = target ?? (lsl !== null && usl !== null ? (lsl + usl) / 2 : NaN);
  const Cpm = lsl !== null && usl !== null ? (usl - lsl) / (6 * Math.sqrt(so * so + (m - T) ** 2)) : NaN;
  const zc = normInv(1 - (1 - conf) / 2);
  // Bissell (1990) approximate interval: Ĉpk · (1 ± z·sqrt(1/(9nĈpk²) + 1/(2(n-1)))).
  const ci = (c: number): [number, number] => {
    const h = zc * Math.sqrt(1 / (9 * n * c * c) + 1 / (2 * (n - 1)));
    return [c - Math.abs(c) * h, c + Math.abs(c) * h];
  };
  const skew = (x.reduce((s, v) => s + ((v - m) / so) ** 3, 0) * n) / ((n - 1) * (n - 2));
  const pw = ppm(sw);
  return {
    n,
    mean: m,
    sdOverall: so,
    sdWithin: sw,
    withinMethod: method,
    rbar,
    d2: D2,
    min: Math.min(...x),
    max: Math.max(...x),
    skew,
    Cp: W.p,
    Cpu: W.u,
    Cpl: W.l,
    Cpk: W.k,
    Pp: O.p,
    Ppu: O.u,
    Ppl: O.l,
    Ppk: O.k,
    Cpm,
    ppmWithin: pw,
    ppmOverall: ppm(so),
    ppmObserved: ob,
    cpkCi: ci(W.k),
    ppkCi: ci(O.k),
    zBench: pw.total > 0 ? -normInv(pw.total / 1e6) : Infinity,
  };
}
