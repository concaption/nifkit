// Linear programming: two-phase simplex with full tableau history, plus 2-variable graphical helpers.
// Pure functions, no imports. Variables are non-negative. Pivot rule: Dantzig (most negative reduced cost),
// switching to Bland's rule after a degenerate pivot so cycling cannot occur.

export type Sense = "<=" | ">=" | "=";
export type Constraint = { a: number[]; sense: Sense; b: number };
export type LpInput = { maximize: boolean; c: number[]; cons: Constraint[] };

export type Tableau = {
  phase: 1 | 2;
  cols: string[];
  basis: string[];
  rows: number[][]; // m rows, each [coeffs..., rhs]
  z: number[]; // reduced-cost row [r_j..., objective value]
  enter: number | null;
  leave: number | null;
  ratios: (number | null)[];
  note?: "optimal" | "unbounded" | "infeasible" | "phase1done" | "redundant" | "bland";
};

export type LpResult = {
  status: "optimal" | "infeasible" | "unbounded" | "error";
  x: number[];
  z: number;
  steps: Tableau[];
  shadow: number[]; // per original constraint: change in optimal objective per unit increase of rhs
  slack: number[]; // per constraint: |b - a.x|
  alternative: boolean;
  iterations: number;
};

const EPS = 1e-9;
const clean = (v: number) => (Math.abs(v) < 1e-10 ? 0 : v);

