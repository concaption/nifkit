// IAPWS-IF97 industrial formulation for water and steam, computed from the published equations
// (IAPWS R7-97(2012)). Regions 1, 2, 3 (basic equation f(rho, T)), 4 (saturation) and 5 (high temperature).
// Units: T in K, p in MPa, v in m3/kg, h/u in kJ/kg, s/cp/cv in kJ/(kg K), w in m/s, rho in kg/m3.
// Self-contained (no imports) so it can be verified with plain node.

export const R = 0.461526; // kJ/(kg K)
export const TC = 647.096; // K
export const PC = 22.064; // MPa
export const RHOC = 322; // kg/m3
export const T_MIN = 273.15;
export const T_MAX = 1073.15;
export const T_MAX5 = 2273.15;
export const P_MAX = 100;
export const P_TRIPLE = 611.657e-6; // MPa

export type Props = {
  T: number;
  p: number;
  v: number;
  rho: number;
  h: number;
  u: number;
  s: number;
  cp: number;
  cv: number;
  w: number;
  /** Quality (vapour mass fraction); NaN when single phase. */
  x: number;
  region: 1 | 2 | 3 | 4 | 5;
  /** For region 4 mixtures: phase label. */
  phase: "liquid" | "vapor" | "supercritical" | "mixture";
};

// ---------- Region 1 ----------
const I1 = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 8, 8, 21, 23, 29, 30, 31, 32];
const J1 = [-2, -1, 0, 1, 2, 3, 4, 5, -9, -7, -1, 0, 1, 3, -3, 0, 1, 3, 17, -4, 0, 6, -5, -2, 10, -8, -11, -6, -29, -31, -38, -39, -40, -41];
const N1 = [
  0.14632971213167, -0.84548187169114, -0.3756360367204e1, 0.33855169168385e1, -0.95791963387872, 0.15772038513228, -0.16616417199501e-1, 0.81214629983568e-3,
  0.28319080123804e-3, -0.60706301565874e-3, -0.18990068218419e-1, -0.32529748770505e-1, -0.21841717175414e-1, -0.5283835796993e-4, -0.47184321073267e-3,
  -0.30001780793026e-3, 0.47661393906987e-4, -0.44141845330846e-5, -0.72694996297594e-15, -0.31679644845054e-4, -0.28270797985312e-5, -0.85205128120103e-9,
  -0.22425281908e-5, -0.65171222895601e-6, -0.14341729937924e-12, -0.40516996860117e-6, -0.12734301741641e-8, -0.17424871230634e-9, -0.68762131295531e-18,
  0.14478307828521e-19, 0.26335781662795e-22, -0.11947622640071e-22, 0.18228094581404e-23, -0.93537087292458e-25,
];

export function region1(T: number, p: number): Props {
  const pi = p / 16.53, tau = 1386 / T;
  let g = 0, gp = 0, gpp = 0, gt = 0, gtt = 0, gpt = 0;
  const a = 7.1 - pi, b = tau - 1.222;
  for (let i = 0; i < 34; i++) {
    const n = N1[i], I = I1[i], J = J1[i];
    const aI = a ** I, bJ = b ** J;
    g += n * aI * bJ;
    gp += -n * I * a ** (I - 1) * bJ;
    gpp += n * I * (I - 1) * a ** (I - 2) * bJ;
    gt += n * aI * J * b ** (J - 1);
    gtt += n * aI * J * (J - 1) * b ** (J - 2);
    gpt += -n * I * a ** (I - 1) * J * b ** (J - 1);
  }
  const RT = R * T;
  const v = (RT / p) * pi * gp * 1e-3;
  const h = RT * tau * gt;
  const u = RT * (tau * gt - pi * gp);
  const s = R * (tau * gt - g);
  const cp = -R * tau * tau * gtt;
  const cv = R * (-tau * tau * gtt + (gp - tau * gpt) ** 2 / gpp);
  const w = Math.sqrt(1000 * RT * (gp * gp) / ((gp - tau * gpt) ** 2 / (tau * tau * gtt) - gpp));
  return { T, p, v, rho: 1 / v, h, u, s, cp, cv, w, x: NaN, region: 1, phase: "liquid" };
}

