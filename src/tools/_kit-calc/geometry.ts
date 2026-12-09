// Shapes and solids as parameters plus derived measures, with a solver that takes ANY known values
// (parameters or results such as area, perimeter, volume) and finds the parameters. Single-parameter
// shapes invert in closed form; the rest use damped Gauss-Newton in log space with several starts,
// which also finds the second answer when two shapes fit (a rectangle from its area and perimeter).
// Every measure carries a TeX formula so the page can show the working with KaTeX.

export type Dim = 2 | 3;
/** deg: 1 length, 2 area, 3 volume, 0 angle in degrees (not scaled by units). */
export type Measure = { key: string; deg: 0 | 1 | 2 | 3; tex: string; f: (p: P) => number; sub: (p: P) => string; known?: boolean; approx?: boolean };
export type Param = { key: string; deg: 0 | 1; int?: boolean; min?: number; max?: number; def: number; sym: string };
export type P = Record<string, number>;
export type Shape = { id: string; dim: Dim; params: Param[]; measures: Measure[]; check?: (p: P) => string | null; /** Swapping the parameters gives the same shape (rectangle l and w). */ same?: boolean };

const PI = Math.PI;
/** Number for TeX: up to 6 significant digits, no exponent clutter for ordinary sizes. */
export function nt(x: number): string {
  if (!Number.isFinite(x)) return "\\text{?}";
  if (x !== 0 && (Math.abs(x) >= 1e9 || Math.abs(x) < 1e-5)) {
    const [m, e] = x.toExponential(5).split("e");
    return `${Number(m)} \\times 10^{${Number(e)}}`;
  }
  return String(Number(x.toPrecision(6)));
}
const rad = (d: number) => (d * PI) / 180;

const len = (key: string, sym: string, def: number, extra: Partial<Param> = {}): Param => ({ key, deg: 1, sym, def, ...extra });
const m = (key: string, deg: Measure["deg"], tex: string, f: (p: P) => number, sub: (p: P) => string, extra: Partial<Measure> = {}): Measure => ({ key, deg, tex, f, sub, known: deg > 0, ...extra });

