// Metastable iron-iron carbide (Fe-Fe3C) phase diagram drawn from its textbook key points. Boundaries
// between the key points are straight lines (the real solvus and liquidus lines are slightly curved),
// so compositions read from the diagram are approximate.
//   A 0, 1538 (Fe melts)   B 0.53, 1495   H 0.09, 1495   J 0.17, 1495 (peritectic)   N 0, 1394
//   E 2.14, 1147   C 4.30, 1147 (eutectic)   F 6.67, 1147   D 6.67, 1227 (Fe3C, approx.)
//   G 0, 912   P 0.022, 727   S 0.76, 727 (eutectoid)   K 6.67, 727
import type { Pt } from "../eng-plot";

export const KEY = {
  A: [0, 1538], B: [0.53, 1495], H: [0.09, 1495], J: [0.17, 1495], N: [0, 1394], E: [2.14, 1147], C: [4.3, 1147], F: [6.67, 1147], D: [6.67, 1227],
  G: [0, 912], P: [0.022, 727], S: [0.76, 727], K: [6.67, 727], Q: [0.0057, 400],
} satisfies Record<string, Pt>;

export const LINES: Pt[][] = [
  [KEY.A, KEY.B, KEY.C, KEY.D], // liquidus
  [KEY.A, KEY.H], // delta solidus
  [KEY.H, KEY.B], // peritectic
  [KEY.J, KEY.E], // austenite solidus
  [KEY.E, KEY.F], // eutectic
  [KEY.H, KEY.N],
  [KEY.J, KEY.N],
  [KEY.G, KEY.S], // A3
  [KEY.E, KEY.S], // Acm
  [KEY.G, KEY.P],
  [KEY.P, KEY.K], // eutectoid (A1)
  [KEY.P, KEY.Q], // ferrite solvus
];

export type PhaseId = "L" | "delta" | "gamma" | "alpha" | "Fe3C";
export type Seg = { x0: number; x1: number; phases: PhaseId[] };

const lerp = (a: Pt, b: Pt, T: number) => a[0] + ((b[0] - a[0]) * (T - a[1])) / (b[1] - a[1]);
export const XMAX = 6.67;

/** Phase fields along a horizontal line at temperature T (C). */
export function fieldsAt(T: number): Seg[] {
  const out: Seg[] = [];
  const push = (x0: number, x1: number, ...phases: PhaseId[]) => {
    if (x1 > x0 + 1e-9) out.push({ x0, x1, phases });
  };
  const k = KEY;
  if (T >= 1538) push(0, XMAX, "L");
  else if (T >= 1495) {
    const xd = lerp(k.A, k.H, T), xl = lerp(k.A, k.B, T);
    push(0, xd, "delta");
    push(xd, xl, "delta", "L");
    push(xl, XMAX, "L");
  } else if (T >= 1147) {
    const xs = lerp(k.J, k.E, T);
    const xl = lerp(k.B, k.C, T);
    let x = 0;
    if (T >= 1394) {
      const xd = lerp(k.H, k.N, T), xg = lerp(k.J, k.N, T);
      push(0, xd, "delta");
      push(xd, xg, "delta", "gamma");
      x = xg;
    }
    push(x, xs, "gamma");
    push(xs, xl, "gamma", "L");
    if (T < 1227) {
      const xcd = lerp(k.C, k.D, T);
      push(xl, xcd, "L");
      push(xcd, XMAX, "L", "Fe3C");
    } else push(xl, XMAX, "L");
  } else if (T >= 727) {
    const xacm = lerp(k.S, k.E, T);
    let x = 0;
    if (T < 912) {
      const xa = lerp(k.G, k.P, T), xa3 = lerp(k.G, k.S, T);
      push(0, xa, "alpha");
      push(xa, xa3, "alpha", "gamma");
      x = xa3;
    }
    push(x, xacm, "gamma");
    push(xacm, XMAX, "gamma", "Fe3C");
  } else {
    const xq = Math.max(0, lerp(k.Q, k.P, T));
    push(0, xq, "alpha");
    push(xq, XMAX, "alpha", "Fe3C");
  }
  return out;
}

export type Analysis = {
  seg: Seg;
  phases: { id: PhaseId; comp: number; frac: number }[];
  alloy: "iron" | "hypoEutectoid" | "eutectoid" | "hyperEutectoid" | "hypoEutectic" | "eutectic" | "hyperEutectic";
  /** Micro-constituents (for slow cooling) with mass fractions, where the lever rule gives them. */
  constituents: { id: "proFerrite" | "pearlite" | "proCementite" | "primaryAustenite" | "ledeburite" | "primaryCementite"; frac: number }[];
  micro: string;
};

