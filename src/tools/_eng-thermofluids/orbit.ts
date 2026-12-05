// Rocket equation and Hohmann transfer helpers.
export const G0 = 9.80665;

export const BODIES: { id: string; mu: number; R: number }[] = [
  { id: "earth", mu: 3.986004418e14, R: 6371e3 },
  { id: "moon", mu: 4.9048695e12, R: 1737.4e3 },
  { id: "mars", mu: 4.282837e13, R: 3389.5e3 },
  { id: "venus", mu: 3.24859e14, R: 6051.8e3 },
  { id: "jupiter", mu: 1.26686534e17, R: 69911e3 },
  { id: "sun", mu: 1.32712440018e20, R: 695700e3 },
];

export function hohmann(mu: number, r1: number, r2: number) {
  const v1 = Math.sqrt(mu / r1), v2 = Math.sqrt(mu / r2);
  const a = (r1 + r2) / 2;
  const vp = Math.sqrt(mu * (2 / r1 - 1 / a)), va = Math.sqrt(mu * (2 / r2 - 1 / a));
  const dv1 = Math.abs(vp - v1), dv2 = Math.abs(v2 - va);
  return { v1, v2, a, e: Math.abs(r2 - r1) / (r1 + r2), vp, va, dv1, dv2, total: dv1 + dv2, tof: Math.PI * Math.sqrt(a ** 3 / mu), T1: 2 * Math.PI * Math.sqrt(r1 ** 3 / mu), T2: 2 * Math.PI * Math.sqrt(r2 ** 3 / mu) };
}

export type Stage = { isp: number; prop: number; dry: number };
export function staging(stages: Stage[], payload: number) {
  const out: { m0: number; mf: number; dv: number }[] = [];
  for (let i = 0; i < stages.length; i++) {
    const above = stages.slice(i + 1).reduce((s, x) => s + x.prop + x.dry, 0) + payload;
    const m0 = above + stages[i].prop + stages[i].dry;
    const mf = above + stages[i].dry;
    out.push({ m0, mf, dv: stages[i].isp * G0 * Math.log(m0 / mf) });
  }
  return { stages: out, total: out.reduce((s, x) => s + x.dv, 0), gLOM: out[0]?.m0 ?? payload, payloadFrac: payload / (out[0]?.m0 ?? payload) };
}
