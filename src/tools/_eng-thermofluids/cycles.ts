// Ideal and real-component power cycles. Air-standard cycles use constant cp, cv (cold air standard
// unless the user changes cp); the Rankine cycle uses IAPWS-IF97 water properties.
import * as W from "./if97";

export type Pt = { T: number; p: number; v: number; s: number; h: number; x?: number };
export type Path = { T: number; p: number; v: number; s: number }[];
export type CycleResult = {
  states: Pt[];
  paths: Path[];
  qin: number;
  qout: number;
  wnet: number;
  eta: number;
  extra: Record<string, number>;
};

type Gas = { cp: number; R: number }; // kJ/(kg K)

function gasPt(gas: Gas, T: number, p: number, T1: number, p1: number): Pt {
  const v = (gas.R * T) / p; // p in kPa -> v in m3/kg
  return { T, p, v, s: gas.cp * Math.log(T / T1) - gas.R * Math.log(p / p1), h: gas.cp * T };
}

/** Sample a process between two states: polytropic (p geometric), isochoric or isobaric. */
function gasPath(gas: Gas, a: Pt, b: Pt, kind: "poly" | "v" | "p", T1: number, p1: number, n = 40): Path {
  const out: Path = [];
  for (let i = 0; i <= n; i++) {
    const f = i / n;
    let T: number, p: number;
    if (kind === "poly") {
      p = a.p * (b.p / a.p) ** f;
      T = Math.abs(b.p - a.p) < 1e-12 ? a.T + (b.T - a.T) * f : a.T * (b.T / a.T) ** (Math.log(p / a.p) / Math.log(b.p / a.p));
    } else if (kind === "v") {
      T = a.T + (b.T - a.T) * f;
      p = (gas.R * T) / a.v;
    } else {
      T = a.T + (b.T - a.T) * f;
      p = a.p;
    }
    const q = gasPt(gas, T, p, T1, p1);
    out.push({ T, p, v: q.v, s: q.s });
  }
  return out;
}

/** Otto cycle. p1 kPa, T1 K, qin kJ/kg (or T3 if given). */
export function otto(o: { T1: number; p1: number; r: number; cp: number; R: number; qin?: number; T3?: number }): CycleResult {
  const gas = { cp: o.cp, R: o.R };
  const cv = o.cp - o.R, g = o.cp / cv;
  const s1 = gasPt(gas, o.T1, o.p1, o.T1, o.p1);
  const v2 = s1.v / o.r;
  const T2 = o.T1 * o.r ** (g - 1);
  const s2 = gasPt(gas, T2, (o.R * T2) / v2, o.T1, o.p1);
  const T3 = o.T3 ?? T2 + (o.qin ?? 0) / cv;
  const s3 = gasPt(gas, T3, (o.R * T3) / v2, o.T1, o.p1);
  const T4 = T3 / o.r ** (g - 1);
  const s4 = gasPt(gas, T4, (o.R * T4) / s1.v, o.T1, o.p1);
  const qin = cv * (T3 - T2), qout = cv * (T4 - o.T1), wnet = qin - qout;
  return {
    states: [s1, s2, s3, s4],
    paths: [gasPath(gas, s1, s2, "poly", o.T1, o.p1), gasPath(gas, s2, s3, "v", o.T1, o.p1), gasPath(gas, s3, s4, "poly", o.T1, o.p1), gasPath(gas, s4, s1, "v", o.T1, o.p1)],
    qin,
    qout,
    wnet,
    eta: wnet / qin,
    extra: { mep: wnet / (s1.v - v2), etaIdeal: 1 - 1 / o.r ** (g - 1), gamma: g },
  };
}

export function diesel(o: { T1: number; p1: number; r: number; cp: number; R: number; rc?: number; qin?: number }): CycleResult {
  const gas = { cp: o.cp, R: o.R };
  const cv = o.cp - o.R, g = o.cp / cv;
  const s1 = gasPt(gas, o.T1, o.p1, o.T1, o.p1);
  const v2 = s1.v / o.r;
  const T2 = o.T1 * o.r ** (g - 1);
  const s2 = gasPt(gas, T2, (o.R * T2) / v2, o.T1, o.p1);
  const T3 = o.rc ? T2 * o.rc : T2 + (o.qin ?? 0) / o.cp;
  const rc = T3 / T2;
  const s3 = gasPt(gas, T3, s2.p, o.T1, o.p1);
  const T4 = T3 * (rc / o.r) ** (g - 1);
  const s4 = gasPt(gas, T4, (o.R * T4) / s1.v, o.T1, o.p1);
  const qin = o.cp * (T3 - T2), qout = cv * (T4 - o.T1), wnet = qin - qout;
  return {
    states: [s1, s2, s3, s4],
    paths: [gasPath(gas, s1, s2, "poly", o.T1, o.p1), gasPath(gas, s2, s3, "p", o.T1, o.p1), gasPath(gas, s3, s4, "poly", o.T1, o.p1), gasPath(gas, s4, s1, "v", o.T1, o.p1)],
    qin,
    qout,
    wnet,
    eta: wnet / qin,
    extra: { mep: wnet / (s1.v - v2), rc, etaIdeal: 1 - (1 / o.r ** (g - 1)) * ((rc ** g - 1) / (g * (rc - 1))), gamma: g },
  };
}

