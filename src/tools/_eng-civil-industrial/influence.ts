// Influence lines for statically determinate beams on two supports (simply supported or with overhangs),
// by statics (Muller-Breslau shapes come out the same). A unit downward load at position s; the beam runs
// from 0 to L with supports at xA < xB. Quantities: reactions, shear and moment at a section x.
// Moving loads: a train of point loads (fixed spacing, either direction) and a uniform load of given length.

export type Qty = "RA" | "RB" | "V" | "M";
export type Beam = { L: number; xA: number; xB: number };

/** Influence ordinate of quantity q (section at x) for a unit downward load at s. */
export function ordinate(b: Beam, q: Qty, x: number, s: number): number {
  const span = b.xB - b.xA;
  const RA = (b.xB - s) / span, RB = (s - b.xA) / span;
  if (q === "RA") return RA;
  if (q === "RB") return RB;
  // Forces on the part left of the cut (x - 0); up positive, load is -1.
  const eps = 1e-12;
  if (q === "V") {
    let v = 0;
    if (b.xA < x - eps) v += RA;
    if (b.xB < x - eps) v += RB;
    if (s < x) v -= 1;
    return v;
  }
  let m = 0;
  if (b.xA < x) m += RA * (x - b.xA);
  if (b.xB < x) m += RB * (x - b.xB);
  if (s < x) m -= x - s;
  return m;
}

/** Breakpoints where the (piecewise linear) influence line changes slope or jumps. */
export function breakpoints(b: Beam, x: number): number[] {
  return [...new Set([0, b.L, b.xA, b.xB, x].filter((v) => v >= 0 && v <= b.L))].sort((p, q) => p - q);
}

/** Sampled influence line, with the jump at the section drawn as a vertical step. */
export function ilPoints(b: Beam, q: Qty, x: number): [number, number][] {
  const out: [number, number][] = [];
  for (const p of breakpoints(b, x)) {
    const dl = Math.max(1e-9, b.L * 1e-9);
    if (p > 0) out.push([p, ordinate(b, q, x, p - dl)]);
    if (p < b.L) out.push([p, ordinate(b, q, x, p + dl)]);
  }
  return out;
}

export type PointLoad = { P: number; offset: number }; // offset from the lead load (>= 0)
export type TrainResult = { value: number; lead: number; reversed: boolean; ordinates: number[] };

/** Effect of the train with its first load at `lead` (loads off the beam ignored). */
export function trainEffect(b: Beam, q: Qty, x: number, loads: PointLoad[], lead: number, reversed: boolean): { value: number; ordinates: number[] } {
  let v = 0;
  const ords: number[] = [];
  for (const l of loads) {
    const s = reversed ? lead - l.offset : lead + l.offset;
    if (s < -1e-9 || s > b.L + 1e-9) {
      ords.push(NaN);
      continue;
    }
    // at the section itself use the side that gives the larger magnitude in the chosen sense later; take limit from both sides
    const o = ordinate(b, q, x, Math.min(b.L, Math.max(0, s)));
    ords.push(o);
    v += l.P * o;
  }
  return { value: v, ordinates: ords };
}

/** Maximum (sense = 1) or minimum (sense = -1) effect of a point-load train. Exact for piecewise linear lines. */
export function trainExtreme(b: Beam, q: Qty, x: number, loads: PointLoad[], sense: 1 | -1): TrainResult {
  const bps = breakpoints(b, x);
  const dl = Math.max(1e-7, b.L * 1e-9);
  let best: TrainResult = { value: 0, lead: 0, reversed: false, ordinates: loads.map(() => NaN) };
  let bestScore = -Infinity;
  for (const reversed of [false, true]) {
    for (const l of loads) {
      for (const p of bps) {
        for (const d of [-dl, 0, dl]) {
          const s = p + d;
          const lead = reversed ? s + l.offset : s - l.offset;
          const r = trainEffect(b, q, x, loads, lead, reversed);
          const score = sense * r.value;
          if (score > bestScore + 1e-12) {
            bestScore = score;
            best = { value: r.value, lead, reversed, ordinates: r.ordinates };
          }
        }
      }
    }
  }
  return best;
}

