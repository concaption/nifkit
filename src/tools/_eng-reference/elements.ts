// Chemical elements 1-118. Standard atomic weights: IUPAC abridged/conventional values (2021 table);
// values in [] (stored as `mass` with `stable: false`) are the mass number of the longest-lived isotope.
// Melting/boiling points (K), density (g/cm3; gases at 0 C, 1 atm) and Pauling electronegativity are
// widely published reference values, rounded. null = not known / not measured.
// Row: Z, symbol, name, atomic weight, melting K, boiling K, density, electronegativity.
type Raw = [number, string, string, number, number | null, number | null, number | null, number | null];

const RAW: Raw[] = [
  [1, "H", "Hydrogen", 1.008, 13.99, 20.27, 0.00008988, 2.2],
  [2, "He", "Helium", 4.0026, null, 4.222, 0.0001785, null],
  [3, "Li", "Lithium", 6.94, 453.65, 1603, 0.534, 0.98],
  [4, "Be", "Beryllium", 9.0122, 1560, 2742, 1.85, 1.57],
  [5, "B", "Boron", 10.81, 2349, 4200, 2.34, 2.04],
  [6, "C", "Carbon", 12.011, null, 3915, 2.267, 2.55],
  [7, "N", "Nitrogen", 14.007, 63.15, 77.36, 0.0012506, 3.04],
  [8, "O", "Oxygen", 15.999, 54.36, 90.2, 0.001429, 3.44],
  [9, "F", "Fluorine", 18.998, 53.48, 85.03, 0.001696, 3.98],
  [10, "Ne", "Neon", 20.18, 24.56, 27.07, 0.0008999, null],
  [11, "Na", "Sodium", 22.99, 370.94, 1156.09, 0.968, 0.93],
  [12, "Mg", "Magnesium", 24.305, 923, 1363, 1.738, 1.31],
  [13, "Al", "Aluminium", 26.982, 933.47, 2743, 2.7, 1.61],
  [14, "Si", "Silicon", 28.085, 1687, 3538, 2.329, 1.9],
  [15, "P", "Phosphorus", 30.974, 317.3, 553.7, 1.823, 2.19],
  [16, "S", "Sulfur", 32.06, 388.36, 717.8, 2.07, 2.58],
  [17, "Cl", "Chlorine", 35.45, 171.6, 239.11, 0.003214, 3.16],
  [18, "Ar", "Argon", 39.95, 83.81, 87.3, 0.0017837, null],
  [19, "K", "Potassium", 39.098, 336.7, 1032, 0.862, 0.82],
  [20, "Ca", "Calcium", 40.078, 1115, 1757, 1.55, 1.0],
  [21, "Sc", "Scandium", 44.956, 1814, 3109, 2.985, 1.36],
  [22, "Ti", "Titanium", 47.867, 1941, 3560, 4.506, 1.54],
  [23, "V", "Vanadium", 50.942, 2183, 3680, 6.0, 1.63],
  [24, "Cr", "Chromium", 51.996, 2180, 2944, 7.19, 1.66],
  [25, "Mn", "Manganese", 54.938, 1519, 2334, 7.21, 1.55],
  [26, "Fe", "Iron", 55.845, 1811, 3134, 7.874, 1.83],
  [27, "Co", "Cobalt", 58.933, 1768, 3200, 8.9, 1.88],
  [28, "Ni", "Nickel", 58.693, 1728, 3003, 8.908, 1.91],
  [29, "Cu", "Copper", 63.546, 1357.77, 2835, 8.96, 1.9],
  [30, "Zn", "Zinc", 65.38, 692.68, 1180, 7.14, 1.65],
  [31, "Ga", "Gallium", 69.723, 302.91, 2673, 5.91, 1.81],
  [32, "Ge", "Germanium", 72.63, 1211.4, 3106, 5.323, 2.01],
  [33, "As", "Arsenic", 74.922, null, 887, 5.727, 2.18],
  [34, "Se", "Selenium", 78.971, 494, 958, 4.81, 2.55],
  [35, "Br", "Bromine", 79.904, 265.8, 332.0, 3.1028, 2.96],
  [36, "Kr", "Krypton", 83.798, 115.78, 119.93, 0.003733, 3.0],
  [37, "Rb", "Rubidium", 85.468, 312.45, 961, 1.532, 0.82],
  [38, "Sr", "Strontium", 87.62, 1050, 1655, 2.64, 0.95],
  [39, "Y", "Yttrium", 88.906, 1799, 3609, 4.472, 1.22],
  [40, "Zr", "Zirconium", 91.224, 2128, 4682, 6.52, 1.33],
  [41, "Nb", "Niobium", 92.906, 2750, 5017, 8.57, 1.6],
  [42, "Mo", "Molybdenum", 95.95, 2896, 4912, 10.28, 2.16],
  [43, "Tc", "Technetium", 97, 2430, 4538, 11, 1.9],
  [44, "Ru", "Ruthenium", 101.07, 2607, 4423, 12.45, 2.2],
  [45, "Rh", "Rhodium", 102.91, 2237, 3968, 12.41, 2.28],
  [46, "Pd", "Palladium", 106.42, 1828.05, 3236, 12.023, 2.2],
  [47, "Ag", "Silver", 107.87, 1234.93, 2435, 10.49, 1.93],
  [48, "Cd", "Cadmium", 112.41, 594.22, 1040, 8.65, 1.69],
  [49, "In", "Indium", 114.82, 429.75, 2345, 7.31, 1.78],
  [50, "Sn", "Tin", 118.71, 505.08, 2875, 7.287, 1.96],
  [51, "Sb", "Antimony", 121.76, 903.78, 1908, 6.685, 2.05],
  [52, "Te", "Tellurium", 127.6, 722.66, 1261, 6.232, 2.1],
  [53, "I", "Iodine", 126.9, 386.85, 457.4, 4.933, 2.66],
  [54, "Xe", "Xenon", 131.29, 161.4, 165.03, 0.005887, 2.6],
  [55, "Cs", "Caesium", 132.91, 301.7, 944, 1.93, 0.79],
  [56, "Ba", "Barium", 137.33, 1000, 2170, 3.51, 0.89],
  [57, "La", "Lanthanum", 138.91, 1193, 3737, 6.162, 1.1],
  [58, "Ce", "Cerium", 140.12, 1068, 3716, 6.77, 1.12],
  [59, "Pr", "Praseodymium", 140.91, 1208, 3793, 6.77, 1.13],
  [60, "Nd", "Neodymium", 144.24, 1297, 3347, 7.01, 1.14],
  [61, "Pm", "Promethium", 145, 1315, 3273, 7.26, null],
  [62, "Sm", "Samarium", 150.36, 1345, 2067, 7.52, 1.17],
  [63, "Eu", "Europium", 151.96, 1099, 1802, 5.244, null],
  [64, "Gd", "Gadolinium", 157.25, 1585, 3546, 7.9, 1.2],
  [65, "Tb", "Terbium", 158.93, 1629, 3503, 8.23, null],
  [66, "Dy", "Dysprosium", 162.5, 1680, 2840, 8.54, 1.22],
  [67, "Ho", "Holmium", 164.93, 1734, 2993, 8.79, 1.23],
  [68, "Er", "Erbium", 167.26, 1802, 3141, 9.066, 1.24],
  [69, "Tm", "Thulium", 168.93, 1818, 2223, 9.32, 1.25],
  [70, "Yb", "Ytterbium", 173.05, 1097, 1469, 6.9, null],
  [71, "Lu", "Lutetium", 174.97, 1925, 3675, 9.841, 1.27],
  [72, "Hf", "Hafnium", 178.49, 2506, 4876, 13.31, 1.3],
  [73, "Ta", "Tantalum", 180.95, 3290, 5731, 16.69, 1.5],
  [74, "W", "Tungsten", 183.84, 3695, 6203, 19.25, 2.36],
  [75, "Re", "Rhenium", 186.21, 3459, 5869, 21.02, 1.9],
  [76, "Os", "Osmium", 190.23, 3306, 5285, 22.59, 2.2],
  [77, "Ir", "Iridium", 192.22, 2719, 4403, 22.56, 2.2],
  [78, "Pt", "Platinum", 195.08, 2041.4, 4098, 21.45, 2.28],
  [79, "Au", "Gold", 196.97, 1337.33, 3243, 19.3, 2.54],
  [80, "Hg", "Mercury", 200.59, 234.32, 629.88, 13.534, 2.0],
  [81, "Tl", "Thallium", 204.38, 577, 1746, 11.85, 1.62],
  [82, "Pb", "Lead", 207.2, 600.61, 2022, 11.34, 2.33],
  [83, "Bi", "Bismuth", 208.98, 544.7, 1837, 9.78, 2.02],
  [84, "Po", "Polonium", 209, 527, 1235, 9.196, 2.0],
  [85, "At", "Astatine", 210, 575, 610, null, 2.2],
  [86, "Rn", "Radon", 222, 202, 211.3, 0.00973, null],
  [87, "Fr", "Francium", 223, 300, 950, null, 0.7],
  [88, "Ra", "Radium", 226, 973, 2010, 5.5, 0.9],
  [89, "Ac", "Actinium", 227, 1323, 3471, 10.07, 1.1],
  [90, "Th", "Thorium", 232.04, 2023, 5061, 11.72, 1.3],
  [91, "Pa", "Protactinium", 231.04, 1841, 4300, 15.37, 1.5],
  [92, "U", "Uranium", 238.03, 1405.3, 4404, 19.1, 1.38],
  [93, "Np", "Neptunium", 237, 917, 4273, 20.45, 1.36],
  [94, "Pu", "Plutonium", 244, 912.5, 3501, 19.816, 1.28],
  [95, "Am", "Americium", 243, 1449, 2880, 13.69, 1.13],
  [96, "Cm", "Curium", 247, 1613, 3383, 13.51, 1.28],
  [97, "Bk", "Berkelium", 247, 1259, null, 14.78, 1.3],
  [98, "Cf", "Californium", 251, 1173, null, 15.1, 1.3],
  [99, "Es", "Einsteinium", 252, 1133, null, 8.84, 1.3],
  [100, "Fm", "Fermium", 257, 1800, null, null, 1.3],
  [101, "Md", "Mendelevium", 258, 1100, null, null, 1.3],
  [102, "No", "Nobelium", 259, 1100, null, null, 1.3],
  [103, "Lr", "Lawrencium", 262, 1900, null, null, 1.3],
  [104, "Rf", "Rutherfordium", 267, null, null, null, null],
  [105, "Db", "Dubnium", 268, null, null, null, null],
  [106, "Sg", "Seaborgium", 269, null, null, null, null],
  [107, "Bh", "Bohrium", 270, null, null, null, null],
  [108, "Hs", "Hassium", 269, null, null, null, null],
  [109, "Mt", "Meitnerium", 278, null, null, null, null],
  [110, "Ds", "Darmstadtium", 281, null, null, null, null],
  [111, "Rg", "Roentgenium", 282, null, null, null, null],
  [112, "Cn", "Copernicium", 285, null, null, null, null],
  [113, "Nh", "Nihonium", 286, null, null, null, null],
  [114, "Fl", "Flerovium", 289, null, null, null, null],
  [115, "Mc", "Moscovium", 290, null, null, null, null],
  [116, "Lv", "Livermorium", 293, null, null, null, null],
  [117, "Ts", "Tennessine", 294, null, null, null, null],
  [118, "Og", "Oganesson", 294, null, null, null, null],
];

