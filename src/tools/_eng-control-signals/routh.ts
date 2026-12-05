// Routh-Hurwitz array with the two special cases (epsilon for a zero first element, auxiliary polynomial
// derivative for a row of zeros) and the root distribution it implies.
import { cabs } from "./complex";
import { type Poly, pdeg, proots, ptrim, rootsMult } from "./poly";

export type RouthRow = { power: number; vals: number[]; note?: "eps" | "aux"; aux?: Poly };
export type RouthResult = {
  poly: Poly;
  origin: number;
  rows: RouthRow[];
  firstCol: number[];
  signChanges: number;
  usedEps: boolean;
  auxPolys: Poly[];
  rhp: number;
  jw: number;
  lhp: number;
  repeatedJw: boolean;
  missing: boolean;
  verdict: "stable" | "marginal" | "unstable";
};

export function routh(p0: Poly, eps = 1e-6): RouthResult {
  let p = ptrim(p0);
  if (p[0] < 0) p = p.map((c) => -c);
  const n0 = p.length - 1;
  const scale = Math.max(...p.map(Math.abs)) || 1;
  const missing = p.some((c) => Math.abs(c) <= 1e-12 * scale) || p.some((c) => c < 0);
  let origin = 0;
  while (p.length > 1 && Math.abs(p[p.length - 1]) <= 1e-14 * scale) {
    p = p.slice(0, -1);
    origin++;
  }
  const n = p.length - 1;
  const cols = Math.max(1, Math.ceil((n + 1) / 2));
  const row = (start: number) => Array.from({ length: cols }, (_, j) => p[start + 2 * j] ?? 0);
  const rows: RouthRow[] = [];
  const auxPolys: Poly[] = [];
  let usedEps = false;
  const isZeroRow = (r: number[], ref: number) => r.every((v) => Math.abs(v) <= 1e-9 * ref);
  const push = (power: number, vals: number[], prev?: RouthRow) => {
    const ref = Math.max(1e-300, ...(prev ? prev.vals.map(Math.abs) : [scale]), ...vals.map(Math.abs));
    if (prev && power >= 0 && isZeroRow(vals, Math.max(...prev.vals.map(Math.abs)) || 1)) {
      // Auxiliary polynomial from the row above, power k = power + 1.
      const k = prev.power;
      const aux: Poly = [];
      for (let d = k; d >= 0; d--) aux.push((k - d) % 2 === 0 ? prev.vals[(k - d) / 2] ?? 0 : 0);
      auxPolys.push(ptrim(aux));
      const dv = Array.from({ length: cols }, (_, j) => (prev.vals[j] ?? 0) * (k - 2 * j));
      rows.push({ power, vals: dv, note: "aux", aux: ptrim(aux) });
      return;
    }
    if (Math.abs(vals[0]) <= 1e-12 * ref && power > 0 && !isZeroRow(vals, ref)) {
      usedEps = true;
      rows.push({ power, vals: [eps * ref, ...vals.slice(1)], note: "eps" });
      return;
    }
    rows.push({ power, vals });
  };
  rows.push({ power: n, vals: row(0) });
  if (n >= 1) push(n - 1, row(1), rows[0]);
  for (let pw = n - 2; pw >= 0; pw--) {
    const a = rows[rows.length - 2].vals, b = rows[rows.length - 1].vals;
    const next = Array.from({ length: cols }, (_, j) => (b[0] * (a[j + 1] ?? 0) - a[0] * (b[j + 1] ?? 0)) / b[0]);
    push(pw, next, rows[rows.length - 1]);
  }
  const firstCol = rows.map((r) => r.vals[0]);
  let signChanges = 0;
  for (let i = 1; i < firstCol.length; i++) if (Math.sign(firstCol[i]) !== Math.sign(firstCol[i - 1]) && firstCol[i] !== 0 && firstCol[i - 1] !== 0) signChanges++;
  // The first auxiliary polynomial holds every root that is symmetric about the origin.
  let jw = origin;
  let repeatedJw = origin > 1;
  if (auxPolys.length && pdeg(auxPolys[0]) >= 1) {
    const ms = rootsMult(auxPolys[0]);
    const R = Math.max(1, ...ms.map((m) => cabs(m.r)));
    for (const m of ms) if (Math.abs(m.r.re) <= 1e-6 * R) {
      jw += m.m;
      if (m.m > 1) repeatedJw = true;
    }
  }
  const rhp = signChanges;
  const lhp = n0 - rhp - jw;
  const verdict = rhp > 0 || repeatedJw ? "unstable" : jw > 0 ? "marginal" : "stable";
  return { poly: p0, origin, rows, firstCol, signChanges, usedEps, auxPolys, rhp, jw, lhp, repeatedJw, missing, verdict };
}

/** Numeric root count by half plane, for a cross-check. */
export function rootCounts(p: Poly) {
  const rs = pdeg(p) > 0 ? proots(p) : [];
  const R = Math.max(1, ...rs.map(cabs));
  return {
    roots: rs,
    lhp: rs.filter((r) => r.re < -1e-7 * R).length,
    rhp: rs.filter((r) => r.re > 1e-7 * R).length,
    jw: rs.filter((r) => Math.abs(r.re) <= 1e-7 * R).length,
  };
}

/** Intervals of a parameter K for which the polynomial built by make(K) is strictly stable. */
export function stableRanges(make: (K: number) => Poly | null): [number, number][] {
  const grid: number[] = [0];
  for (let e = -4; e <= 6.0001; e += 0.02) grid.push(10 ** e, -(10 ** e));
  grid.sort((a, b) => a - b);
  const ok = (K: number) => {
    const p = make(K);
    if (!p) return false;
    const r = routh(p);
    return r.verdict === "stable" && !r.usedEps && r.auxPolys.length === 0;
  };
  const okDeg = (K: number) => {
    const p = make(K);
    return p ? pdeg(p) : -1;
  };
  const d0 = Math.max(...[1, 10, 100].map(okDeg));
  const isOk = (K: number) => okDeg(K) === d0 && ok(K);
  const out: [number, number][] = [];
  const refine = (a: number, b: number) => {
    const fa = isOk(a);
    for (let i = 0; i < 60; i++) {
      const m = (a + b) / 2;
      if (isOk(m) === fa) a = m;
      else b = m;
    }
    return (a + b) / 2;
  };
  let start: number | null = isOk(grid[0]) ? -Infinity : null;
  for (let i = 1; i < grid.length; i++) {
    const prev = isOk(grid[i - 1]), cur = isOk(grid[i]);
    if (!prev && cur) start = refine(grid[i - 1], grid[i]);
    if (prev && !cur) {
      out.push([start ?? -Infinity, refine(grid[i - 1], grid[i])]);
      start = null;
    }
  }
  if (start !== null) out.push([start, Infinity]);
  return out;
}
