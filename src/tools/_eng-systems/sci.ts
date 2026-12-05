// Math for the applied-science tools in the eng-systems pack: US EPA AQI, Streeter-Phelps DO sag,
// Arps decline curves with least-squares fit, ship initial stability, one-compartment pharmacokinetics,
// planar robot arm kinematics.

/* ------------------------------------------------------------ AQI (US EPA) ------------------------------------------------------------ */

export type Pollutant = "pm25" | "pm10" | "o3_8" | "o3_1" | "co" | "so2" | "no2";
/** [Clo, Chi, Ilo, Ihi]. EPA Technical Assistance Document for the Reporting of Daily Air Quality (May 2024 revision). */
export const AQI_TABLE: Record<Pollutant, [number, number, number, number][]> = {
  pm25: [
    [0, 9.0, 0, 50],
    [9.1, 35.4, 51, 100],
    [35.5, 55.4, 101, 150],
    [55.5, 125.4, 151, 200],
    [125.5, 225.4, 201, 300],
    [225.5, 325.4, 301, 500],
  ],
  pm10: [
    [0, 54, 0, 50],
    [55, 154, 51, 100],
    [155, 254, 101, 150],
    [255, 354, 151, 200],
    [355, 424, 201, 300],
    [425, 604, 301, 500],
  ],
  o3_8: [
    [0, 0.054, 0, 50],
    [0.055, 0.07, 51, 100],
    [0.071, 0.085, 101, 150],
    [0.086, 0.105, 151, 200],
    [0.106, 0.2, 201, 300],
  ],
  o3_1: [
    [0.125, 0.164, 101, 150],
    [0.165, 0.204, 151, 200],
    [0.205, 0.404, 201, 300],
    [0.405, 0.604, 301, 500],
  ],
  co: [
    [0, 4.4, 0, 50],
    [4.5, 9.4, 51, 100],
    [9.5, 12.4, 101, 150],
    [12.5, 15.4, 151, 200],
    [15.5, 30.4, 201, 300],
    [30.5, 50.4, 301, 500],
  ],
  so2: [
    [0, 35, 0, 50],
    [36, 75, 51, 100],
    [76, 185, 101, 150],
    [186, 304, 151, 200],
    [305, 604, 201, 300],
    [605, 1004, 301, 500],
  ],
  no2: [
    [0, 53, 0, 50],
    [54, 100, 51, 100],
    [101, 360, 101, 150],
    [361, 649, 151, 200],
    [650, 1249, 201, 300],
    [1250, 2049, 301, 500],
  ],
};
/** Decimal places the EPA truncates each concentration to before lookup. */
export const AQI_DIGITS: Record<Pollutant, number> = { pm25: 1, pm10: 0, o3_8: 3, o3_1: 3, co: 1, so2: 0, no2: 0 };

export function truncate(c: number, d: number) {
  const f = 10 ** d;
  return Math.floor(c * f + 1e-9) / f;
}

export type AqiResult = { aqi: number; c: number; bp: [number, number, number, number] | null; beyond: boolean; below: boolean };

export function aqiFor(p: Pollutant, raw: number): AqiResult {
  const c = truncate(Math.max(0, raw), AQI_DIGITS[p]);
  const tab = AQI_TABLE[p];
  if (c < tab[0][0]) return { aqi: NaN, c, bp: null, beyond: false, below: true };
  for (const bp of tab) {
    if (c >= bp[0] && c <= bp[1]) {
      const [cl, ch, il, ih] = bp;
      return { aqi: Math.round(((ih - il) / (ch - cl)) * (c - cl) + il), c, bp, beyond: false, below: false };
    }
  }
  // gaps between rows (e.g. 9.05 truncates away) cannot occur after truncation; above the table:
  const last = tab[tab.length - 1];
  if (c > last[1]) {
    // EPA: values above the top breakpoint are reported as beyond the AQI; extrapolate the last segment for information
    const [cl, ch, il, ih] = last;
    return { aqi: Math.round(((ih - il) / (ch - cl)) * (c - cl) + il), c, bp: last, beyond: true, below: false };
  }
  return { aqi: NaN, c, bp: null, beyond: false, below: false };
}

