// Pure calculation code for the home-life pack. No React here, so it can be tested with node.

// ---------- units ----------
export type Sys = "metric" | "imperial";
/** Metres per unit. */
export const LEN: Record<string, number> = { mm: 0.001, cm: 0.01, m: 1, km: 1000, in: 0.0254, ft: 0.3048, yd: 0.9144, mi: 1609.344 };
/** Square metres per unit. */
export const AREA: Record<string, number> = {
  "mm²": 1e-6,
  "cm²": 1e-4,
  "m²": 1,
  ha: 1e4,
  "km²": 1e6,
  "in²": 0.00064516,
  "ft²": 0.09290304,
  "yd²": 0.83612736,
  ac: 4046.8564224,
  "mi²": 2589988.110336,
};
export const M2_PER_FT2 = 0.09290304;
export const M3_PER_FT3 = 0.028316846592;
export const M3_PER_YD3 = 0.764554857984;
export const L_PER_GAL = 3.785411784;
export const KG_PER_LB = 0.45359237;

// ---------- final grade ----------
/** Score needed on the final (percent) so the course grade reaches `target`. weight in percent. */
export function finalNeeded(current: number, weight: number, target: number): number {
  const w = weight / 100;
  return (target - current * (1 - w)) / w;
}
/** Course grade if the final scores `final`. */
export function courseGrade(current: number, weight: number, final: number): number {
  const w = weight / 100;
  return current * (1 - w) + final * w;
}

// ---------- paint ----------
export type PaintIn = {
  /** Wall area before openings (m² or ft²). */
  wallArea: number;
  ceilingArea: number;
  doors: number;
  windows: number;
  doorArea: number;
  windowArea: number;
  coats: number;
  /** m² per litre or ft² per gallon. */
  coverage: number;
  waste: number;
};
export function paint(p: PaintIn) {
  const openings = p.doors * p.doorArea + p.windows * p.windowArea;
  const area = Math.max(0, p.wallArea - openings) + p.ceilingArea;
  const paintArea = area * p.coats;
  const amount = (paintArea / p.coverage) * (1 + p.waste / 100);
  return { openings, area, paintArea, amount };
}
/** Cheapest whole-can mix (fewest cans, least leftover) for a volume. sizes descending. */
export function cans(amount: number, sizes: number[]) {
  let best: { counts: number[]; total: number } | null = null;
  const s = [...sizes].sort((a, b) => b - a);
  const maxBig = Math.ceil(amount / s[0]);
  // Try every count of the biggest size, then fill greedily with smaller ones rounding the last up.
  for (let big = 0; big <= maxBig; big++) {
    const counts = [big];
    let rest = amount - big * s[0];
    for (let i = 1; i < s.length; i++) {
      const last = i === s.length - 1;
      const n = rest <= 1e-9 ? 0 : last ? Math.ceil(rest / s[i] - 1e-9) : Math.floor(rest / s[i] + 1e-9);
      counts.push(n);
      rest -= n * s[i];
    }
    if (rest > 1e-9) continue;
    const total = counts.reduce((a, n, i) => a + n * s[i], 0);
    const ncans = counts.reduce((a, n) => a + n, 0);
    if (!best || total < best.total - 1e-9 || (Math.abs(total - best.total) < 1e-9 && ncans < best.counts.reduce((a, n) => a + n, 0))) best = { counts, total };
  }
  return { sizes: s, counts: best?.counts ?? [], total: best?.total ?? 0 };
}

// ---------- tiles ----------
/** All sizes in metres. Returns tiles needed (whole) for an area. */
export function tiles(area: number, tileW: number, tileH: number, gap: number, waste: number, perBox: number) {
  const unit = (tileW + gap) * (tileH + gap);
  const exact = area / unit;
  const withWaste = Math.ceil(exact * (1 + waste / 100) - 1e-9);
  const boxes = perBox > 0 ? Math.ceil(withWaste / perBox) : 0;
  return { unit, exact, withWaste, boxes, spare: perBox > 0 ? boxes * perBox - withWaste : 0 };
}

