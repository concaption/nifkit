// Psychrometrics of moist air (ASHRAE Handbook Fundamentals, ideal-gas mixture with the
// Hyland-Wexler saturation pressure). t in degC, p in kPa, W in kg water / kg dry air, h in kJ/kg dry air.
import { solve } from "./if97";

const MW = 0.621945; // ratio of molar masses water/dry air

/** Saturation vapour pressure (kPa) over liquid water (t >= 0) or ice (t < 0). Valid -100 to 200 degC. */
export function pws(t: number) {
  const T = t + 273.15;
  const lnp =
    t < 0
      ? -5.6745359e3 / T + 6.3925247 - 9.677843e-3 * T + 6.2215701e-7 * T * T + 2.0747825e-9 * T ** 3 - 9.484024e-13 * T ** 4 + 4.1635019 * Math.log(T)
      : -5.8002206e3 / T + 1.3914993 - 4.8640239e-2 * T + 4.1764768e-5 * T * T - 1.4452093e-8 * T ** 3 + 6.5459673 * Math.log(T);
  return Math.exp(lnp) / 1000;
}

/** Standard atmospheric pressure (kPa) at altitude z (m). */
export function pAtAltitude(z: number) {
  return 101.325 * (1 - 2.25577e-5 * z) ** 5.2559;
}

export const wFromPw = (pw: number, p: number) => (MW * pw) / (p - pw);
export const pwFromW = (W: number, p: number) => (p * W) / (MW + W);
export const enthalpy = (t: number, W: number) => 1.006 * t + W * (2501 + 1.86 * t);
export const wFromH = (t: number, h: number) => (h - 1.006 * t) / (2501 + 1.86 * t);
export const tFromHW = (h: number, W: number) => (h - 2501 * W) / (1.006 + 1.86 * W);
export const wsat = (t: number, p: number) => wFromPw(pws(t), p);
/** Specific volume, m3/kg dry air. */
export const specVol = (t: number, W: number, p: number) => (0.287042 * (t + 273.15) * (1 + 1.607858 * W)) / p;

/** Humidity ratio from dry bulb and wet bulb (ASHRAE eq. 33/35). */
export function wFromWetBulb(t: number, twb: number, p: number) {
  const ws = wsat(twb, p);
  return twb >= 0 ? ((2501 - 2.326 * twb) * ws - 1.006 * (t - twb)) / (2501 + 1.86 * t - 4.186 * twb) : ((2830 - 0.24 * twb) * ws - 1.006 * (t - twb)) / (2830 + 1.86 * t - 2.1 * twb);
}

/** Dew point (degC) from vapour partial pressure (kPa). */
export function dewPoint(pw: number) {
  if (pw <= 0) return NaN;
  return solve((t) => pws(t) - pw, -100, 200, { n: 120 });
}

/** Wet bulb (degC) from dry bulb and humidity ratio. */
export function wetBulb(t: number, W: number, p: number) {
  return solve((tw) => wFromWetBulb(t, tw, p) - W, -100, t + 1e-9, { n: 120 });
}

export type Air = { t: number; W: number; p: number; rh: number; tdp: number; twb: number; h: number; v: number; pw: number; ws: number; mu: number; rho: number };

/** Full state from dry bulb and humidity ratio. */
export function airTW(t: number, W: number, p: number): Air {
  const pw = pwFromW(W, p);
  const ps = pws(t);
  const ws = wFromPw(ps, p);
  const v = specVol(t, W, p);
  return { t, W, p, rh: pw / ps, tdp: dewPoint(pw), twb: wetBulb(t, W, p), h: enthalpy(t, W), v, pw, ws, mu: W / ws, rho: (1 + W) / v };
}

export type PKey = "t" | "twb" | "rh" | "tdp" | "W" | "h";

/** W from dry bulb plus one other property. */
function wFromT(t: number, k: PKey, val: number, p: number): number {
  switch (k) {
    case "W":
      return val;
    case "rh":
      return wFromPw(val * pws(t), p);
    case "tdp":
      return wFromPw(pws(val), p);
    case "twb":
      return wFromWetBulb(t, val, p);
    case "h":
      return wFromH(t, val);
    default:
      return NaN;
  }
}

/** State from any two of dry bulb, wet bulb, RH (0 to 1), dew point, W and h. Throws when no state exists. */
export function airFrom(k1: PKey, v1: number, k2: PKey, v2: number, p: number): Air {
  if (k1 === k2) throw new RangeError("same");
  if (k2 === "t") return airFrom(k2, v2, k1, v1, p);
  let t: number, W: number;
  if (k1 === "t") {
    t = v1;
    W = wFromT(t, k2, v2, p);
  } else {
    // W fixed by one property alone?
    const wk = k1 === "W" || k1 === "tdp" ? 1 : k2 === "W" || k2 === "tdp" ? 2 : 0;
    if (wk) {
      const [ka, va, kb, vb] = wk === 1 ? [k1, v1, k2, v2] : [k2, v2, k1, v1];
      W = ka === "W" ? va : wFromPw(pws(va), p);
      if (kb === "h") t = tFromHW(vb, W);
      else if (kb === "W" || kb === "tdp") throw new RangeError("dependent");
      else t = solve((tt) => wFromT(tt, kb, vb, p) - W, -100, 200, { n: 300 });
    } else {
      t = solve((tt) => {
        const w = wFromT(tt, k1, v1, p);
        if (!(w >= 0)) return NaN;
        const a = airTW(tt, w, p);
        return (k2 === "rh" ? a.rh : k2 === "twb" ? a.twb : a.h) - v2;
      }, -60, 150, { n: 300 });
      W = wFromT(t, k1, v1, p);
    }
  }
  if (!Number.isFinite(t) || !Number.isFinite(W) || W < 0) throw new RangeError("none");
  const a = airTW(t, W, p);
  if (a.rh > 1 + 1e-6) throw new RangeError("supersat");
  return a;
}
