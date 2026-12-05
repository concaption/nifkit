// Soil classification (USCS per the ASTM D2487 criteria, AASHTO per the M 145 criteria) and phase relationships.
// Pure functions, no imports, so they can be tested with node directly.

export type SievePt = { size: number; pass: number }; // size in mm, percent passing

/** Percent passing at `size` (mm), log-linear interpolation between sieves. NaN when outside the data range. */
export function passingAt(pts: SievePt[], size: number): number {
  const p = [...pts].filter((x) => x.size > 0 && Number.isFinite(x.pass)).sort((a, b) => b.size - a.size);
  if (!p.length) return NaN;
  if (size >= p[0].size) return Math.min(100, p[0].pass >= 100 || size === p[0].size ? p[0].pass : 100);
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[i], b = p[i + 1];
    if (size <= a.size && size >= b.size) {
      if (a.size === b.size) return a.pass;
      const f = (Math.log10(size) - Math.log10(b.size)) / (Math.log10(a.size) - Math.log10(b.size));
      return b.pass + f * (a.pass - b.pass);
    }
  }
  return NaN; // finer than the finest sieve
}

/** Grain size (mm) at which `pct` percent passes (D10, D30, D60), log-linear interpolation. NaN if not bracketed. */
export function dAt(pts: SievePt[], pct: number): number {
  const p = [...pts].filter((x) => x.size > 0 && Number.isFinite(x.pass)).sort((a, b) => b.size - a.size);
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[i], b = p[i + 1];
    if (pct <= a.pass && pct >= b.pass) {
      if (a.pass === b.pass) return b.size;
      const f = (pct - b.pass) / (a.pass - b.pass);
      return 10 ** (Math.log10(b.size) + f * (Math.log10(a.size) - Math.log10(b.size)));
    }
  }
  return NaN;
}

export const aLine = (ll: number) => 0.73 * (ll - 20);
export const uLine = (ll: number) => 0.9 * (ll - 8);

export type Plasticity = { ll: number; pl: number; np: boolean; organic: boolean };
export type Gradation = {
  p4750: number; // % passing 4.75 mm (No. 4)
  p2000: number; // No. 10
  p425: number; // No. 40
  p75: number; // No. 200 (0.075 mm)
  d10: number;
  d30: number;
  d60: number;
  cu: number;
  cc: number;
  gravel: number;
  sand: number;
  fines: number;
};

export function gradation(pts: SievePt[]): Gradation {
  const p4750 = passingAt(pts, 4.75), p2000 = passingAt(pts, 2), p425 = passingAt(pts, 0.425), p75 = passingAt(pts, 0.075);
  const d10 = dAt(pts, 10), d30 = dAt(pts, 30), d60 = dAt(pts, 60);
  return { p4750, p2000, p425, p75, d10, d30, d60, cu: d60 / d10, cc: (d30 * d30) / (d10 * d60), gravel: 100 - p4750, sand: p4750 - p75, fines: p75 };
}

/** Fine-grained symbol from plasticity (CL, ML, CL-ML, CH, MH, OL, OH) and whether the point is on/above the A-line. */
export function fineSymbol(pl: Plasticity): { sym: string; pi: number; above: boolean } {
  const pi = pl.np ? 0 : Math.max(0, pl.ll - pl.pl);
  const above = pi >= aLine(pl.ll);
  if (pl.organic) return { sym: pl.ll < 50 ? "OL" : "OH", pi, above };
  if (pl.ll < 50) {
    if (pi > 7 && above) return { sym: "CL", pi, above };
    if (pi >= 4 && pi <= 7 && above) return { sym: "CL-ML", pi, above };
    return { sym: "ML", pi, above };
  }
  return { sym: above ? "CH" : "MH", pi, above };
}

const FINE_NAME: Record<string, string> = { CL: "lean clay", "CL-ML": "silty clay", ML: "silt", CH: "fat clay", MH: "elastic silt", OL: "organic soil", OH: "organic soil" };

export type Uscs = { symbol: string; name: string; reason: string[]; pi: number; coarse: boolean; ok: boolean };

