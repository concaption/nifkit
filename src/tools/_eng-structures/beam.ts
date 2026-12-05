// Euler-Bernoulli beam solver by the direct stiffness method (2 DOF per node: v up, theta counterclockwise).
// Works for any support layout: simply supported, cantilever, propped, fixed, continuous, overhanging, and
// internal hinges (moment releases, which split the rotation DOF). All inputs in SI base units (m, N, N*m, N/m, Pa, m^4).
// Loads: P > 0 acts downward, w > 0 acts downward, applied couple M > 0 is counterclockwise.
// Internal sign convention: shear V positive when the left-of-cut resultant acts upward; sagging moment positive.

export type SupportType = "pin" | "roller" | "fixed" | "hinge" | "spring";
export type Support = { type: SupportType; x: number; k?: number };
export type Load =
  | { type: "point"; x: number; P: number }
  | { type: "moment"; x: number; M: number }
  | { type: "dist"; a: number; b: number; w1: number; w2: number };

export type Reaction = { x: number; type: SupportType; R: number; M: number };
export type BeamResult = {
  ok: true;
  reactions: Reaction[];
  /** Diagram polylines, with doubled points at discontinuities. */
  V: [number, number][];
  M: [number, number][];
  defl: [number, number][];
  slope: [number, number][];
  maxV: { x: number; v: number };
  maxM: { x: number; v: number };
  minM: { x: number; v: number };
  maxD: { x: number; v: number };
  maxS: { x: number; v: number };
  /** Static indeterminacy: unknown reactions - 2 equations - hinge equations. */
  degree: number;
  /** x values where V crosses zero (local moment extremes). */
  zeroShear: number[];
  momentAt: (x: number, side?: -1 | 1) => number;
  shearAt: (x: number, side?: -1 | 1) => number;
  deflAt: (x: number) => number;
};
export type BeamError = { ok: false; error: "length" | "unstable" | "range" };

const EPS = 1e-9;

/** Resultant and centroid of a linear distributed load restricted to [a, c]. */
function distPart(a: number, b: number, w1: number, w2: number, c: number) {
  const k = b > a ? (w2 - w1) / (b - a) : 0;
  const d = Math.max(0, Math.min(c, b) - a);
  const F = w1 * d + (k * d * d) / 2;
  const mom = (w1 * d * d) / 2 + (k * d * d * d) / 3; // first moment about a
  return { F, xbar: F !== 0 ? a + mom / F : a + d / 2, d };
}

/** Shear and moment at x from statics, given all loads and reactions. side -1 = just left of x, +1 = just right. */
function internal(x: number, side: -1 | 1, loads: Load[], reactions: Reaction[]) {
  let V = 0, M = 0;
  const inc = (xi: number) => (side < 0 ? xi < x - EPS : xi <= x + EPS);
  for (const r of reactions) {
    if (!inc(r.x)) continue;
    V += r.R;
    M += r.R * (x - r.x) - r.M;
  }
  for (const l of loads) {
    if (l.type === "point") {
      if (!inc(l.x)) continue;
      V -= l.P;
      M -= l.P * (x - l.x);
    } else if (l.type === "moment") {
      if (!inc(l.x)) continue;
      M -= l.M;
    } else {
      if (x <= l.a) continue;
      const { F, xbar } = distPart(l.a, l.b, l.w1, l.w2, x);
      V -= F;
      M -= F * (x - xbar);
    }
  }
  return { V, M };
}