// ---------- Region 2 ----------
const J0_2 = [0, 1, -5, -4, -3, -2, -1, 2, 3];
const N0_2 = [-0.96927686500217e1, 0.10086655968018e2, -0.5608791128302e-2, 0.71452738081455e-1, -0.40710498223928, 0.14240819171444e1, -0.4383951131945e1, -0.28408632460772, 0.21268463753307e-1];
const I2 = [1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 4, 4, 4, 5, 6, 6, 6, 7, 7, 7, 8, 8, 9, 10, 10, 10, 16, 16, 18, 20, 20, 20, 21, 22, 23, 24, 24, 24];
const J2 = [0, 1, 2, 3, 6, 1, 2, 4, 7, 36, 0, 1, 3, 6, 35, 1, 2, 3, 7, 3, 16, 35, 0, 11, 25, 8, 36, 13, 4, 10, 14, 29, 50, 57, 20, 35, 48, 21, 53, 39, 26, 40, 58];
const N2 = [
  -0.17731742473213e-2, -0.17834862292358e-1, -0.45996013696365e-1, -0.57581259083432e-1, -0.5032527872793e-1, -0.33032641670203e-4, -0.18948987516315e-3,
  -0.39392777243355e-2, -0.43797295650573e-1, -0.26674547914087e-4, 0.20481737692309e-7, 0.43870667284435e-6, -0.3227767723857e-4, -0.15033924542148e-2,
  -0.40668253562649e-1, -0.78847309559367e-9, 0.12790717852285e-7, 0.48225372718507e-6, 0.22922076337661e-5, -0.16714766451061e-10, -0.21171472321355e-2,
  -0.23895741934104e2, -0.5905956432427e-17, -0.12621808899101e-5, -0.38946842435739e-1, 0.11256211360459e-10, -0.82311340897998e1, 0.19809712802088e-7,
  0.10406965210174e-18, -0.10234747095929e-12, -0.10018179379511e-8, -0.80882908646985e-10, 0.10693031879409, -0.33662250574171, 0.89185845355421e-24,
  0.30629316876232e-12, -0.42002467698208e-5, -0.59056029685639e-25, 0.37826947613457e-5, -0.12768608934681e-14, 0.73087610595061e-28, 0.55414715350778e-16,
  -0.9436970724121e-6,
];

export function region2(T: number, p: number): Props {
  const pi = p, tau = 540 / T;
  let g0 = Math.log(pi), g0t = 0, g0tt = 0;
  for (let i = 0; i < 9; i++) {
    g0 += N0_2[i] * tau ** J0_2[i];
    g0t += N0_2[i] * J0_2[i] * tau ** (J0_2[i] - 1);
    g0tt += N0_2[i] * J0_2[i] * (J0_2[i] - 1) * tau ** (J0_2[i] - 2);
  }
  const g0p = 1 / pi;
  let gr = 0, grp = 0, grpp = 0, grt = 0, grtt = 0, grpt = 0;
  const b = tau - 0.5;
  for (let i = 0; i < 43; i++) {
    const n = N2[i], I = I2[i], J = J2[i];
    const pI = pi ** I, bJ = b ** J;
    gr += n * pI * bJ;
    grp += n * I * pi ** (I - 1) * bJ;
    grpp += n * I * (I - 1) * pi ** (I - 2) * bJ;
    grt += n * pI * J * b ** (J - 1);
    grtt += n * pI * J * (J - 1) * b ** (J - 2);
    grpt += n * I * pi ** (I - 1) * J * b ** (J - 1);
  }
  const RT = R * T;
  const v = (RT / p) * pi * (g0p + grp) * 1e-3;
  const h = RT * tau * (g0t + grt);
  const u = RT * (tau * (g0t + grt) - pi * (g0p + grp));
  const s = R * (tau * (g0t + grt) - (g0 + gr));
  const cp = -R * tau * tau * (g0tt + grtt);
  const cv = R * (-tau * tau * (g0tt + grtt) - (1 + pi * grp - tau * pi * grpt) ** 2 / (1 - pi * pi * grpp));
  const w = Math.sqrt(
    (1000 * RT * (1 + 2 * pi * grp + pi * pi * grp * grp)) / (1 - pi * pi * grpp + (1 + pi * grp - tau * pi * grpt) ** 2 / (tau * tau * (g0tt + grtt))),
  );
  return { T, p, v, rho: 1 / v, h, u, s, cp, cv, w, x: NaN, region: 2, phase: T > TC && p > PC ? "supercritical" : "vapor" };
}