/** USCS group symbol and group name following the ASTM D2487 flow charts (laboratory method). */
export function classifyUSCS(g: Gradation, pl: Plasticity): Uscs {
  const reason: string[] = [];
  const F = g.fines;
  if (!Number.isFinite(F) || !Number.isFinite(g.p4750)) return { symbol: "?", name: "", reason: ["missing"], pi: NaN, coarse: false, ok: false };
  const fs = fineSymbol(pl);
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  if (F >= 50) {
    reason.push(`F200 = ${F.toFixed(1)}% >= 50%: fine-grained`);
    reason.push(`LL = ${pl.ll}, PI = ${fs.pi.toFixed(1)}, A-line PI = ${aLine(pl.ll).toFixed(2)} (${fs.above ? "on/above" : "below"})`);
    const coarse = 100 - F;
    const sandish = g.sand >= g.gravel;
    let name = FINE_NAME[fs.sym];
    if (coarse >= 30) {
      const other = sandish ? g.gravel : g.sand;
      name = (sandish ? "sandy " : "gravelly ") + name + (other >= 15 ? (sandish ? " with gravel" : " with sand") : "");
    } else if (coarse >= 15) name += sandish ? " with sand" : " with gravel";
    return { symbol: fs.sym, name: cap(name), reason, pi: fs.pi, coarse: false, ok: true };
  }
  const gravelly = g.gravel > g.sand;
  const L = gravelly ? "G" : "S";
  reason.push(`F200 = ${F.toFixed(1)}% < 50%: coarse-grained`);
  reason.push(`Gravel ${g.gravel.toFixed(1)}% ${gravelly ? ">" : "<="} sand ${g.sand.toFixed(1)}%: ${gravelly ? "gravel" : "sand"}`);
  const cuMin = gravelly ? 4 : 6;
  const well = g.cu >= cuMin && g.cc >= 1 && g.cc <= 3;
  const base = gravelly ? "gravel" : "sand";
  const other = gravelly ? g.sand : g.gravel;
  const withOther = other >= 15 ? (gravelly ? " with sand" : " with gravel") : "";
  const fineKind = fs.sym === "ML" || fs.sym === "MH" || fs.sym === "OL" || fs.sym === "OH" ? "M" : fs.sym === "CL-ML" ? "CM" : "C";
  if (F < 5 || F <= 12) {
    if (!Number.isFinite(g.cu) || !Number.isFinite(g.cc)) return { symbol: "?", name: "", reason: [...reason, "d10"], pi: fs.pi, coarse: true, ok: false };
    reason.push(`Cu = ${g.cu.toFixed(2)} (needs >= ${cuMin}), Cc = ${g.cc.toFixed(2)} (needs 1 to 3): ${well ? "well graded" : "poorly graded"}`);
  }
  if (F < 5) {
    const sym = L + (well ? "W" : "P");
    return { symbol: sym, name: cap(`${well ? "well-graded" : "poorly graded"} ${base}${withOther}`), reason, pi: fs.pi, coarse: true, ok: true };
  }
  if (F <= 12) {
    reason.push(`5% <= F200 <= 12%: dual symbol, fines plot as ${fs.sym}`);
    const fk = fineKind === "M" ? "M" : "C";
    const sym = `${L}${well ? "W" : "P"}-${L}${fk}`;
    const name = `${well ? "well-graded" : "poorly graded"} ${base} with ${fk === "M" ? "silt" : "clay"}${withOther ? (gravelly ? " and sand" : " and gravel") : ""}`;
    return { symbol: sym, name: cap(name), reason, pi: fs.pi, coarse: true, ok: true };
  }
  reason.push(`F200 > 12%: fines plot as ${fs.sym}`);
  const sym = fineKind === "CM" ? `${L}C-${L}M` : L + fineKind;
  const adj = fineKind === "M" ? "silty" : fineKind === "C" ? "clayey" : "silty, clayey";
  return { symbol: sym, name: cap(`${adj} ${base}${withOther}`), reason, pi: fs.pi, coarse: true, ok: true };
}

export type Aashto = { group: string; gi: number; label: string; rating: string; reason: string[] };