/** Elements with no stable isotope and no standard atomic weight: the stored mass is a mass number. */
const NO_STANDARD_WEIGHT = new Set([43, 61, 84, 85, 86, 87, 88, 89, 93, 94, 95, 96, 97, 98, 99, 100, 101, 102, 103]);

export type Category = "alkali" | "alkaline" | "transition" | "post" | "metalloid" | "nonmetal" | "halogen" | "noble" | "lanthanide" | "actinide";
export const CATEGORIES: Category[] = ["alkali", "alkaline", "transition", "post", "metalloid", "nonmetal", "halogen", "noble", "lanthanide", "actinide"];

const SET = (a: number[]) => new Set(a);
const ALKALI = SET([3, 11, 19, 37, 55, 87]);
const ALKALINE = SET([4, 12, 20, 38, 56, 88]);
const METALLOID = SET([5, 14, 32, 33, 51, 52]);
const NONMETAL = SET([1, 6, 7, 8, 15, 16, 34]);
const HALOGEN = SET([9, 17, 35, 53, 85, 117]);
const NOBLE = SET([2, 10, 18, 36, 54, 86, 118]);
const POST = SET([13, 31, 49, 50, 81, 82, 83, 84, 113, 114, 115, 116]);

function category(z: number): Category {
  if (z >= 57 && z <= 71) return "lanthanide";
  if (z >= 89 && z <= 103) return "actinide";
  if (ALKALI.has(z)) return "alkali";
  if (ALKALINE.has(z)) return "alkaline";
  if (METALLOID.has(z)) return "metalloid";
  if (NONMETAL.has(z)) return "nonmetal";
  if (HALOGEN.has(z)) return "halogen";
  if (NOBLE.has(z)) return "noble";
  if (POST.has(z)) return "post";
  return "transition";
}

