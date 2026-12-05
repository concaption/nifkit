// Concrete mix design by absolute volume, following the step order of ACI 211.1 and IS 10262.
// The look-up charts of those documents are NOT reproduced. Where a method reads a value from a chart
// (water content, w/c vs strength, coarse aggregate volume), this module gives a smooth published-trend
// approximation as a starting default that the user can override with the value from their code edition
// or trial mixes. Masses in kg per m^3, strengths in MPa, sizes in mm.

// ---------- shared ----------
export type Volumes = { water: number; cement: number; air: number; admix: number; coarse: number; fine: number };
export type Batch = { water: number; cement: number; coarse: number; fine: number; admix: number };

/** Moisture correction: aggregates weighed wet; free water = moisture - absorption (percent of SSD/oven-dry mass). */
export function fieldBatch(ssd: Batch, mcCoarse: number, absCoarse: number, mcFine: number, absFine: number): Batch {
  // Inputs are SSD masses. Stock moisture MC and absorption A are % of oven-dry mass.
  const odC = ssd.coarse / (1 + absCoarse / 100), odF = ssd.fine / (1 + absFine / 100);
  const wetC = odC * (1 + mcCoarse / 100), wetF = odF * (1 + mcFine / 100);
  const water = ssd.water - (wetC - ssd.coarse) - (wetF - ssd.fine);
  return { ...ssd, coarse: wetC, fine: wetF, water };
}

// ---------- ACI 211.1 ----------
/** Required average strength f'cr (ACI 318 equations). s = standard deviation (MPa) or null when unknown. */
export function aciFcr(fc: number, s: number | null): { fcr: number; rule: string } {
  if (s !== null && s > 0) {
    if (fc <= 35) {
      const a = fc + 1.34 * s, b = fc + 2.33 * s - 3.5;
      return a >= b ? { fcr: a, rule: "f'c + 1.34 s" } : { fcr: b, rule: "f'c + 2.33 s - 3.5" };
    }
    const a = fc + 1.34 * s, b = 0.9 * fc + 2.33 * s;
    return a >= b ? { fcr: a, rule: "f'c + 1.34 s" } : { fcr: b, rule: "0.90 f'c + 2.33 s" };
  }
  if (fc < 21) return { fcr: fc + 7, rule: "f'c + 7.0" };
  if (fc <= 35) return { fcr: fc + 8.3, rule: "f'c + 8.3" };
  return { fcr: 1.1 * fc + 5, rule: "1.10 f'c + 5.0" };
}

/** Approximate mixing water (kg/m^3) for slump and nominal maximum aggregate size (trend of ACI 211.1). */
export function aciWater(slump: number, dmax: number, airEntrained: boolean): number {
  const w0 = 308.3 - 35.7 * Math.log(dmax); // non-air-entrained, 75-100 mm slump
  const s = Math.pow(Math.max(10, slump) / 87.5, 0.1);
  return w0 * s * (airEntrained ? 0.9 : 1);
}
/** Approximate air content (%): entrapped (non-AE) or recommended for moderate exposure (AE). */
export function aciAir(dmax: number, airEntrained: boolean): number {
  const l = Math.log2(dmax / 9.5);
  return airEntrained ? Math.max(3, 6 - 0.6 * l) : Math.max(0.3, 3 - l);
}
/** Approximate w/c for a required average 28-day strength (Abrams-type fit of the ACI 211.1 trend). */
export function aciWc(fcr: number, airEntrained: boolean): number {
  return airEntrained ? 1.691 - 0.366 * Math.log(fcr) : 1.811 - 0.377 * Math.log(fcr);
}
/** Approximate dry-rodded coarse aggregate volume per unit volume of concrete. */
export function aciCoarseVol(dmax: number, fm: number): number {
  return 0.89 - 0.39 * Math.pow(9.5 / dmax, 0.75) - 0.1 * (fm - 2.4);
}