// ---------- Region 3 (basic equation, Helmholtz f(rho, T)) ----------
const N3_1 = 0.10658070028513e1;
const I3 = [0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 6, 6, 6, 7, 8, 9, 9, 10, 10, 11];
const J3 = [0, 1, 2, 7, 10, 12, 23, 2, 6, 15, 17, 0, 2, 6, 7, 22, 26, 0, 2, 4, 16, 26, 0, 2, 4, 26, 1, 3, 26, 0, 2, 26, 2, 26, 2, 26, 0, 1, 26];
const N3 = [
  -0.15732845290239e2, 0.20944396974307e2, -0.76867707878716e1, 0.26185947787954e1, -0.2808078114862e1, 0.12053369696517e1, -0.84566812812502e-2,
  -0.12654315477714e1, -0.11524407806681e1, 0.88521043984318, -0.64207765181607, 0.38493460186671, -0.85214708824206, 0.48972281541877e1, -0.30502617256965e1,
  0.39420536879154e-1, 0.12558408424308, -0.2799932969871, 0.1389979956946e1, -0.2018991502357e1, -0.82147637173963e-2, -0.47596035734923, 0.439840744735e-1,
  -0.44476435428739, 0.90572070719733, 0.70522450087967, 0.10770512626332, -0.32913623258954, -0.50871062041158, -0.22175400873096e-1, 0.94260751665092e-1,
  0.16436278447961, -0.13503372241348e-1, -0.14834345352472e-1, 0.57922953628084e-3, 0.32308904703711e-2, 0.80964802996215e-4, -0.16557679795037e-3,
  -0.44923899061815e-4,
];

function phi3(rho: number, T: number) {
  const d = rho / RHOC, tau = TC / T;
  let f = N3_1 * Math.log(d), fd = N3_1 / d, fdd = -N3_1 / (d * d), ft = 0, ftt = 0, fdt = 0;
  for (let i = 0; i < 39; i++) {
    const n = N3[i], I = I3[i], J = J3[i];
    const dI = d ** I, tJ = tau ** J;
    f += n * dI * tJ;
    fd += n * I * d ** (I - 1) * tJ;
    fdd += n * I * (I - 1) * d ** (I - 2) * tJ;
    ft += n * dI * J * tau ** (J - 1);
    ftt += n * dI * J * (J - 1) * tau ** (J - 2);
    fdt += n * I * d ** (I - 1) * J * tau ** (J - 1);
  }
  return { d, tau, f, fd, fdd, ft, ftt, fdt };
}

/** Pressure (MPa) from the region 3 equation. */
export function p3(rho: number, T: number) {
  const { d, fd } = phi3(rho, T);
  return (rho * R * T * d * fd) / 1000;
}