/** Banded symmetric solve (Gaussian elimination without pivoting). Returns null if singular. */
function solveBanded(A: Float64Array, b: Float64Array, n: number, bw: number): Float64Array | null {
  let scale = 0;
  for (let i = 0; i < n; i++) scale = Math.max(scale, Math.abs(A[i * n + i]));
  for (let k = 0; k < n; k++) {
    const piv = A[k * n + k];
    if (!(Math.abs(piv) > scale * 1e-11)) return null;
    const iEnd = Math.min(n - 1, k + bw);
    for (let i = k + 1; i <= iEnd; i++) {
      const f = A[i * n + k] / piv;
      if (f === 0) continue;
      for (let j = k; j <= iEnd; j++) A[i * n + j] -= f * A[k * n + j];
      b[i] -= f * b[k];
    }
  }
  const x = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) {
    let s = b[i];
    const jEnd = Math.min(n - 1, i + bw);
    for (let j = i + 1; j <= jEnd; j++) s -= A[i * n + j] * x[j];
    x[i] = s / A[i * n + i];
  }
  return x;
}

export function solveBeam(L: number, EI: number, supports: Support[], loads: Load[], meshTarget = 240): BeamResult | BeamError {
  if (!(L > 0) || !(EI > 0)) return { ok: false, error: "length" };
  for (const s of supports) if (s.x < -EPS || s.x > L + EPS) return { ok: false, error: "range" };
  for (const l of loads) {
    if (l.type === "dist") {
      if (l.a < -EPS || l.b > L + EPS || l.b <= l.a) return { ok: false, error: "range" };
    } else if (l.x < -EPS || l.x > L + EPS) return { ok: false, error: "range" };
  }
  // Key points, then a fine mesh between them.
  const keys = new Set<number>([0, L]);
  const snap = (v: number) => Math.min(L, Math.max(0, +v.toPrecision(12)));
  supports.forEach((s) => keys.add(snap(s.x)));
  loads.forEach((l) => (l.type === "dist" ? (keys.add(snap(l.a)), keys.add(snap(l.b))) : keys.add(snap(l.x))));
  const ks = [...keys].sort((a, b) => a - b).filter((v, i, arr) => i === 0 || v - arr[i - 1] > L * 1e-9);
  const xs: number[] = [];
  for (let i = 0; i < ks.length - 1; i++) {
    const n = Math.max(1, Math.round((meshTarget * (ks[i + 1] - ks[i])) / L));
    for (let j = 0; j < n; j++) xs.push(ks[i] + ((ks[i + 1] - ks[i]) * j) / n);
  }
  xs.push(L);
  const nn = xs.length;
  const nodeAt = (x: number) => {
    let best = 0;
    for (let i = 1; i < nn; i++) if (Math.abs(xs[i] - x) < Math.abs(xs[best] - x)) best = i;
    return best;
  };
  const hingeNodes = new Set(supports.filter((s) => s.type === "hinge").map((s) => nodeAt(s.x)).filter((i) => i > 0 && i < nn - 1));

  // DOF map: v[i], thL[i] (rotation used by element on the left), thR[i] (by element on the right).
  const dv: number[] = [], dl: number[] = [], dr: number[] = [];
  let nd = 0;
  for (let i = 0; i < nn; i++) {
    dv[i] = nd++;
    dl[i] = nd++;
    dr[i] = hingeNodes.has(i) ? nd++ : dl[i];
  }
  const K = new Float64Array(nd * nd);
  const F = new Float64Array(nd);
  for (let e = 0; e < nn - 1; e++) {
    const l = xs[e + 1] - xs[e];
    const c = EI / l ** 3;
    const map = [dv[e], dr[e], dv[e + 1], dl[e + 1]];
    const k = [
      [12, 6 * l, -12, 6 * l],
      [6 * l, 4 * l * l, -6 * l, 2 * l * l],
      [-12, -6 * l, 12, -6 * l],
      [6 * l, 2 * l * l, -6 * l, 4 * l * l],
    ];
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) K[map[i] * nd + map[j]] += c * k[i][j];
    // Distributed loads on this element (linear within the element, since load ends are mesh nodes).
    const xm = (xs[e] + xs[e + 1]) / 2;
    for (const ld of loads) {
      if (ld.type !== "dist" || xm < ld.a || xm > ld.b) continue;
      const wAt = (x: number) => ld.w1 + ((ld.w2 - ld.w1) * (x - ld.a)) / (ld.b - ld.a);
      const wa = wAt(xs[e]), wb = wAt(xs[e + 1]);
      F[map[0]] -= ((7 * wa + 3 * wb) * l) / 20;
      F[map[1]] -= ((3 * wa + 2 * wb) * l * l) / 60;
      F[map[2]] -= ((3 * wa + 7 * wb) * l) / 20;
      F[map[3]] += ((2 * wa + 3 * wb) * l * l) / 60;
    }
  }
  for (const ld of loads) {
    if (ld.type === "point") F[dv[nodeAt(ld.x)]] -= ld.P;
    else if (ld.type === "moment") F[dr[nodeAt(ld.x)]] += ld.M;
  }
  // Supports.
  const fixedDof = new Set<number>();
  for (const s of supports) {
    const i = nodeAt(s.x);
    if (s.type === "pin" || s.type === "roller") fixedDof.add(dv[i]);
    else if (s.type === "fixed") {
      fixedDof.add(dv[i]);
      fixedDof.add(dl[i]);
      fixedDof.add(dr[i]);
    } else if (s.type === "spring" && (s.k ?? 0) > 0) K[dv[i] * nd + dv[i]] += s.k!;
  }
  const free: number[] = [];
  for (let d = 0; d < nd; d++) if (!fixedDof.has(d)) free.push(d);
  const nf = free.length;
  const Kf = new Float64Array(nf * nf);
  const Ff = new Float64Array(nf);
  for (let a = 0; a < nf; a++) {
    Ff[a] = F[free[a]];
    const lo = Math.max(0, a - 6), hi = Math.min(nf - 1, a + 6);
    for (let b = lo; b <= hi; b++) Kf[a * nf + b] = K[free[a] * nd + free[b]];
  }
  const sol = nf ? solveBanded(Kf, Ff, nf, 6) : new Float64Array(0);
  if (!sol) return { ok: false, error: "unstable" };
  const d = new Float64Array(nd);
  free.forEach((g, a) => (d[g] = sol[a]));
  const reactAt = (dof: number) => {
    let s = -F[dof];
    for (let j = 0; j < nd; j++) s += K[dof * nd + j] * d[j];
    return s;
  };
  const reactions: Reaction[] = [];
  for (const s of supports) {
    const i = nodeAt(s.x);
    if (s.type === "hinge") continue;
    if (s.type === "spring") {
      reactions.push({ x: xs[i], type: s.type, R: -(s.k ?? 0) * d[dv[i]], M: 0 });
      continue;
    }
    const R = reactAt(dv[i]);
    const M = s.type === "fixed" ? reactAt(dl[i]) + (dr[i] !== dl[i] ? reactAt(dr[i]) : 0) : 0;
    reactions.push({ x: xs[i], type: s.type, R, M });
  }
  // Merge duplicates at the same location (e.g. two supports on one node) to avoid double counting.
  const seen = new Map<string, Reaction>();
  const merged: Reaction[] = [];
  for (const r of reactions) {
    const key = r.x.toFixed(9) + r.type;
    if (seen.has(key)) continue;
    seen.set(key, r);
    merged.push(r);
  }

  // Diagrams.
  const V: [number, number][] = [], M: [number, number][] = [], defl: [number, number][] = [], slope: [number, number][] = [];
  const keySet = new Set(ks.map((k) => nodeAt(k)));
  for (let i = 0; i < nn; i++) {
    const x = xs[i];
    if (keySet.has(i)) {
      const a = internal(x, -1, loads, merged), b = internal(x, 1, loads, merged);
      if (i > 0) {
        V.push([x, a.V]);
        M.push([x, a.M]);
      }
      if (i < nn - 1) {
        V.push([x, b.V]);
        M.push([x, b.M]);
      }
      if (i === nn - 1 && i === 0) V.push([x, b.V]);
    } else {
      const r = internal(x, 1, loads, merged);
      V.push([x, r.V]);
      M.push([x, r.M]);
    }
    defl.push([x, d[dv[i]]]);
    if (dl[i] !== dr[i]) {
      slope.push([x, d[dl[i]]]);
      slope.push([x, d[dr[i]]]);
    } else slope.push([x, d[dl[i]]]);
  }
  // Exact ends: clean round-off at free ends.
  const tol = (arr: [number, number][]) => Math.max(1e-12, ...arr.map((p) => Math.abs(p[1]))) * 1e-9;
  const tv = tol(V), tm = tol(M);
  V.forEach((p) => Math.abs(p[1]) < tv && (p[1] = 0));
  M.forEach((p) => Math.abs(p[1]) < tm && (p[1] = 0));

  const ext = (arr: [number, number][], pick: (v: number) => number) => {
    let best = arr[0];
    for (const p of arr) if (pick(p[1]) > pick(best[1]) + 1e-12 * Math.abs(best[1] || 1)) best = p;
    return { x: best[0], v: best[1] };
  };
  // Refine moment extremes inside distributed loads (zero shear points).
  const zeroShear: number[] = [];
  for (let i = 1; i < V.length; i++) {
    const [x0, v0] = V[i - 1], [x1, v1] = V[i];
    if (x1 > x0 && v0 * v1 < 0) {
      let lo = x0, hi = x1;
      for (let k = 0; k < 50; k++) {
        const mid = (lo + hi) / 2;
        const vm = internal(mid, 1, loads, merged).V;
        if (vm * v0 > 0) lo = mid;
        else hi = mid;
      }
      const xz = (lo + hi) / 2;
      zeroShear.push(xz);
      const mz = internal(xz, 1, loads, merged).M;
      // insert exact point
      let j = M.findIndex((p) => p[0] > xz);
      if (j < 0) j = M.length;
      M.splice(j, 0, [xz, mz]);
    }
  }
  const maxM = ext(M, (v) => v), minM = ext(M, (v) => -v);
  const maxV = ext(V, (v) => Math.abs(v));
  const maxD = ext(defl, (v) => Math.abs(v));
  const maxS = ext(slope, (v) => Math.abs(v));

  const unknowns = supports.reduce((s, x) => s + (x.type === "fixed" ? 2 : x.type === "pin" || x.type === "roller" || x.type === "spring" ? 1 : 0), 0);
  const degree = unknowns - 2 - hingeNodes.size;

  const deflAt = (x: number) => {
    // Hermite interpolation inside the element containing x.
    let e = 0;
    while (e < nn - 2 && xs[e + 1] < x) e++;
    const l = xs[e + 1] - xs[e];
    const t = Math.min(1, Math.max(0, (x - xs[e]) / l));
    const h1 = 1 - 3 * t * t + 2 * t ** 3, h2 = l * (t - 2 * t * t + t ** 3), h3 = 3 * t * t - 2 * t ** 3, h4 = l * (-t * t + t ** 3);
    return h1 * d[dv[e]] + h2 * d[dr[e]] + h3 * d[dv[e + 1]] + h4 * d[dl[e + 1]];
  };
  return {
    ok: true,
    reactions: merged,
    V,
    M,
    defl,
    slope,
    maxV,
    maxM,
    minM,
    maxD,
    maxS,
    degree,
    zeroShear,
    momentAt: (x, side = 1) => internal(x, side, loads, merged).M,
    shearAt: (x, side = 1) => internal(x, side, loads, merged).V,
    deflAt,
  };
}

/** Resultant of a load (force, downward positive) and its line of action, for hand-calc steps. */
export function resultant(l: Load): { F: number; x: number } | null {
  if (l.type === "point") return { F: l.P, x: l.x };
  if (l.type === "dist") {
    const r = distPart(l.a, l.b, l.w1, l.w2, l.b);
    return { F: r.F, x: r.xbar };
  }
  return null;
}