export const AQI_CATS = [
  { max: 50, key: "good", color: "#00e400" },
  { max: 100, key: "moderate", color: "#ffff00" },
  { max: 150, key: "usg", color: "#ff7e00" },
  { max: 200, key: "unhealthy", color: "#ff0000" },
  { max: 300, key: "veryUnhealthy", color: "#8f3f97" },
  { max: Infinity, key: "hazardous", color: "#7e0023" },
] as const;
export const aqiCat = (aqi: number) => AQI_CATS.find((c) => aqi <= c.max)!;

/* ------------------------------------------------------------ Streeter-Phelps ------------------------------------------------------------ */

/** Dissolved oxygen saturation in fresh water (mg/L), Benson and Krause equation as given in APHA Standard Methods. */
export function doSat(tC: number) {
  const T = tC + 273.15;
  return Math.exp(-139.34411 + 1.575701e5 / T - 6.642308e7 / T ** 2 + 1.2438e10 / T ** 3 - 8.621949e11 / T ** 4);
}

export type SpParams = { L0: number; D0: number; kd: number; ka: number };
/** Deficit D(t) (mg/L), t in days, rates in 1/day (base e). */
export function spDeficit(p: SpParams, t: number) {
  const { L0, D0, kd, ka } = p;
  if (Math.abs(ka - kd) < 1e-9) return (kd * L0 * t + D0) * Math.exp(-kd * t);
  return ((kd * L0) / (ka - kd)) * (Math.exp(-kd * t) - Math.exp(-ka * t)) + D0 * Math.exp(-ka * t);
}
export function spCritical(p: SpParams) {
  const { L0, D0, kd, ka } = p;
  let tc: number;
  if (Math.abs(ka - kd) < 1e-9) tc = (1 / kd) * (1 - D0 / L0);
  else tc = (1 / (ka - kd)) * Math.log((ka / kd) * (1 - (D0 * (ka - kd)) / (kd * L0)));
  if (!(tc > 0) || !Number.isFinite(tc)) tc = 0;
  return { tc, dc: spDeficit(p, tc) };
}

/* ------------------------------------------------------------ Arps decline ------------------------------------------------------------ */

/** Rate at time t: b = 0 exponential, 0 < b < 1 hyperbolic, b = 1 harmonic. Di nominal, per time unit. */
export function arpsQ(qi: number, di: number, b: number, t: number) {
  if (b < 1e-6) return qi * Math.exp(-di * t);
  return qi / (1 + b * di * t) ** (1 / b);
}
/** Cumulative volume from 0 to t, in rate-unit x time-unit. */
export function arpsNp(qi: number, di: number, b: number, t: number) {
  const q = arpsQ(qi, di, b, t);
  if (b < 1e-6) return (qi - q) / di;
  if (Math.abs(b - 1) < 1e-6) return (qi / di) * Math.log(qi / q);
  return (qi ** b / ((1 - b) * di)) * (qi ** (1 - b) - q ** (1 - b));
}
/** Time to reach rate qLim. */
export function arpsTimeTo(qi: number, di: number, b: number, qLim: number) {
  if (qLim >= qi) return 0;
  if (b < 1e-6) return Math.log(qi / qLim) / di;
  return ((qi / qLim) ** b - 1) / (b * di);
}
/** Effective decline per time unit from nominal. */
export function arpsEffective(di: number, b: number) {
  if (b < 1e-6) return 1 - Math.exp(-di);
  return 1 - (1 + b * di) ** (-1 / b);
}