export function region3(rho: number, T: number): Props {
  const { d, tau, f, fd, fdd, ft, ftt, fdt } = phi3(rho, T);
  const RT = R * T;
  const p = (rho * RT * d * fd) / 1000;
  const u = RT * tau * ft;
  const h = RT * (tau * ft + d * fd);
  const s = R * (tau * ft - f);
  const cv = -R * tau * tau * ftt;
  const cp = R * (-tau * tau * ftt + (d * fd - d * tau * fdt) ** 2 / (2 * d * fd + d * d * fdd));
  const w = Math.sqrt(1000 * RT * (2 * d * fd + d * d * fdd - (d * fd - d * tau * fdt) ** 2 / (tau * tau * ftt)));
  return { T, p, v: 1 / rho, rho, h, u, s, cp, cv, w, x: NaN, region: 3, phase: T >= TC ? (p >= PC ? "supercritical" : "vapor") : "liquid" };
}

// ---------- Region 5 ----------
const J0_5 = [0, 1, -3, -2, -1, 2];
const N0_5 = [-0.13179983674201e2, 0.68540841634434e1, -0.24805148933466e-1, 0.36901534980443, -0.31161318213925e1, -0.32961626538917];
const I5 = [1, 1, 1, 2, 2, 3];
const J5 = [1, 2, 3, 3, 9, 7];
const N5 = [0.15736404855259e-2, 0.90153761673944e-3, -0.50270077677648e-2, 0.22440037409485e-5, -0.41163275453471e-5, 0.37940419408011e-7];

export function region5(T: number, p: number): Props {
  const pi = p, tau = 1000 / T;
  let g0 = Math.log(pi), g0t = 0, g0tt = 0;
  for (let i = 0; i < 6; i++) {
    g0 += N0_5[i] * tau ** J0_5[i];
    g0t += N0_5[i] * J0_5[i] * tau ** (J0_5[i] - 1);
    g0tt += N0_5[i] * J0_5[i] * (J0_5[i] - 1) * tau ** (J0_5[i] - 2);
  }
  const g0p = 1 / pi;
  let gr = 0, grp = 0, grpp = 0, grt = 0, grtt = 0, grpt = 0;
  for (let i = 0; i < 6; i++) {
    const n = N5[i], I = I5[i], J = J5[i];
    gr += n * pi ** I * tau ** J;
    grp += n * I * pi ** (I - 1) * tau ** J;
    grpp += n * I * (I - 1) * pi ** (I - 2) * tau ** J;
    grt += n * pi ** I * J * tau ** (J - 1);
    grtt += n * pi ** I * J * (J - 1) * tau ** (J - 2);
    grpt += n * I * pi ** (I - 1) * J * tau ** (J - 1);
  }
  const RT = R * T;
  const v = (RT / p) * pi * (g0p + grp) * 1e-3;
  const h = RT * tau * (g0t + grt);
  const u = RT * (tau * (g0t + grt) - pi * (g0p + grp));
  const s = R * (tau * (g0t + grt) - (g0 + gr));
  const cp = -R * tau * tau * (g0tt + grtt);
  const cv = R * (-tau * tau * (g0tt + grtt) - (1 + pi * grp - tau * pi * grpt) ** 2 / (1 - pi * pi * grpp));
  const w = Math.sqrt(
    (1000 * RT * (1 + 2 * pi * grp + pi * pi * grp * grp)) / (1 - pi * pi * grpp + (1 + pi * grp - tau * pi * grpt) ** 2 / (tau * tau * (g0tt + grtt))),
  );
  return { T, p, v, rho: 1 / v, h, u, s, cp, cv, w, x: NaN, region: 5, phase: p > PC ? "supercritical" : "vapor" };
}

// ---------- Region 4 (saturation line) ----------
const N4 = [
  0.11670521452767e4, -0.72421316703206e6, -0.17073846940092e2, 0.1202082470247e5, -0.32325550322333e7, 0.1491510861353e2, -0.48232657361591e4,
  0.40511340542057e6, -0.23855557567849, 0.65017534844798e3,
];

