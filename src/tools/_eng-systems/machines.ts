// Electrical machines math for the eng-systems pack: induction motor equivalent circuit, transformer
// OC/SC test parameters, regulation and efficiency, DC motor speed-torque, per-unit conversion.
// Pure functions (no React) so they can be checked with plain node.
import { type C, cabs, cadd, carg, cdiv, cmul, cpar, cx } from "./num";

/* ------------------------------------------------------------ induction motor ------------------------------------------------------------ */

export type IMParams = {
  vLine: number; // line voltage, V
  f: number; // Hz
  poles: number;
  delta: boolean; // stator connection
  r1: number;
  x1: number;
  r2: number; // referred to stator
  x2: number;
  xm: number;
  pCore: number; // W, lumped
  pFw: number; // friction + windage, W
  pMisc: number; // stray, W
};

export type IMPoint = {
  s: number;
  nr: number; // rpm
  zin: C;
  i1: C;
  i1mag: number;
  pf: number;
  pin: number;
  pScl: number;
  pag: number;
  pRcl: number;
  pConv: number;
  pOut: number;
  tInd: number;
  tLoad: number;
  eff: number;
  i2: number;
};

export const imVph = (p: IMParams) => (p.delta ? p.vLine : p.vLine / Math.sqrt(3));
export const imSyncRpm = (p: IMParams) => (120 * p.f) / p.poles;
export const imWs = (p: IMParams) => (4 * Math.PI * p.f) / p.poles;

export function imThevenin(p: IMParams) {
  const v = imVph(p);
  const z1 = cx(p.r1, p.x1);
  const zm = cx(0, p.xm);
  const den = cx(p.r1, p.x1 + p.xm);
  const vth = cdiv(cmul(cx(v), zm), den);
  const zth = cdiv(cmul(zm, z1), den);
  return { vth: cabs(vth), rth: zth.re, xth: zth.im };
}

/** Operating point at slip s (0 < s <= 2; s = 1 is standstill). Lumped core loss subtracted from air-gap side. */
export function imPoint(p: IMParams, s: number): IMPoint {
  const v = imVph(p);
  const z2 = cx(p.r2 / s, p.x2);
  const zin = cadd(cx(p.r1, p.x1), cpar(cx(0, p.xm), z2));
  const i1 = cdiv(cx(v), zin);
  const i1mag = cabs(i1);
  const pf = Math.cos(carg(zin));
  const pin = 3 * v * i1mag * pf + p.pCore;
  const pScl = 3 * i1mag * i1mag * p.r1;
  const th = imThevenin(p);
  const i2 = th.vth / Math.hypot(th.rth + p.r2 / s, th.xth + p.x2);
  const pag = 3 * i2 * i2 * (p.r2 / s);
  const pRcl = s * pag;
  const pConv = (1 - s) * pag;
  const pOut = pConv - p.pFw - p.pMisc;
  const ws = imWs(p);
  const wr = (1 - s) * ws;
  const tInd = pag / ws;
  const tLoad = wr > 0 ? pOut / wr : NaN;
  return { s, nr: (1 - s) * imSyncRpm(p), zin, i1, i1mag, pf, pin, pScl, pag, pRcl, pConv, pOut, tInd, tLoad, eff: pOut / pin, i2 };
}

export function imMaxTorque(p: IMParams) {
  const th = imThevenin(p);
  const zx = Math.hypot(th.rth, th.xth + p.x2);
  const sMax = p.r2 / zx;
  const tMax = (3 * th.vth * th.vth) / (2 * imWs(p) * (th.rth + zx));
  return { sMax, tMax };
}

/* ------------------------------------------------------------ transformer ------------------------------------------------------------ */

export type XfTests = {
  s: number; // VA rating
  v1: number; // HV rated
  v2: number; // LV rated
  oc: { v: number; i: number; p: number; side: "hv" | "lv" };
  sc: { v: number; i: number; p: number; side: "hv" | "lv" };
};

export type XfModel = {
  a: number;
  rcHv: number;
  xmHv: number;
  reqHv: number;
  xeqHv: number;
  rcLv: number;
  xmLv: number;
  reqLv: number;
  xeqLv: number;
  pCore: number; // at rated voltage
  pCuRated: number; // at rated current
  zPu: number;
  rPu: number;
  xPu: number;
  ocPf: number;
  scPf: number;
};

