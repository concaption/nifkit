// Rectangular RC beam flexure (singly and doubly reinforced) for three codes, from the published
// stress-block equations: ACI 318 (Whitney block, phi from net tensile strain), IS 456 (0.36 fck b xu at 0.42 xu,
// design stress 0.87 fy, Fig. 23 strain curve for HYSD bars) and Eurocode 2 (lambda = 0.8, eta = 1, fck <= 50 MPa).
// Units: N and mm (MPa = N/mm^2). Moments in N·mm.

export type Code = "aci" | "is" | "ec2";
export type RcInput = {
  code: Code;
  b: number; // width, mm
  h: number; // overall depth, mm
  d: number; // effective depth, mm
  dc: number; // depth to compression steel, mm
  fc: number; // f'c (ACI) or fck (IS, EC2), MPa
  fy: number; // fy or fyk, MPa
  Es: number; // MPa
  alphaCC: number; // EC2 only (0.85 UK NA, 1.0 recommended)
  hysd: boolean; // IS only: cold-worked / HYSD bar curve (true) or mild steel bilinear (false)
};

export type CodeParams = {
  ecu: number; // ultimate concrete strain
  k1: number; // compression force = k1 * b * x  (N/mm per mm of b per mm of x)
  k2: number; // centroid of compression from top = k2 * x
  blockDepth: number; // block depth ratio (a = ratio * x), used for compression-steel displacement
  blockStress: number; // stress of the block (to deduct at compression steel)
  fyd: number; // design yield stress of reinforcement
  xlimRatio: number; // limiting neutral axis depth / d
  beta1?: number;
};

export function params(i: RcInput): CodeParams {
  if (i.code === "aci") {
    const beta1 = Math.min(0.85, Math.max(0.65, 0.85 - (0.05 * (i.fc - 28)) / 7));
    return { ecu: 0.003, k1: 0.85 * beta1 * i.fc, k2: beta1 / 2, blockDepth: beta1, blockStress: 0.85 * i.fc, fyd: i.fy, xlimRatio: 0.003 / (0.003 + 0.005), beta1 };
  }
  if (i.code === "is") {
    const fyd = 0.87 * i.fy;
    return { ecu: 0.0035, k1: 0.36 * i.fc, k2: 0.42, blockDepth: 1, blockStress: 0.446 * i.fc, fyd, xlimRatio: 0.0035 / (0.0055 + fyd / i.Es) };
  }
  const fcd = (i.alphaCC * i.fc) / 1.5;
  return { ecu: 0.0035, k1: 0.8 * fcd, k2: 0.4, blockDepth: 0.8, blockStress: fcd, fyd: i.fy / 1.15, xlimRatio: 0.45 };
}

/** IS 456 Fig. 23 design curve for cold-worked bars: (stress ratio of 0.87 fy, inelastic strain). */
const IS_CURVE: [number, number][] = [
  [0.8, 0],
  [0.85, 0.0001],
  [0.9, 0.0003],
  [0.95, 0.0007],
  [0.975, 0.001],
  [1.0, 0.002],
];

/** Design steel stress (signed) for a strain, per code. */
export function steelStress(i: RcInput, eps: number): number {
  const p = params(i);
  const s = Math.sign(eps), e = Math.abs(eps);
  if (i.code === "is" && i.hysd) {
    const f = p.fyd;
    const pts = IS_CURVE.map(([r, ei]) => [(r * f) / i.Es + ei, r * f] as [number, number]);
    if (e <= pts[0][0]) return s * i.Es * e;
    for (let k = 1; k < pts.length; k++) {
      if (e <= pts[k][0]) {
        const [e0, f0] = pts[k - 1], [e1, f1] = pts[k];
        return s * (f0 + ((f1 - f0) * (e - e0)) / (e1 - e0));
      }
    }
    return s * f;
  }
  return s * Math.min(i.Es * e, p.fyd);
}

export type Analysis = {
  x: number; // neutral axis depth
  Cc: number; // concrete force, N
  Cs: number; // compression steel net force, N
  T: number; // tension steel force, N
  epsS: number; // tension steel strain
  epsSc: number;
  fs: number;
  fsc: number;
  Mn: number; // nominal (ACI) or design (IS, EC2) moment capacity, N·mm
  phi: number; // ACI strength reduction (1 for IS/EC2)
  Mcap: number; // phi*Mn (ACI) or MuR (IS) / MRd (EC2)
  mode: "tension" | "transition" | "compression";
};