export const SHAPES: Shape[] = [
  /* ------------------------------ 2D */
  {
    id: "square",
    dim: 2,
    params: [len("a", "a", 4)],
    measures: [
      m("area", 2, "A = a^2", (p) => p.a ** 2, (p) => `${nt(p.a)}^2`),
      m("perimeter", 1, "P = 4a", (p) => 4 * p.a, (p) => `4 \\times ${nt(p.a)}`),
      m("diagonal", 1, "d = a\\sqrt{2}", (p) => p.a * Math.SQRT2, (p) => `${nt(p.a)}\\sqrt{2}`),
    ],
  },
  {
    id: "rectangle",
    same: true,
    dim: 2,
    params: [len("l", "l", 6), len("w", "w", 4)],
    measures: [
      m("area", 2, "A = l w", (p) => p.l * p.w, (p) => `${nt(p.l)} \\times ${nt(p.w)}`),
      m("perimeter", 1, "P = 2(l + w)", (p) => 2 * (p.l + p.w), (p) => `2(${nt(p.l)} + ${nt(p.w)})`),
      m("diagonal", 1, "d = \\sqrt{l^2 + w^2}", (p) => Math.hypot(p.l, p.w), (p) => `\\sqrt{${nt(p.l)}^2 + ${nt(p.w)}^2}`),
    ],
  },
  {
    id: "circle",
    dim: 2,
    params: [len("r", "r", 3)],
    measures: [
      m("area", 2, "A = \\pi r^2", (p) => PI * p.r ** 2, (p) => `\\pi \\times ${nt(p.r)}^2`),
      m("circumference", 1, "C = 2\\pi r", (p) => 2 * PI * p.r, (p) => `2\\pi \\times ${nt(p.r)}`),
      m("diameter", 1, "d = 2r", (p) => 2 * p.r, (p) => `2 \\times ${nt(p.r)}`),
    ],
  },
  {
    id: "semicircle",
    dim: 2,
    params: [len("r", "r", 3)],
    measures: [
      m("area", 2, "A = \\tfrac{1}{2}\\pi r^2", (p) => (PI * p.r ** 2) / 2, (p) => `\\tfrac{1}{2}\\pi \\times ${nt(p.r)}^2`),
      m("perimeter", 1, "P = \\pi r + 2r", (p) => PI * p.r + 2 * p.r, (p) => `\\pi \\times ${nt(p.r)} + 2 \\times ${nt(p.r)}`),
      m("arc", 1, "s = \\pi r", (p) => PI * p.r, (p) => `\\pi \\times ${nt(p.r)}`),
    ],
  },
  {
    id: "ellipse",
    same: true,
    dim: 2,
    params: [len("a", "a", 5), len("b", "b", 3)],
    measures: [
      m("area", 2, "A = \\pi a b", (p) => PI * p.a * p.b, (p) => `\\pi \\times ${nt(p.a)} \\times ${nt(p.b)}`),
      m(
        "perimeter",
        1,
        "P \\approx \\pi (a + b)\\left(1 + \\frac{3h}{10 + \\sqrt{4 - 3h}}\\right),\\ h = \\frac{(a-b)^2}{(a+b)^2}",
        (p) => {
          const h = ((p.a - p.b) / (p.a + p.b)) ** 2;
          return PI * (p.a + p.b) * (1 + (3 * h) / (10 + Math.sqrt(4 - 3 * h)));
        },
        (p) => `h = ${nt(((p.a - p.b) / (p.a + p.b)) ** 2)}`,
        { approx: true },
      ),
    ],
  },
  {
    id: "parallelogram",
    dim: 2,
    params: [len("b", "b", 6), len("s", "s", 4), len("h", "h", 3)],
    check: (p) => (p.h > p.s + 1e-9 ? "heightSide" : null),
    measures: [
      m("area", 2, "A = b h", (p) => p.b * p.h, (p) => `${nt(p.b)} \\times ${nt(p.h)}`),
      m("perimeter", 1, "P = 2(b + s)", (p) => 2 * (p.b + p.s), (p) => `2(${nt(p.b)} + ${nt(p.s)})`),
      m("angle", 0, "\\theta = \\arcsin(h / s)", (p) => (Math.asin(Math.min(1, p.h / p.s)) * 180) / PI, (p) => `\\arcsin(${nt(p.h)} / ${nt(p.s)})`),
    ],
  },
  {
    id: "trapezoid",
    dim: 2,
    params: [len("a", "a", 8), len("b", "b", 4), len("h", "h", 3)],
    measures: [
      m("area", 2, "A = \\tfrac{1}{2}(a + b) h", (p) => ((p.a + p.b) * p.h) / 2, (p) => `\\tfrac{1}{2}(${nt(p.a)} + ${nt(p.b)}) \\times ${nt(p.h)}`),
      m("leg", 1, "c = \\sqrt{h^2 + \\left(\\tfrac{a - b}{2}\\right)^2}", (p) => Math.hypot(p.h, (p.a - p.b) / 2), (p) => `\\sqrt{${nt(p.h)}^2 + ${nt(Math.abs(p.a - p.b) / 2)}^2}`),
      m("perimeter", 1, "P = a + b + 2c", (p) => p.a + p.b + 2 * Math.hypot(p.h, (p.a - p.b) / 2), (p) => `${nt(p.a)} + ${nt(p.b)} + 2 \\times ${nt(Math.hypot(p.h, (p.a - p.b) / 2))}`),
    ],
  },
  {
    id: "rhombus",
    same: true,
    dim: 2,
    params: [len("p", "d_1", 6), len("q", "d_2", 4)],
    measures: [
      m("area", 2, "A = \\tfrac{1}{2} d_1 d_2", (p) => (p.p * p.q) / 2, (p) => `\\tfrac{1}{2} \\times ${nt(p.p)} \\times ${nt(p.q)}`),
      m("side", 1, "s = \\tfrac{1}{2}\\sqrt{d_1^2 + d_2^2}", (p) => Math.hypot(p.p, p.q) / 2, (p) => `\\tfrac{1}{2}\\sqrt{${nt(p.p)}^2 + ${nt(p.q)}^2}`),
      m("perimeter", 1, "P = 4s", (p) => 2 * Math.hypot(p.p, p.q), (p) => `4 \\times ${nt(Math.hypot(p.p, p.q) / 2)}`),
    ],
  },
  {
    id: "polygon",
    dim: 2,
    params: [{ key: "n", deg: 0, int: true, min: 3, max: 1000, def: 6, sym: "n" }, len("s", "s", 3)],
    measures: [
      m("area", 2, "A = \\frac{n s^2}{4 \\tan(\\pi / n)}", (p) => (p.n * p.s ** 2) / (4 * Math.tan(PI / p.n)), (p) => `\\frac{${p.n} \\times ${nt(p.s)}^2}{4 \\tan(\\pi / ${p.n})}`),
      m("perimeter", 1, "P = n s", (p) => p.n * p.s, (p) => `${p.n} \\times ${nt(p.s)}`),
      m("apothem", 1, "a = \\frac{s}{2 \\tan(\\pi / n)}", (p) => p.s / (2 * Math.tan(PI / p.n)), (p) => `\\frac{${nt(p.s)}}{2 \\tan(\\pi / ${p.n})}`),
      m("circumradius", 1, "R = \\frac{s}{2 \\sin(\\pi / n)}", (p) => p.s / (2 * Math.sin(PI / p.n)), (p) => `\\frac{${nt(p.s)}}{2 \\sin(\\pi / ${p.n})}`),
      m("interior", 0, "\\alpha = \\frac{(n - 2) \\times 180^\\circ}{n}", (p) => ((p.n - 2) * 180) / p.n, (p) => `\\frac{${p.n - 2} \\times 180^\\circ}{${p.n}}`),
    ],
  },
  {
    id: "sector",
    dim: 2,
    params: [len("r", "r", 5), { key: "t", deg: 0, min: 0, max: 360, def: 60, sym: "\\theta" }],
    check: (p) => (p.t > 360 + 1e-9 ? "angle360" : null),
    measures: [
      m("area", 2, "A = \\frac{\\theta}{360^\\circ} \\pi r^2", (p) => (p.t / 360) * PI * p.r ** 2, (p) => `\\frac{${nt(p.t)}}{360} \\pi \\times ${nt(p.r)}^2`),
      m("arc", 1, "s = \\frac{\\theta}{360^\\circ} 2\\pi r", (p) => (p.t / 360) * 2 * PI * p.r, (p) => `\\frac{${nt(p.t)}}{360} \\times 2\\pi \\times ${nt(p.r)}`),
      m("perimeter", 1, "P = s + 2r", (p) => (p.t / 360) * 2 * PI * p.r + 2 * p.r, (p) => `${nt((p.t / 360) * 2 * PI * p.r)} + 2 \\times ${nt(p.r)}`),
      m("chord", 1, "c = 2r \\sin(\\theta / 2)", (p) => 2 * p.r * Math.sin(rad(p.t) / 2), (p) => `2 \\times ${nt(p.r)} \\sin(${nt(p.t / 2)}^\\circ)`),
    ],
  },
  {
    id: "annulus",
    dim: 2,
    params: [len("R", "R", 5), len("r", "r", 3)],
    check: (p) => (p.r >= p.R ? "innerOuter" : null),
    measures: [
      m("area", 2, "A = \\pi (R^2 - r^2)", (p) => PI * (p.R ** 2 - p.r ** 2), (p) => `\\pi (${nt(p.R)}^2 - ${nt(p.r)}^2)`),
      m("outerC", 1, "C_R = 2\\pi R", (p) => 2 * PI * p.R, (p) => `2\\pi \\times ${nt(p.R)}`),
      m("innerC", 1, "C_r = 2\\pi r", (p) => 2 * PI * p.r, (p) => `2\\pi \\times ${nt(p.r)}`),
      m("width", 1, "w = R - r", (p) => p.R - p.r, (p) => `${nt(p.R)} - ${nt(p.r)}`),
    ],
  },
  /* ------------------------------ 3D */
  {
    id: "cube",
    dim: 3,
    params: [len("a", "a", 3)],
    measures: [
      m("volume", 3, "V = a^3", (p) => p.a ** 3, (p) => `${nt(p.a)}^3`),
      m("surface", 2, "S = 6a^2", (p) => 6 * p.a ** 2, (p) => `6 \\times ${nt(p.a)}^2`),
      m("spaceDiagonal", 1, "d = a\\sqrt{3}", (p) => p.a * Math.sqrt(3), (p) => `${nt(p.a)}\\sqrt{3}`),
    ],
  },
  {
    id: "cuboid",
    same: true,
    dim: 3,
    params: [len("l", "l", 5), len("w", "w", 3), len("h", "h", 2)],
    measures: [
      m("volume", 3, "V = l w h", (p) => p.l * p.w * p.h, (p) => `${nt(p.l)} \\times ${nt(p.w)} \\times ${nt(p.h)}`),
      m("surface", 2, "S = 2(lw + lh + wh)", (p) => 2 * (p.l * p.w + p.l * p.h + p.w * p.h), (p) => `2(${nt(p.l * p.w)} + ${nt(p.l * p.h)} + ${nt(p.w * p.h)})`),
      m("spaceDiagonal", 1, "d = \\sqrt{l^2 + w^2 + h^2}", (p) => Math.hypot(p.l, p.w, p.h), (p) => `\\sqrt{${nt(p.l)}^2 + ${nt(p.w)}^2 + ${nt(p.h)}^2}`),
    ],
  },
  {
    id: "sphere",
    dim: 3,
    params: [len("r", "r", 3)],
    measures: [
      m("volume", 3, "V = \\tfrac{4}{3}\\pi r^3", (p) => (4 / 3) * PI * p.r ** 3, (p) => `\\tfrac{4}{3}\\pi \\times ${nt(p.r)}^3`),
      m("surface", 2, "S = 4\\pi r^2", (p) => 4 * PI * p.r ** 2, (p) => `4\\pi \\times ${nt(p.r)}^2`),
      m("diameter", 1, "d = 2r", (p) => 2 * p.r, (p) => `2 \\times ${nt(p.r)}`),
    ],
  },
  {
    id: "hemisphere",
    dim: 3,
    params: [len("r", "r", 3)],
    measures: [
      m("volume", 3, "V = \\tfrac{2}{3}\\pi r^3", (p) => (2 / 3) * PI * p.r ** 3, (p) => `\\tfrac{2}{3}\\pi \\times ${nt(p.r)}^3`),
      m("surface", 2, "S = 3\\pi r^2", (p) => 3 * PI * p.r ** 2, (p) => `3\\pi \\times ${nt(p.r)}^2`),
      m("curved", 2, "S_c = 2\\pi r^2", (p) => 2 * PI * p.r ** 2, (p) => `2\\pi \\times ${nt(p.r)}^2`),
    ],
  },
  {
    id: "cylinder",
    dim: 3,
    params: [len("r", "r", 2), len("h", "h", 5)],
    measures: [
      m("volume", 3, "V = \\pi r^2 h", (p) => PI * p.r ** 2 * p.h, (p) => `\\pi \\times ${nt(p.r)}^2 \\times ${nt(p.h)}`),
      m("surface", 2, "S = 2\\pi r (r + h)", (p) => 2 * PI * p.r * (p.r + p.h), (p) => `2\\pi \\times ${nt(p.r)} (${nt(p.r)} + ${nt(p.h)})`),
      m("lateral", 2, "S_L = 2\\pi r h", (p) => 2 * PI * p.r * p.h, (p) => `2\\pi \\times ${nt(p.r)} \\times ${nt(p.h)}`),
    ],
  },
  {
    id: "cone",
    dim: 3,
    params: [len("r", "r", 3), len("h", "h", 4)],
    measures: [
      m("volume", 3, "V = \\tfrac{1}{3}\\pi r^2 h", (p) => (PI * p.r ** 2 * p.h) / 3, (p) => `\\tfrac{1}{3}\\pi \\times ${nt(p.r)}^2 \\times ${nt(p.h)}`),
      m("slant", 1, "s = \\sqrt{r^2 + h^2}", (p) => Math.hypot(p.r, p.h), (p) => `\\sqrt{${nt(p.r)}^2 + ${nt(p.h)}^2}`),
      m("surface", 2, "S = \\pi r (r + s)", (p) => PI * p.r * (p.r + Math.hypot(p.r, p.h)), (p) => `\\pi \\times ${nt(p.r)} (${nt(p.r)} + ${nt(Math.hypot(p.r, p.h))})`),
      m("lateral", 2, "S_L = \\pi r s", (p) => PI * p.r * Math.hypot(p.r, p.h), (p) => `\\pi \\times ${nt(p.r)} \\times ${nt(Math.hypot(p.r, p.h))}`),
    ],
  },
  {
    id: "frustum",
    dim: 3,
    params: [len("R", "R", 4), len("r", "r", 2), len("h", "h", 3)],
    measures: [
      m("volume", 3, "V = \\tfrac{1}{3}\\pi h (R^2 + R r + r^2)", (p) => (PI * p.h * (p.R ** 2 + p.R * p.r + p.r ** 2)) / 3, (p) => `\\tfrac{1}{3}\\pi \\times ${nt(p.h)} (${nt(p.R)}^2 + ${nt(p.R)} \\times ${nt(p.r)} + ${nt(p.r)}^2)`),
      m("slant", 1, "s = \\sqrt{(R - r)^2 + h^2}", (p) => Math.hypot(p.R - p.r, p.h), (p) => `\\sqrt{${nt(p.R - p.r)}^2 + ${nt(p.h)}^2}`),
      m("surface", 2, "S = \\pi (R + r) s + \\pi (R^2 + r^2)", (p) => PI * (p.R + p.r) * Math.hypot(p.R - p.r, p.h) + PI * (p.R ** 2 + p.r ** 2), (p) => `\\pi (${nt(p.R)} + ${nt(p.r)}) \\times ${nt(Math.hypot(p.R - p.r, p.h))} + \\pi (${nt(p.R)}^2 + ${nt(p.r)}^2)`),
    ],
  },
  {
    id: "pyramid",
    dim: 3,
    params: [len("a", "a", 4), len("h", "h", 5)],
    measures: [
      m("volume", 3, "V = \\tfrac{1}{3} a^2 h", (p) => (p.a ** 2 * p.h) / 3, (p) => `\\tfrac{1}{3} \\times ${nt(p.a)}^2 \\times ${nt(p.h)}`),
      m("slantHeight", 1, "l = \\sqrt{h^2 + (a/2)^2}", (p) => Math.hypot(p.h, p.a / 2), (p) => `\\sqrt{${nt(p.h)}^2 + ${nt(p.a / 2)}^2}`),
      m("surface", 2, "S = a^2 + 2 a l", (p) => p.a ** 2 + 2 * p.a * Math.hypot(p.h, p.a / 2), (p) => `${nt(p.a)}^2 + 2 \\times ${nt(p.a)} \\times ${nt(Math.hypot(p.h, p.a / 2))}`),
      m("lateral", 2, "S_L = 2 a l", (p) => 2 * p.a * Math.hypot(p.h, p.a / 2), (p) => `2 \\times ${nt(p.a)} \\times ${nt(Math.hypot(p.h, p.a / 2))}`),
    ],
  },
  {
    id: "prism",
    dim: 3,
    params: [len("a", "a", 3), len("l", "l", 6)],
    measures: [
      m("volume", 3, "V = \\tfrac{\\sqrt{3}}{4} a^2 l", (p) => (Math.sqrt(3) / 4) * p.a ** 2 * p.l, (p) => `\\tfrac{\\sqrt{3}}{4} \\times ${nt(p.a)}^2 \\times ${nt(p.l)}`),
      m("surface", 2, "S = \\tfrac{\\sqrt{3}}{2} a^2 + 3 a l", (p) => (Math.sqrt(3) / 2) * p.a ** 2 + 3 * p.a * p.l, (p) => `\\tfrac{\\sqrt{3}}{2} \\times ${nt(p.a)}^2 + 3 \\times ${nt(p.a)} \\times ${nt(p.l)}`),
    ],
  },
  {
    id: "torus",
    dim: 3,
    params: [len("R", "R", 5), len("r", "r", 1.5)],
    check: (p) => (p.r > p.R ? "torus" : null),
    measures: [
      m("volume", 3, "V = 2\\pi^2 R r^2", (p) => 2 * PI ** 2 * p.R * p.r ** 2, (p) => `2\\pi^2 \\times ${nt(p.R)} \\times ${nt(p.r)}^2`),
      m("surface", 2, "S = 4\\pi^2 R r", (p) => 4 * PI ** 2 * p.R * p.r, (p) => `4\\pi^2 \\times ${nt(p.R)} \\times ${nt(p.r)}`),
    ],
  },
  {
    id: "ellipsoid",
    dim: 3,
    params: [len("a", "a", 5), len("b", "b", 3), len("c", "c", 2)],
    measures: [
      m("volume", 3, "V = \\tfrac{4}{3}\\pi a b c", (p) => (4 / 3) * PI * p.a * p.b * p.c, (p) => `\\tfrac{4}{3}\\pi \\times ${nt(p.a)} \\times ${nt(p.b)} \\times ${nt(p.c)}`),
      m(
        "surface",
        2,
        "S \\approx 4\\pi \\left(\\frac{a^p b^p + a^p c^p + b^p c^p}{3}\\right)^{1/p},\\ p = 1.6075",
        (p) => {
          const k = 1.6075;
          return 4 * PI * (((p.a * p.b) ** k + (p.a * p.c) ** k + (p.b * p.c) ** k) / 3) ** (1 / k);
        },
        () => `p = 1.6075`,
        { approx: true },
      ),
    ],
  },
  {
    id: "capsule",
    dim: 3,
    params: [len("r", "r", 2), len("a", "a", 5)],
    measures: [
      m("volume", 3, "V = \\pi r^2 \\left(\\tfrac{4}{3} r + a\\right)", (p) => PI * p.r ** 2 * ((4 / 3) * p.r + p.a), (p) => `\\pi \\times ${nt(p.r)}^2 (\\tfrac{4}{3} \\times ${nt(p.r)} + ${nt(p.a)})`),
      m("surface", 2, "S = 2\\pi r (2r + a)", (p) => 2 * PI * p.r * (2 * p.r + p.a), (p) => `2\\pi \\times ${nt(p.r)} (2 \\times ${nt(p.r)} + ${nt(p.a)})`),
      m("length", 1, "L = a + 2r", (p) => p.a + 2 * p.r, (p) => `${nt(p.a)} + 2 \\times ${nt(p.r)}`),
    ],
  },
  {
    id: "cap",
    dim: 3,
    params: [len("R", "R", 5), len("h", "h", 2)],
    check: (p) => (p.h > 2 * p.R + 1e-9 ? "capHeight" : null),
    measures: [
      m("volume", 3, "V = \\tfrac{1}{3}\\pi h^2 (3R - h)", (p) => (PI * p.h ** 2 * (3 * p.R - p.h)) / 3, (p) => `\\tfrac{1}{3}\\pi \\times ${nt(p.h)}^2 (3 \\times ${nt(p.R)} - ${nt(p.h)})`),
      m("curved", 2, "S_c = 2\\pi R h", (p) => 2 * PI * p.R * p.h, (p) => `2\\pi \\times ${nt(p.R)} \\times ${nt(p.h)}`),
      m("baseRadius", 1, "a = \\sqrt{h (2R - h)}", (p) => Math.sqrt(Math.max(0, p.h * (2 * p.R - p.h))), (p) => `\\sqrt{${nt(p.h)} (2 \\times ${nt(p.R)} - ${nt(p.h)})}`),
    ],
  },
];

