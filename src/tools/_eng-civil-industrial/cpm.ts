// CPM / PERT network analysis (activity-on-node). Pure functions, no imports, so node can test them directly.
// Forward pass ES/EF, backward pass LS/LF, total and free float, critical activities and paths,
// PERT expected times te = (a + 4m + b) / 6 and variances ((b - a) / 6)^2, normal-approximation probability.

export type Activity = { id: string; preds: string[]; d: number; variance: number };
export type ActResult = Activity & { es: number; ef: number; ls: number; lf: number; tf: number; ff: number; critical: boolean; level: number; succs: string[] };
export type CpmResult =
  | { ok: true; acts: ActResult[]; duration: number; paths: string[][]; order: string[] }
  | { ok: false; error: "empty" | "duplicate" | "unknown" | "cycle" | "duration"; detail: string };

const EPS = 1e-9;

export function pertTime(a: number, m: number, b: number) {
  return { te: (a + 4 * m + b) / 6, variance: ((b - a) / 6) ** 2 };
}

/** Split a predecessor cell: "A, B" / "A B" / "-" / "" -> ["A", "B"]. */
export function parsePreds(s: string): string[] {
  return s
    .split(/[\s,;]+/)
    .map((x) => x.trim())
    .filter((x) => x && x !== "-" && x !== "--");
}

export function solveCpm(input: Activity[]): CpmResult {
  if (!input.length) return { ok: false, error: "empty", detail: "" };
  const byId = new Map<string, Activity>();
  for (const a of input) {
    if (!a.id) return { ok: false, error: "empty", detail: "" };
    if (byId.has(a.id)) return { ok: false, error: "duplicate", detail: a.id };
    if (!Number.isFinite(a.d) || a.d < 0) return { ok: false, error: "duration", detail: a.id };
    byId.set(a.id, a);
  }
  for (const a of input) for (const p of a.preds) if (!byId.has(p)) return { ok: false, error: "unknown", detail: `${a.id}: ${p}` };
  // Topological order (Kahn), keeping input order among ready nodes.
  const indeg = new Map(input.map((a) => [a.id, new Set(a.preds).size]));
  const succs = new Map<string, string[]>(input.map((a) => [a.id, []]));
  for (const a of input) for (const p of new Set(a.preds)) succs.get(p)!.push(a.id);
  const order: string[] = [];
  const ready = input.filter((a) => indeg.get(a.id) === 0).map((a) => a.id);
  while (ready.length) {
    const id = ready.shift()!;
    order.push(id);
    for (const s of succs.get(id)!) {
      indeg.set(s, indeg.get(s)! - 1);
      if (indeg.get(s) === 0) ready.push(s);
    }
  }
  if (order.length !== input.length) {
    const left = input.filter((a) => !order.includes(a.id)).map((a) => a.id);
    return { ok: false, error: "cycle", detail: left.join(", ") };
  }
  const R = new Map<string, ActResult>();
  for (const id of order) {
    const a = byId.get(id)!;
    const ps = [...new Set(a.preds)];
    const es = ps.length ? Math.max(...ps.map((p) => R.get(p)!.ef)) : 0;
    const level = ps.length ? Math.max(...ps.map((p) => R.get(p)!.level)) + 1 : 0;
    R.set(id, { ...a, preds: ps, es, ef: es + a.d, ls: 0, lf: 0, tf: 0, ff: 0, critical: false, level, succs: succs.get(id)! });
  }
  const duration = Math.max(...[...R.values()].map((r) => r.ef));
  for (const id of [...order].reverse()) {
    const r = R.get(id)!;
    r.lf = r.succs.length ? Math.min(...r.succs.map((s) => R.get(s)!.ls)) : duration;
    r.ls = r.lf - r.d;
    r.tf = r.ls - r.es;
    const minEsSucc = r.succs.length ? Math.min(...r.succs.map((s) => R.get(s)!.es)) : duration;
    r.ff = minEsSucc - r.ef;
    if (Math.abs(r.tf) < EPS) r.tf = 0;
    if (Math.abs(r.ff) < EPS) r.ff = 0;
    r.critical = r.tf === 0;
  }
  // Enumerate critical paths (critical start -> critical end along tight critical links), capped.
  const paths: string[][] = [];
  const tight = (a: ActResult, b: ActResult) => b.critical && Math.abs(b.es - a.ef) < EPS;
  const walk = (id: string, path: string[]) => {
    if (paths.length >= 20) return;
    const r = R.get(id)!;
    const next = r.succs.map((s) => R.get(s)!).filter((s) => tight(r, s));
    if (!next.length) {
      if (Math.abs(r.ef - duration) < EPS) paths.push([...path, id]);
      return;
    }
    for (const n of next) walk(n.id, [...path, id]);
  };
  for (const id of order) {
    const r = R.get(id)!;
    if (r.critical && r.es === 0 && r.preds.length === 0) walk(id, []);
  }
  return { ok: true, acts: input.map((a) => R.get(a.id)!), duration, paths, order };
}

/** Standard normal CDF (erf via Abramowitz-Stegun 7.1.26, |error| < 1.5e-7). */
export function normCdf(z: number): number {
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return z >= 0 ? 0.5 * (1 + y) : 0.5 * (1 - y);
}

/** Inverse standard normal CDF (Acklam's rational approximation, relative error ~1e-9). */
export function normInv(p: number): number {
  if (p <= 0) return -Infinity;
  if (p >= 1) return Infinity;
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const pl = 0.02425;
  if (p < pl) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (p > 1 - pl) {
    const q = Math.sqrt(-2 * Math.log(1 - p));
    return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  const q = p - 0.5, r = q * q;
  return ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

/** Path variance: sum of activity variances along a path. */
export function pathVariance(acts: ActResult[], path: string[]) {
  const m = new Map(acts.map((a) => [a.id, a]));
  return path.reduce((s, id) => s + (m.get(id)?.variance ?? 0), 0);
}
