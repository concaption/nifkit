// Tensile test analysis: modulus by least squares on the initial linear region, 0.2% offset yield,
// ultimate strength, elongation and toughness. Strain is dimensionless, stress in any unit.

export type TensileResult = {
  E: number;
  intercept: number;
  r2: number;
  fitTo: number;
  yield: { strain: number; stress: number } | null;
  uts: { strain: number; stress: number };
  fracture: { strain: number; stress: number };
  plasticElong: number;
  toughness: number;
  resilience: number | null;
};

export function parsePairs(text: string): [number, number][] {
  const out: [number, number][] = [];
  for (const line of text.split(/\r?\n/)) {
    const nums = line.trim().split(/[\s,;\t]+/).map(Number).filter((v) => Number.isFinite(v));
    if (nums.length >= 2 && !/^[a-z]/i.test(line.trim())) out.push([nums[0], nums[1]]);
  }
  return out;
}

export function analyzeTensile(pts: [number, number][], fitFrac = 0.4, offset = 0.002): TensileResult | null {
  if (pts.length < 4) return null;
  const uts = pts.reduce((b, p) => (p[1] > b[1] ? p : b), pts[0]);
  const lim = uts[1] * fitFrac;
  // Initial region: consecutive points from the start while stress <= lim.
  const fit: [number, number][] = [];
  for (const p of pts) {
    if (p[1] > lim) break;
    fit.push(p);
  }
  if (fit.length < 2) fit.push(...pts.slice(fit.length, 2));
  const n = fit.length;
  const mx = fit.reduce((s, p) => s + p[0], 0) / n, my = fit.reduce((s, p) => s + p[1], 0) / n;
  let sxx = 0, sxy = 0, syy = 0;
  for (const [x, y] of fit) {
    sxx += (x - mx) ** 2;
    sxy += (x - mx) * (y - my);
    syy += (y - my) ** 2;
  }
  if (!(sxx > 0)) return null;
  const E = sxy / sxx;
  const intercept = my - E * mx;
  const r2 = syy > 0 ? (sxy * sxy) / (sxx * syy) : 1;
  // Offset line through strain e0 + offset where e0 = toe correction (-intercept/E).
  const e0 = -intercept / E;
  const f = (p: [number, number]) => p[1] - E * (p[0] - e0 - offset);
  let yieldPt: TensileResult["yield"] = null;
  for (let i = 1; i < pts.length; i++) {
    const a = f(pts[i - 1]), b = f(pts[i]);
    if (a > 0 && b <= 0) {
      const tt = a / (a - b);
      yieldPt = { strain: pts[i - 1][0] + tt * (pts[i][0] - pts[i - 1][0]), stress: pts[i - 1][1] + tt * (pts[i][1] - pts[i - 1][1]) };
      break;
    }
  }
  let toughness = 0;
  for (let i = 1; i < pts.length; i++) toughness += ((pts[i][1] + pts[i - 1][1]) / 2) * (pts[i][0] - pts[i - 1][0]);
  const last = pts[pts.length - 1];
  return {
    E,
    intercept,
    r2,
    fitTo: fit[fit.length - 1][0],
    yield: yieldPt,
    uts: { strain: uts[0], stress: uts[1] },
    fracture: { strain: last[0], stress: last[1] },
    plasticElong: last[0] - e0 - last[1] / E,
    toughness,
    resilience: yieldPt ? (yieldPt.stress * yieldPt.stress) / (2 * E) : null,
  };
}
