// CGPA, GPA and percentage conversion formulas. Universities and boards publish their own formulas; these presets
// are the commonly published ones, and every result says which formula it used.

export type Preset = { id: string; max: number; toPct: (g: number) => number; toGpa: (p: number) => number; formula: string; inverse: string };

const lin = (id: string, max: number, a: number, b: number, formula: string, inverse: string): Preset => ({ id, max, toPct: (g) => a * g + b, toGpa: (p) => (p - b) / a, formula, inverse });

/** 10-point CGPA presets. */
export const CGPA_PRESETS: Preset[] = [
  lin("cbse", 10, 9.5, 0, "% = CGPA × 9.5", "CGPA = % ÷ 9.5"),
  lin("x10", 10, 10, 0, "% = CGPA × 10", "CGPA = % ÷ 10"),
  lin("vtu", 10, 10, -7.5, "% = (CGPA - 0.75) × 10", "CGPA = % ÷ 10 + 0.75"),
  lin("gtu", 10, 10, -5, "% = (CGPA - 0.5) × 10", "CGPA = % ÷ 10 + 0.5"),
  {
    id: "mumbai",
    max: 10,
    toPct: (g) => (g >= 7 ? 7.1 * g + 11 : 7.4 * g + 12),
    toGpa: (p) => (p >= 7.1 * 7 + 11 ? (p - 11) / 7.1 : (p - 12) / 7.4),
    formula: "% = 7.1 × CGPA + 11 (CGPA 7 and up), 7.4 × CGPA + 12 (below 7)",
    inverse: "CGPA = (% - 11) ÷ 7.1 (60.7% and up), (% - 12) ÷ 7.4 (below)",
  },
  lin("four", 4, 25, 0, "% = CGPA ÷ 4 × 100", "CGPA = % ÷ 100 × 4"),
  lin("five", 5, 20, 0, "% = CGPA ÷ 5 × 100", "CGPA = % ÷ 100 × 5"),
];

/** US letter-grade bands (common high-school and college table). */
export const US_BANDS: { g: string; min: number; max: number; p: number }[] = [
  { g: "A+", min: 97, max: 100, p: 4.0 },
  { g: "A", min: 93, max: 96.99, p: 4.0 },
  { g: "A-", min: 90, max: 92.99, p: 3.7 },
  { g: "B+", min: 87, max: 89.99, p: 3.3 },
  { g: "B", min: 83, max: 86.99, p: 3.0 },
  { g: "B-", min: 80, max: 82.99, p: 2.7 },
  { g: "C+", min: 77, max: 79.99, p: 2.3 },
  { g: "C", min: 73, max: 76.99, p: 2.0 },
  { g: "C-", min: 70, max: 72.99, p: 1.7 },
  { g: "D+", min: 67, max: 69.99, p: 1.3 },
  { g: "D", min: 65, max: 66.99, p: 1.0 },
  { g: "F", min: 0, max: 64.99, p: 0 },
];

export const bandOf = (pct: number) => US_BANDS.find((b) => pct >= b.min) ?? US_BANDS[US_BANDS.length - 1];

/** Percentage range for a 4.0 GPA value, by the band table (interpolating between band points). */
export function gpaToPctBand(gpa: number): { lo: number; hi: number; letter: string } | null {
  if (gpa < 0 || gpa > 4.0001) return null;
  const exact = US_BANDS.filter((b) => Math.abs(b.p - gpa) < 1e-9);
  if (exact.length) return { lo: Math.min(...exact.map((b) => b.min)), hi: Math.max(...exact.map((b) => Math.ceil(b.max))), letter: exact.map((b) => b.g).join(" / ") };
  // Between two band points: interpolate inside the lower band's range.
  const above = [...US_BANDS].reverse().find((b) => b.p > gpa)!;
  const below = US_BANDS.find((b) => b.p < gpa)!;
  const f = (gpa - below.p) / (above.p - below.p);
  const v = below.min + f * (above.min - below.min);
  return { lo: v, hi: v, letter: `${below.g} to ${above.g}` };
}

export const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
export const nice = (x: number, d = 2) => (Number.isFinite(x) ? String(+x.toFixed(d)) : "-");
