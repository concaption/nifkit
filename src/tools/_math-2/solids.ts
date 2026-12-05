// 3D solids: parameters, volume and surface area with substituted formulas.
const f = (x: number) => String(Number(x.toPrecision(8)));
const PI = Math.PI;

export type Solid = {
  id: string;
  params: string[]; // keys into t: p_<key>
  vol: (p: number[]) => { v: number; formula: string; sub: string };
  surf: (p: number[]) => { total: number; lateral?: number; base?: number; formula: string; sub: string; approx?: boolean };
  check?: (p: number[]) => string | null; // error key
};

const heron = (a: number, b: number, c: number) => {
  const s = (a + b + c) / 2;
  return Math.sqrt(Math.max(0, s * (s - a) * (s - b) * (s - c)));
};

export const SOLIDS: Solid[] = [
  {
    id: "cube",
    params: ["a"],
    vol: ([a]) => ({ v: a ** 3, formula: "V = a³", sub: `V = ${f(a)}³` }),
    surf: ([a]) => ({ total: 6 * a * a, lateral: 4 * a * a, base: a * a, formula: "A = 6a²", sub: `A = 6 × ${f(a)}²` }),
  },
  {
    id: "box",
    params: ["l", "w", "h"],
    vol: ([l, w, h]) => ({ v: l * w * h, formula: "V = l·w·h", sub: `V = ${f(l)} × ${f(w)} × ${f(h)}` }),
    surf: ([l, w, h]) => ({ total: 2 * (l * w + l * h + w * h), lateral: 2 * h * (l + w), base: l * w, formula: "A = 2(lw + lh + wh)", sub: `A = 2(${f(l * w)} + ${f(l * h)} + ${f(w * h)})` }),
  },
  {
    id: "cylinder",
    params: ["r", "h"],
    vol: ([r, h]) => ({ v: PI * r * r * h, formula: "V = πr²h", sub: `V = π × ${f(r)}² × ${f(h)}` }),
    surf: ([r, h]) => ({ total: 2 * PI * r * (r + h), lateral: 2 * PI * r * h, base: PI * r * r, formula: "A = 2πr(r + h)", sub: `A = 2π × ${f(r)} × (${f(r)} + ${f(h)})` }),
  },
  {
    id: "sphere",
    params: ["r"],
    vol: ([r]) => ({ v: (4 / 3) * PI * r ** 3, formula: "V = (4/3)πr³", sub: `V = (4/3) × π × ${f(r)}³` }),
    surf: ([r]) => ({ total: 4 * PI * r * r, formula: "A = 4πr²", sub: `A = 4π × ${f(r)}²` }),
  },
  {
    id: "hemisphere",
    params: ["r"],
    vol: ([r]) => ({ v: (2 / 3) * PI * r ** 3, formula: "V = (2/3)πr³", sub: `V = (2/3) × π × ${f(r)}³` }),
    surf: ([r]) => ({ total: 3 * PI * r * r, lateral: 2 * PI * r * r, base: PI * r * r, formula: "A = 3πr² (curved 2πr² + base πr²)", sub: `A = 3π × ${f(r)}²` }),
  },
  {
    id: "cone",
    params: ["r", "h"],
    vol: ([r, h]) => ({ v: (PI * r * r * h) / 3, formula: "V = (1/3)πr²h", sub: `V = (1/3) × π × ${f(r)}² × ${f(h)}` }),
    surf: ([r, h]) => {
      const s = Math.hypot(r, h);
      return { total: PI * r * (r + s), lateral: PI * r * s, base: PI * r * r, formula: "A = πr(r + s), s = √(r² + h²)", sub: `s = ${f(s)};  A = π × ${f(r)} × (${f(r)} + ${f(s)})` };
    },
  },
  {
    id: "frustum",
    params: ["R", "r", "h"],
    vol: ([R, r, h]) => ({ v: (PI * h * (R * R + R * r + r * r)) / 3, formula: "V = (1/3)πh(R² + Rr + r²)", sub: `V = (1/3) × π × ${f(h)} × (${f(R * R)} + ${f(R * r)} + ${f(r * r)})` }),
    surf: ([R, r, h]) => {
      const s = Math.hypot(R - r, h);
      return { total: PI * (R + r) * s + PI * (R * R + r * r), lateral: PI * (R + r) * s, base: PI * R * R, formula: "A = π(R + r)s + πR² + πr², s = √((R − r)² + h²)", sub: `s = ${f(s)}` };
    },
  },
  {
    id: "pyramid",
    params: ["l", "w", "h"],
    vol: ([l, w, h]) => ({ v: (l * w * h) / 3, formula: "V = (1/3)·l·w·h", sub: `V = (1/3) × ${f(l)} × ${f(w)} × ${f(h)}` }),
    surf: ([l, w, h]) => {
      const sl = Math.hypot(w / 2, h),
        sw = Math.hypot(l / 2, h); // slant heights over the l and w edges
      return { total: l * w + l * sl + w * sw, lateral: l * sl + w * sw, base: l * w, formula: "A = lw + l·√((w/2)² + h²) + w·√((l/2)² + h²)", sub: `A = ${f(l * w)} + ${f(l)} × ${f(sl)} + ${f(w)} × ${f(sw)}` };
    },
  },
  {
    id: "triPrism",
    params: ["a", "b", "c", "L"],
    check: ([a, b, c]) => (a + b <= c || a + c <= b || b + c <= a ? "triangle" : null),
    vol: ([a, b, c, L]) => {
      const B = heron(a, b, c);
      return { v: B * L, formula: "V = B·L (B = triangle area, Heron)", sub: `B = ${f(B)};  V = ${f(B)} × ${f(L)}` };
    },
    surf: ([a, b, c, L]) => {
      const B = heron(a, b, c);
      return { total: 2 * B + (a + b + c) * L, lateral: (a + b + c) * L, base: B, formula: "A = 2B + (a + b + c)·L", sub: `A = 2 × ${f(B)} + ${f(a + b + c)} × ${f(L)}` };
    },
  },
  {
    id: "capsule",
    params: ["r", "h"],
    vol: ([r, h]) => ({ v: PI * r * r * ((4 / 3) * r + h), formula: "V = πr²(4r/3 + h)", sub: `V = π × ${f(r)}² × (${f((4 / 3) * r)} + ${f(h)})` }),
    surf: ([r, h]) => ({ total: 2 * PI * r * (2 * r + h), formula: "A = 2πr(2r + h)", sub: `A = 2π × ${f(r)} × (${f(2 * r)} + ${f(h)})` }),
  },
  {
    id: "torus",
    params: ["R", "r"],
    check: ([R, r]) => (r > R ? "torus" : null),
    vol: ([R, r]) => ({ v: 2 * PI * PI * R * r * r, formula: "V = 2π²Rr²", sub: `V = 2π² × ${f(R)} × ${f(r)}²` }),
    surf: ([R, r]) => ({ total: 4 * PI * PI * R * r, formula: "A = 4π²Rr", sub: `A = 4π² × ${f(R)} × ${f(r)}` }),
  },
  {
    id: "ellipsoid",
    params: ["a", "b", "c"],
    vol: ([a, b, c]) => ({ v: (4 / 3) * PI * a * b * c, formula: "V = (4/3)πabc", sub: `V = (4/3) × π × ${f(a)} × ${f(b)} × ${f(c)}` }),
    surf: ([a, b, c]) => {
      const p = 1.6075;
      const A = 4 * PI * (((a * b) ** p + (a * c) ** p + (b * c) ** p) / 3) ** (1 / p);
      return { total: A, formula: "A ≈ 4π((aᵖbᵖ + aᵖcᵖ + bᵖcᵖ)/3)^(1/p), p = 1.6075", sub: "Knud Thomsen approximation, error under 1.1%", approx: true };
    },
  },
];