export const shapeById = (id: string) => SHAPES.find((s) => s.id === id) ?? SHAPES[0];

export type Known = Record<string, number>;
export type Solved = { params: P; numeric: boolean };
export type SolveResult = { sols: Solved[]; error?: "count" | "positive" | "none" | "intParam" | string };

/** Keys a user may type a value for: parameters plus the measures flagged `known`. */
export function inputKeys(s: Shape): string[] {
  return [...s.params.map((p) => p.key), ...s.measures.filter((x) => x.known).map((x) => x.key)];
}

/** Solve a shape from known values. Needs exactly as many values as the shape has parameters. */
export function solveShape(s: Shape, known: Known): SolveResult {
  const keys = Object.keys(known);
  if (keys.length !== s.params.length) return { sols: [], error: "count" };
  for (const k of keys) if (!(known[k] > 0)) return { sols: [], error: "positive" };
  const intP = s.params.filter((p) => p.int);
  for (const p of intP) {
    if (!(p.key in known)) return { sols: [], error: "intParam" };
    known[p.key] = Math.round(known[p.key]);
    if (p.min != null && known[p.key] < p.min) return { sols: [], error: "positive" };
  }
  const fixed: P = {};
  const free: Param[] = [];
  for (const p of s.params) {
    if (p.key in known) fixed[p.key] = known[p.key];
    else free.push(p);
  }
  const eqs = s.measures.filter((m) => m.key in known);
  const finish = (sols: P[], numeric: boolean): SolveResult => {
    const good = sols.filter((p) => !s.check?.(p) && s.params.every((q) => p[q.key] > 0 && (q.max == null || p[q.key] <= q.max + 1e-9)));
    if (!good.length) {
      const bad = sols.map((p) => s.check?.(p)).find(Boolean);
      return { sols: [], error: bad || "none" };
    }
    const uniq = s.same ? good.filter((p, i) => !good.slice(0, i).some((o) => sameValues(o, p, s))) : good;
    return { sols: uniq.map((params) => ({ params, numeric })) };
  };
  if (!free.length) return finish([fixed], false);

  // Gauss-Newton in log space: residual_i = log f_i(p) - log v_i.
  const scale = eqs.reduce((a, e) => a + Math.log(known[e.key]) / Math.max(1, e.deg), 0) / Math.max(1, eqs.length);
  const starts: number[][] = [];
  const base = free.map((p) => (p.deg === 0 ? Math.log(p.def) : scale));
  const spreads = [0, 1.2, -1.2, 2.4, -2.4, 0.6, -0.6];
  for (const a of spreads) for (const b of free.length > 1 ? spreads : [0]) starts.push(base.map((x, i) => x + (i === 0 ? a : i === 1 ? b : -a / 2)));
  const sols: P[] = [];
  for (const st of starts) {
    const x = gaussNewton(st, (lx) => {
      const p: P = { ...fixed };
      free.forEach((q, i) => (p[q.key] = Math.exp(lx[i])));
      return eqs.map((e) => {
        const v = e.f(p);
        return v > 0 ? Math.log(v) - Math.log(known[e.key]) : 50;
      });
    });
    if (!x) continue;
    if (singular(x, free.length, (lx) => {
      const p: P = { ...fixed };
      free.forEach((q, i) => (p[q.key] = Math.exp(lx[i])));
      return eqs.map((e) => Math.log(Math.max(1e-300, e.f(p))));
    }))
      return { sols: [], error: "dependent" };
    const p: P = { ...fixed };
    free.forEach((q, i) => (p[q.key] = Math.exp(x[i])));
    if (sols.some((o) => free.every((q) => Math.abs(o[q.key] - p[q.key]) <= 1e-6 * Math.max(1, Math.abs(p[q.key]))))) continue;
    sols.push(p);
    if (sols.length >= 2) break;
  }
  if (!sols.length) return { sols: [], error: "none" };
  return finish(sols, true);
}

