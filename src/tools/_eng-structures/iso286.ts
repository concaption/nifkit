// ISO 286 limits and fits computed from the formulas of ISO 286-1 (standard tolerance unit i and the
// fundamental deviation formulas), with the usual rounding. Published ISO 286-2 tables were built from the
// same formulas but contain hand adjustments, so a few values differ by some micrometres. Sizes 0 to 500 mm.

const MAIN = [0, 3, 6, 10, 18, 30, 50, 80, 120, 180, 250, 315, 400, 500];
const INTER = [0, 3, 6, 10, 14, 18, 24, 30, 40, 50, 65, 80, 100, 120, 140, 160, 180, 200, 225, 250, 280, 315, 355, 400, 450, 500];

function range(steps: number[], size: number): [number, number] {
  for (let k = 1; k < steps.length; k++) if (size <= steps[k]) return [steps[k - 1], steps[k]];
  return [steps[steps.length - 2], steps[steps.length - 1]];
}
/** Geometric mean of the size step (ISO uses 1..3 for the first step). */
const geo = (r: [number, number]) => Math.sqrt((r[0] || 1) * r[1]);

export const GRADES = ["01", "0", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15", "16", "17", "18"];
const MULT: Record<string, number> = { "5": 7, "6": 10, "7": 16, "8": 25, "9": 40, "10": 64, "11": 100, "12": 160, "13": 250, "14": 400, "15": 640, "16": 1000, "17": 1600, "18": 2500 };

function roundIT(v: number) {
  if (v < 100) return Math.round(v);
  if (v < 200) return Math.round(v / 5) * 5;
  if (v < 1000) return Math.round(v / 10) * 10;
  return Math.round(v / 100) * 100;
}
function roundDev(v: number) {
  const a = Math.abs(v);
  const s = Math.sign(v);
  if (a <= 45) return s * Math.round(a);
  if (a <= 60) return s * Math.round(a / 2) * 2;
  if (a <= 200) return s * Math.round(a / 5) * 5;
  return s * Math.round(a / 10) * 10;
}

/** Standard tolerance in micrometres for a grade at nominal size (mm). */
export function IT(grade: string, size: number): number {
  const D = geo(range(MAIN, size));
  const i = 0.45 * Math.cbrt(D) + 0.001 * D;
  if (grade in MULT) return roundIT(MULT[grade] * i);
  const it1 = 0.8 + 0.02 * D;
  const r1 = (v: number) => Math.round(v * 10) / 10;
  if (grade === "01") return r1(0.3 + 0.008 * D);
  if (grade === "0") return r1(0.5 + 0.012 * D);
  if (grade === "1") return r1(it1);
  const it5 = MULT["5"] * i;
  const q = (it5 / it1) ** 0.25;
  return r1(it1 * q ** (Number(grade) - 1));
}

export const SHAFT_LETTERS = ["a", "b", "c", "cd", "d", "e", "ef", "f", "fg", "g", "h", "js", "k", "m", "n", "p", "r", "s", "t", "u", "v", "x", "y", "z", "za", "zb", "zc"];
const USES_INTER = new Set(["a", "b", "c", "r", "s", "t", "u", "v", "x", "y", "z", "za", "zb", "zc"]);
// The "0 to 5" (p) and "1 to 4" (s) terms of the formulas, by main size step.
const P_ADD = [-4, 0, 0, 0, 1, 1, 2, 2, 3, 4, 4, 5, 5];
const S_ADD = [0, 1, 1, 1, 2, 4];

/** Fundamental deviation of a shaft letter (µm): es for a..h, ei for k..zc. null if not defined at this size. */
function shaftFD(letter: string, grade: string, size: number): number | null {
  const D = geo(range(USES_INTER.has(letter) ? INTER : MAIN, size));
  const mi = MAIN.findIndex((v, k) => k > 0 && size <= v) - 1;
  const it = (g: string) => IT(g, size);
  const raw = (l: string): number | null => {
    switch (l) {
      case "a":
        return size <= 1 ? null : -(D <= 120 ? 265 + 1.3 * D : 3.5 * D);
      case "b":
        return size <= 1 ? null : -(D <= 160 ? 140 + 0.85 * D : 1.8 * D);
      case "c":
        return -(D <= 40 ? 52 * D ** 0.2 : 95 + 0.8 * D);
      case "cd":
        return size > 10 ? null : -Math.sqrt(raw("c")! * raw("d")!);
      case "d":
        return -16 * D ** 0.44;
      case "e":
        return -11 * D ** 0.41;
      case "ef":
        return size > 10 ? null : -Math.sqrt(raw("e")! * raw("f")!);
      case "f":
        return -5.5 * D ** 0.41;
      case "fg":
        return size > 10 ? null : -Math.sqrt(raw("f")! * raw("g")!);
      case "g":
        return -2.5 * D ** 0.34;
      case "h":
        return 0;
      case "k": {
        const g = Number(grade);
        return size <= 3 || grade === "01" || grade === "0" || g <= 3 || g >= 8 ? 0 : 0.6 * Math.cbrt(D);
      }
      case "m":
        return it("7") - it("6");
      case "n":
        return 5 * D ** 0.34;
      case "p":
        return it("7") + P_ADD[mi];
      case "r":
        return Math.sqrt(raw("p")! * raw("s")!);
      case "s":
        return size <= 50 ? it("8") + S_ADD[mi] : it("7") + 0.4 * D;
      case "t":
        return size <= 24 ? null : it("7") + 0.63 * D;
      case "u":
        return it("7") + D;
      case "v":
        return size <= 14 ? null : it("7") + 1.25 * D;
      case "x":
        return it("7") + 1.6 * D;
      case "y":
        return size <= 18 ? null : it("7") + 2 * D;
      case "z":
        return it("7") + 2.5 * D;
      case "za":
        return it("8") + 3.15 * D;
      case "zb":
        return it("9") + 4 * D;
      case "zc":
        return it("10") + 5 * D;
    }
    return null;
  };
  const v = raw(letter);
  return v === null ? null : roundDev(v);
}

export type Limits = { upper: number; lower: number; it: number; fd: number } | null;
const clean = (l: Limits): Limits => (l ? { upper: l.upper + 0, lower: l.lower + 0, it: l.it, fd: l.fd + 0 } : null);

/** Shaft limits (µm). */
export function shaftLimits(letter: string, grade: string, size: number): Limits {
  return clean(shaftRaw(letter, grade, size));
}
function shaftRaw(letter: string, grade: string, size: number): Limits {
  const it = IT(grade, size);
  if (letter === "js") return { upper: it / 2, lower: -it / 2, it, fd: 0 };
  const fd = shaftFD(letter, grade, size);
  if (fd === null) return null;
  const upperLetter = SHAFT_LETTERS.indexOf(letter) <= SHAFT_LETTERS.indexOf("h");
  return upperLetter ? { upper: fd, lower: fd - it, it, fd } : { upper: fd + it, lower: fd, it, fd };
}

/** Hole limits (µm) from the general and special rules. */
export function holeLimits(LETTER: string, grade: string, size: number): Limits {
  return clean(holeRaw(LETTER, grade, size));
}
function holeRaw(LETTER: string, grade: string, size: number): Limits {
  const l = LETTER.toLowerCase();
  const it = IT(grade, size);
  if (l === "js") return { upper: it / 2, lower: -it / 2, it, fd: 0 };
  const idx = SHAFT_LETTERS.indexOf(l);
  if (idx < 0) return null;
  const g = Number(grade);
  if (idx <= SHAFT_LETTERS.indexOf("h")) {
    const es = shaftFD(l, grade, size);
    if (es === null) return null;
    return { upper: -es + it, lower: -es, it, fd: -es };
  }
  const ei = shaftFD(l, grade, size);
  if (ei === null) return null;
  const delta = size > 3 && g >= 3 && g <= 8 ? it - IT(String(g - 1), size) : 0;
  let ES: number;
  if (l === "k" || l === "m" || l === "n") {
    if (g <= 8) ES = -ei + delta;
    else ES = l === "m" ? -ei : 0;
  } else ES = g <= 7 ? -ei + delta : -ei;
  return { upper: ES, lower: ES - it, it, fd: ES };
}

export type FitKind = "clearance" | "transition" | "interference";
export function fit(hole: NonNullable<Limits>, shaft: NonNullable<Limits>) {
  const maxC = hole.upper - shaft.lower;
  const minC = hole.lower - shaft.upper;
  const kind: FitKind = minC >= 0 ? "clearance" : maxC <= 0 ? "interference" : "transition";
  return { maxC, minC, kind };
}
