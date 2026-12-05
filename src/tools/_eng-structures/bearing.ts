// Shallow foundation bearing capacity factors and equations (Terzaghi 1943, Meyerhof 1963).
const D = Math.PI / 180;

export function terzaghiFactors(phiDeg: number) {
  const f = phiDeg * D;
  const a = Math.exp((0.75 * Math.PI - f / 2) * Math.tan(f));
  const Nq = (a * a) / (2 * Math.cos(Math.PI / 4 + f / 2) ** 2);
  const Nc = phiDeg === 0 ? 1.5 * Math.PI + 1 : (Nq - 1) / Math.tan(f);
  // Terzaghi's N_gamma has no closed form; Coduto's fit to Kumbhojkar (1993).
  const Ng = (2 * (Nq + 1) * Math.tan(f)) / (1 + 0.4 * Math.sin(4 * f));
  return { Nc, Nq, Ng };
}

export function meyerhofFactors(phiDeg: number) {
  const f = phiDeg * D;
  const Nq = Math.exp(Math.PI * Math.tan(f)) * Math.tan(Math.PI / 4 + f / 2) ** 2;
  const Nc = phiDeg === 0 ? Math.PI + 2 : (Nq - 1) / Math.tan(f);
  const Ng = (Nq - 1) * Math.tan(1.4 * f);
  return { Nc, Nq, Ng };
}

/** Meyerhof shape, depth and inclination factors. B/L = 1 for square and circle; theta = load inclination from vertical. */
export function meyerhofMods(phiDeg: number, BL: number, DfB: number, thetaDeg: number) {
  const Kp = Math.tan(Math.PI / 4 + (phiDeg * D) / 2) ** 2;
  const big = phiDeg > 10;
  const sc = 1 + 0.2 * Kp * BL;
  const sq = big ? 1 + 0.1 * Kp * BL : 1;
  const dc = 1 + 0.2 * Math.sqrt(Kp) * DfB;
  const dq = big ? 1 + 0.1 * Math.sqrt(Kp) * DfB : 1;
  const ic = (1 - thetaDeg / 90) ** 2;
  const ig = phiDeg > 0 ? Math.max(0, 1 - thetaDeg / phiDeg) ** 2 : thetaDeg > 0 ? 0 : 1;
  return { Kp, sc, sq, sg: sq, dc, dq, dg: dq, ic, iq: ic, ig };
}