function gaussNewton(x0: number[], F: (x: number[]) => number[]): number[] | null {
  let x = x0.slice();
  let r = F(x);
  let cost = r.reduce((a, v) => a + v * v, 0);
  let lambda = 1e-3;
  const n = x.length;
  for (let it = 0; it < 200 && cost > 1e-26; it++) {
    // numeric Jacobian
    const J: number[][] = r.map(() => new Array(n).fill(0));
    for (let j = 0; j < n; j++) {
      const h = 1e-7 * Math.max(1, Math.abs(x[j]));
      const xp = x.slice();
      xp[j] += h;
      const rp = F(xp);
      for (let i = 0; i < r.length; i++) J[i][j] = (rp[i] - r[i]) / h;
    }
    // (J^T J + lambda I) dx = -J^T r
    const A = Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => J.reduce((a, row) => a + row[i] * row[j], 0) + (i === j ? lambda : 0)));
    const g = Array.from({ length: n }, (_, i) => -J.reduce((a, row, k) => a + row[i] * r[k], 0));
    const dx = solveLinear(A, g);
    if (!dx) return null;
    const xn = x.map((v, i) => v + Math.max(-3, Math.min(3, dx[i])));
    const rn = F(xn);
    const cn = rn.reduce((a, v) => a + v * v, 0);
    if (cn < cost) {
      x = xn;
      r = rn;
      cost = cn;
      lambda = Math.max(1e-12, lambda / 3);
    } else lambda *= 4;
    if (lambda > 1e8) break;
  }
  return cost < 1e-18 ? x : null;
}