/** Saturation pressure (MPa) at T (K), 273.15 to 647.096 K. */
export function psat(T: number) {
  const th = T + N4[8] / (T - N4[9]);
  const A = th * th + N4[0] * th + N4[1];
  const B = N4[2] * th * th + N4[3] * th + N4[4];
  const C = N4[5] * th * th + N4[6] * th + N4[7];
  return ((2 * C) / (-B + Math.sqrt(B * B - 4 * A * C))) ** 4;
}

/** Saturation temperature (K) at p (MPa), 611.213 Pa to 22.064 MPa. */
export function tsat(p: number) {
  const be = p ** 0.25;
  const E = be * be + N4[2] * be + N4[5];
  const F = N4[0] * be * be + N4[3] * be + N4[6];
  const G = N4[1] * be * be + N4[4] * be + N4[7];
  const D = (2 * G) / (-F - Math.sqrt(F * F - 4 * E * G));
  return (N4[9] + D - Math.sqrt((N4[9] + D) ** 2 - 4 * (N4[8] + N4[9] * D))) / 2;
}

// ---------- Boundary between regions 2 and 3 ----------
const NB = [0.34805185628969e3, -0.11671859879975e1, 0.10192970039326e-2, 0.57254459862746e3, 0.1391883977887e2];
export function pB23(T: number) {
  return NB[0] + NB[1] * T + NB[2] * T * T;
}
export function tB23(p: number) {
  return NB[3] + Math.sqrt((p - NB[4]) / NB[2]);
}

// ---------- Solvers ----------
/** Find a root of f on [a, b]: scan for a sign change (from `fromEnd` side if asked), then bisect. */
export function solve(f: (x: number) => number, a: number, b: number, opts: { n?: number; log?: boolean; fromEnd?: boolean; tol?: number } = {}): number {
  const n = opts.n ?? 60;
  const xs: number[] = [];
  for (let i = 0; i <= n; i++) xs.push(opts.log ? Math.exp(Math.log(a) + ((Math.log(b) - Math.log(a)) * i) / n) : a + ((b - a) * i) / n);
  if (opts.fromEnd) xs.reverse();
  let x0 = xs[0], f0 = f(x0);
  if (f0 === 0) return x0;
  for (let i = 1; i < xs.length; i++) {
    const x1 = xs[i], f1 = f(x1);
    if (f1 === 0) return x1;
    if (Number.isFinite(f0) && Number.isFinite(f1) && Math.sign(f0) !== Math.sign(f1)) {
      // Illinois (modified regula falsi) in x or log x: superlinear and always bracketed.
      const tr = (x: number) => (opts.log ? Math.log(x) : x);
      const un = (u: number) => (opts.log ? Math.exp(u) : u);
      let a = tr(x0), b = tr(x1), fa = f0, fb = f1, side = 0;
      const tol = opts.tol ?? 1e-13;
      for (let k = 0; k < 200; k++) {
        let u = (a * fb - b * fa) / (fb - fa);
        if (!Number.isFinite(u) || u <= Math.min(a, b) || u >= Math.max(a, b)) u = (a + b) / 2;
        const fu = f(un(u));
        if (fu === 0 || !Number.isFinite(fu)) return un(u);
        if (Math.sign(fu) === Math.sign(fb)) {
          b = u;
          fb = fu;
          if (side === -1) fa /= 2;
          side = -1;
        } else {
          a = u;
          fa = fu;
          if (side === 1) fb /= 2;
          side = 1;
        }
        if (Math.abs(b - a) <= tol * Math.max(1, Math.abs(u))) break;
      }
      return un((a * fb - b * fa) / (fb - fa) || (a + b) / 2);
    }
    x0 = x1;
    f0 = f1;
  }
  return NaN;
}

/** Density in region 3 at (T, p). Picks the liquid-like root when p > psat(T) below the critical temperature. */
function rho3(T: number, p: number): number {
  const f = (r: number) => p3(r, T) - p;
  if (T < TC) {
    const ps = psat(T);
    // Liquid: largest root; vapour: smallest root.
    return p >= ps ? solve(f, 820, RHOC * 0.999, { n: 40 }) : solve(f, 50, RHOC * 1.001, { n: 40 });
  }
  // Supercritical: p(rho) is monotonic; still scan in case of near-critical flatness.
  return solve(f, 50, 820, { n: 40 });
}

