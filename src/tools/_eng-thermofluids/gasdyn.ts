// Perfect-gas compressible flow relations: isentropic, normal shock, oblique shock, Prandtl-Meyer.
import { solve } from "./if97";

export function isentropic(M: number, g: number) {
  const k = 1 + ((g - 1) / 2) * M * M;
  const AA = (1 / M) * ((2 / (g + 1)) * k) ** ((g + 1) / (2 * (g - 1)));
  return {
    M,
    T0T: k,
    p0p: k ** (g / (g - 1)),
    r0r: k ** (1 / (g - 1)),
    AA,
    mu: M >= 1 ? Math.asin(1 / M) : NaN,
    nu: M >= 1 ? pmAngle(M, g) : NaN,
    TTs: (g + 1) / 2 / k,
    ppStar: ((g + 1) / 2 / k) ** (g / (g - 1)),
  };
}

export function pmAngle(M: number, g: number) {
  if (M < 1) return NaN;
  const a = Math.sqrt((g + 1) / (g - 1));
  return a * Math.atan(Math.sqrt(((g - 1) / (g + 1)) * (M * M - 1))) - Math.atan(Math.sqrt(M * M - 1));
}

export type IsenFrom = "M" | "T0T" | "p0p" | "r0r" | "AAsub" | "AAsup" | "mu" | "nu";
export function machFrom(kind: IsenFrom, v: number, g: number): number {
  switch (kind) {
    case "M":
      return v;
    case "T0T":
      return v >= 1 ? Math.sqrt(((v - 1) * 2) / (g - 1)) : NaN;
    case "p0p":
      return v >= 1 ? Math.sqrt(((v ** ((g - 1) / g) - 1) * 2) / (g - 1)) : NaN;
    case "r0r":
      return v >= 1 ? Math.sqrt(((v ** (g - 1) - 1) * 2) / (g - 1)) : NaN;
    case "AAsub":
      return v >= 1 ? solve((M) => isentropic(M, g).AA - v, 1e-6, 1, { n: 60, log: true }) : NaN;
    case "AAsup":
      return v >= 1 ? solve((M) => isentropic(M, g).AA - v, 1, 100, { n: 120, log: true }) : NaN;
    case "mu":
      return v > 0 && v <= Math.PI / 2 ? 1 / Math.sin(v) : NaN;
    case "nu": {
      const max = (Math.PI / 2) * (Math.sqrt((g + 1) / (g - 1)) - 1);
      return v >= 0 && v < max ? solve((M) => pmAngle(M, g) - v, 1, 1e4, { n: 200, log: true }) : NaN;
    }
  }
}

export function normalShock(M1: number, g: number) {
  const M1s = M1 * M1;
  const M2 = Math.sqrt((1 + ((g - 1) / 2) * M1s) / (g * M1s - (g - 1) / 2));
  const p21 = 1 + ((2 * g) / (g + 1)) * (M1s - 1);
  const r21 = ((g + 1) * M1s) / ((g - 1) * M1s + 2);
  const T21 = p21 / r21;
  const p0201 = (r21 ** (g / (g - 1))) * (1 / p21) ** (1 / (g - 1));
  const p02p1 = p21 * isentropic(M2, g).p0p;
  return { M1, M2, p21, r21, T21, p0201, p02p1, ds: -Math.log(p0201) };
}

/** Flow deflection θ (rad) for wave angle β (rad). */
export function thetaFromBeta(M: number, beta: number, g: number) {
  const s = Math.sin(beta);
  return Math.atan((2 / Math.tan(beta)) * ((M * M * s * s - 1) / (M * M * (g + Math.cos(2 * beta)) + 2)));
}

/** Maximum deflection and its wave angle. */
export function thetaMax(M: number, g: number) {
  const mu = Math.asin(1 / M);
  let lo = mu, hi = Math.PI / 2;
  for (let i = 0; i < 200; i++) {
    const m1 = lo + (hi - lo) / 3, m2 = hi - (hi - lo) / 3;
    if (thetaFromBeta(M, m1, g) < thetaFromBeta(M, m2, g)) lo = m1;
    else hi = m2;
  }
  const b = (lo + hi) / 2;
  return { theta: thetaFromBeta(M, b, g), beta: b };
}

export function obliqueShock(M1: number, theta: number, g: number, strong: boolean) {
  if (M1 <= 1) return null;
  const tm = thetaMax(M1, g);
  if (theta > tm.theta || theta < 0) return { detached: true as const, tm };
  const mu = Math.asin(1 / M1);
  const f = (b: number) => thetaFromBeta(M1, b, g) - theta;
  const beta = theta === 0 ? (strong ? Math.PI / 2 : mu) : strong ? solve(f, tm.beta, Math.PI / 2 - 1e-12, { n: 40 }) : solve(f, mu + 1e-12, tm.beta, { n: 40 });
  const Mn1 = M1 * Math.sin(beta);
  const ns = normalShock(Math.max(Mn1, 1), g);
  const M2 = ns.M2 / Math.sin(beta - theta);
  return { detached: false as const, tm, beta, Mn1, Mn2: ns.M2, M2, p21: ns.p21, r21: ns.r21, T21: ns.T21, p0201: ns.p0201 };
}
