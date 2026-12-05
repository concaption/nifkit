// 2D frame analysis by the direct stiffness method (Euler-Bernoulli members, 3 DOF per node: u, v, theta).
// Member end moment releases (hinges) by static condensation. Loads: nodal forces and moments, member
// uniform loads and point loads in global Y (gravity) or local perpendicular direction.
// Any consistent unit set works; the tool uses kN, m (E in kN/m^2, A in m^2, I in m^4).

export type SupportKind = "free" | "pin" | "fixed" | "rollerX" | "rollerY";
// rollerX: moves along X (restrains Y). rollerY: moves along Y (restrains X).
export type Node = { x: number; y: number; support: SupportKind };
export type MemberLoad =
  | { kind: "udl"; dir: "gy" | "local"; w: number } // gy: global Y per unit length (negative = down); local: +local y
  | { kind: "point"; dir: "gy" | "local"; P: number; a: number }; // a from start node
export type Member = { i: number; j: number; E: number; A: number; I: number; hingeI: boolean; hingeJ: boolean; loads: MemberLoad[] };
export type NodalLoad = { node: number; Fx: number; Fy: number; M: number };

export type MemberResult = {
  L: number;
  c: number;
  s: number;
  kLocal: number[][]; // 6x6 after condensation
  T: number[][];
  fixedEnd: number[]; // local FEF after condensation
  endForces: number[]; // local [N1, V1, M1, N2, V2, M2] acting ON the member at its ends
  dLocal: number[];
  station: (x: number) => { N: number; V: number; M: number; u: number; v: number };
};
export type FrameResult =
  | { ok: true; d: number[]; reactions: { node: number; Rx: number; Ry: number; M: number }[]; members: MemberResult[]; ndof: number; free: number[]; K: number[][] }
  | { ok: false; error: "unstable" | "empty" | "badMember" };

const zeros = (r: number, c: number) => Array.from({ length: r }, () => new Array(c).fill(0));

function localK(E: number, A: number, I: number, L: number): number[][] {
  const a = (E * A) / L, b = (12 * E * I) / L ** 3, c = (6 * E * I) / L ** 2, d = (4 * E * I) / L, e = (2 * E * I) / L;
  return [
    [a, 0, 0, -a, 0, 0],
    [0, b, c, 0, -b, c],
    [0, c, d, 0, -c, e],
    [-a, 0, 0, a, 0, 0],
    [0, -b, -c, 0, b, -c],
    [0, c, e, 0, -c, d],
  ];
}

/** Local load components at a member: returns list of (px, py) uniform and point loads in local axes. */
function localLoads(m: Member, c: number, s: number) {
  const out: { kind: "udl" | "point"; px: number; py: number; a: number }[] = [];
  for (const l of m.loads) {
    // global Y unit vector in local axes: local x = (c, s), local y = (-s, c) -> gy -> (s, c)
    const [ux, uy] = l.dir === "gy" ? [s, c] : [0, 1];
    if (l.kind === "udl") out.push({ kind: "udl", px: l.w * ux, py: l.w * uy, a: 0 });
    else out.push({ kind: "point", px: l.P * ux, py: l.P * uy, a: l.a });
  }
  return out;
}

/** Fixed-end forces (reactions of a fixed-fixed member, local axes) for the member's loads. */
function fixedEndForces(loads: ReturnType<typeof localLoads>, L: number): number[] {
  const f = [0, 0, 0, 0, 0, 0];
  for (const l of loads) {
    if (l.kind === "udl") {
      f[0] += (-l.px * L) / 2;
      f[3] += (-l.px * L) / 2;
      f[1] += (-l.py * L) / 2;
      f[4] += (-l.py * L) / 2;
      f[2] += (-l.py * L * L) / 12;
      f[5] += (l.py * L * L) / 12;
    } else {
      const a = Math.min(Math.max(l.a, 0), L), b = L - a;
      f[0] += (-l.px * b) / L;
      f[3] += (-l.px * a) / L;
      f[1] += (-l.py * b * b * (3 * a + b)) / L ** 3;
      f[4] += (-l.py * a * a * (a + 3 * b)) / L ** 3;
      f[2] += (-l.py * a * b * b) / (L * L);
      f[5] += (l.py * a * a * b) / (L * L);
    }
  }
  return f;
}