// Length units in metres.
export const LEN: { id: string; m: number }[] = [
  { id: "mm", m: 0.001 },
  { id: "cm", m: 0.01 },
  { id: "m", m: 1 },
  { id: "km", m: 1000 },
  { id: "in", m: 0.0254 },
  { id: "ft", m: 0.3048 },
  { id: "yd", m: 0.9144 },
];
// Volume outputs in m³.
export const VOL: { sym: string; m3: number }[] = [
  { sym: "mm³", m3: 1e-9 },
  { sym: "cm³ (ml)", m3: 1e-6 },
  { sym: "L", m3: 1e-3 },
  { sym: "m³", m3: 1 },
  { sym: "in³", m3: 0.0254 ** 3 },
  { sym: "ft³", m3: 0.3048 ** 3 },
  { sym: "yd³", m3: 0.9144 ** 3 },
  { sym: "gal (US)", m3: 3.785411784e-3 },
  { sym: "gal (UK)", m3: 4.54609e-3 },
  { sym: "fl oz (US)", m3: 29.5735295625e-6 },
];
export const AREA: { sym: string; m2: number }[] = [
  { sym: "mm²", m2: 1e-6 },
  { sym: "cm²", m2: 1e-4 },
  { sym: "m²", m2: 1 },
  { sym: "km²", m2: 1e6 },
  { sym: "in²", m2: 0.0254 ** 2 },
  { sym: "ft²", m2: 0.3048 ** 2 },
  { sym: "yd²", m2: 0.9144 ** 2 },
  { sym: "ha", m2: 1e4 },
];
