// Pure circuit math for the eng-electrical pack. Plain functions, SI units throughout, testable with node.
import { type C, type ESeries, cabs, cadd, carg, cdiv, cinv, cmul, cx, eNearest, eRange } from "./num";

const TAU = 2 * Math.PI;
export const par = (a: number, b: number) => (a * b) / (a + b);

/* ---------------------------------------------------------------- voltage divider ---------------------------------------------------------------- */

export type DividerPick = { r1: number; r2: number; vout: number; errPct: number; total: number };
/**
 * Best standard (R1 top, R2 bottom) pairs for vout/vin, optionally loaded by rl, with R1+R2 within [rMin, rMax].
 * For each R2 the ideal R1 is computed and its nearest preferred neighbours are tried.
 */
export function dividerSearch(vin: number, vout: number, series: ESeries, rMin: number, rMax: number, rl = Infinity, top = 12): DividerPick[] {
  const out: DividerPick[] = [];
  if (!(vin > 0) || !(vout > 0) || vout >= vin) return out;
  const k = vout / vin;
  for (const r2 of eRange(series, rMin * k * 0.5, rMax)) {
    const r2e = Number.isFinite(rl) ? par(r2, rl) : r2;
    const r1i = (r2e * (1 - k)) / k;
    if (!(r1i > 0)) continue;
    const n = eNearest(r1i, series);
    for (const r1 of new Set([n.below, n.above])) {
      if (!Number.isFinite(r1)) continue;
      const total = r1 + r2;
      if (total < rMin || total > rMax) continue;
      const v = (vin * r2e) / (r1 + r2e);
      out.push({ r1, r2, vout: v, errPct: ((v - vout) / vout) * 100, total });
    }
  }
  out.sort((a, b) => Math.abs(a.errPct) - Math.abs(b.errPct) || a.total - b.total);
  const seen = new Set<string>();
  return out.filter((p) => {
    const key = `${p.r1}|${p.r2}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  }).slice(0, top);
}

/* ---------------------------------------------------------------- combinations ---------------------------------------------------------------- */

export type Combo = { value: number; expr: string; parts: number[]; errPct: number; count: number };
/**
 * Find standard-value networks of 1 to 3 parts that approximate `target`. `seriesAdds` is true for resistors and
 * inductors (series adds), false for capacitors (parallel adds). Expressions use + for series and || for parallel.
 */
export function comboSearch(target: number, series: ESeries, seriesAdds: boolean, maxParts: 1 | 2 | 3 = 3, fmt: (v: number) => string = String): Combo[] {
  if (!(target > 0)) return [];
  const vals = eRange(series, target / 1000, target * 1000);
  // connection in series / in parallel, and their inverses (the part needed next to `a` to reach `t`)
  const ser = (a: number, b: number) => (seriesAdds ? a + b : par(a, b));
  const pl = (a: number, b: number) => (seriesAdds ? par(a, b) : a + b);
  const invSer = (t: number, a: number) => (seriesAdds ? t - a : 1 / (1 / t - 1 / a));
  const invPl = (t: number, a: number) => (seriesAdds ? 1 / (1 / t - 1 / a) : t - a);
  const S = " + ",
    P = " || ";
  const res: Combo[] = [];
  const push = (value: number, expr: string, parts: number[]) => res.push({ value, expr, parts, errPct: ((value - target) / target) * 100, count: parts.length });
  // nearest helper on the sorted list
  const near = (v: number) => {
    if (!(v > 0) || !Number.isFinite(v)) return [] as number[];
    let lo = 0,
      hi = vals.length - 1;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (vals[m] < v) lo = m + 1;
      else hi = m;
    }
    return [vals[lo - 1], vals[lo]].filter((x) => x !== undefined);
  };
  for (const v of near(target)) push(v, fmt(v), [v]);
  if (maxParts >= 2) {
    for (const a of vals) {
      for (const b of near(invSer(target, a))) if (b >= a) push(ser(a, b), `${fmt(a)}${S}${fmt(b)}`, [a, b]);
      for (const b of near(invPl(target, a))) if (b >= a) push(pl(a, b), `${fmt(a)}${P}${fmt(b)}`, [a, b]);
    }
  }
  if (maxParts >= 3) {
    const near3 = vals.filter((v) => v >= target / 30 && v <= target * 30);
    for (const a of near3) {
      for (const b of near3) {
        for (const c of near(invPl(invSer(target, a), b))) if (c >= b) push(ser(a, pl(b, c)), `${fmt(a)}${S}(${fmt(b)}${P}${fmt(c)})`, [a, b, c]);
        for (const c of near(invSer(invPl(target, a), b))) if (c >= b) push(pl(a, ser(b, c)), `${fmt(a)}${P}(${fmt(b)}${S}${fmt(c)})`, [a, b, c]);
        if (b >= a) {
          for (const c of near(invSer(target, ser(a, b)))) if (c >= b) push(ser(ser(a, b), c), [a, b, c].map(fmt).join(S), [a, b, c]);
          for (const c of near(invPl(target, pl(a, b)))) if (c >= b) push(pl(pl(a, b), c), [a, b, c].map(fmt).join(P), [a, b, c]);
        }
      }
    }
  }
  // best per part count, then overall
  res.sort((x, y) => Math.abs(x.errPct) - Math.abs(y.errPct) || x.count - y.count);
  const seen = new Set<string>();
  return res.filter((r) => (seen.has(r.expr) ? false : (seen.add(r.expr), true)));
}

/* ---------------------------------------------------------------- 555 ---------------------------------------------------------------- */

export function astable(r1: number, r2: number, c: number, diode = false) {
  const tH = Math.LN2 * (diode ? r1 : r1 + r2) * c;
  const tL = Math.LN2 * r2 * c;
  const T = tH + tL;
  return { tH, tL, T, f: 1 / T, duty: tH / T };
}
export const monostable = (r: number, c: number) => Math.log(3) * r * c;
/** R1, R2 for a target frequency and duty (0..1) with C. Without a diode duty must be > 0.5. */
export function astableDesign(f: number, duty: number, c: number, diode = false): { r1: number; r2: number } | null {
  const T = 1 / f;
  const tH = duty * T,
    tL = T - tH;
  const r2 = tL / (Math.LN2 * c);
  const r1 = diode ? tH / (Math.LN2 * c) : tH / (Math.LN2 * c) - r2;
  if (!(r1 > 0) || !(r2 > 0)) return null;
  return { r1, r2 };
}

/* ---------------------------------------------------------------- LED ---------------------------------------------------------------- */

export function ledResistor(vs: number, vf: number, iF: number, nSeries: number) {
  const vr = vs - vf * nSeries;
  const r = vr / iF;
  return { vr, r, pR: vr * iF };
}
/** Standard resistor power ratings (W). */
export const POWER_RATINGS = [0.125, 0.25, 0.5, 1, 2, 3, 5, 10];
export const ratingFor = (p: number, margin = 2) => POWER_RATINGS.find((w) => w >= p * margin) ?? NaN;

/* ---------------------------------------------------------------- filters ---------------------------------------------------------------- */

export type FilterKind = "rc-lp" | "rc-hp" | "rl-lp" | "rl-hp" | "rlc-bp" | "rlc-bs" | "rlc-lp" | "rlc-hp";
/** Transfer function H(jω) of a passive voltage divider filter driven by an ideal source, unloaded output. */
export function filterH(kind: FilterKind, R: number, L: number, Cap: number, f: number): C {
  const w = TAU * f;
  const zR = cx(R),
    zL = cx(0, w * L),
    zC = cx(0, -1 / (w * Cap));
  let num: C, tot: C;
  switch (kind) {
    case "rc-lp":
      num = zC;
      tot = cadd(zR, zC);
      break;
    case "rc-hp":
      num = zR;
      tot = cadd(zR, zC);
      break;
    case "rl-lp":
      num = zR;
      tot = cadd(zR, zL);
      break;
    case "rl-hp":
      num = zL;
      tot = cadd(zR, zL);
      break;
    case "rlc-bp":
      num = zR;
      tot = cadd(cadd(zR, zL), zC);
      break;
    case "rlc-bs":
      num = cadd(zL, zC);
      tot = cadd(cadd(zR, zL), zC);
      break;
    case "rlc-lp":
      num = zC;
      tot = cadd(cadd(zR, zL), zC);
      break;
    case "rlc-hp":
      num = zL;
      tot = cadd(cadd(zR, zL), zC);
      break;
  }
  return cdiv(num, tot);
}
/** Characteristic frequency (fc for first order, f0 for RLC) and Q for RLC. */
export function filterChar(kind: FilterKind, R: number, L: number, Cap: number) {
  if (kind.startsWith("rc-")) return { f0: 1 / (TAU * R * Cap), Q: NaN };
  if (kind.startsWith("rl-")) return { f0: R / (TAU * L), Q: NaN };
  const f0 = 1 / (TAU * Math.sqrt(L * Cap));
  return { f0, Q: Math.sqrt(L / Cap) / R };
}
/** Frequencies where |H| crosses `level` (linear) between fLo and fHi, found on a log grid and refined by bisection. */
export function crossings(h: (f: number) => number, level: number, fLo: number, fHi: number, n = 2000): number[] {
  const out: number[] = [];
  const g = (f: number) => h(f) - level;
  let pf = fLo,
    pv = g(fLo);
  for (let i = 1; i <= n; i++) {
    const f = fLo * (fHi / fLo) ** (i / n);
    const v = g(f);
    if (Number.isFinite(v) && Number.isFinite(pv) && Math.sign(v) !== Math.sign(pv) && v !== 0) {
      let a = pf,
        b = f;
      for (let k = 0; k < 60; k++) {
        const m = Math.sqrt(a * b);
        if (Math.sign(g(m)) === Math.sign(g(a))) a = m;
        else b = m;
      }
      out.push(Math.sqrt(a * b));
    }
    pf = f;
    pv = v;
  }
  return out;
}

/* ---------------------------------------------------------------- AC RLC ---------------------------------------------------------------- */

export function rlcImpedance(conn: "series" | "parallel", f: number, R: number | null, L: number | null, Cap: number | null): C {
  const w = TAU * f;
  const parts: C[] = [];
  if (R != null) parts.push(cx(R));
  if (L != null) parts.push(cx(0, w * L));
  if (Cap != null) parts.push(cx(0, -1 / (w * Cap)));
  if (!parts.length) return cx(NaN, NaN);
  if (conn === "series") return parts.reduce(cadd, cx(0));
  return cinv(parts.map(cinv).reduce(cadd, cx(0)));
}
/** Complex power from phasor V and I (RMS): S = V I*. */
export function power(V: C, I: C) {
  const S = cmul(V, { re: I.re, im: -I.im });
  return { P: S.re, Q: S.im, S: cabs(S), pf: S.re / cabs(S), angle: carg(S) };
}

/* ---------------------------------------------------------------- 3-phase & PFC ---------------------------------------------------------------- */

export function pfcKvar(P: number, pf1: number, pf2: number) {
  return P * (Math.tan(Math.acos(pf1)) - Math.tan(Math.acos(pf2)));
}
/** Capacitance per unit for Qc (var) at line voltage V and frequency f. */
export function pfcCap(Qc: number, V: number, f: number, system: "1ph" | "3ph-delta" | "3ph-star") {
  const w = TAU * f;
  if (system === "1ph") return Qc / (w * V * V);
  if (system === "3ph-delta") return Qc / 3 / (w * V * V);
  return Qc / (w * V * V); // star: Qc/3 per phase at V/√3
}
export function deltaToStar(zab: C, zbc: C, zca: C) {
  const s = cadd(cadd(zab, zbc), zca);
  return { za: cdiv(cmul(zab, zca), s), zb: cdiv(cmul(zab, zbc), s), zc: cdiv(cmul(zbc, zca), s) };
}
export function starToDelta(za: C, zb: C, zc: C) {
  const n = cadd(cadd(cmul(za, zb), cmul(zb, zc)), cmul(zc, za));
  return { zab: cdiv(n, zc), zbc: cdiv(n, za), zca: cdiv(n, zb) };
}

/* ---------------------------------------------------------------- conductors ---------------------------------------------------------------- */

/** Resistivity at 20 °C (Ω·m) and temperature coefficient (1/K), widely published values (IACS copper). */
export const METAL = { cu: { rho: 1.724e-8, alpha: 0.00393 }, al: { rho: 2.826e-8, alpha: 0.00403 } };
export const rhoAt = (m: keyof typeof METAL, T: number) => METAL[m].rho * (1 + METAL[m].alpha * (T - 20));
/** AWG diameter in mm. n = -3 for 0000 (4/0), -2 for 000, -1 for 00, 0 for 0. */
export const awgDiameter = (n: number) => 0.127 * 92 ** ((36 - n) / 39);
export const areaMm2 = (dMm: number) => (Math.PI * dMm * dMm) / 4;
/** IEC 60228 nominal cross-sections, mm². */
export const MM2 = [0.5, 0.75, 1, 1.5, 2.5, 4, 6, 10, 16, 25, 35, 50, 70, 95, 120, 150, 185, 240, 300, 400, 500, 630, 800, 1000];
/** Imperial Standard Wire Gauge diameters (inches), gauges 7/0 .. 50. Index 0 = 7/0, index 7 = gauge 1. */
export const SWG_IN = [0.5, 0.464, 0.432, 0.4, 0.372, 0.348, 0.324, 0.3, 0.276, 0.252, 0.232, 0.212, 0.192, 0.176, 0.16, 0.144, 0.128, 0.116, 0.104, 0.092, 0.08, 0.072, 0.064, 0.056, 0.048, 0.04, 0.036, 0.032, 0.028, 0.024, 0.022, 0.02, 0.018, 0.0164, 0.0148, 0.0136, 0.0124, 0.0116, 0.0108, 0.01, 0.0092, 0.0084, 0.0076, 0.0068, 0.006, 0.0052, 0.0048, 0.0044, 0.004, 0.0036, 0.0032, 0.0028, 0.0024, 0.002, 0.0016, 0.0012, 0.001];
export const swgName = (i: number) => (i < 7 ? `${7 - i}/0` : String(i - 6));
export const awgName = (n: number) => (n < 0 ? `${1 - n}/0` : n === 0 ? "1/0" : String(n));
// note: awgName(-3) = "4/0", -2 = "3/0", -1 = "2/0", 0 = "1/0"

/** Voltage drop. k = 2 for DC / single phase (out and back), √3 for three-phase line-to-line. r, x in Ω/m. */
export function vdrop(system: "dc" | "1ph" | "3ph", I: number, len: number, r: number, x: number, pf: number) {
  const k = system === "3ph" ? Math.sqrt(3) : 2;
  const cos = system === "dc" ? 1 : pf;
  const sin = system === "dc" ? 0 : Math.sqrt(Math.max(0, 1 - pf * pf));
  return k * I * len * (r * cos + x * sin);
}

/* ---------------------------------------------------------------- Smith chart / matching ---------------------------------------------------------------- */

export const gammaOf = (z: C, z0: number) => cdiv(cadd(z, cx(-z0)), cadd(z, cx(z0)));
export const zOfGamma = (g: C, z0: number) => cmul(cx(z0), cdiv(cadd(cx(1), g), cadd(cx(1), { re: -g.re, im: -g.im })));
/** Input impedance of a lossless line of electrical length bl (radians) terminated in zl. */
export function zin(zl: C, z0: number, bl: number): C {
  const t = Math.tan(bl);
  return cmul(cx(z0), cdiv(cadd(zl, cx(0, z0 * t)), cadd(cx(z0), cmul(cx(0, t), zl))));
}
export type LSolution = { topology: "shunt-first" | "series-first"; X: number; B: number };
/** Two-element L matching network (Pozar 5.1). X is the series reactance (Ω), B the shunt susceptance (S). */
export function lMatch(zl: C, z0: number): LSolution[] {
  const { re: R, im: X } = zl;
  const out: LSolution[] = [];
  if (R > z0) {
    // shunt element at the load, series element toward the source
    const root = Math.sqrt(R / z0) * Math.sqrt(R * R + X * X - z0 * R);
    for (const s of [1, -1]) {
      const B = (X + s * root) / (R * R + X * X);
      const Xs = 1 / B + (X * z0) / R - z0 / (B * R);
      out.push({ topology: "shunt-first", X: Xs, B });
    }
  }
  if (Math.abs(R - z0) < 1e-9 * z0) out.push({ topology: "series-first", X: -X, B: 0 });
  else if (R < z0) {
    // series element at the load, shunt element toward the source
    for (const s of [1, -1]) {
      const Xs = s * Math.sqrt(R * (z0 - R)) - X;
      const B = (s * Math.sqrt((z0 - R) / R)) / z0;
      out.push({ topology: "series-first", X: Xs, B });
    }
  }
  return out;
}
export type StubSolution = { d: number; open: number; short: number; B: number };
/** Single shunt stub (Pozar 5.2). Distances in wavelengths from the load; stub lengths in wavelengths. */
export function stubMatch(zl: C, z0: number): StubSolution[] {
  const { re: R, im: X } = zl;
  const ts: number[] = [];
  if (Math.abs(R - z0) < 1e-12 * z0) ts.push(-X / (2 * z0));
  else {
    const root = Math.sqrt((R * ((z0 - R) ** 2 + X * X)) / z0);
    ts.push((X + root) / (R - z0), (X - root) / (R - z0));
  }
  const wrap = (v: number) => ((v % 0.5) + 0.5) % 0.5;
  return ts.map((t) => {
    const d = t >= 0 ? Math.atan(t) / TAU : (Math.PI + Math.atan(t)) / TAU;
    const B = (R * R * t - (z0 - X * t) * (X + z0 * t)) / (z0 * (R * R + (X + z0 * t) ** 2));
    const open = wrap(-Math.atan(B * z0) / TAU);
    const short = wrap(Math.atan(1 / (B * z0)) / TAU);
    return { d, open, short, B };
  });
}