/** Integral of the influence line over [a, c] (exact: trapezoids between breakpoints). */
export function ilArea(b: Beam, q: Qty, x: number, a: number, c: number): number {
  const lo = Math.max(0, Math.min(a, c)), hi = Math.min(b.L, Math.max(a, c));
  if (hi <= lo) return 0;
  const pts = [lo, ...breakpoints(b, x).filter((p) => p > lo && p < hi), hi];
  const dl = Math.max(1e-9, b.L * 1e-12);
  let A = 0;
  for (let k = 0; k < pts.length - 1; k++) {
    const p0 = pts[k], p1 = pts[k + 1];
    A += ((ordinate(b, q, x, p0 + dl) + ordinate(b, q, x, p1 - dl)) / 2) * (p1 - p0);
  }
  return A;
}

export type UdlResult = { value: number; start: number; end: number };
/**
 * Extreme effect of a uniform load w of length len (len <= 0 means "any length": load every part of the
 * line with the chosen sign). For fixed length, the window integral is piecewise quadratic in the start
 * position; scanning breakpoints plus a fine grid and refining finds the extreme.
 */
export function udlExtreme(b: Beam, q: Qty, x: number, w: number, len: number, sense: 1 | -1): UdlResult {
  if (w === 0) return { value: 0, start: 0, end: 0 };
  if (len <= 0 || len >= 1e9) {
    // fill all regions where w * ordinate has the chosen sense (exact: linear pieces split at zero crossings)
    const bps = breakpoints(b, x);
    const dl = Math.max(1e-9, b.L * 1e-12);
    let v = 0;
    let first = Infinity, last = -Infinity;
    for (let k = 0; k < bps.length - 1; k++) {
      const p0 = bps[k], p1 = bps[k + 1];
      const y0 = w * ordinate(b, q, x, p0 + dl), y1 = w * ordinate(b, q, x, p1 - dl);
      const add = (a: number, c: number, ya: number, yc: number) => {
        const area = ((ya + yc) / 2) * (c - a);
        if (sense * area > 0) {
          v += area;
          first = Math.min(first, a);
          last = Math.max(last, c);
        }
      };
      if (y0 * y1 < 0) {
        const z = p0 + ((p1 - p0) * y0) / (y0 - y1);
        add(p0, z, y0, 0);
        add(z, p1, 0, y1);
      } else add(p0, p1, y0, y1);
    }
    return { value: v, start: Number.isFinite(first) ? first : 0, end: Number.isFinite(last) ? last : 0 };
  }
  const L = Math.min(len, b.L);
  const f = (s0: number) => w * ilArea(b, q, x, s0, s0 + L);
  const cands = new Set<number>();
  for (const p of breakpoints(b, x)) {
    cands.add(p);
    cands.add(p - L);
  }
  const N = 400;
  for (let k = 0; k <= N; k++) cands.add(-L + ((b.L + L) * k) / N);
  let bestS = 0, bestV = -Infinity;
  for (const s0 of cands) {
    if (s0 < -L || s0 > b.L) continue;
    const v = sense * f(s0);
    if (v > bestV) {
      bestV = v;
      bestS = s0;
    }
  }
  // golden-section refine around the best grid point
  let lo = Math.max(-L, bestS - (b.L + L) / N), hi = Math.min(b.L, bestS + (b.L + L) / N);
  for (let k = 0; k < 60; k++) {
    const m1 = lo + (hi - lo) * 0.382, m2 = lo + (hi - lo) * 0.618;
    if (sense * f(m1) > sense * f(m2)) hi = m2;
    else lo = m1;
  }
  const sr = (lo + hi) / 2;
  if (sense * f(sr) > bestV) bestS = sr;
  return { value: f(bestS), start: Math.max(0, bestS), end: Math.min(b.L, bestS + L) };
}

/** Envelope of max/min moment and shear along the beam for the train plus UDL. */
export function envelope(b: Beam, loads: PointLoad[], w: number, len: number, n = 120) {
  const xs: number[] = [];
  for (let k = 0; k <= n; k++) xs.push((b.L * k) / n);
  for (const p of [b.xA, b.xB]) if (!xs.includes(p)) xs.push(p);
  xs.sort((p, q) => p - q);
  return xs.map((x) => {
    const mx = trainExtreme(b, "M", x, loads, 1).value + (w ? udlExtreme(b, "M", x, w, len, 1).value : 0);
    const mn = trainExtreme(b, "M", x, loads, -1).value + (w ? udlExtreme(b, "M", x, w, len, -1).value : 0);
    const vx = trainExtreme(b, "V", x, loads, 1).value + (w ? udlExtreme(b, "V", x, w, len, 1).value : 0);
    const vn = trainExtreme(b, "V", x, loads, -1).value + (w ? udlExtreme(b, "V", x, w, len, -1).value : 0);
    return { x, Mmax: mx, Mmin: mn, Vmax: vx, Vmin: vn };
  });
}
