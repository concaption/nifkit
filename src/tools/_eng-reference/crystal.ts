// Unit cells for the common metallic crystal structures, hard-sphere model.
export type Structure = "sc" | "bcc" | "fcc" | "hcp" | "dc";
export type Site = "corner" | "face" | "body" | "edge" | "interior";
export type Atom = { p: [number, number, number]; site: Site };
export type V3 = [number, number, number];

export const STRUCTURES: Structure[] = ["sc", "bcc", "fcc", "hcp", "dc"];

const R3 = Math.sqrt(3), R2 = Math.SQRT2;
export const INFO: Record<Structure, { n: number; cn: number; apf: number; aOverR: number; apfExpr: string; aExpr: string }> = {
  sc: { n: 1, cn: 6, apf: Math.PI / 6, aOverR: 2, apfExpr: "π/6", aExpr: "a = 2R" },
  bcc: { n: 2, cn: 8, apf: (R3 * Math.PI) / 8, aOverR: 4 / R3, apfExpr: "√3π/8", aExpr: "a = 4R/√3" },
  fcc: { n: 4, cn: 12, apf: Math.PI / (3 * R2), aOverR: 2 * R2, apfExpr: "π/(3√2)", aExpr: "a = 2√2 R" },
  hcp: { n: 6, cn: 12, apf: Math.PI / (3 * R2), aOverR: 2, apfExpr: "π/(3√2)", aExpr: "a = 2R, c ≈ 1.633a" },
  dc: { n: 8, cn: 4, apf: (R3 * Math.PI) / 16, aOverR: 8 / R3, apfExpr: "√3π/16", aExpr: "a = 8R/√3" },
};

const corners = (): Atom[] => {
  const out: Atom[] = [];
  for (const x of [0, 1]) for (const y of [0, 1]) for (const z of [0, 1]) out.push({ p: [x, y, z], site: "corner" });
  return out;
};
const faces = (): Atom[] =>
  [
    [0.5, 0.5, 0], [0.5, 0.5, 1], [0.5, 0, 0.5], [0.5, 1, 0.5], [0, 0.5, 0.5], [1, 0.5, 0.5],
  ].map((p) => ({ p: p as V3, site: "face" as const }));

/** Atoms in cell coordinates. Cubic cells span [0,1]^3; the HCP prism has a = 1 and height c/a. */
export function atoms(s: Structure, ca = 1.633): Atom[] {
  if (s === "sc") return corners();
  if (s === "bcc") return [...corners(), { p: [0.5, 0.5, 0.5], site: "body" }];
  if (s === "fcc") return [...corners(), ...faces()];
  if (s === "dc")
    return [
      ...corners(),
      ...faces(),
      ...[[0.25, 0.25, 0.25], [0.75, 0.75, 0.25], [0.75, 0.25, 0.75], [0.25, 0.75, 0.75]].map((p) => ({ p: p as V3, site: "interior" as const })),
    ];
  const out: Atom[] = [];
  for (const z of [0, ca]) {
    for (let k = 0; k < 6; k++) out.push({ p: [Math.cos((k * Math.PI) / 3), Math.sin((k * Math.PI) / 3), z], site: "corner" });
    out.push({ p: [0, 0, z], site: "face" });
  }
  const r = 1 / R3;
  for (let k = 0; k < 3; k++) out.push({ p: [r * Math.cos(Math.PI / 6 + (k * 2 * Math.PI) / 3), r * Math.sin(Math.PI / 6 + (k * 2 * Math.PI) / 3), ca / 2], site: "interior" });
  return out;
}

export function edges(s: Structure, ca = 1.633): [V3, V3][] {
  if (s !== "hcp") {
    const out: [V3, V3][] = [];
    const c = corners().map((a) => a.p);
    for (let i = 0; i < c.length; i++)
      for (let j = i + 1; j < c.length; j++) {
        const d = Math.abs(c[i][0] - c[j][0]) + Math.abs(c[i][1] - c[j][1]) + Math.abs(c[i][2] - c[j][2]);
        if (d === 1) out.push([c[i], c[j]]);
      }
    return out;
  }
  const out: [V3, V3][] = [];
  const v = (k: number, z: number): V3 => [Math.cos((k * Math.PI) / 3), Math.sin((k * Math.PI) / 3), z];
  for (let k = 0; k < 6; k++) {
    out.push([v(k, 0), v(k + 1, 0)], [v(k, ca), v(k + 1, ca)], [v(k, 0), v(k, ca)]);
  }
  return out;
}

/** Contribution of each site type to the cell. */
export function siteShares(s: Structure): { site: Site; count: number; share: number }[] {
  if (s === "sc") return [{ site: "corner", count: 8, share: 1 / 8 }];
  if (s === "bcc") return [{ site: "corner", count: 8, share: 1 / 8 }, { site: "body", count: 1, share: 1 }];
  if (s === "fcc") return [{ site: "corner", count: 8, share: 1 / 8 }, { site: "face", count: 6, share: 1 / 2 }];
  if (s === "dc") return [{ site: "corner", count: 8, share: 1 / 8 }, { site: "face", count: 6, share: 1 / 2 }, { site: "interior", count: 4, share: 1 }];
  return [{ site: "corner", count: 12, share: 1 / 6 }, { site: "face", count: 2, share: 1 / 2 }, { site: "interior", count: 3, share: 1 }];
}

