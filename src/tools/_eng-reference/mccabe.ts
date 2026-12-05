// McCabe-Thiele for a binary mixture with constant relative volatility and constant molar overflow.
// Equilibrium: y = a x / (1 + (a - 1) x). q-line through (zF, zF) with slope q/(q - 1).
// Rectifying line: y = R/(R+1) x + xD/(R+1). Stripping line through (xB, xB) and the q/rectifying intersection.
export type Pt = [number, number];

export const yEq = (a: number, x: number) => (a * x) / (1 + (a - 1) * x);
export const xEq = (a: number, y: number) => y / (a - (a - 1) * y);

/** Intersection of the q-line with the line y = m x + b. */
function qIntersect(q: number, zF: number, m: number, b: number): Pt {
  if (Math.abs(q - 1) < 1e-9) return [zF, m * zF + b];
  const s = q / (q - 1);
  const c = -zF / (q - 1); // y = s x + c
  const x = (b - c) / (s - m);
  return [x, m * x + b];
}

/** Intersection of the q-line with the equilibrium curve (the pinch for minimum reflux). */
export function qEquilibrium(a: number, q: number, zF: number): Pt {
  if (Math.abs(q - 1) < 1e-9) return [zF, yEq(a, zF)];
  if (Math.abs(q) < 1e-9) return [xEq(a, zF), zF];
  // Solve y_eq(x) = s x + c by bisection on [0, 1].
  const s = q / (q - 1), c = -zF / (q - 1);
  const g = (x: number) => yEq(a, x) - (s * x + c);
  let lo = 0, hi = 1;
  // The root sits between 0 and 1; pick the bracket that contains a sign change.
  if (g(lo) * g(hi) > 0) {
    // Fall back to scanning.
    let best = zF;
    let bestV = Infinity;
    for (let i = 0; i <= 2000; i++) {
      const x = i / 2000;
      const v = Math.abs(g(x));
      if (v < bestV) (bestV = v), (best = x);
    }
    return [best, yEq(a, best)];
  }
  for (let i = 0; i < 100; i++) {
    const mid = (lo + hi) / 2;
    if (g(lo) * g(mid) <= 0) hi = mid;
    else lo = mid;
  }
  const x = (lo + hi) / 2;
  return [x, yEq(a, x)];
}

export function minReflux(a: number, q: number, zF: number, xD: number) {
  const [x, y] = qEquilibrium(a, q, zF);
  return (xD - y) / (y - x);
}

export function fenske(a: number, xD: number, xB: number) {
  return Math.log((xD / (1 - xD)) * ((1 - xB) / xB)) / Math.log(a);
}

export type Result = {
  ok: boolean;
  error?: "order" | "alpha" | "reflux" | "stages";
  Rmin: number;
  R: number;
  Nmin: number;
  inter: Pt;
  steps: Pt[]; // staircase vertices starting at (xD, xD)
  stages: number; // fractional theoretical stages, reboiler included
  whole: number;
  feedStage: number;
  DoverF: number;
  Vrect: number; // vapour per mol distillate
  stripSlope: number;
};

export function solve(a: number, zF: number, xD: number, xB: number, q: number, R: number): Result {
  const base = { Rmin: NaN, R, Nmin: NaN, inter: [zF, zF] as Pt, steps: [] as Pt[], stages: NaN, whole: NaN, feedStage: NaN, DoverF: NaN, Vrect: NaN, stripSlope: NaN };
  if (!(xB > 0 && xB < zF && zF < xD && xD < 1)) return { ...base, ok: false, error: "order" };
  if (!(a > 1)) return { ...base, ok: false, error: "alpha" };
  const Rmin = minReflux(a, q, zF, xD);
  const Nmin = fenske(a, xD, xB);
  if (!(R > Rmin)) return { ...base, Rmin, Nmin, ok: false, error: "reflux" };
  const m = R / (R + 1), b = xD / (R + 1);
  const inter = qIntersect(q, zF, m, b);
  const sSlope = (inter[1] - xB) / (inter[0] - xB);
  const opY = (x: number) => (x >= inter[0] ? m * x + b : xB + sSlope * (x - xB));
  const steps: Pt[] = [[xD, xD]];
  let x = xD, y = xD;
  let n = 0;
  let feedStage = NaN;
  let frac = NaN;
  while (n < 500) {
    const xn = xEq(a, y);
    n++;
    steps.push([xn, y]);
    if (isNaN(feedStage) && xn < inter[0]) feedStage = n;
    if (xn <= xB) {
      frac = n - 1 + (x - xB) / (x - xn);
      break;
    }
    const yn = opY(xn);
    steps.push([xn, yn]);
    x = xn;
    y = yn;
  }
  if (isNaN(frac)) return { ...base, Rmin, Nmin, inter, ok: false, error: "stages" };
  const DoverF = (zF - xB) / (xD - xB);
  return { ok: true, Rmin, R, Nmin, inter, steps, stages: frac, whole: n, feedStage: isNaN(feedStage) ? n : feedStage, DoverF, Vrect: R + 1, stripSlope: sSlope };
}