/** Shunt branch from the open-circuit test, series branch from the short-circuit test (approximate equivalent circuit). */
export function xfModel(t: XfTests): XfModel {
  const a = t.v1 / t.v2;
  const k2 = a * a;
  // open circuit
  const yE = t.oc.i / t.oc.v;
  const g = t.oc.p / (t.oc.v * t.oc.v);
  const b = Math.sqrt(Math.max(0, yE * yE - g * g));
  const rc = 1 / g;
  const xm = 1 / b;
  const rcHv = t.oc.side === "hv" ? rc : rc * k2;
  const xmHv = t.oc.side === "hv" ? xm : xm * k2;
  // short circuit
  const zEq = t.sc.v / t.sc.i;
  const rEq = t.sc.p / (t.sc.i * t.sc.i);
  const xEq = Math.sqrt(Math.max(0, zEq * zEq - rEq * rEq));
  const reqHv = t.sc.side === "hv" ? rEq : rEq * k2;
  const xeqHv = t.sc.side === "hv" ? xEq : xEq * k2;
  // core loss scales with V^2, copper loss with I^2
  const vOcRated = t.oc.side === "hv" ? t.v1 : t.v2;
  const pCore = t.oc.p * (vOcRated / t.oc.v) ** 2;
  const iHvRated = t.s / t.v1;
  const pCuRated = iHvRated * iHvRated * reqHv;
  const zBaseHv = (t.v1 * t.v1) / t.s;
  return {
    a,
    rcHv,
    xmHv,
    reqHv,
    xeqHv,
    rcLv: rcHv / k2,
    xmLv: xmHv / k2,
    reqLv: reqHv / k2,
    xeqLv: xeqHv / k2,
    pCore,
    pCuRated,
    zPu: Math.hypot(reqHv, xeqHv) / zBaseHv,
    rPu: reqHv / zBaseHv,
    xPu: xeqHv / zBaseHv,
    ocPf: t.oc.p / (t.oc.v * t.oc.i),
    scPf: t.sc.p / (t.sc.v * t.sc.i),
  };
}

/**
 * Voltage regulation with rated secondary voltage at load fraction x and power factor pf
 * (lagging when lag = true). Exact phasor on the approximate circuit, referred to the HV side.
 */
export function xfRegulation(t: XfTests, m: XfModel, x: number, pf: number, lag: boolean) {
  const v2 = t.v1; // secondary referred to HV, rated
  const iMag = (x * t.s) / t.v1;
  const th = Math.acos(Math.min(1, Math.max(0, pf))) * (lag ? -1 : 1);
  const i = cx(iMag * Math.cos(th), iMag * Math.sin(th));
  const v1 = cadd(cx(v2), cmul(i, cx(m.reqHv, m.xeqHv)));
  const v1mag = cabs(v1);
  return { v1: v1mag, v1Angle: carg(v1), vr: ((v1mag - v2) / v2) * 100, iHv: iMag };
}

export function xfEfficiency(t: XfTests, m: XfModel, x: number, pf: number) {
  const pOut = x * t.s * pf;
  const pCu = x * x * m.pCuRated;
  return { pOut, pCu, eff: pOut / (pOut + m.pCore + pCu) };
}

/* ------------------------------------------------------------ DC motor ------------------------------------------------------------ */

export type DcType = "shunt" | "series" | "pm";
export type DcParams = {
  type: DcType;
  vt: number;
  ra: number; // armature circuit (incl. brushes, interpoles)
  rf: number; // shunt field circuit total (shunt only)
  rs: number; // series field (series only)
  // calibration point for the machine constant
  nRef: number; // rpm
  iRef: number; // armature current at nRef (shunt/pm: 0 = no load; series: required)
  pRot: number; // rotational losses, W (taken constant)
};

/** K·phi (V·s/rad) for shunt/PM, or Ks (V·s/(rad·A)) for series with linear magnetization. */
export function dcConstant(p: DcParams): number {
  const w = (p.nRef * 2 * Math.PI) / 60;
  if (p.type === "series") return (p.vt - p.iRef * (p.ra + p.rs)) / (w * p.iRef);
  return (p.vt - p.iRef * p.ra) / w;
}