function fitFixedB(t: number[], q: number[], b: number): { qi: number; di: number; sse: number } | null {
  const n = t.length;
  // linearised start: ln q (b=0) or q^-b linear in t
  const y = q.map((v) => (b < 1e-6 ? Math.log(v) : v ** -b));
  const mt = t.reduce((a, v) => a + v, 0) / n,
    my = y.reduce((a, v) => a + v, 0) / n;
  let sxy = 0,
    sxx = 0;
  for (let i = 0; i < n; i++) {
    sxy += (t[i] - mt) * (y[i] - my);
    sxx += (t[i] - mt) ** 2;
  }
  if (sxx === 0) return null;
  const slope = sxy / sxx,
    icpt = my - slope * mt;
  let qi: number, di: number;
  if (b < 1e-6) {
    qi = Math.exp(icpt);
    di = -slope;
  } else {
    if (icpt <= 0) return null;
    qi = icpt ** (-1 / b);
    di = slope / (icpt * b);
  }
  if (!(qi > 0) || !(di > 0)) return null;
  // Gauss-Newton refinement on (ln qi, ln di), minimising squared error in q
  let lq = Math.log(qi),
    ld = Math.log(di);
  const sse = (a: number, d: number) => t.reduce((s, ti, i) => s + (arpsQ(Math.exp(a), Math.exp(d), b, ti) - q[i]) ** 2, 0);
  let cur = sse(lq, ld);
  for (let it = 0; it < 60; it++) {
    let a11 = 0,
      a12 = 0,
      a22 = 0,
      g1 = 0,
      g2 = 0;
    for (let i = 0; i < n; i++) {
      const Qi = Math.exp(lq),
        Di = Math.exp(ld);
      const f = arpsQ(Qi, Di, b, t[i]);
      const r = q[i] - f;
      const dq = f; // d f / d ln qi
      const dd = b < 1e-6 ? -f * Di * t[i] : -f * (Di * t[i]) / (1 + b * Di * t[i]); // d f / d ln di
      a11 += dq * dq;
      a12 += dq * dd;
      a22 += dd * dd;
      g1 += dq * r;
      g2 += dd * r;
    }
    const det = a11 * a22 - a12 * a12;
    if (Math.abs(det) < 1e-300) break;
    let s1 = (a22 * g1 - a12 * g2) / det,
      s2 = (a11 * g2 - a12 * g1) / det;
    let step = 1;
    let next = sse(lq + s1, ld + s2);
    while (next > cur && step > 1e-4) {
      step /= 2;
      next = sse(lq + s1 * step, ld + s2 * step);
    }
    if (next > cur) break;
    s1 *= step;
    s2 *= step;
    lq += s1;
    ld += s2;
    const done = Math.abs(cur - next) <= 1e-12 * cur;
    cur = next;
    if (done) break;
  }
  return { qi: Math.exp(lq), di: Math.exp(ld), sse: cur };
}

/** Fit qi, Di (and b in [0, bMax] when b is null) to rate-time data by least squares on rate. */
export function arpsFit(t: number[], q: number[], b: number | null, bMax = 1) {
  const pts = t.map((ti, i) => [ti, q[i]] as const).filter(([a, v]) => Number.isFinite(a) && v > 0);
  const tt = pts.map((p) => p[0]),
    qq = pts.map((p) => p[1]);
  if (tt.length < 3) return null;
  let best: { qi: number; di: number; b: number; sse: number } | null = null;
  const bs = b === null ? Array.from({ length: Math.round(bMax * 100) + 1 }, (_, i) => i / 100) : [b];
  for (const bb of bs) {
    const r = fitFixedB(tt, qq, bb);
    if (r && (!best || r.sse < best.sse)) best = { ...r, b: bb };
  }
  if (!best) return null;
  const mq = qq.reduce((a, v) => a + v, 0) / qq.length;
  const sst = qq.reduce((a, v) => a + (v - mq) ** 2, 0);
  return { ...best, r2: sst > 0 ? 1 - best.sse / sst : 1, n: tt.length };
}