function sameValues(a: P, b: P, s: Shape) {
  const va = s.params.map((q) => a[q.key]).sort((x, y) => x - y);
  const vb = s.params.map((q) => b[q.key]).sort((x, y) => x - y);
  return va.every((x, i) => Math.abs(x - vb[i]) <= 1e-6 * Math.max(1, x));
}

/** True when the known values do not pin down the free parameters (the Jacobian is rank-deficient). */
function singular(x: number[], n: number, F: (x: number[]) => number[]): boolean {
  const r = F(x);
  const J: number[][] = r.map(() => new Array(n).fill(0));
  for (let j = 0; j < n; j++) {
    const h = 1e-6;
    const xp = x.slice();
    xp[j] += h;
    const rp = F(xp);
    for (let i = 0; i < r.length; i++) J[i][j] = (rp[i] - r[i]) / h;
  }
  // Square system: compare |det| with the product of column norms (Hadamard bound).
  const M = J.map((row) => row.slice());
  let det = 1;
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let i = c + 1; i < n; i++) if (Math.abs(M[i][c]) > Math.abs(M[piv][c])) piv = i;
    if (piv !== c) [M[c], M[piv]] = [M[piv], M[c]];
    det *= M[c][c];
    if (Math.abs(M[c][c]) < 1e-300) return true;
    for (let i = c + 1; i < n; i++) {
      const f = M[i][c] / M[c][c];
      for (let k = c; k < n; k++) M[i][k] -= f * M[c][k];
    }
  }
  let bound = 1;
  for (let j = 0; j < n; j++) bound *= Math.hypot(...J.map((row) => row[j]));
  return !(bound > 0) || Math.abs(det) / bound < 1e-5;
}

function solveLinear(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    if (Math.abs(M[piv][c]) < 1e-300) return null;
    [M[c], M[piv]] = [M[piv], M[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = M[r][c] / M[c][c];
      for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((row, i) => row[n] / row[i]);
}

/* ------------------------------------------------------------- units */

export const UNITS = ["mm", "cm", "m", "km", "in", "ft", "yd", "mi"] as const;
export type Unit = (typeof UNITS)[number];
/** Metres per unit. */
export const UNIT_M: Record<Unit, number> = { mm: 0.001, cm: 0.01, m: 1, km: 1000, in: 0.0254, ft: 0.3048, yd: 0.9144, mi: 1609.344 };

/** A value of degree `deg` in `from` units, expressed in `to` units. */
export const convert = (v: number, deg: number, from: Unit, to: Unit) => v * (UNIT_M[from] / UNIT_M[to]) ** deg;

/** Volume in cubic `unit` as litres and US gallons. */
export function capacity(v: number, unit: Unit) {
  const m3 = v * UNIT_M[unit] ** 3;
  return { litres: m3 * 1000, usGallons: m3 * 264.1720524 };
}