export function simplex(input: LpInput, maxIter = 500): LpResult {
  const n = input.c.length;
  const m = input.cons.length;
  const fail = (status: LpResult["status"]): LpResult => ({ status, x: Array(n).fill(0), z: NaN, steps, shadow: [], slack: [], alternative: false, iterations: iter });
  const steps: Tableau[] = [];
  let iter = 0;
  if (!n) return fail("error");
  // Normalize rows to b >= 0.
  const flip: boolean[] = [];
  const cons = input.cons.map((k) => {
    const neg = k.b < 0;
    flip.push(neg);
    if (!neg) return k;
    return { a: k.a.map((v) => -v), b: -k.b, sense: (k.sense === "<=" ? ">=" : k.sense === ">=" ? "<=" : "=") as Sense };
  });
  const cols: string[] = Array.from({ length: n }, (_, j) => `x${j + 1}`);
  const kind: ("x" | "s" | "e" | "a")[] = Array(n).fill("x");
  const slackCol: number[] = Array(m).fill(-1); // column whose reduced cost gives the dual
  const slackSign: number[] = Array(m).fill(1);
  const artCol: number[] = Array(m).fill(-1);
  cons.forEach((k, i) => {
    if (k.sense === "<=") {
      slackCol[i] = cols.length;
      cols.push(`s${i + 1}`);
      kind.push("s");
    } else if (k.sense === ">=") {
      slackCol[i] = cols.length;
      slackSign[i] = -1;
      cols.push(`e${i + 1}`);
      kind.push("e");
    }
  });
  cons.forEach((k, i) => {
    if (k.sense !== "<=") {
      artCol[i] = cols.length;
      cols.push(`a${i + 1}`);
      kind.push("a");
    }
  });
  const N = cols.length;
  const T: number[][] = cons.map((k, i) => {
    const r = Array(N + 1).fill(0);
    for (let j = 0; j < n; j++) r[j] = k.a[j] ?? 0;
    if (k.sense === "<=") r[slackCol[i]] = 1;
    if (k.sense === ">=") r[slackCol[i]] = -1;
    if (artCol[i] >= 0) r[artCol[i]] = 1;
    r[N] = k.b;
    return r;
  });
  const basis: number[] = cons.map((k, i) => (k.sense === "<=" ? slackCol[i] : artCol[i]));
  let active = T.map(() => true); // false once a redundant row is dropped
  const isArt = (j: number) => kind[j] === "a";

  const snapshot = (phase: 1 | 2, z: number[], enter: number | null, leave: number | null, ratios: (number | null)[], note?: Tableau["note"]) => {
    const idx = T.map((_, i) => i).filter((i) => active[i]);
    steps.push({
      phase,
      cols: [...cols],
      basis: idx.map((i) => cols[basis[i]]),
      rows: idx.map((i) => T[i].map(clean)),
      z: z.map(clean),
      enter,
      leave: leave === null ? null : idx.indexOf(leave),
      ratios: idx.map((i) => ratios[i] ?? null),
      note,
    });
  };

  const pivot = (z: number[], pr: number, pc: number) => {
    const p = T[pr][pc];
    for (let j = 0; j <= N; j++) T[pr][j] /= p;
    for (let i = 0; i < T.length; i++) {
      if (i === pr || !active[i]) continue;
      const f = T[i][pc];
      if (f !== 0) for (let j = 0; j <= N; j++) T[i][j] -= f * T[pr][j];
    }
    const f = z[pc];
    if (f !== 0) for (let j = 0; j <= N; j++) z[j] -= f * T[pr][j];
    basis[pr] = pc;
  };

  // Run simplex on reduced-cost row z (maximization: optimal when all r_j >= 0). allowed(j) filters entering columns.
  const run = (phase: 1 | 2, z: number[], allowed: (j: number) => boolean): "optimal" | "unbounded" | "limit" => {
    let bland = false;
    for (;;) {
      if (iter >= maxIter) return "limit";
      let pc = -1;
      for (let j = 0; j < N; j++) {
        if (!allowed(j) || z[j] >= -EPS) continue;
        if (pc < 0) pc = j;
        else if (!bland && z[j] < z[pc] - EPS) pc = j;
        if (bland) break;
      }
      const ratios: (number | null)[] = T.map(() => null);
      if (pc < 0) {
        snapshot(phase, [...z], null, null, ratios, phase === 2 ? "optimal" : undefined);
        return "optimal";
      }
      let pr = -1;
      for (let i = 0; i < T.length; i++) {
        if (!active[i] || T[i][pc] <= EPS) continue;
        const r = T[i][N] / T[i][pc];
        ratios[i] = r;
        if (pr < 0) pr = i;
        else {
          const best = T[pr][N] / T[pr][pc];
          if (r < best - EPS || (Math.abs(r - best) <= EPS && basis[i] < basis[pr])) pr = i;
        }
      }
      if (pr < 0) {
        snapshot(phase, [...z], pc, null, ratios, "unbounded");
        return "unbounded";
      }
      const degenerate = T[pr][N] / T[pr][pc] <= EPS;
      snapshot(phase, [...z], pc, pr, ratios, bland ? "bland" : undefined);
      pivot(z, pr, pc);
      iter++;
      if (degenerate) bland = true;
    }
  };

  // Phase 1: maximize -sum(artificials).
  const hasArt = artCol.some((c) => c >= 0);
  if (hasArt) {
    const z = Array(N + 1).fill(0);
    for (let j = 0; j < N; j++) if (isArt(j)) z[j] = 1;
    for (let i = 0; i < m; i++) if (isArt(basis[i])) for (let j = 0; j <= N; j++) z[j] -= T[i][j];
    const r = run(1, z, () => true);
    if (r === "limit") return fail("error");
    if (z[N] < -1e-7) {
      steps[steps.length - 1].note = "infeasible";
      return fail("infeasible");
    }
    steps[steps.length - 1].note = "phase1done";
    // Drive remaining artificial variables (at zero) out of the basis, or drop redundant rows.
    for (let i = 0; i < m; i++) {
      if (!active[i] || !isArt(basis[i])) continue;
      let pc = -1;
      for (let j = 0; j < N; j++) if (!isArt(j) && Math.abs(T[i][j]) > 1e-9) { pc = j; break; }
      if (pc >= 0) pivot(Array(N + 1).fill(0), i, pc);
      else active = active.map((v, k) => (k === i ? false : v));
    }
  }
  // Phase 2: objective (maximize c, or -c for a minimization). Artificial columns stay but never enter.
  const cmax = input.c.map((v) => (input.maximize ? v : -v));
  const z = Array(N + 1).fill(0);
  for (let j = 0; j < n; j++) z[j] = -cmax[j];
  for (let i = 0; i < T.length; i++) {
    if (!active[i]) continue;
    const cb = basis[i] < n ? cmax[basis[i]] : 0;
    if (cb !== 0) for (let j = 0; j <= N; j++) z[j] += cb * T[i][j];
  }
  const r2 = run(2, z, (j) => !isArt(j));
  if (r2 === "limit") return fail("error");
  if (r2 === "unbounded") return { ...fail("unbounded"), steps };
  const x = Array(n).fill(0);
  for (let i = 0; i < T.length; i++) if (active[i] && basis[i] < n) x[basis[i]] = clean(T[i][N]);
  const zval = input.c.reduce((s, cj, j) => s + cj * x[j], 0);
  // Shadow prices (duals) from the final reduced-cost row.
  const shadow = cons.map((_, i) => {
    let y: number;
    if (slackCol[i] >= 0) y = slackSign[i] * z[slackCol[i]];
    else y = z[artCol[i]];
    if (!input.maximize) y = -y;
    if (flip[i]) y = -y;
    return clean(y);
  });
  const slack = input.cons.map((k) => clean(Math.abs(k.b - k.a.reduce((s, v, j) => s + v * (x[j] ?? 0), 0))));
  // Alternative optima: a non-basic, non-artificial column with zero reduced cost that could enter.
  const basic = new Set(basis.filter((_, i) => active[i]));
  let alternative = false;
  for (let j = 0; j < N; j++) {
    if (basic.has(j) || isArt(j) || Math.abs(z[j]) > 1e-9) continue;
    if (T.some((r, i) => active[i] && r[j] > EPS)) alternative = true;
  }
  return { status: "optimal", x, z: clean(zval), steps, shadow, slack, alternative, iterations: iter };
}