/** AASHTO M 145 group by left-to-right elimination plus the group index. */
export function classifyAASHTO(g: Gradation, pl: Plasticity): Aashto {
  const F = g.p75, P10 = g.p2000, P40 = g.p425;
  const LL = pl.np ? 0 : pl.ll;
  const PI = pl.np ? 0 : Math.max(0, pl.ll - pl.pl);
  const reason: string[] = [];
  let group = "";
  if (F <= 35) {
    if (P10 <= 50 && P40 <= 30 && F <= 15 && PI <= 6) group = "A-1-a";
    else if (P40 <= 50 && F <= 25 && PI <= 6) group = "A-1-b";
    else if (P40 >= 51 && F <= 10 && pl.np) group = "A-3";
    else if (LL <= 40 && PI <= 10) group = "A-2-4";
    else if (LL >= 41 && PI <= 10) group = "A-2-5";
    else if (LL <= 40) group = "A-2-6";
    else group = "A-2-7";
    reason.push(`No. 200 passing ${F.toFixed(1)}% <= 35%: granular material`);
  } else {
    reason.push(`No. 200 passing ${F.toFixed(1)}% > 35%: silt-clay material`);
    if (LL <= 40 && PI <= 10) group = "A-4";
    else if (LL >= 41 && PI <= 10) group = "A-5";
    else if (LL <= 40) group = "A-6";
    else group = PI <= LL - 30 ? "A-7-5" : "A-7-6";
  }
  let gi = 0;
  const partial = 0.01 * (F - 15) * (PI - 10);
  if (group === "A-2-6" || group === "A-2-7") gi = partial;
  else if (/^A-[4-7]/.test(group)) gi = (F - 35) * (0.2 + 0.005 * (LL - 40)) + partial;
  gi = Math.max(0, Math.round(gi));
  const rating = /^A-1|^A-3|^A-2/.test(group) ? "excellent to good" : "fair to poor";
  return { group, gi, label: `${group} (${gi})`, rating, reason };
}

// ---------------- Phase relationships ----------------

export type PhaseIn =
  | { mode: "e-w"; Gs: number; e: number; w: number }
  | { mode: "e-S"; Gs: number; e: number; S: number }
  | { mode: "w-S"; Gs: number; w: number; S: number }
  | { mode: "n-w"; Gs: number; n: number; w: number }
  | { mode: "gamma-w"; Gs: number; gamma: number; w: number }
  | { mode: "gd-w"; Gs: number; gd: number; w: number }
  | { mode: "lab"; Gs: number; M: number; Ms: number; V: number };

export type PhaseOut = {
  Gs: number;
  e: number;
  n: number;
  w: number; // fraction
  S: number; // fraction
  gamma: number;
  gd: number;
  gsat: number;
  gsub: number;
  airContent: number; // Va / V
  vs: number; // volume fractions of total
  vw: number;
  va: number;
  ok: boolean;
  err?: string;
};

/** Solve the three-phase diagram. Fractions for w, S, n; unit weights in the unit of `gw`. */
export function solvePhase(inp: PhaseIn, gw: number): PhaseOut {
  const Gs = inp.Gs;
  let e = NaN, w = NaN;
  switch (inp.mode) {
    case "e-w": e = inp.e; w = inp.w; break;
    case "e-S": e = inp.e; w = (inp.S * inp.e) / Gs; break;
    case "w-S": w = inp.w; e = (inp.w * Gs) / inp.S; break;
    case "n-w": e = inp.n / (1 - inp.n); w = inp.w; break;
    case "gamma-w": { w = inp.w; const gd = inp.gamma / (1 + w); e = (Gs * gw) / gd - 1; break; }
    case "gd-w": w = inp.w; e = (Gs * gw) / inp.gd - 1; break;
    case "lab": { w = (inp.M - inp.Ms) / inp.Ms; const Vs = inp.Ms / (Gs * 1); e = (inp.V - Vs) / Vs; break; }
  }
  const S = (w * Gs) / e;
  const bad = (m: string): PhaseOut => ({ Gs, e, n: NaN, w, S, gamma: NaN, gd: NaN, gsat: NaN, gsub: NaN, airContent: NaN, vs: NaN, vw: NaN, va: NaN, ok: false, err: m });
  if (!(Gs > 0) || !(e > 0) || !(w >= 0) || !Number.isFinite(e)) return bad("range");
  if (S > 1 + 1e-9) return bad("oversat");
  const n = e / (1 + e);
  const gd = (Gs * gw) / (1 + e);
  const gamma = gd * (1 + w);
  const gsat = ((Gs + e) * gw) / (1 + e);
  const vs = 1 / (1 + e), vw = (w * Gs) / (1 + e), va = Math.max(0, n - vw);
  return { Gs, e, n, w, S, gamma, gd, gsat, gsub: gsat - gw, airContent: va, vs, vw, va, ok: true };
}
