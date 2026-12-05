// 1976 US Standard Atmosphere / ICAO ISA up to 86 km geometric (84.852 km geopotential).
export const R_AIR = 287.05287; // J/(kg K)
export const G0 = 9.80665;
export const R_EARTH = 6356766; // m, US76 effective radius
const HB = [0, 11000, 20000, 32000, 47000, 51000, 71000, 84852];
const LB = [-0.0065, 0, 0.001, 0.0028, 0, -0.0028, -0.002];
const TB: number[] = [288.15];
const PB: number[] = [101325];
for (let i = 0; i < LB.length; i++) {
  const dh = HB[i + 1] - HB[i];
  TB.push(TB[i] + LB[i] * dh);
  PB.push(LB[i] === 0 ? PB[i] * Math.exp((-G0 * dh) / (R_AIR * TB[i])) : PB[i] * (TB[i + 1] / TB[i]) ** (-G0 / (R_AIR * LB[i])));
}
export const LAYER_BASES = HB;
export const H_MAX = 84852;

export const geopotential = (z: number) => (R_EARTH * z) / (R_EARTH + z);
export const geometric = (h: number) => (R_EARTH * h) / (R_EARTH - h);

export type Atm = { h: number; z: number; T: number; Tstd: number; p: number; rho: number; a: number; mu: number; nu: number; theta: number; delta: number; sigma: number; layer: number; g: number };

/** Standard atmosphere at geopotential altitude h (m). `dT` shifts temperature at the same pressure (ISA + dT day). */
export function isa(h: number, dT = 0): Atm {
  if (!(h >= -5000 && h <= H_MAX)) throw new RangeError("out");
  let i = 0;
  while (i < LB.length - 1 && h > HB[i + 1]) i++;
  const Tstd = TB[i] + LB[i] * (h - HB[i]);
  const p = LB[i] === 0 ? PB[i] * Math.exp((-G0 * (h - HB[i])) / (R_AIR * TB[i])) : PB[i] * (Tstd / TB[i]) ** (-G0 / (R_AIR * LB[i]));
  const T = Tstd + dT;
  const rho = p / (R_AIR * T);
  const mu = (1.458e-6 * T ** 1.5) / (T + 110.4);
  const z = geometric(h);
  return { h, z, T, Tstd, p, rho, a: Math.sqrt(1.4 * R_AIR * T), mu, nu: mu / rho, theta: T / 288.15, delta: p / 101325, sigma: rho / 1.225, layer: i, g: G0 * (R_EARTH / (R_EARTH + z)) ** 2 };
}

/** Geopotential pressure altitude (m) for a static pressure (Pa). */
export function pressureAltitude(p: number): number {
  if (!(p > PB[PB.length - 1] && p <= 1.8e5)) return NaN;
  let i = 0;
  while (i < LB.length - 1 && p < PB[i + 1]) i++;
  if (LB[i] === 0) return HB[i] - (R_AIR * TB[i] * Math.log(p / PB[i])) / G0;
  return HB[i] + (TB[i] / LB[i]) * ((p / PB[i]) ** (-(R_AIR * LB[i]) / G0) - 1);
}

/** Density altitude (geopotential m): the ISA altitude with the same density. */
export function densityAltitude(rho: number): number {
  let lo = -5000, hi = H_MAX;
  if (!(rho > 0)) return NaN;
  if (rho > isa(lo).rho || rho < isa(hi).rho) return NaN;
  for (let k = 0; k < 100; k++) {
    const m = (lo + hi) / 2;
    if (isa(m).rho > rho) lo = m;
    else hi = m;
  }
  return (lo + hi) / 2;
}