// ---------- concrete ----------
export type Shape = "slab" | "footing" | "column" | "tube" | "steps";
/** Bag yields in cubic metres. 40/60/80 lb premix: 0.30/0.45/0.60 ft³. 25 kg: about 0.012 m³ (12 L). */
export const BAGS = [
  { id: "lb40", label: "40 lb", m3: 0.3 * M3_PER_FT3 },
  { id: "lb60", label: "60 lb", m3: 0.45 * M3_PER_FT3 },
  { id: "lb80", label: "80 lb", m3: 0.6 * M3_PER_FT3 },
  { id: "kg25", label: "25 kg", m3: 0.012 },
  { id: "kg20", label: "20 kg", m3: 0.0096 },
];
/** Volume in m³ of one piece. Dimensions in metres. */
export function concreteVolume(shape: Shape, d: { l: number; w: number; h: number; d: number; inner: number; steps: number; rise: number; run: number }) {
  switch (shape) {
    case "slab":
    case "footing":
      return d.l * d.w * d.h;
    case "column":
      return Math.PI * (d.d / 2) ** 2 * d.h;
    case "tube":
      return Math.PI * ((d.d / 2) ** 2 - (d.inner / 2) ** 2) * d.h;
    case "steps": {
      // Solid stair: step i (1-based) is i risers tall, one run deep, w wide.
      let v = 0;
      for (let i = 1; i <= d.steps; i++) v += d.run * d.rise * i * d.w;
      return v;
    }
  }
}

// ---------- pets ----------
export type DogSize = "small" | "medium" | "large" | "giant";
const DOG_STEP: Record<DogSize, number> = { small: 4, medium: 5, large: 6, giant: 7 };
/** Chart method used by many vets: 15 for year one, 24 at two, then 4 to 7 a year by size. Linear inside each year. */
export function dogChart(age: number, size: DogSize): number {
  if (age <= 0) return 0;
  if (age <= 1) return 15 * age;
  if (age <= 2) return 15 + 9 * (age - 1);
  return 24 + DOG_STEP[size] * (age - 2);
}
/** Wang et al. 2020 (Cell Systems) epigenetic clock: 16 ln(dog age) + 31. Only meaningful from about 1 year. */
export function dogEpigenetic(age: number): number {
  return age > 0 ? 16 * Math.log(age) + 31 : 0;
}
export function dogStage(age: number, size: DogSize): "puppy" | "adult" | "senior" {
  const senior: Record<DogSize, number> = { small: 10, medium: 8, large: 7, giant: 6 };
  return age < 1 ? "puppy" : age >= senior[size] ? "senior" : "adult";
}
/** Cat: 15 at one, 24 at two, then 4 a year. */
export function catHuman(age: number): number {
  if (age <= 0) return 0;
  if (age <= 1) return 15 * age;
  if (age <= 2) return 15 + 9 * (age - 1);
  return 24 + 4 * (age - 2);
}
/** AAFP/AAHA life stages: kitten <1, young adult 1-6, mature 7-10, senior 10+. */
export function catStage(age: number): "kitten" | "young" | "mature" | "senior" {
  return age < 1 ? "kitten" : age < 7 ? "young" : age < 10 ? "mature" : "senior";
}

// ---------- love (fun) ----------
/** The playground "LOVES" count: count L, O, V, E, S in both names, then add neighbours (keeping the last digit) until two digits remain. */
export function loves(a: string, b: string) {
  const s = (a + " " + b).toLowerCase();
  const counts = [..."loves"].map((ch) => [...s].filter((x) => x === ch).length);
  const rows: number[][] = [counts];
  let row = counts;
  while (row.length > 2) {
    row = row.slice(0, -1).map((x, i) => (x + row[i + 1]) % 10);
    rows.push(row);
  }
  return { counts, rows, score: row[0] * 10 + row[1] };
}

