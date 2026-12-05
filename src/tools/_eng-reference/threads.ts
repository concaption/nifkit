// ISO metric screw threads (60 degree, ISO 68-1 basic profile). Nominal diameters and pitches follow the
// widely published ISO 261 / ISO 262 series; all other dimensions are computed from the basic profile:
//   H = 0.866025 P, pitch diameter d2 = d - 0.649519 P, external minor d3 = d - 1.226869 P,
//   internal minor D1 = d - 1.082532 P, tensile stress area As = pi/4 (d - 0.938194 P)^2 (ISO 898-1),
//   tap drill (about 77% thread) = d - P.
// Clearance holes: ISO 273 fine / medium / coarse series.
export type Thread = { d: number; p: number; series: "coarse" | "fine"; choice: 1 | 2 | 3 };

const COARSE: [number, number, 1 | 2 | 3][] = [
  [1, 0.25, 1], [1.2, 0.25, 1], [1.4, 0.3, 2], [1.6, 0.35, 1], [1.8, 0.35, 2], [2, 0.4, 1], [2.2, 0.45, 2], [2.5, 0.45, 1], [3, 0.5, 1], [3.5, 0.6, 2],
  [4, 0.7, 1], [4.5, 0.75, 2], [5, 0.8, 1], [6, 1, 1], [7, 1, 3], [8, 1.25, 1], [10, 1.5, 1], [12, 1.75, 1], [14, 2, 2], [16, 2, 1], [18, 2.5, 2],
  [20, 2.5, 1], [22, 2.5, 2], [24, 3, 1], [27, 3, 2], [30, 3.5, 1], [33, 3.5, 2], [36, 4, 1], [39, 4, 2], [42, 4.5, 1], [45, 4.5, 2], [48, 5, 1],
  [52, 5, 2], [56, 5.5, 1], [60, 5.5, 2], [64, 6, 1],
];
const FINE: [number, number][] = [
  [3, 0.35], [4, 0.5], [5, 0.5], [6, 0.75], [8, 1], [10, 1.25], [10, 1], [12, 1.5], [12, 1.25], [14, 1.5], [16, 1.5], [18, 1.5], [18, 2], [20, 1.5], [20, 2],
  [22, 1.5], [22, 2], [24, 2], [27, 2], [30, 2], [33, 2], [36, 3], [39, 3], [42, 3], [45, 3], [48, 3], [52, 4], [56, 4], [60, 4], [64, 4],
];
const CHOICE = new Map(COARSE.map(([d, , ch]) => [d, ch]));

export const THREADS: Thread[] = [
  ...COARSE.map(([d, p, choice]) => ({ d, p, series: "coarse" as const, choice })),
  ...FINE.map(([d, p]) => ({ d, p, series: "fine" as const, choice: CHOICE.get(d) ?? 2 })),
].sort((a, b) => a.d - b.d || b.p - a.p);

/** ISO 273 clearance hole diameters (fine, medium, coarse), mm. */
export const CLEARANCE: Record<number, [number, number, number]> = {
  1: [1.1, 1.2, 1.3], 1.2: [1.3, 1.4, 1.5], 1.4: [1.5, 1.6, 1.8], 1.6: [1.7, 1.8, 2], 1.8: [2, 2.1, 2.2], 2: [2.2, 2.4, 2.6], 2.5: [2.7, 2.9, 3.1], 3: [3.2, 3.4, 3.6],
  3.5: [3.7, 3.9, 4.2], 4: [4.3, 4.5, 4.8], 4.5: [4.8, 5, 5.3], 5: [5.3, 5.5, 5.8], 6: [6.4, 6.6, 7], 7: [7.4, 7.6, 8], 8: [8.4, 9, 10], 10: [10.5, 11, 12], 12: [13, 13.5, 14.5],
  14: [15, 15.5, 16.5], 16: [17, 17.5, 18.5], 18: [19, 20, 21], 20: [21, 22, 24], 22: [23, 24, 26], 24: [25, 26, 28], 27: [28, 30, 32], 30: [31, 33, 35], 33: [34, 36, 38],
  36: [37, 39, 42], 39: [40, 42, 45], 42: [43, 45, 48], 45: [46, 48, 52], 48: [50, 52, 56], 52: [54, 56, 62], 56: [58, 62, 66], 60: [62, 66, 70], 64: [66, 70, 74],
};

export function threadDims(d: number, p: number) {
  const H = 0.8660254 * p;
  return {
    H,
    d2: d - 0.6495191 * p,
    d3: d - 1.2268687 * p,
    D1: d - 1.0825318 * p,
    tap: d - p,
    As: (Math.PI / 4) * (d - 0.9381942 * p) ** 2,
    tpi: 25.4 / p,
  };
}

/** ISO 898-1 property classes: [class, proof stress Sp, min tensile Rm] for d <= 16 and d > 16 (MPa). */
export const BOLT_CLASSES: { cls: string; sp: [number, number]; rm: [number, number] }[] = [
  { cls: "4.6", sp: [225, 225], rm: [400, 400] },
  { cls: "5.8", sp: [380, 380], rm: [520, 520] },
  { cls: "8.8", sp: [580, 600], rm: [800, 830] },
  { cls: "10.9", sp: [830, 830], rm: [1040, 1040] },
  { cls: "12.9", sp: [970, 970], rm: [1220, 1220] },
];