/** Static condensation of released DOFs (local indices) from k and f. Released DOFs get zero stiffness/force. */
function condense(k: number[][], f: number[], rel: number[]): { k: number[][]; f: number[] } {
  if (!rel.length) return { k, f };
  const kk = k.map((r) => r.slice()), ff = f.slice();
  for (const r of rel) {
    const p = kk[r][r];
    if (Math.abs(p) < 1e-300) continue;
    const row = kk[r].slice(), fr = ff[r];
    for (let i = 0; i < 6; i++) {
      if (i === r) continue;
      const factor = kk[i][r] / p;
      for (let j = 0; j < 6; j++) kk[i][j] -= factor * row[j];
      ff[i] -= factor * fr;
    }
    for (let j = 0; j < 6; j++) {
      kk[r][j] = 0;
      kk[j][r] = 0;
    }
    ff[r] = 0;
  }
  return { k: kk, f: ff };
}

function solve(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((r, i) => [...r, b[i]]);
  let scale = 0;
  for (const r of A) for (const v of r) scale = Math.max(scale, Math.abs(v));
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
    if (Math.abs(M[piv][col]) < scale * 1e-12) return null;
    [M[col], M[piv]] = [M[piv], M[col]];
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = M[r][col] / M[col][col];
      if (f) for (let c = col; c <= n; c++) M[r][c] -= f * M[col][c];
    }
  }
  return M.map((r, i) => r[n] / r[i]);
}

export function restrained(k: SupportKind): [boolean, boolean, boolean] {
  switch (k) {
    case "fixed":
      return [true, true, true];
    case "pin":
      return [true, true, false];
    case "rollerX":
      return [false, true, false];
    case "rollerY":
      return [true, false, false];
    default:
      return [false, false, false];
  }
}