/* ------------------------------------------------------------ ship stability ------------------------------------------------------------ */

export type Weight = { name: string; w: number; kg: number };
export type Tank = { name: string; l: number; b: number; rho: number };

/** Combined KG of a list of weights (tonnes, m). */
export function combinedKg(items: Weight[]) {
  const W = items.reduce((a, x) => a + x.w, 0);
  const M = items.reduce((a, x) => a + x.w * x.kg, 0);
  return { W, kg: W ? M / W : NaN, moment: M };
}
/** Free surface correction (m) for rectangular tanks: sum rho_t * l b^3 / 12 divided by displacement (t). */
export function freeSurface(tanks: Tank[], disp: number) {
  return tanks.reduce((a, k) => a + (k.rho * k.l * k.b ** 3) / 12, 0) / disp;
}
/** GZ by the wall-sided formula (valid while the deck edge stays out of the water and the bilge stays in). */
export const gzWallSided = (gm: number, bm: number, phi: number) => Math.sin(phi) * (gm + 0.5 * bm * Math.tan(phi) ** 2);
export const gzSmall = (gm: number, phi: number) => gm * Math.sin(phi);

/* ------------------------------------------------------------ pharmacokinetics ------------------------------------------------------------ */

export type PkRoute = "iv" | "oral" | "infusion";
export type PkParams = {
  route: PkRoute;
  dose: number; // mg
  v: number; // L
  k: number; // 1/h elimination
  ka: number; // 1/h absorption (oral)
  f: number; // bioavailability 0..1 (oral)
  tinf: number; // h infusion duration
  tau: number; // h dosing interval
  n: number; // number of doses
};

/** Concentration (mg/L) at t (h) from one dose given at time 0. */
export function pkSingle(p: PkParams, t: number) {
  if (t < 0) return 0;
  if (p.route === "iv") return (p.dose / p.v) * Math.exp(-p.k * t);
  if (p.route === "oral") {
    if (Math.abs(p.ka - p.k) < 1e-9) return ((p.f * p.dose * p.k) / p.v) * t * Math.exp(-p.k * t);
    return ((p.f * p.dose * p.ka) / (p.v * (p.ka - p.k))) * (Math.exp(-p.k * t) - Math.exp(-p.ka * t));
  }
  const r0 = p.dose / p.tinf;
  const cl = p.k * p.v;
  if (t <= p.tinf) return (r0 / cl) * (1 - Math.exp(-p.k * t));
  return (r0 / cl) * (1 - Math.exp(-p.k * p.tinf)) * Math.exp(-p.k * (t - p.tinf));
}
/** Superposition of n doses every tau hours. */
export function pkMulti(p: PkParams, t: number) {
  let c = 0;
  for (let i = 0; i < p.n; i++) {
    const td = t - i * p.tau;
    if (td < 0) break;
    c += pkSingle(p, td);
  }
  return c;
}
/** Steady-state descriptors for repeated dosing. */
export function pkSteady(p: PkParams) {
  const R = 1 / (1 - Math.exp(-p.k * p.tau));
  const cl = p.k * p.v;
  const fd = p.route === "oral" ? p.f * p.dose : p.dose;
  const cavg = fd / (cl * p.tau);
  let cmax: number, cmin: number, tmax: number;
  if (p.route === "iv") {
    cmax = (p.dose / p.v) * R;
    cmin = cmax * Math.exp(-p.k * p.tau);
    tmax = 0;
  } else if (p.route === "oral") {
    const Ra = 1 / (1 - Math.exp(-p.ka * p.tau));
    const css = (t: number) => ((p.f * p.dose * p.ka) / (p.v * (p.ka - p.k))) * (R * Math.exp(-p.k * t) - Ra * Math.exp(-p.ka * t));
    tmax = Math.log((p.ka * (1 - Math.exp(-p.k * p.tau))) / (p.k * (1 - Math.exp(-p.ka * p.tau)))) / (p.ka - p.k);
    cmax = css(tmax);
    cmin = css(p.tau);
  } else {
    const r0 = p.dose / p.tinf;
    cmax = ((r0 / cl) * (1 - Math.exp(-p.k * p.tinf))) / (1 - Math.exp(-p.k * p.tau));
    cmin = cmax * Math.exp(-p.k * (p.tau - p.tinf));
    tmax = p.tinf;
  }
  return { R, cavg, cmax, cmin, tmax };
}