/** Region for a (T, p) point (single phase). Throws outside the validity range. */
export function regionTP(T: number, p: number): 1 | 2 | 3 | 5 {
  if (!(T >= T_MIN - 1e-9) || !(p > 0)) throw new RangeError("out");
  if (T <= T_MAX) {
    if (p > P_MAX + 1e-9) throw new RangeError("out");
    if (T <= 623.15) return p >= psat(T) ? 1 : 2;
    if (T <= 863.15 && p > pB23(T)) return 3;
    return 2;
  }
  if (T <= T_MAX5 && p <= 50 + 1e-9) return 5;
  throw new RangeError("out");
}

/** Properties at (T, p). On the saturation line itself it returns the liquid (region 1) state. */
export function propsTP(T: number, p: number): Props {
  const r = regionTP(T, p);
  if (r === 1) return region1(T, p);
  if (r === 2) return region2(T, p);
  if (r === 5) return region5(T, p);
  const out = region3(rho3(T, p), T);
  if (T < TC) out.phase = p >= psat(T) ? "liquid" : "vapor";
  return out;
}

const satCache = new Map<number, { f: Props; g: Props }>();

/** Saturated liquid (f) and vapour (g) at T (273.15 to 647.096 K). */
export function satT(T: number): { f: Props; g: Props; p: number } {
  const p = psat(T);
  const hit = satCache.get(T);
  if (hit) return { ...hit, p };
  let f: Props, g: Props;
  if (T <= 623.15) {
    f = region1(T, p);
    g = region2(T, p);
  } else {
    const fn = (r: number) => p3(r, T) - p;
    const tc = T >= TC - 1e-6;
    const rf = tc ? RHOC : solve(fn, 820, RHOC, { n: 600 });
    const rg = tc ? RHOC : solve(fn, 30, RHOC, { n: 600 });
    f = region3(rf, T);
    g = region3(rg, T);
    f.p = p;
    g.p = p;
  }
  f = { ...f, phase: "liquid", x: 0 };
  g = { ...g, phase: "vapor", x: 1 };
  if (satCache.size > 2000) satCache.clear();
  satCache.set(T, { f, g });
  return { f, g, p };
}

export function satP(p: number) {
  return satT(tsat(p));
}

/** Two-phase mixture at saturation temperature T with quality x. */
export function mixT(T: number, x: number): Props {
  const { f, g, p } = satT(T);
  const m = (a: number, b: number) => a + x * (b - a);
  const v = m(f.v, g.v);
  return { T, p, v, rho: 1 / v, h: m(f.h, g.h), u: m(f.u, g.u), s: m(f.s, g.s), cp: NaN, cv: NaN, w: NaN, x, region: 4, phase: "mixture" };
}

export type Key = "T" | "p" | "h" | "s" | "v" | "x" | "u";

function get(pr: Props, k: Key): number {
  return pr[k];
}

/** State at pressure p (MPa) given one other property (h, s, v or u), including the two-phase region. */
export function stateP(p: number, k: Exclude<Key, "p" | "T" | "x">, val: number): Props {
  if (p < P_TRIPLE * 0.999 || p > P_MAX) throw new RangeError("out");
  if (p < PC) {
    const Ts = tsat(p);
    const { f, g } = satT(Ts);
    const a = get(f, k), b = get(g, k);
    if ((val - a) * (val - b) <= 0) {
      const x = (val - a) / (b - a);
      return mixT(Ts, x);
    }
    const liquid = (val - a) * (b - a) < 0; // beyond the liquid end
    if (liquid) {
      const T = solve((T) => get(propsTP(T, p), k) - val, T_MIN, Ts - 1e-9, { n: 24 });
      if (!Number.isFinite(T)) throw new RangeError("out");
      return propsTP(T, p);
    }
    const T = solve((T) => get(propsTP(T, p), k) - val, Ts + 1e-9, T_MAX5, { n: 48 });
    if (!Number.isFinite(T)) throw new RangeError("out");
    return propsTP(T, p);
  }
  const hi = p <= 50 ? T_MAX5 : T_MAX;
  const T = solve((T) => get(propsTP(T, p), k) - val, T_MIN, hi, { n: 60 });
  if (!Number.isFinite(T)) throw new RangeError("out");
  return propsTP(T, p);
}