export function classify(C: number): Analysis["alloy"] {
  if (C < 0.022) return "iron";
  if (Math.abs(C - 0.76) < 0.005) return "eutectoid";
  if (C < 0.76) return "hypoEutectoid";
  if (C <= 2.14) return "hyperEutectoid";
  if (Math.abs(C - 4.3) < 0.01) return "eutectic";
  return C < 4.3 ? "hypoEutectic" : "hyperEutectic";
}

export function analyse(C: number, T: number): Analysis {
  const segs = fieldsAt(T);
  const seg = segs.find((s) => C >= s.x0 - 1e-9 && C <= s.x1 + 1e-9) ?? segs[segs.length - 1];
  const phases =
    seg.phases.length === 1
      ? [{ id: seg.phases[0], comp: C, frac: 1 }]
      : [
          { id: seg.phases[0], comp: seg.x0, frac: (seg.x1 - C) / (seg.x1 - seg.x0) },
          { id: seg.phases[1], comp: seg.x1, frac: (C - seg.x0) / (seg.x1 - seg.x0) },
        ];
  const alloy = classify(C);
  const constituents: Analysis["constituents"] = [];
  const key = seg.phases.join("+");
  let micro = key;
  if (key === "alpha+Fe3C") {
    if (alloy === "iron") micro = "ferriteTertiary";
    else if (alloy === "hypoEutectoid" || alloy === "eutectoid") {
      const p = Math.min(1, (C - 0.022) / (0.76 - 0.022));
      constituents.push({ id: "pearlite", frac: p });
      if (p < 1) constituents.unshift({ id: "proFerrite", frac: 1 - p });
      micro = alloy === "eutectoid" ? "pearlite" : "ferritePearlite";
    } else if (alloy === "hyperEutectoid") {
      const p = (XMAX - C) / (XMAX - 0.76);
      constituents.push({ id: "proCementite", frac: 1 - p }, { id: "pearlite", frac: p });
      micro = "cementitePearlite";
    } else micro = "whiteIron";
  } else if (key === "alpha+gamma") micro = "proFerriteForming";
  else if (key === "gamma+Fe3C") {
    if (C <= 2.14) {
      const g = (XMAX - C) / (XMAX - seg.x0);
      constituents.push({ id: "proCementite", frac: 1 - g });
      micro = "proCementiteForming";
    } else micro = "ledeburite";
  } else if (key === "gamma+L") micro = C > 2.14 ? "primaryAusteniteEutectic" : "austeniteSolidifying";
  else if (key === "L+Fe3C") micro = "primaryCementite";
  else if (key === "gamma") micro = "austenite";
  else if (key === "alpha") micro = "ferrite";
  else if (key === "L") micro = "liquid";
  else if (key === "delta") micro = "deltaFerrite";
  else if (key === "delta+L") micro = "deltaSolidifying";
  else if (key === "delta+gamma") micro = "deltaToGamma";
  if (C > 2.14 && T < 1147) {
    if (alloy === "hypoEutectic") {
      const g = (4.3 - C) / (4.3 - 2.14);
      constituents.push({ id: "primaryAustenite", frac: g }, { id: "ledeburite", frac: 1 - g });
    } else if (alloy === "eutectic") constituents.push({ id: "ledeburite", frac: 1 });
    else {
      const l = (XMAX - C) / (XMAX - 4.3);
      constituents.push({ id: "primaryCementite", frac: 1 - l }, { id: "ledeburite", frac: l });
    }
  }
  return { seg, phases, alloy, constituents, micro };
}

/** Label positions for each field (C %, T C) on the full diagram. */
export const LABELS: { x: number; y: number; key: string; steel?: boolean }[] = [
  { x: 3.6, y: 1420, key: "L" },
  { x: 0.9, y: 1250, key: "gamma" },
  { x: 2.6, y: 1260, key: "gamma+L" },
  { x: 5.55, y: 1185, key: "L+Fe3C" },
  { x: 3.6, y: 950, key: "gamma+Fe3C" },
  { x: 3.6, y: 560, key: "alpha+Fe3C" },
  { x: 0.22, y: 790, key: "alpha+gamma", steel: true },
];