/** Strain compatibility analysis of a given section (As tension, Asc compression). */
export function analyse(i: RcInput, As: number, Asc: number): Analysis {
  const p = params(i);
  const blockA = (x: number) => Math.min(p.blockDepth * x, i.h);
  const forces = (x: number) => {
    const a = blockA(x);
    // concrete: scale k1 when the block is cut by the section depth
    const Cc = p.blockDepth * x > i.h ? p.blockStress * i.b * i.h : p.k1 * i.b * x;
    const epsSc = (p.ecu * (x - i.dc)) / x;
    const fsc = steelStress(i, epsSc);
    const Cs = Asc > 0 ? Asc * (fsc - (i.dc < a ? p.blockStress : 0)) : 0;
    const epsS = (p.ecu * (i.d - x)) / x;
    const fs = steelStress(i, epsS);
    const T = As * fs;
    return { Cc, Cs, T, epsS, epsSc, fs, fsc, a };
  };
  let lo = 1e-6 * i.d, hi = 20 * i.h;
  for (let k = 0; k < 200; k++) {
    const mid = (lo + hi) / 2;
    const f = forces(mid);
    if (f.Cc + f.Cs - f.T > 0) hi = mid;
    else lo = mid;
  }
  const x = (lo + hi) / 2;
  const f = forces(x);
  const zc = p.blockDepth * x > i.h ? i.h / 2 : p.k2 * x;
  const Mn = f.Cc * (i.d - zc) + f.Cs * (i.d - i.dc);
  let phi = 1;
  let mode: Analysis["mode"] = "tension";
  const ety = p.fyd / i.Es;
  if (i.code === "aci") {
    phi = Math.min(0.9, Math.max(0.65, 0.65 + (0.25 * (f.epsS - ety)) / 0.003));
    mode = f.epsS >= ety + 0.003 ? "tension" : f.epsS <= ety ? "compression" : "transition";
  } else {
    mode = x <= p.xlimRatio * i.d * 1.0001 ? "tension" : f.epsS >= ety ? "transition" : "compression";
  }
  return { x, Cc: f.Cc, Cs: f.Cs, T: f.T, epsS: f.epsS, epsSc: f.epsSc, fs: f.fs, fsc: f.fsc, Mn, phi, Mcap: phi * Mn, mode };
}

export type Design = {
  Mt: number; // target resisting moment used (Mu/0.9 for ACI)
  xlim: number;
  Mlim: number; // limiting singly reinforced moment (in target terms)
  doubly: boolean;
  x: number; // neutral axis of singly part
  As1: number;
  As2: number;
  As: number; // total tension steel required (before min)
  Asc: number;
  fsc: number;
  AsMin: number;
  AsMax: number;
  AsReq: number; // max(As, AsMin)
  invalid?: "dc" | "fsc";
};

export function minSteel(i: RcInput): number {
  if (i.code === "aci") return (Math.max(0.25 * Math.sqrt(i.fc), 1.4) / i.fy) * i.b * i.d;
  if (i.code === "is") return ((0.85 * i.b * i.d) / i.fy);
  const fctm = 0.3 * Math.pow(i.fc, 2 / 3);
  return Math.max((0.26 * fctm) / i.fy, 0.0013) * i.b * i.d;
}
export function maxSteel(i: RcInput): number {
  // ACI: net tensile strain >= 0.004 for beams (singly); IS and EC2: 0.04 of gross area
  if (i.code === "aci") {
    const p = params(i);
    const c = (0.003 / (0.003 + 0.004)) * i.d;
    return (p.k1 * i.b * c) / i.fy;
  }
  return 0.04 * i.b * i.h;
}

/** Required reinforcement for a factored moment Mu (N·mm). */
export function design(i: RcInput, Mu: number): Design {
  const p = params(i);
  const Mt = i.code === "aci" ? Mu / 0.9 : Mu;
  const xlim = p.xlimRatio * i.d;
  const Mlim = p.k1 * i.b * xlim * (i.d - p.k2 * xlim);
  const AsMin = minSteel(i), AsMax = maxSteel(i);
  if (Mt <= Mlim) {
    const disc = i.d * i.d - (4 * p.k2 * Mt) / (p.k1 * i.b);
    const x = (i.d - Math.sqrt(Math.max(0, disc))) / (2 * p.k2);
    const As = (p.k1 * i.b * x) / p.fyd;
    return { Mt, xlim, Mlim, doubly: false, x, As1: As, As2: 0, As, Asc: 0, fsc: 0, AsMin, AsMax, AsReq: Math.max(As, AsMin) };
  }
  const As1 = (p.k1 * i.b * xlim) / p.fyd;
  const M2 = Mt - Mlim;
  const epsSc = (p.ecu * (xlim - i.dc)) / xlim;
  const fsc = steelStress(i, epsSc);
  const net = fsc - (i.dc < p.blockDepth * xlim ? p.blockStress : 0);
  const As2 = M2 / (p.fyd * (i.d - i.dc));
  const Asc = net > 0 ? M2 / (net * (i.d - i.dc)) : Infinity;
  const As = As1 + As2;
  return { Mt, xlim, Mlim, doubly: true, x: xlim, As1, As2, As, Asc, fsc, AsMin, AsMax, AsReq: Math.max(As, AsMin), invalid: i.dc >= xlim ? "dc" : net <= 0 ? "fsc" : undefined };
}

export const BAR_DIAS = [10, 12, 16, 20, 25, 28, 32];
export const barArea = (db: number) => (Math.PI * db * db) / 4;

export type BarOption = { db: number; n: number; area: number; layers: number; spacing: number };
/** Bar options meeting As, with clear spacing check (min clear spacing = max(db, 25 mm, agg + 5 mm)). */
export function barOptions(As: number, b: number, cover: number, stirrup: number, agg: number): BarOption[] {
  const out: BarOption[] = [];
  for (const db of BAR_DIAS) {
    const n = Math.max(2, Math.ceil(As / barArea(db) - 1e-9));
    if (n > 12) continue;
    const smin = Math.max(db, 25, agg + 5);
    const width = b - 2 * (cover + stirrup);
    const perLayer = Math.max(1, Math.floor((width + smin) / (db + smin)));
    const layers = Math.ceil(n / perLayer);
    const inRow = Math.min(n, perLayer);
    const spacing = inRow > 1 ? (width - inRow * db) / (inRow - 1) : width - db;
    out.push({ db, n, area: n * barArea(db), layers, spacing });
  }
  return out;
}