/* ------------------------------------------------------------ planar arm ------------------------------------------------------------ */

/** Joint positions for link lengths and joint angles (rad, relative). */
export function fk(L: number[], th: number[]) {
  const pts: [number, number][] = [[0, 0]];
  let x = 0,
    y = 0,
    a = 0;
  for (let i = 0; i < L.length; i++) {
    a += th[i];
    x += L[i] * Math.cos(a);
    y += L[i] * Math.sin(a);
    pts.push([x, y]);
  }
  return { pts, phi: a };
}

/** Two-link IK. Returns null when the point is out of reach. elbowUp picks the negative theta2 solution. */
export function ik2(l1: number, l2: number, x: number, y: number, elbowUp: boolean): [number, number] | null {
  const c2 = (x * x + y * y - l1 * l1 - l2 * l2) / (2 * l1 * l2);
  if (c2 < -1 - 1e-12 || c2 > 1 + 1e-12) return null;
  const s2 = (elbowUp ? -1 : 1) * Math.sqrt(Math.max(0, 1 - c2 * c2));
  const t2 = Math.atan2(s2, Math.min(1, Math.max(-1, c2)));
  const t1 = Math.atan2(y, x) - Math.atan2(l2 * s2, l1 + l2 * Math.cos(t2));
  return [t1, t2];
}

/** Three-link IK with end-effector orientation phi: solve the wrist point with 2-link IK. */
export function ik3(L: number[], x: number, y: number, phi: number, elbowUp: boolean): [number, number, number] | null {
  const wx = x - L[2] * Math.cos(phi),
    wy = y - L[2] * Math.sin(phi);
  const s = ik2(L[0], L[1], wx, wy, elbowUp);
  if (!s) return null;
  return [s[0], s[1], phi - s[0] - s[1]];
}

/** Closest reachable point with free orientation for a 3-link arm: numeric damped least squares from a seed. */
export function ikDls(L: number[], th0: number[], x: number, y: number, iters = 80) {
  const th = th0.slice();
  for (let it = 0; it < iters; it++) {
    const { pts } = fk(L, th);
    const [ex, ey] = pts[pts.length - 1];
    const dx = x - ex,
      dy = y - ey;
    if (dx * dx + dy * dy < 1e-12) break;
    // Jacobian 2 x n
    const J: [number, number][] = [];
    let a = 0;
    const cum: number[] = [];
    for (let i = 0; i < L.length; i++) {
      a += th[i];
      cum.push(a);
    }
    for (let i = 0; i < L.length; i++) {
      let jx = 0,
        jy = 0;
      for (let k = i; k < L.length; k++) {
        jx -= L[k] * Math.sin(cum[k]);
        jy += L[k] * Math.cos(cum[k]);
      }
      J.push([jx, jy]);
    }
    // dth = J^T (J J^T + l^2 I)^-1 e
    const lam = 0.05 * L.reduce((s, v) => s + v, 0);
    let a11 = lam * lam,
      a12 = 0,
      a22 = lam * lam;
    for (const [jx, jy] of J) {
      a11 += jx * jx;
      a12 += jx * jy;
      a22 += jy * jy;
    }
    const det = a11 * a22 - a12 * a12;
    const v1 = (a22 * dx - a12 * dy) / det,
      v2 = (a11 * dy - a12 * dx) / det;
    for (let i = 0; i < L.length; i++) th[i] += J[i][0] * v1 + J[i][1] * v2;
  }
  return th;
}
