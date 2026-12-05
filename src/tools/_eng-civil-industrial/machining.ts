// Machining speeds and feeds: turning, milling, drilling. Pure functions, no imports. All inputs in metric:
// vc m/min, diameters and depths mm, feed mm/rev or mm/tooth, kc N/mm^2. Formulas are the standard
// handbook relations (n = 1000 vc / (pi D), vf = f n, MRR, Pc = MRR kc / 60e3).

export type Op = "turning" | "milling" | "drilling";

export type MachIn = {
  op: Op;
  vc: number; // cutting speed, m/min
  D: number; // workpiece (turning) or tool (milling, drilling) diameter, mm
  f: number; // feed: mm/rev (turning, drilling) or mm/tooth (milling)
  z: number; // teeth (milling)
  ap: number; // depth of cut (turning radial depth, milling axial depth), mm
  ae: number; // milling radial width of cut, mm
  L: number; // length of cut or hole depth, mm
  approach: number; // approach + overtravel, mm
  kc: number; // specific cutting force, N/mm^2
  r: number; // turning nose radius, mm
  maxRpm: number; // machine limit (0 = none)
  passes: number;
};

export type MachOut = {
  rpm: number;
  rpmIdeal: number;
  limited: boolean;
  vcActual: number; // m/min after the rpm limit
  vf: number; // feed rate mm/min
  mrr: number; // cm^3/min
  time: number; // min, all passes
  pc: number; // cutting power kW
  torque: number; // N m
  ra: number; // theoretical Ra, um (turning)
  rmax: number; // theoretical peak-to-valley, um (turning)
  tipLen: number; // drill point length (118 deg), mm
  hm: number; // milling average chip thickness mm (approx.)
  engage: number; // milling radial engagement ae / D
};

export function machining(p: MachIn): MachOut {
  const rpmIdeal = (1000 * p.vc) / (Math.PI * p.D);
  const limited = p.maxRpm > 0 && rpmIdeal > p.maxRpm;
  const rpm = limited ? p.maxRpm : rpmIdeal;
  const vcActual = (Math.PI * p.D * rpm) / 1000;
  const passes = Math.max(1, Math.round(p.passes));
  let vf = 0, mrr = 0, pc = 0, time = 0, ra = 0, rmax = 0, tipLen = 0, hm = 0, engage = 0;
  if (p.op === "turning") {
    vf = p.f * rpm;
    mrr = vcActual * p.ap * p.f; // cm^3/min (m/min x mm x mm = 1000 mm^3 per min)
    pc = (vcActual * p.ap * p.f * p.kc) / 60e3;
    time = ((p.L + p.approach) / vf) * passes;
    if (p.r > 0) {
      rmax = ((p.f * p.f) / (8 * p.r)) * 1000;
      ra = ((p.f * p.f) / (32 * p.r)) * 1000;
    }
  } else if (p.op === "milling") {
    vf = p.f * p.z * rpm;
    mrr = (p.ap * p.ae * vf) / 1000;
    pc = (p.ap * p.ae * vf * p.kc) / 60e6;
    time = ((p.L + p.approach) / vf) * passes;
    engage = p.ae / p.D;
    // Average chip thickness for a side cut: hm = fz * (1 - cos phi) / phi, phi = engagement angle (rad).
    const ratio = Math.min(1, Math.max(0, p.ae / p.D));
    const phi = Math.acos(1 - 2 * ratio);
    hm = phi > 0 ? (p.f * (1 - Math.cos(phi))) / phi : 0;
  } else {
    vf = p.f * rpm;
    mrr = (Math.PI * p.D * p.D * vf) / 4 / 1000;
    pc = (p.f * vcActual * p.D * p.kc) / 240e3;
    tipLen = p.D / 2 / Math.tan((59 * Math.PI) / 180);
    time = ((p.L + tipLen + p.approach) / vf) * passes;
  }
  const torque = rpm > 0 ? (pc * 1000 * 60) / (2 * Math.PI * rpm) : 0;
  return { rpm, rpmIdeal, limited, vcActual, vf, mrr, time, pc, torque, ra, rmax, tipLen, hm, engage };
}

/** Typical starting values (not a standard): carbide and HSS cutting speeds m/min, specific cutting force N/mm^2. */
export const MATERIALS: Record<string, { carbide: number; hss: number; kc: number }> = {
  aluminium: { carbide: 300, hss: 90, kc: 800 },
  brass: { carbide: 250, hss: 60, kc: 780 },
  lowCarbon: { carbide: 200, hss: 30, kc: 1800 },
  alloySteel: { carbide: 150, hss: 20, kc: 2100 },
  stainless: { carbide: 120, hss: 15, kc: 2300 },
  castIron: { carbide: 150, hss: 25, kc: 1100 },
  titanium: { carbide: 50, hss: 10, kc: 1500 },
  plastic: { carbide: 300, hss: 150, kc: 300 },
};

// Unit conversions.
export const FT_PER_M = 1 / 0.3048;
export const MM_PER_IN = 25.4;
export const KW_PER_HP = 0.745699872;
export const NM_PER_LBFFT = 1.3558179483;
export const CM3_PER_IN3 = 16.387064;