export function periodOf(z: number) {
  return z <= 2 ? 1 : z <= 10 ? 2 : z <= 18 ? 3 : z <= 36 ? 4 : z <= 54 ? 5 : z <= 86 ? 6 : 7;
}

/** Group 1-18, or null for the f-block rows (La-Lu, Ac-Lr). */
export function groupOf(z: number): number | null {
  const p = periodOf(z);
  if (p === 1) return z === 1 ? 1 : 18;
  const start = [0, 1, 3, 11, 19, 37, 55, 87][p];
  const i = z - start;
  if (p <= 3) return i < 2 ? i + 1 : i + 11;
  if (p <= 5) return i + 1;
  if (i < 2) return i + 1;
  const fStart = p === 6 ? 57 : 89;
  if (z >= fStart && z <= fStart + 14) return null;
  return z - (fStart + 14) + 3;
}

export function blockOf(z: number) {
  const g = groupOf(z);
  if (g === null) return "f";
  if (z === 2 || g <= 2) return "s";
  if (g >= 13) return "p";
  return "d";
}

// Ground-state configurations that differ from the Madelung (aufbau) order.
const EXCEPTIONS: Record<number, string> = {
  24: "[Ar] 3d5 4s1",
  29: "[Ar] 3d10 4s1",
  41: "[Kr] 4d4 5s1",
  42: "[Kr] 4d5 5s1",
  44: "[Kr] 4d7 5s1",
  45: "[Kr] 4d8 5s1",
  46: "[Kr] 4d10",
  47: "[Kr] 4d10 5s1",
  57: "[Xe] 5d1 6s2",
  58: "[Xe] 4f1 5d1 6s2",
  64: "[Xe] 4f7 5d1 6s2",
  78: "[Xe] 4f14 5d9 6s1",
  79: "[Xe] 4f14 5d10 6s1",
  89: "[Rn] 6d1 7s2",
  90: "[Rn] 6d2 7s2",
  91: "[Rn] 5f2 6d1 7s2",
  92: "[Rn] 5f3 6d1 7s2",
  93: "[Rn] 5f4 6d1 7s2",
  96: "[Rn] 5f7 6d1 7s2",
  103: "[Rn] 5f14 7s2 7p1",
};
const L = "spdf";
const ORDER: [number, number][] = [];
for (let s = 1; s <= 8; s++) for (let l = Math.min(3, s - 1); l >= 0; l--) if (l < s - l && s - l <= 7) ORDER.push([s - l, l]);
const NOBLE_CORE: [number, string][] = [[86, "[Rn]"], [54, "[Xe]"], [36, "[Kr]"], [18, "[Ar]"], [10, "[Ne]"], [2, "[He]"]];