export function brayton(o: { T1: number; p1: number; rp: number; T3: number; cp: number; R: number; etaC: number; etaT: number; regen: number }): CycleResult {
  const gas = { cp: o.cp, R: o.R };
  const k = o.R / o.cp; // (g-1)/g
  const s1 = gasPt(gas, o.T1, o.p1, o.T1, o.p1);
  const p2 = o.p1 * o.rp;
  const T2s = o.T1 * o.rp ** k;
  const T2 = o.T1 + (T2s - o.T1) / o.etaC;
  const s2 = gasPt(gas, T2, p2, o.T1, o.p1);
  const T4s = o.T3 / o.rp ** k;
  const T4 = o.T3 - o.etaT * (o.T3 - T4s);
  const Tx = T2 + o.regen * Math.max(T4 - T2, 0); // after regenerator (cold side)
  const Ty = T4 - (Tx - T2); // hot side exit
  const s3 = gasPt(gas, o.T3, p2, o.T1, o.p1);
  const s4 = gasPt(gas, T4, o.p1, o.T1, o.p1);
  const wc = o.cp * (T2 - o.T1), wt = o.cp * (o.T3 - T4);
  const qin = o.cp * (o.T3 - Tx), wnet = wt - wc, qout = qin - wnet;
  const sx = gasPt(gas, Tx, p2, o.T1, o.p1), sy = gasPt(gas, Ty, o.p1, o.T1, o.p1);
  const regen = o.regen > 0 && T4 > T2;
  const states = regen ? [s1, s2, sx, s3, s4, sy] : [s1, s2, s3, s4];
  const paths = regen
    ? [gasPath(gas, s1, s2, "poly", o.T1, o.p1), gasPath(gas, s2, sx, "p", o.T1, o.p1), gasPath(gas, sx, s3, "p", o.T1, o.p1), gasPath(gas, s3, s4, "poly", o.T1, o.p1), gasPath(gas, s4, sy, "p", o.T1, o.p1), gasPath(gas, sy, s1, "p", o.T1, o.p1)]
    : [gasPath(gas, s1, s2, "poly", o.T1, o.p1), gasPath(gas, s2, s3, "p", o.T1, o.p1), gasPath(gas, s3, s4, "poly", o.T1, o.p1), gasPath(gas, s4, s1, "p", o.T1, o.p1)];
  return { states, paths, qin, qout, wnet, eta: wnet / qin, extra: { wc, wt, bwr: wc / wt, etaIdeal: 1 - 1 / o.rp ** k, T2s, T4s } };
}

/** Rankine cycle with superheat. pb, pc in MPa; T3 in K (raised to saturation if below). */
export function rankine(o: { pb: number; pc: number; T3: number; etaP: number; etaT: number }): CycleResult {
  const sat1 = W.satP(o.pc);
  const f1 = sat1.f;
  const s1: Pt = { T: f1.T, p: o.pc * 1000, v: f1.v, s: f1.s, h: f1.h, x: 0 };
  const s2s = W.stateFrom("p", o.pb, "s", f1.s);
  const h2 = f1.h + (s2s.h - f1.h) / o.etaP;
  const st2 = W.stateFrom("p", o.pb, "h", h2);
  const s2: Pt = { T: st2.T, p: o.pb * 1000, v: st2.v, s: st2.s, h: st2.h };
  const Tsb = o.pb < W.PC ? W.tsat(o.pb) : 0;
  const st3 = o.T3 <= Tsb + 1e-6 ? W.satT(Tsb).g : W.propsTP(o.T3, o.pb);
  const s3: Pt = { T: st3.T, p: o.pb * 1000, v: st3.v, s: st3.s, h: st3.h, x: o.T3 <= Tsb + 1e-6 ? 1 : undefined };
  const st4s = W.stateFrom("p", o.pc, "s", st3.s);
  const h4 = st3.h - o.etaT * (st3.h - st4s.h);
  const st4 = W.stateFrom("p", o.pc, "h", h4);
  const s4: Pt = { T: st4.T, p: o.pc * 1000, v: st4.v, s: st4.s, h: st4.h, x: st4.x };
  const wp = s2.h - s1.h, wt = s3.h - s4.h, qin = s3.h - s2.h, qout = s4.h - s1.h, wnet = wt - wp;
  // Paths
  const mk = (pr: W.Props) => ({ T: pr.T, p: pr.p * 1000, v: pr.v, s: pr.s });
  const pump: Path = [s1, s2].map((q) => ({ T: q.T, p: q.p, v: q.v, s: q.s }));
  const heat: Path = [];
  for (let i = 0; i <= 50; i++) {
    const h = s2.h + ((s3.h - s2.h) * i) / 50;
    heat.push(mk(W.stateFrom("p", o.pb, "h", h)));
  }
  const exp: Path = [];
  for (let i = 0; i <= 30; i++) {
    const p = o.pb * (o.pc / o.pb) ** (i / 30);
    const s = s3.s + ((s4.s - s3.s) * i) / 30;
    try {
      exp.push(mk(W.stateFrom("p", p, "s", s)));
    } catch {
      /* skip */
    }
  }
  const cond: Path = [];
  for (let i = 0; i <= 20; i++) {
    const h = s4.h + ((s1.h - s4.h) * i) / 20;
    cond.push(mk(W.stateFrom("p", o.pc, "h", h)));
  }
  return { states: [s1, s2, s3, s4], paths: [pump, heat, exp, cond], qin, qout, wnet, eta: wnet / qin, extra: { wp, wt, bwr: wp / wt, x4: st4.x, x4s: st4s.x, Tsb, carnot: 1 - s1.T / s3.T } };
}
