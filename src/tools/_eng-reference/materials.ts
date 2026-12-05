// Typical room-temperature properties of common engineering materials. Values are representative
// mid-range figures compiled from widely published handbook data (e.g. MatWeb-style supplier summaries,
// the USDA Forest Products Laboratory Wood Handbook for timber, which is public domain). They vary with
// grade, temper, processing and test direction: always check the supplier datasheet.
// Columns: id, class, density kg/m3, E GPa, Poisson, yield MPa, UTS MPa, k W/(m K), CTE um/(m K), cp J/(kg K), melting C.
export type MatClass = "steel" | "stainless" | "iron" | "aluminium" | "copper" | "titanium" | "otherMetal" | "polymer" | "elastomer" | "composite" | "ceramic" | "glass" | "mineral" | "wood";
export const MAT_CLASSES: MatClass[] = ["steel", "stainless", "iron", "aluminium", "copper", "titanium", "otherMetal", "polymer", "elastomer", "composite", "ceramic", "glass", "mineral", "wood"];

export type Material = { id: string; cls: MatClass; rho: number; E: number; nu: number | null; ys: number | null; uts: number | null; k: number; cte: number; cp: number | null; tm: number | null };

type R = [string, MatClass, number, number, number | null, number | null, number | null, number, number, number | null, number | null];
const RAW: R[] = [
  ["a36", "steel", 7850, 200, 0.26, 250, 450, 50, 12, 486, 1460],
  ["s1020", "steel", 7870, 205, 0.29, 350, 420, 52, 11.7, 486, 1515],
  ["s1045", "steel", 7850, 205, 0.29, 310, 565, 50, 11.5, 486, 1500],
  ["s4140", "steel", 7850, 205, 0.29, 415, 655, 43, 12.2, 473, 1416],
  ["ss304", "stainless", 8000, 193, 0.29, 215, 505, 16.2, 17.3, 500, 1400],
  ["ss316", "stainless", 8000, 193, 0.3, 205, 515, 16.3, 15.9, 500, 1375],
  ["ss410", "stainless", 7800, 200, 0.28, 275, 485, 24.9, 9.9, 460, 1480],
  ["ss2205", "stainless", 7800, 200, 0.3, 450, 655, 19, 13.7, 500, 1385],
  ["grayCI", "iron", 7200, 100, 0.26, null, 214, 46, 11, 490, 1175],
  ["ductileCI", "iron", 7100, 169, 0.29, 310, 448, 36, 11.5, 506, 1150],
  ["al1100", "aluminium", 2710, 69, 0.33, 34, 90, 222, 23.6, 904, 643],
  ["al2024", "aluminium", 2780, 73.1, 0.33, 345, 483, 121, 23.2, 875, 502],
  ["al5052", "aluminium", 2680, 70.3, 0.33, 193, 228, 138, 23.8, 880, 607],
  ["al6061", "aluminium", 2700, 68.9, 0.33, 276, 310, 167, 23.6, 896, 582],
  ["al7075", "aluminium", 2810, 71.7, 0.33, 503, 572, 130, 23.4, 960, 477],
  ["cu110", "copper", 8890, 115, 0.31, 69, 220, 388, 17, 385, 1065],
  ["brass260", "copper", 8530, 110, 0.375, 75, 300, 120, 20, 375, 915],
  ["bronze510", "copper", 8860, 110, 0.34, 130, 340, 69, 17.8, 380, 975],
  ["tiGr2", "titanium", 4510, 105, 0.37, 275, 345, 16.4, 8.6, 523, 1665],
  ["ti64", "titanium", 4430, 113.8, 0.342, 880, 950, 6.7, 8.6, 526, 1604],
  ["mgAz31", "otherMetal", 1770, 45, 0.35, 200, 260, 96, 26, 1000, 605],
  ["in625", "otherMetal", 8440, 207.5, 0.278, 460, 880, 9.8, 12.8, 410, 1290],
  ["lead", "otherMetal", 11340, 16, 0.44, 5, 17, 35, 29, 129, 327],
  ["zinc", "otherMetal", 7140, 108, 0.25, null, 110, 116, 30, 388, 420],
  ["tungsten", "otherMetal", 19300, 411, 0.28, null, null, 173, 4.5, 134, 3422],
  ["abs", "polymer", 1050, 2.3, 0.35, 40, 43, 0.17, 90, 1400, null],
  ["pla", "polymer", 1240, 3.5, 0.36, 60, 65, 0.13, 68, 1800, 155],
  ["pa6", "polymer", 1140, 2.8, 0.39, 80, 80, 0.25, 85, 1700, 220],
  ["pa66", "polymer", 1140, 3.0, 0.39, 85, 85, 0.25, 80, 1670, 260],
  ["pom", "polymer", 1420, 3.1, 0.35, 70, 70, 0.31, 110, 1460, 175],
  ["pc", "polymer", 1200, 2.4, 0.37, 62, 65, 0.2, 68, 1200, null],
  ["pmma", "polymer", 1180, 3.2, 0.37, null, 70, 0.19, 75, 1470, null],
  ["hdpe", "polymer", 950, 1.0, 0.42, 26, 30, 0.48, 120, 1900, 130],
  ["ldpe", "polymer", 920, 0.25, 0.45, 10, 12, 0.33, 200, 2300, 110],
  ["pp", "polymer", 905, 1.5, 0.42, 33, 35, 0.22, 100, 1920, 165],
  ["pvc", "polymer", 1400, 3.0, 0.38, 50, 50, 0.16, 70, 1000, null],
  ["ptfe", "polymer", 2200, 0.5, 0.46, 12, 25, 0.25, 120, 1000, 327],
  ["peek", "polymer", 1300, 3.6, 0.4, 100, 100, 0.25, 47, 1340, 343],
  ["pet", "polymer", 1380, 2.8, 0.4, 55, 55, 0.15, 70, 1200, 255],
  ["epoxy", "polymer", 1200, 3.0, 0.35, null, 70, 0.2, 60, 1100, null],
  ["rubber", "elastomer", 930, 0.002, 0.49, null, 25, 0.13, 220, 1880, null],
  ["cfrp", "composite", 1600, 135, 0.3, null, 1500, 5, 0, 900, null],
  ["gfrp", "composite", 1900, 38, 0.28, null, 750, 0.35, 8, 1000, null],
  ["alumina", "ceramic", 3890, 370, 0.22, null, null, 30, 8.1, 880, 2072],
  ["zirconia", "ceramic", 6050, 205, 0.31, null, null, 2.5, 10.5, 450, 2715],
  ["sic", "ceramic", 3100, 410, 0.14, null, null, 120, 4.0, 750, null],
  ["si3n4", "ceramic", 3200, 310, 0.27, null, null, 30, 3.3, 700, null],
  ["sodaLime", "glass", 2500, 72, 0.22, null, null, 1.0, 9.0, 840, null],
  ["borosilicate", "glass", 2230, 64, 0.2, null, null, 1.14, 3.3, 830, null],
  ["fusedSilica", "glass", 2200, 72.7, 0.17, null, null, 1.38, 0.55, 740, null],
  ["concrete", "mineral", 2400, 30, 0.2, null, 3, 1.7, 10, 880, null],
  ["granite", "mineral", 2700, 50, 0.25, null, null, 2.8, 8, 790, null],
  ["douglasFir", "wood", 530, 13.4, null, null, null, 0.12, 4, 1600, null],
  ["redOak", "wood", 740, 12.5, null, null, null, 0.17, 4.5, 1600, null],
  ["sugarMaple", "wood", 705, 12.6, null, null, null, 0.16, 4.5, 1600, null],
  ["southernPine", "wood", 590, 12.3, null, null, null, 0.14, 4, 1600, null],
  ["sitkaSpruce", "wood", 425, 10.8, null, null, null, 0.11, 4, 1600, null],
  ["balsa", "wood", 160, 3.4, null, null, null, 0.05, 4, 1600, null],
];