/** Cell volume in units of a^3. */
export function cellVolume(s: Structure, ca = 1.633) {
  return s === "hcp" ? ((3 * R3) / 2) * ca : 1;
}

/** Polygon where the plane (hkl) cuts the unit cube, origin shifted for negative indices. */
export function planePolygon(h: number, k: number, l: number): V3[] {
  if (!h && !k && !l) return [];
  const o: V3 = [h < 0 ? 1 : 0, k < 0 ? 1 : 0, l < 0 ? 1 : 0];
  const n: V3 = [h, k, l];
  const f = (p: V3) => n[0] * (p[0] - o[0]) + n[1] * (p[1] - o[1]) + n[2] * (p[2] - o[2]) - 1;
  const cs = corners().map((a) => a.p);
  const pts: V3[] = cs.filter((p) => Math.abs(f(p)) < 1e-9);
  for (let i = 0; i < cs.length; i++)
    for (let j = i + 1; j < cs.length; j++) {
      const a = cs[i], b = cs[j];
      if (Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) !== 1) continue;
      const fa = f(a), fb = f(b);
      if (fa * fb < 0) {
        const tt = fa / (fa - fb);
        pts.push([a[0] + (b[0] - a[0]) * tt, a[1] + (b[1] - a[1]) * tt, a[2] + (b[2] - a[2]) * tt]);
      }
    }
  const uniq: V3[] = [];
  for (const p of pts) if (!uniq.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 1e-6)) uniq.push(p);
  if (uniq.length < 3) return [];
  // Order around the centroid in the plane.
  const cen: V3 = [0, 1, 2].map((i) => uniq.reduce((s, p) => s + p[i], 0) / uniq.length) as V3;
  const len = Math.hypot(...n);
  const nz: V3 = [n[0] / len, n[1] / len, n[2] / len];
  const ref = Math.abs(nz[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const u = cross(nz, ref as V3);
  const w = cross(nz, u);
  return uniq
    .map((p) => {
      const d: V3 = [p[0] - cen[0], p[1] - cen[1], p[2] - cen[2]];
      return { p, a: Math.atan2(dot(d, w), dot(d, u)) };
    })
    .sort((x, y) => x.a - y.a)
    .map((x) => x.p);
}

/** Direction [uvw] drawn inside the cube: from the shifted origin to the first cube boundary. */
export function directionSegment(u: number, v: number, w: number): [V3, V3] | null {
  const m = Math.max(Math.abs(u), Math.abs(v), Math.abs(w));
  if (!m) return null;
  const o: V3 = [u < 0 ? 1 : 0, v < 0 ? 1 : 0, w < 0 ? 1 : 0];
  return [o, [o[0] + u / m, o[1] + v / m, o[2] + w / m]];
}

export function dot(a: V3, b: V3) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
export function cross(a: V3, b: V3): V3 {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

/** X-ray reflection selection rules (structure factor non-zero). */
export function reflectionAllowed(s: Structure, h: number, k: number, l: number): boolean {
  const even = (x: number) => x % 2 === 0;
  const allOdd = !even(h) && !even(k) && !even(l);
  const allEven = even(h) && even(k) && even(l);
  if (s === "sc") return true;
  if (s === "bcc") return even(h + k + l);
  if (s === "fcc") return allOdd || allEven;
  if (s === "dc") return allOdd || (allEven && (h + k + l) % 4 === 0);
  return true;
}

export const PRESETS: { el: string; s: Structure; r: number; A: number; ca?: number }[] = [
  { el: "Fe", s: "bcc", r: 0.1241, A: 55.845 },
  { el: "Cr", s: "bcc", r: 0.1249, A: 51.996 },
  { el: "W", s: "bcc", r: 0.1371, A: 183.84 },
  { el: "Mo", s: "bcc", r: 0.1363, A: 95.95 },
  { el: "Cu", s: "fcc", r: 0.1278, A: 63.546 },
  { el: "Al", s: "fcc", r: 0.1431, A: 26.982 },
  { el: "Ni", s: "fcc", r: 0.1246, A: 58.693 },
  { el: "Au", s: "fcc", r: 0.1442, A: 196.97 },
  { el: "Ag", s: "fcc", r: 0.1445, A: 107.87 },
  { el: "Po", s: "sc", r: 0.168, A: 209 },
  { el: "Mg", s: "hcp", r: 0.1605, A: 24.305, ca: 1.624 },
  { el: "Ti", s: "hcp", r: 0.1445, A: 47.867, ca: 1.587 },
  { el: "Zn", s: "hcp", r: 0.1332, A: 65.38, ca: 1.856 },
  { el: "Si", s: "dc", r: 0.1176, A: 28.085 },
];