// ---------- numerology (Pythagorean) ----------
const MASTER = new Set([11, 22, 33]);
export function reduce(n: number, keepMaster = true): number {
  while (n > 9 && !(keepMaster && MASTER.has(n))) n = String(n).split("").reduce((a, d) => a + Number(d), 0);
  return n;
}
export const letterValue = (ch: string) => {
  const c = ch.toLowerCase().charCodeAt(0) - 96;
  return c >= 1 && c <= 26 ? ((c - 1) % 9) + 1 : 0;
};
const VOWELS = new Set(["a", "e", "i", "o", "u"]);
/** Strip accents, keep A to Z. */
export const lettersOf = (name: string) => [...name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()].filter((ch) => ch >= "a" && ch <= "z");
export function nameNumber(name: string, which: "all" | "vowels" | "consonants") {
  const ls = lettersOf(name).filter((ch) => (which === "all" ? true : which === "vowels" ? VOWELS.has(ch) : !VOWELS.has(ch)));
  const sum = ls.reduce((a, ch) => a + letterValue(ch), 0);
  return { letters: ls, sum, value: reduce(sum) };
}
/** Life path: reduce month, day and year separately, add, reduce. */
export function lifePath(y: number, m: number, d: number) {
  const rm = reduce(m), rd = reduce(d), ry = reduce(String(y).split("").reduce((a, x) => a + Number(x), 0));
  const sum = rm + rd + ry;
  return { rm, rd, ry, sum, value: reduce(sum) };
}

// ---------- dimensional weight ----------
export function dimWeight(l: number, w: number, h: number, divisor: number) {
  return (l * w * h) / divisor;
}
/** Carriers round each up: to the next whole lb, or the next 0.5 kg. */
export const roundUp = (x: number, step: number) => Math.ceil(x / step - 1e-9) * step;

// ---------- carbon footprint ----------
/** kg CO2e per km. Cars from UK DESNZ 2023 averages; EV includes typical grid electricity. */
export const CAR = { petrol: 0.164, diesel: 0.168, hybrid: 0.12, phev: 0.07, ev: 0.047 } as const;
/** kg CO2e per passenger km, economy, with radiative forcing (DESNZ 2023). */
export const FLIGHT = { short: { km: 1100, f: 0.186 }, long: { km: 6500, f: 0.148 } } as const;
/** kg CO2e per kWh of natural gas burned (DESNZ 2023, gross CV). */
export const GAS_KWH = 0.183;
/** Tonnes CO2e per year by diet (Scarborough et al. 2014, kg/day x 365). */
export const DIET = { heavy: 7.19 * 0.365, medium: 5.63 * 0.365, low: 4.67 * 0.365, pesc: 3.91 * 0.365, veg: 3.81 * 0.365, vegan: 2.89 * 0.365 } as const;
export type Car = keyof typeof CAR;
export type Diet = keyof typeof DIET;
export function carbon(i: { km: number; car: Car; shortFlights: number; longFlights: number; kwh: number; grid: number; gasKwh: number; people: number; diet: Diet }) {
  const ppl = Math.max(1, i.people);
  const driving = (i.km * CAR[i.car]) / 1000;
  const flights = (i.shortFlights * FLIGHT.short.km * FLIGHT.short.f + i.longFlights * FLIGHT.long.km * FLIGHT.long.f) / 1000;
  const electricity = (i.kwh * i.grid) / 1000 / ppl;
  const heating = (i.gasKwh * GAS_KWH) / 1000 / ppl;
  const food = DIET[i.diet];
  return { driving, flights, electricity, heating, food, total: driving + flights + electricity + heating + food };
}