export function configOf(z: number): string {
  if (EXCEPTIONS[z]) return EXCEPTIONS[z];
  const fill = (n: number) => {
    const out: { n: number; l: number; e: number }[] = [];
    let left = n;
    for (const [nn, l] of ORDER) {
      if (left <= 0) break;
      const e = Math.min(left, 4 * l + 2);
      out.push({ n: nn, l, e });
      left -= e;
    }
    return out;
  };
  const core = NOBLE_CORE.find(([cz]) => cz < z);
  const all = fill(z);
  const coreSet = core ? fill(core[0]) : [];
  const rest = all.slice(coreSet.length);
  rest.sort((a, b) => a.n - b.n || a.l - b.l);
  return [core?.[1], ...rest.map((x) => `${x.n}${L[x.l]}${x.e}`)].filter(Boolean).join(" ");
}

export type Phase = "solid" | "liquid" | "gas" | "unknown";

export type Element = {
  z: number;
  sym: string;
  name: string;
  mass: number;
  /** false when `mass` is the mass number of the most stable isotope. */
  standard: boolean;
  mp: number | null;
  bp: number | null;
  density: number | null;
  en: number | null;
  cat: Category;
  group: number | null;
  period: number;
  block: string;
  config: string;
  phase: Phase;
};

function phaseOf(mp: number | null, bp: number | null, z: number): Phase {
  if (z >= 104) return "unknown";
  const T = 273.15;
  if (bp !== null && bp < T && (mp === null || mp < T)) return "gas";
  if (mp !== null && mp < T) return "liquid";
  if (mp === null && bp === null) return "unknown";
  return "solid";
}

export const ELEMENTS: Element[] = RAW.map(([z, sym, name, mass, mp, bp, density, en]) => ({
  z,
  sym,
  name,
  mass,
  standard: !NO_STANDARD_WEIGHT.has(z) && z < 104,
  mp,
  bp,
  density,
  en,
  cat: category(z),
  group: groupOf(z),
  period: periodOf(z),
  block: blockOf(z),
  config: configOf(z),
  phase: phaseOf(mp, bp, z),
}));

export const BY_SYMBOL: Record<string, Element> = Object.fromEntries(ELEMENTS.map((e) => [e.sym, e]));

/** Grid position for the periodic table layout: row 1-7 main, 9-10 for the f-block rows. */
export function gridPos(e: Element): { row: number; col: number } {
  if (e.group !== null) return { row: e.period, col: e.group };
  const start = e.period === 6 ? 57 : 89;
  return { row: e.period === 6 ? 9 : 10, col: 3 + (e.z - start) };
}