/** State at temperature T (K) given one other property (h, s, v or u), including the two-phase region. */
export function stateT(T: number, k: Exclude<Key, "p" | "T" | "x">, val: number): Props {
  if (T < T_MIN || T > T_MAX5) throw new RangeError("out");
  const pmax = T > T_MAX ? 50 : P_MAX;
  const f = (p: number) => get(propsTP(T, p), k) - val;
  if (T < TC) {
    const { f: sf, g: sg, p: ps } = satT(T);
    const a = get(sf, k), b = get(sg, k);
    if ((val - a) * (val - b) <= 0) return mixT(T, (val - a) / (b - a));
    // Vapour side first (low pressure), then compressed liquid.
    let p = solve(f, P_TRIPLE * 0.5 > 1e-7 ? 1e-7 : P_TRIPLE, ps * (1 - 1e-9), { n: 120, log: true });
    if (!Number.isFinite(p)) p = solve(f, ps * (1 + 1e-9), pmax, { n: 120, log: true });
    if (!Number.isFinite(p)) throw new RangeError("out");
    return propsTP(T, p);
  }
  const p = solve(f, 1e-6, pmax, { n: 200, log: true });
  if (!Number.isFinite(p)) throw new RangeError("out");
  return propsTP(T, p);
}

/**
 * General solver from any two of T, p, h, s, v, u, x. Pairs without T or p are solved by
 * scanning pressure (log scale) for the first matching state.
 */
export function stateFrom(k1: Key, v1: number, k2: Key, v2: number): Props {
  if (k1 === k2) throw new RangeError("same");
  // Normalize ordering: T first, then p.
  if (k2 === "T" || (k2 === "p" && k1 !== "T")) return stateFrom(k2, v2, k1, v1);
  if (k1 === "T" && k2 === "p") return propsTP(v1, v2);
  if (k1 === "T" && k2 === "x") {
    if (v1 < T_MIN || v1 > TC || v2 < 0 || v2 > 1) throw new RangeError("out");
    return mixT(v1, v2);
  }
  if (k1 === "p" && k2 === "x") {
    if (v1 < P_TRIPLE * 0.999 || v1 > PC || v2 < 0 || v2 > 1) throw new RangeError("out");
    return mixT(tsat(v1), v2);
  }
  if (k1 === "T") return stateT(v1, k2 as "h", v2);
  if (k1 === "p") return stateP(v1, k2 as "h", v2);
  // Neither T nor p.
  if (k2 === "x" || k1 === "x") {
    const [kk, vv, xq] = k1 === "x" ? [k2, v2, v1] : [k1, v1, v2];
    if (xq < 0 || xq > 1) throw new RangeError("out");
    const T = solve((T) => get(mixT(T, xq), kk) - vv, T_MIN, TC - 1e-6, { n: 200 });
    if (!Number.isFinite(T)) throw new RangeError("out");
    return mixT(T, xq);
  }
  const g = (p: number) => {
    try {
      return get(stateP(p, k1 as "h", v1), k2) - v2;
    } catch {
      return NaN;
    }
  };
  const p = solve(g, 1e-5, P_MAX, { n: 100, log: true });
  if (!Number.isFinite(p)) throw new RangeError("out");
  return stateP(p, k1 as "h", v1);
}