// ---------- area ----------
export type AreaShape = "rectangle" | "square" | "triangle" | "heron" | "circle" | "ellipse" | "trapezoid" | "parallelogram" | "rhombus" | "sector" | "polygon" | "annulus";
export function shapeArea(s: AreaShape, v: Record<string, number>): number {
  switch (s) {
    case "rectangle":
      return v.l * v.w;
    case "square":
      return v.a * v.a;
    case "triangle":
      return 0.5 * v.b * v.h;
    case "heron": {
      const p = (v.a + v.b + v.c) / 2;
      const q = p * (p - v.a) * (p - v.b) * (p - v.c);
      return q >= 0 ? Math.sqrt(q) : NaN;
    }
    case "circle":
      return Math.PI * v.r * v.r;
    case "ellipse":
      return Math.PI * v.a * v.b;
    case "trapezoid":
      return ((v.a + v.b) / 2) * v.h;
    case "parallelogram":
      return v.b * v.h;
    case "rhombus":
      return (v.p * v.q) / 2;
    case "sector":
      return (v.angle / 360) * Math.PI * v.r * v.r;
    case "polygon":
      return v.n >= 3 ? (v.n * v.s * v.s) / (4 * Math.tan(Math.PI / v.n)) : NaN;
    case "annulus":
      return v.R > v.r ? Math.PI * (v.R * v.R - v.r * v.r) : NaN;
  }
}

// ---------- BAC (Widmark) ----------
export const ETHANOL_DENSITY = 0.789; // g/mL
/** Widmark r: 0.68 men, 0.55 women. Elimination 0.015 g/dL per hour. Returns BAC in g/dL (= percent). */
export function widmark(alcoholG: number, weightKg: number, r: number, hours: number, beta = 0.015) {
  const peak = (alcoholG / (weightKg * 1000 * r)) * 100;
  const now = Math.max(0, peak - beta * hours);
  return { peak, now, soberIn: now / beta };
}

// ---------- child height ----------
/** Mid-parental height (Tanner): mean of parents, plus 6.5 cm for boys, minus 6.5 cm for girls. Target range about +-8.5 cm. */
export function midParental(fatherCm: number, motherCm: number, boy: boolean) {
  return (fatherCm + motherCm + (boy ? 13 : -13)) / 2;
}
/** Approximate share of adult height reached at each age, from CDC 2000 median stature-for-age. */
export const PCT_ADULT = {
  boy: [[2, 49.3], [3, 54.0], [4, 58.0], [5, 61.7], [6, 65.3], [7, 68.8], [8, 72.2], [9, 75.3], [10, 78.3], [11, 81.1], [12, 84.3], [13, 88.2], [14, 92.3], [15, 95.7], [16, 98.1], [17, 99.2], [18, 99.6]],
  girl: [[2, 52.5], [3, 57.5], [4, 62.2], [5, 66.4], [6, 70.5], [7, 74.3], [8, 77.9], [9, 81.4], [10, 84.9], [11, 88.9], [12, 92.6], [13, 95.6], [14, 97.9], [15, 98.9], [16, 99.4], [17, 99.7], [18, 99.9]],
} as const;
export function pctAdult(age: number, boy: boolean): number {
  const t = PCT_ADULT[boy ? "boy" : "girl"];
  if (age <= t[0][0]) return t[0][1];
  for (let i = 1; i < t.length; i++) {
    if (age <= t[i][0]) {
      const [a0, p0] = t[i - 1], [a1, p1] = t[i];
      return p0 + ((p1 - p0) * (age - a0)) / (a1 - a0);
    }
  }
  return 100;
}

// ---------- eGFR ----------
export const UMOL_PER_MGDL = 88.42;
/** CKD-EPI 2021 creatinine equation (race-free). scr in mg/dL. */
export function ckdEpi2021(scr: number, age: number, female: boolean) {
  const k = female ? 0.7 : 0.9;
  const a = female ? -0.241 : -0.302;
  const x = scr / k;
  return 142 * Math.min(x, 1) ** a * Math.max(x, 1) ** -1.2 * 0.9938 ** age * (female ? 1.012 : 1);
}
export function ckdStage(egfr: number): "G1" | "G2" | "G3a" | "G3b" | "G4" | "G5" {
  return egfr >= 90 ? "G1" : egfr >= 60 ? "G2" : egfr >= 45 ? "G3a" : egfr >= 30 ? "G3b" : egfr >= 15 ? "G4" : "G5";
}