// ---------- graphical method (2 variables) ----------
export type Vertex = { x: number; y: number; z: number; real: boolean };

/** Vertices of the feasible region (x, y >= 0) clipped to a box [0, X] x [0, Y]; `real` = not on an artificial box edge. */
export function feasiblePolygon(input: LpInput, X: number, Y: number): Vertex[] {
  type L = { a: number; b: number; c: number; sense: Sense; box?: boolean };
  const lines: L[] = input.cons.map((k) => ({ a: k.a[0] ?? 0, b: k.a[1] ?? 0, c: k.b, sense: k.sense }));
  const bounds: L[] = [
    { a: 1, b: 0, c: 0, sense: ">=" },
    { a: 0, b: 1, c: 0, sense: ">=" },
    { a: 1, b: 0, c: X, sense: "<=", box: true },
    { a: 0, b: 1, c: Y, sense: "<=", box: true },
  ];
  const all = [...lines, ...bounds];
  const tol = 1e-7 * (1 + Math.max(X, Y));
  const feasible = (x: number, y: number) =>
    all.every((l) => {
      const v = l.a * x + l.b * y;
      return l.sense === "<=" ? v <= l.c + tol : l.sense === ">=" ? v >= l.c - tol : Math.abs(v - l.c) <= tol;
    });
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i < all.length; i++)
    for (let j = i + 1; j < all.length; j++) {
      const p = all[i], q = all[j];
      const det = p.a * q.b - p.b * q.a;
      if (Math.abs(det) < 1e-12) continue;
      const x = (p.c * q.b - p.b * q.c) / det;
      const y = (p.a * q.c - p.c * q.a) / det;
      if (feasible(x, y) && !pts.some((r) => Math.abs(r.x - x) < tol && Math.abs(r.y - y) < tol)) pts.push({ x: clean(x), y: clean(y) });
    }
  if (!pts.length) return [];
  const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
  const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;
  pts.sort((p, q) => Math.atan2(p.y - cy, p.x - cx) - Math.atan2(q.y - cy, q.x - cx));
  const onBox = (p: { x: number; y: number }) => Math.abs(p.x - X) < tol || Math.abs(p.y - Y) < tol;
  return pts.map((p) => ({ ...p, z: (input.c[0] ?? 0) * p.x + (input.c[1] ?? 0) * p.y, real: !onBox(p) }));
}

/** A drawing box that contains every constraint intercept and the optimum, with margin. */
export function drawBox(input: LpInput, extra: number[] = []): [number, number] {
  const xs: number[] = [...extra.filter((_, i) => i % 2 === 0)];
  const ys: number[] = [...extra.filter((_, i) => i % 2 === 1)];
  for (const k of input.cons) {
    const [a, b] = [k.a[0] ?? 0, k.a[1] ?? 0];
    if (Math.abs(a) > 1e-12 && k.b / a > 0) xs.push(k.b / a);
    if (Math.abs(b) > 1e-12 && k.b / b > 0) ys.push(k.b / b);
  }
  const X = Math.max(1, ...xs.filter(Number.isFinite)) * 1.25;
  const Y = Math.max(1, ...ys.filter(Number.isFinite)) * 1.25;
  return [X, Y];
}