export type AciIn = {
  water: number; // kg/m3
  wc: number;
  air: number; // %
  coarseVol: number; // dry-rodded volume fraction
  druw: number; // dry-rodded unit weight of coarse agg, kg/m3
  sgCement: number;
  sgCoarse: number; // bulk SSD
  sgFine: number; // bulk SSD
  minCement: number;
};
export function aciMix(i: AciIn): { batch: Batch; vol: Volumes } {
  const cement = Math.max(i.water / i.wc, i.minCement);
  const coarse = i.coarseVol * i.druw;
  const vw = i.water / 1000, vc = cement / (i.sgCement * 1000), va = i.air / 100, vca = coarse / (i.sgCoarse * 1000);
  const vfa = 1 - vw - vc - va - vca;
  const fine = vfa * i.sgFine * 1000;
  return { batch: { water: i.water, cement, coarse, fine, admix: 0 }, vol: { water: vw, cement: vc, air: va, admix: 0, coarse: vca, fine: vfa } };
}

// ---------- IS 10262 ----------
/** Assumed standard deviation and factor X by grade (IS 10262:2019 values; editable in the tool). */
export function isAssumed(fck: number): { s: number; X: number } {
  if (fck <= 15) return { s: 3.5, X: 5.0 };
  if (fck <= 25) return { s: 4.0, X: 5.5 };
  if (fck <= 60) return { s: 5.0, X: 6.5 };
  return { s: 6.0, X: 8.0 };
}
export function isTarget(fck: number, s: number, X: number): { ft: number; a: number; b: number } {
  const a = fck + 1.65 * s, b = fck + X;
  return { ft: Math.max(a, b), a, b };
}
/** Approximate free w/c for a target strength (fit of the usual OPC 43/53 trend). */
export function isWc(ft: number): number {
  return 1.216 - 0.2183 * Math.log(ft);
}
/** Water content (kg/m^3) for angular aggregate at 50 mm slump (IS 10262), adjusted +3% per 25 mm slump. */
export function isWater(dmax: number, slump: number, reductionPct: number): { base: number; slumpAdj: number; water: number } {
  const base = dmax <= 10 ? 208 : dmax <= 20 ? 186 : 165;
  const slumpAdj = base * (1 + (0.03 * (slump - 50)) / 25);
  return { base, slumpAdj, water: slumpAdj * (1 - reductionPct / 100) };
}
/** Volume of coarse aggregate per unit total aggregate volume at w/c 0.5 (zones I..IV), then +/-0.01 per 0.05 w/c. */
export function isCoarseFrac(dmax: number, zone: 1 | 2 | 3 | 4, wc: number, pumpable: boolean): { base: number; adj: number; frac: number } {
  const row = dmax <= 10 ? [0.44, 0.46, 0.48, 0.5] : dmax <= 20 ? [0.6, 0.62, 0.64, 0.66] : [0.69, 0.71, 0.72, 0.73];
  const base = row[zone - 1];
  const adj = base + ((0.5 - wc) / 0.05) * 0.01;
  return { base, adj, frac: pumpable ? adj * 0.9 : adj };
}
export function isAir(dmax: number): number {
  return dmax <= 10 ? 1.5 : dmax <= 20 ? 1.0 : 0.8;
}
export type IsIn = {
  water: number;
  wc: number;
  air: number; // %
  coarseFrac: number;
  admixKg: number;
  sgAdmix: number;
  sgCement: number;
  sgCoarse: number;
  sgFine: number;
  minCement: number;
};
export function isMix(i: IsIn): { batch: Batch; vol: Volumes; cementByWc: number } {
  const cementByWc = i.water / i.wc;
  const cement = Math.max(cementByWc, i.minCement);
  const vw = i.water / 1000, vc = cement / (i.sgCement * 1000), va = i.air / 100, vad = i.admixKg / (i.sgAdmix * 1000);
  const vagg = 1 - va - vc - vw - vad;
  const vca = vagg * i.coarseFrac, vfa = vagg * (1 - i.coarseFrac);
  return { batch: { water: i.water, cement, coarse: vca * i.sgCoarse * 1000, fine: vfa * i.sgFine * 1000, admix: i.admixKg }, vol: { water: vw, cement: vc, air: va, admix: vad, coarse: vca, fine: vfa }, cementByWc };
}