export type DcPoint = { ia: number; il: number; ea: number; w: number; n: number; tInd: number; tOut: number; pIn: number; pConv: number; pOut: number; eff: number; ifield: number };

/** Operating point for a given armature current. */
export function dcAtIa(p: DcParams, ia: number): DcPoint {
  const k = dcConstant(p);
  const ifield = p.type === "shunt" ? p.vt / p.rf : p.type === "series" ? ia : 0;
  const rArm = p.type === "series" ? p.ra + p.rs : p.ra;
  const ea = p.vt - ia * rArm;
  const kphi = p.type === "series" ? k * ia : k;
  const w = ea / kphi;
  const tInd = kphi * ia;
  const il = ia + (p.type === "shunt" ? ifield : 0);
  const pIn = p.vt * il;
  const pConv = ea * ia;
  const pOut = pConv - p.pRot;
  return { ia, il, ea, w, n: (w * 60) / (2 * Math.PI), tInd, tOut: w > 0 ? pOut / w : NaN, pIn, pConv, pOut, eff: pOut / pIn, ifield };
}

/** Armature current that produces induced torque T. */
export function dcIaForTorque(p: DcParams, t: number): number {
  const k = dcConstant(p);
  return p.type === "series" ? Math.sqrt(Math.max(0, t / k)) : t / k;
}

/* ------------------------------------------------------------ per unit ------------------------------------------------------------ */

/** Change of base for an impedance in per unit. Voltages in any consistent unit, powers likewise. */
export const puChangeBase = (zOld: number, vOld: number, sOld: number, vNew: number, sNew: number) => zOld * (vOld / vNew) ** 2 * (sNew / sOld);

export type PuKind = "gen" | "motor" | "xfmr" | "line" | "load";
export type PuItem = {
  kind: PuKind;
  name: string;
  s: number; // MVA rating (gen, motor, xfmr) or load MVA
  v: number; // kV rating (gen, motor) or xfmr low/from side; load kV
  v2: number; // xfmr to-side kV
  value: number; // X in pu on own rating (gen, motor, xfmr) or ohms (line) or load pf
};

export type PuZone = { index: number; vBase: number; zBase: number; iBase: number };
export type PuRow = { item: PuItem; zone: number; zone2?: number; pu: number; ohms: number; note: string };

/**
 * Radial chain: zone 1 has the given voltage base; every transformer starts a new zone whose base is
 * the previous base times (to-side / from-side) rating ratio.
 */
export function puSystem(sBase: number, vBase1: number, items: PuItem[]) {
  const zones: PuZone[] = [];
  const mk = (index: number, vb: number): PuZone => ({ index, vBase: vb, zBase: (vb * vb) / sBase, iBase: (sBase * 1e3) / (Math.sqrt(3) * vb) });
  zones.push(mk(1, vBase1));
  const rows: PuRow[] = [];
  for (const it of items) {
    const z = zones[zones.length - 1];
    if (it.kind === "xfmr") {
      // referred to the from side
      const pu = puChangeBase(it.value, it.v, it.s, z.vBase, sBase);
      const next = mk(z.index + 1, (z.vBase * it.v2) / it.v);
      zones.push(next);
      rows.push({ item: it, zone: z.index, zone2: next.index, pu, ohms: pu * z.zBase, note: "" });
    } else if (it.kind === "line") {
      rows.push({ item: it, zone: z.index, pu: it.value / z.zBase, ohms: it.value, note: "" });
    } else if (it.kind === "load") {
      // constant impedance load at rated voltage: Z = V^2 / S*, reported as |Z|
      const zl = (it.v * it.v) / it.s;
      rows.push({ item: it, zone: z.index, pu: zl / z.zBase, ohms: zl, note: "" });
    } else {
      const pu = puChangeBase(it.value, it.v, it.s, z.vBase, sBase);
      rows.push({ item: it, zone: z.index, pu, ohms: pu * z.zBase, note: "" });
    }
  }
  return { zones, rows };
}
