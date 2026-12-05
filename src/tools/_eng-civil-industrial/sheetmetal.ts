// Sheet metal bend maths for sheet-metal-bend-allowance. No imports (testable in node).
// BA = θ·(R + K·T) (θ in radians, θ = bend angle = 180° - included angle)
// OSSB = tan(θ/2)·(R + T)   outside setback to the mold line
// ISSB = tan(θ/2)·R         inside setback
// BD = 2·OSSB - BA          bend deduction

const rad = (d: number) => (d * Math.PI) / 180;

export type Bend = { angle: number; R: number };
export type BendResult = { angle: number; R: number; BA: number; OSSB: number; ISSB: number; BD: number; neutralR: number; arcIn: number; arcOut: number };

export function bend(T: number, K: number, angle: number, R: number): BendResult {
  const th = rad(angle);
  const BA = th * (R + K * T);
  const OSSB = Math.tan(th / 2) * (R + T);
  const ISSB = Math.tan(th / 2) * R;
  return { angle, R, BA, OSSB, ISSB, BD: 2 * OSSB - BA, neutralR: R + K * T, arcIn: th * R, arcOut: th * (R + T) };
}

/** How the flange lengths are dimensioned. */
export type DimMode = "outside" | "inside" | "tangent";

/**
 * Flat length for n flanges joined by n-1 bends.
 * outside: flanges measured to the outside mold lines -> flat = Σ legs - Σ BD
 * inside: measured to the inside mold lines -> flat = Σ legs - Σ (2·ISSB - BA)
 * tangent: straight (flat) portions only -> flat = Σ legs + Σ BA
 * Also returns the straight (tangent) length of each flange, used for the drawing and bend-line positions.
 */
export function flatLength(T: number, K: number, legs: number[], bends: Bend[], mode: DimMode) {
  const res = bends.map((b) => bend(T, K, b.angle, b.R));
  const sb = res.map((r) => (mode === "outside" ? r.OSSB : mode === "inside" ? r.ISSB : 0));
  const straight = legs.map((L, i) => L - (i > 0 ? sb[i - 1] : 0) - (i < sb.length ? sb[i] : 0));
  const flat = straight.reduce((s, v) => s + v, 0) + res.reduce((s, r) => s + r.BA, 0);
  // Bend lines in the flat pattern: start and end of each bend zone, and the bend centre line.
  const lines: { start: number; end: number; centre: number }[] = [];
  let x = 0;
  for (let i = 0; i < res.length; i++) {
    x += straight[i];
    lines.push({ start: x, end: x + res[i].BA, centre: x + res[i].BA / 2 });
    x += res[i].BA;
  }
  return { bends: res, straight, flat, lines };
}

/** K-factor from a measured test bend: BA = 2·OSSB - BD_measured; K = (BA/θ - R)/T. */
export function kFromTest(T: number, R: number, angle: number, leg1: number, leg2: number, measuredFlat: number) {
  const th = rad(angle);
  const BD = leg1 + leg2 - measuredFlat;
  const OSSB = Math.tan(th / 2) * (R + T);
  const BA = 2 * OSSB - BD;
  return { BD, BA, K: (BA / th - R) / T };
}

/**
 * Typical K-factor guide by R/T ratio for air bending of mild steel (common shop rule of thumb, not a standard):
 * R/T < 1 -> 0.33, 1 to 3 -> 0.40, above 3 -> 0.50.
 */
export const kGuide = (R: number, T: number) => (R / T < 1 ? 0.33 : R / T <= 3 ? 0.4 : 0.5);
