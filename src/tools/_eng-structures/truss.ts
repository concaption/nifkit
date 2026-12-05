// 2D pin-jointed truss solver by the direct stiffness method. SI base units (m, N, Pa, m^2).
// Member force N > 0 is tension. Supports: "pin" (x and y fixed), "rollerX" (rolls along x: y fixed),
// "rollerY" (rolls along y: x fixed).

export type TNode = { x: number; y: number; support: "none" | "pin" | "rollerX" | "rollerY"; fx: number; fy: number };
export type TMember = { i: number; j: number };
export type TrussResult =
  | {
      ok: true;
      u: Float64Array; // [ux0, uy0, ux1, uy1, ...]
      N: number[]; // member axial forces
      lengths: number[];
      reactions: { node: number; rx: number; ry: number }[];
      m: number;
      r: number;
      j: number;
    }
  | { ok: false; error: "unstable" | "empty" | "zeroLength" | "badMember" };

/** Dense Gaussian elimination with partial pivoting. Returns null when singular. */
export function solveDense(A: Float64Array, b: Float64Array, n: number): Float64Array | null {
  let scale = 0;
  for (let i = 0; i < n * n; i++) scale = Math.max(scale, Math.abs(A[i]));
  for (let k = 0; k < n; k++) {
    let p = k;
    for (let i = k + 1; i < n; i++) if (Math.abs(A[i * n + k]) > Math.abs(A[p * n + k])) p = i;
    if (!(Math.abs(A[p * n + k]) > scale * 1e-10)) return null;
    if (p !== k) {
      for (let j = 0; j < n; j++) {
        const t = A[k * n + j];
        A[k * n + j] = A[p * n + j];
        A[p * n + j] = t;
      }
      const t = b[k];
      b[k] = b[p];
      b[p] = t;
    }
    for (let i = k + 1; i < n; i++) {
      const f = A[i * n + k] / A[k * n + k];
      if (f === 0) continue;
      for (let j = k; j < n; j++) A[i * n + j] -= f * A[k * n + j];
      b[i] -= f * b[k];
    }
  }
  const x = new Float64Array(n);
  for (let i = n - 1; i >= 0; i--) {
    let s = b[i];
    for (let j = i + 1; j < n; j++) s -= A[i * n + j] * x[j];
    x[i] = s / A[i * n + i];
  }
  return x;
}

export function solveTruss(nodes: TNode[], members: TMember[], EA: number): TrussResult {
  const nn = nodes.length;
  if (!nn || !members.length) return { ok: false, error: "empty" };
  for (const mb of members) if (mb.i === mb.j || mb.i < 0 || mb.j < 0 || mb.i >= nn || mb.j >= nn) return { ok: false, error: "badMember" };
  const nd = 2 * nn;
  const K = new Float64Array(nd * nd);
  const geo = members.map((mb) => {
    const dx = nodes[mb.j].x - nodes[mb.i].x, dy = nodes[mb.j].y - nodes[mb.i].y;
    const L = Math.hypot(dx, dy);
    return { L, c: dx / L, s: dy / L };
  });
  if (geo.some((g) => !(g.L > 0))) return { ok: false, error: "zeroLength" };
  members.forEach((mb, e) => {
    const { L, c, s } = geo[e];
    const k = EA / L;
    const v = [-c, -s, c, s];
    const map = [2 * mb.i, 2 * mb.i + 1, 2 * mb.j, 2 * mb.j + 1];
    for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) K[map[a] * nd + map[b]] += k * v[a] * v[b];
  });
  const F = new Float64Array(nd);
  nodes.forEach((n, i) => {
    F[2 * i] = n.fx;
    F[2 * i + 1] = n.fy;
  });
  const fixed = new Set<number>();
  let r = 0;
  nodes.forEach((n, i) => {
    if (n.support === "pin" || n.support === "rollerY") (fixed.add(2 * i), r++);
    if (n.support === "pin" || n.support === "rollerX") (fixed.add(2 * i + 1), r++);
  });
  const free = [...Array(nd).keys()].filter((d) => !fixed.has(d));
  const nf = free.length;
  const Kf = new Float64Array(nf * nf);
  const Ff = new Float64Array(nf);
  free.forEach((g, a) => {
    Ff[a] = F[g];
    free.forEach((h, b) => (Kf[a * nf + b] = K[g * nd + h]));
  });
  const sol = nf ? solveDense(Kf, Ff, nf) : new Float64Array(0);
  if (!sol) return { ok: false, error: "unstable" };
  const u = new Float64Array(nd);
  free.forEach((g, a) => (u[g] = sol[a]));
  const N = members.map((mb, e) => {
    const { L, c, s } = geo[e];
    return (EA / L) * (c * (u[2 * mb.j] - u[2 * mb.i]) + s * (u[2 * mb.j + 1] - u[2 * mb.i + 1]));
  });
  const reactions: { node: number; rx: number; ry: number }[] = [];
  nodes.forEach((n, i) => {
    if (n.support === "none") return;
    const R = (d: number) => {
      let s = -F[d];
      for (let j = 0; j < nd; j++) s += K[d * nd + j] * u[j];
      return s;
    };
    reactions.push({ node: i, rx: fixed.has(2 * i) ? R(2 * i) : 0, ry: fixed.has(2 * i + 1) ? R(2 * i + 1) : 0 });
  });
  // Clean round-off.
  const big = Math.max(1e-12, ...N.map(Math.abs), ...nodes.map((n) => Math.hypot(n.fx, n.fy)));
  N.forEach((v, i) => Math.abs(v) < big * 1e-9 && (N[i] = 0));
  reactions.forEach((rr) => {
    if (Math.abs(rr.rx) < big * 1e-9) rr.rx = 0;
    if (Math.abs(rr.ry) < big * 1e-9) rr.ry = 0;
  });
  return { ok: true, u, N, lengths: geo.map((g) => g.L), reactions, m: members.length, r, j: nn };
}