export const MATERIALS: Material[] = RAW.map(([id, cls, rho, E, nu, ys, uts, k, cte, cp, tm]) => ({ id, cls, rho, E, nu, ys, uts, k, cte, cp, tm }));

export type PropKey = "rho" | "E" | "nu" | "ys" | "uts" | "k" | "cte" | "cp" | "tm" | "specE" | "specS";
export const PROPS: { key: PropKey; unit: string }[] = [
  { key: "rho", unit: "kg/m³" },
  { key: "E", unit: "GPa" },
  { key: "nu", unit: "" },
  { key: "ys", unit: "MPa" },
  { key: "uts", unit: "MPa" },
  { key: "k", unit: "W/(m·K)" },
  { key: "cte", unit: "µm/(m·K)" },
  { key: "cp", unit: "J/(kg·K)" },
  { key: "tm", unit: "°C" },
  { key: "specE", unit: "MN·m/kg" },
  { key: "specS", unit: "kN·m/kg" },
];

export function prop(m: Material, k: PropKey): number | null {
  if (k === "specE") return (m.E * 1e3) / m.rho; // GPa / (kg/m3) -> MN m/kg (= E/rho in MJ/kg)
  if (k === "specS") return m.uts === null ? null : (m.uts * 1e3) / m.rho; // MPa / (kg/m3) -> kN m/kg
  return m[k];
}
