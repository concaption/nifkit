// Four-bar linkage kinematics. Ground pivots O2 = (0, 0) and O4 = (r1, 0); crank r2, coupler r3, rocker r4.
// branch +1 / -1 selects the open or crossed assembly.

export type Pose = { A: [number, number]; B: [number, number]; P: [number, number]; th3: number; th4: number; mu: number; w3: number; w4: number };

export function pose(r1: number, r2: number, r3: number, r4: number, th2: number, branch: 1 | -1, p: number, delta: number, w2 = 1): Pose | null {
  const A: [number, number] = [r2 * Math.cos(th2), r2 * Math.sin(th2)];
  const dx = r1 - A[0], dy = -A[1];
  const d = Math.hypot(dx, dy);
  if (d === 0 || d > r3 + r4 + 1e-12 || d < Math.abs(r3 - r4) - 1e-12) return null;
  const a = (r3 * r3 - r4 * r4 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, r3 * r3 - a * a));
  const B: [number, number] = [A[0] + (a * dx) / d - (branch * h * dy) / d, A[1] + (a * dy) / d + (branch * h * dx) / d];
  const th3 = Math.atan2(B[1] - A[1], B[0] - A[0]);
  const th4 = Math.atan2(B[1], B[0] - r1);
  const P: [number, number] = [A[0] + p * Math.cos(th3 + delta), A[1] + p * Math.sin(th3 + delta)];
  const mu = Math.acos(Math.max(-1, Math.min(1, (r3 * r3 + r4 * r4 - d * d) / (2 * r3 * r4))));
  const w3 = (w2 * r2 * Math.sin(th4 - th2)) / (r3 * Math.sin(th3 - th4));
  const w4 = (w2 * r2 * Math.sin(th2 - th3)) / (r4 * Math.sin(th4 - th3));
  return { A, B, P, th3, th4, mu, w3, w4 };
}

export type Grashof = { grashof: boolean; change: boolean; kind: "crankRocker" | "doubleCrank" | "doubleRocker" | "changePoint" | "tripleRocker" };
export function grashof(r1: number, r2: number, r3: number, r4: number): Grashof {
  const L = [r1, r2, r3, r4];
  const sorted = [...L].sort((a, b) => a - b);
  const s = sorted[0], l = sorted[3], pq = sorted[1] + sorted[2];
  const eps = 1e-9 * l;
  if (Math.abs(s + l - pq) <= eps) return { grashof: true, change: true, kind: "changePoint" };
  if (s + l > pq) return { grashof: false, change: false, kind: "tripleRocker" };
  const iS = L.indexOf(s);
  if (iS === 0) return { grashof: true, change: false, kind: "doubleCrank" };
  if (iS === 2) return { grashof: true, change: false, kind: "doubleRocker" };
  return { grashof: true, change: false, kind: "crankRocker" };
}