export function solveFrame(nodes: Node[], members: Member[], nodal: NodalLoad[]): FrameResult {
  if (!nodes.length || !members.length) return { ok: false, error: "empty" };
  const n = nodes.length * 3;
  const K = zeros(n, n);
  const F = new Array(n).fill(0); // equivalent nodal loads
  const pre: { L: number; c: number; s: number; k: number[][]; T: number[][]; fef: number[]; dofs: number[]; loads: ReturnType<typeof localLoads>; m: Member; kFull: number[][]; fefFull: number[]; rel: number[] }[] = [];
  for (const m of members) {
    const a = nodes[m.i], b = nodes[m.j];
    if (!a || !b || m.i === m.j) return { ok: false, error: "badMember" };
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    if (!(L > 0) || !(m.E > 0) || !(m.A > 0) || !(m.I > 0)) return { ok: false, error: "badMember" };
    const c = (b.x - a.x) / L, s = (b.y - a.y) / L;
    const T = zeros(6, 6);
    for (const o of [0, 3]) {
      T[o][o] = c;
      T[o][o + 1] = s;
      T[o + 1][o] = -s;
      T[o + 1][o + 1] = c;
      T[o + 2][o + 2] = 1;
    }
    const kFull = localK(m.E, m.A, m.I, L);
    const loads = localLoads(m, c, s);
    const fefFull = fixedEndForces(loads, L);
    const rel = [...(m.hingeI ? [2] : []), ...(m.hingeJ ? [5] : [])];
    const { k, f: fef } = condense(kFull, fefFull, rel);
    const dofs = [m.i * 3, m.i * 3 + 1, m.i * 3 + 2, m.j * 3, m.j * 3 + 1, m.j * 3 + 2];
    // global k = T^T k T ; global fef = T^T fef
    const kg = zeros(6, 6);
    for (let p = 0; p < 6; p++) for (let q = 0; q < 6; q++) {
      let sum = 0;
      for (let r = 0; r < 6; r++) for (let t = 0; t < 6; t++) sum += T[r][p] * k[r][t] * T[t][q];
      kg[p][q] = sum;
    }
    for (let p = 0; p < 6; p++) {
      for (let q = 0; q < 6; q++) K[dofs[p]][dofs[q]] += kg[p][q];
      let fg = 0;
      for (let r = 0; r < 6; r++) fg += T[r][p] * fef[r];
      F[dofs[p]] -= fg;
    }
    pre.push({ L, c, s, k, T, fef, dofs, loads, m, kFull, fefFull, rel });
  }
  for (const l of nodal) {
    if (!nodes[l.node]) continue;
    F[l.node * 3] += l.Fx;
    F[l.node * 3 + 1] += l.Fy;
    F[l.node * 3 + 2] += l.M;
  }
  // Nodes where every connected member releases rotation: give the rotation DOF a tiny spring so K is not singular.
  let kScale = 0;
  for (let i = 0; i < n; i++) kScale = Math.max(kScale, Math.abs(K[i][i]));
  const fixedDof = new Array(n).fill(false);
  nodes.forEach((nd, idx) => restrained(nd.support).forEach((r, k) => (fixedDof[idx * 3 + k] = r)));
  for (let i = 2; i < n; i += 3) if (Math.abs(K[i][i]) < kScale * 1e-14) K[i][i] = kScale * 1e-10;
  const free = [...Array(n).keys()].filter((i) => !fixedDof[i]);
  const Kff = free.map((r) => free.map((c) => K[r][c]));
  const sol = free.length ? solve(Kff, free.map((i) => F[i])) : [];
  if (!sol) return { ok: false, error: "unstable" };
  const d = new Array(n).fill(0);
  free.forEach((dof, k) => (d[dof] = sol[k]));
  // guard against mechanisms that slipped through as huge displacements
  let maxD = 0, size = 0;
  for (const nd of nodes) size = Math.max(size, Math.abs(nd.x), Math.abs(nd.y));
  for (let i = 0; i < n; i++) if (i % 3 !== 2) maxD = Math.max(maxD, Math.abs(d[i]));
  if (!Number.isFinite(maxD) || maxD > Math.max(1, size) * 1e6) return { ok: false, error: "unstable" };

  const results: MemberResult[] = pre.map((p) => {
    const dg = p.dofs.map((k) => d[k]);
    const dl = p.T.map((row) => row.reduce((s, v, k) => s + v * dg[k], 0));
    const endForces = p.k.map((row, r) => row.reduce((s, v, k) => s + v * dl[k], 0) + p.fef[r]);
    const L = p.L, loads = p.loads;
    const EI = p.m.E * p.m.I, EA = p.m.E * p.m.A;
    // Internal forces on the left part: N tension +, V = dM/dx, M sagging + (local y up).
    const station = (x: number) => {
      let px = 0, py = 0, mom = 0;
      for (const l of loads) {
        if (l.kind === "udl") {
          px += l.px * x;
          py += l.py * x;
          mom += (l.py * x * x) / 2;
        } else if (l.a < x) {
          px += l.px;
          py += l.py;
          mom += l.py * (x - l.a);
        }
      }
      const N = -(endForces[0] + px);
      const V = endForces[1] + py;
      const M = -endForces[2] + x * endForces[1] + mom;
      return { N, V, M, u: 0, v: 0 };
    };
    // Deflection along the member: integrate M/EI twice (numerically) matching end transverse displacements.
    const nS = 400;
    const xs = Array.from({ length: nS + 1 }, (_, k) => (L * k) / nS);
    const Ms = xs.map((x) => station(x).M / EI);
    // slope theta(x) = theta1 + int M/EI ; v(x) = v1 + int theta. theta1 unknown when hinged; solve from v(L) = v2.
    const intM: number[] = [0];
    for (let k = 1; k <= nS; k++) intM.push(intM[k - 1] + ((Ms[k - 1] + Ms[k]) / 2) * (L / nS));
    const intIntM: number[] = [0];
    for (let k = 1; k <= nS; k++) intIntM.push(intIntM[k - 1] + ((intM[k - 1] + intM[k]) / 2) * (L / nS));
    const v1 = dl[1], v2 = dl[4];
    const theta1 = (v2 - v1 - intIntM[nS]) / L;
    const vAt = (x: number) => {
      const t = Math.min(nS, Math.max(0, (x / L) * nS));
      const k = Math.min(nS - 1, Math.floor(t)), fr = t - k;
      return v1 + theta1 * x + intIntM[k] * (1 - fr) + intIntM[k + 1] * fr;
    };
    const u1 = dl[0], u2 = dl[3];
    void EA;
    const st = (x: number) => ({ ...station(x), u: u1 + ((u2 - u1) * x) / L, v: vAt(x) });
    return { L, c: p.c, s: p.s, kLocal: p.k, T: p.T, fixedEnd: p.fef, endForces, dLocal: dl, station: st };
  });
  // reactions = K d - F at restrained DOFs (F already holds -FEF + nodal)
  const reactions = nodes
    .map((nd, idx) => ({ nd, idx, r: restrained(nd.support) }))
    .filter((o) => o.r.some(Boolean))
    .map(({ idx, r }) => {
      const R = [0, 1, 2].map((k) => {
        const dof = idx * 3 + k;
        if (!r[k]) return 0;
        return K[dof].reduce((s, v, q) => s + v * d[q], 0) - F[dof];
      });
      return { node: idx, Rx: R[0], Ry: R[1], M: R[2] };
    });
  return { ok: true, d, reactions, members: results, ndof: n, free, K };
}
