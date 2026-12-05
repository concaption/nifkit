// Stress transformation helpers: plane stress (2D) and principal stresses of a 3D tensor.

export function plane(sx: number, sy: number, txy: number) {
  const c = (sx + sy) / 2, a = (sx - sy) / 2;
  const R = Math.hypot(a, txy);
  const thetaP = 0.5 * Math.atan2(2 * txy, sx - sy); // rad, to the sigma1 plane, ccw from x
  return { c, a, R, s1: c + R, s2: c - R, thetaP, thetaS: thetaP - Math.PI / 4 };
}

export function rotate(sx: number, sy: number, txy: number, th: number) {
  const c = (sx + sy) / 2, a = (sx - sy) / 2;
  const c2 = Math.cos(2 * th), s2 = Math.sin(2 * th);
  return { sx: c + a * c2 + txy * s2, sy: c - a * c2 - txy * s2, txy: -a * s2 + txy * c2 };
}

/** Principal stresses (descending) of a symmetric 3x3 tensor by the trigonometric cubic solution. */
export function principal3(sx: number, sy: number, sz: number, txy: number, tyz: number, tzx: number) {
  const I1 = sx + sy + sz;
  const I2 = sx * sy + sy * sz + sz * sx - txy * txy - tyz * tyz - tzx * tzx;
  const I3 = sx * sy * sz + 2 * txy * tyz * tzx - sx * tyz * tyz - sy * tzx * tzx - sz * txy * txy;
  const m = I1 / 3;
  // deviatoric invariants
  const p1 = txy * txy + tyz * tyz + tzx * tzx;
  const p2 = (sx - m) ** 2 + (sy - m) ** 2 + (sz - m) ** 2 + 2 * p1;
  const p = Math.sqrt(p2 / 6);
  let s: number[];
  if (p < 1e-14 * (Math.abs(m) + 1)) s = [m, m, m];
  else {
    const b = (x: number, y: number, z: number) => [x, y, z].map((v) => v / p);
    const B = [b(sx - m, txy, tzx), b(txy, sy - m, tyz), b(tzx, tyz, sz - m)];
    const detB = B[0][0] * (B[1][1] * B[2][2] - B[1][2] * B[2][1]) - B[0][1] * (B[1][0] * B[2][2] - B[1][2] * B[2][0]) + B[0][2] * (B[1][0] * B[2][1] - B[1][1] * B[2][0]);
    const r = Math.max(-1, Math.min(1, detB / 2));
    const phi = Math.acos(r) / 3;
    const e1 = m + 2 * p * Math.cos(phi);
    const e3 = m + 2 * p * Math.cos(phi + (2 * Math.PI) / 3);
    s = [e1, 3 * m - e1 - e3, e3];
  }
  s.sort((x, y) => y - x);
  return { s, I1, I2, I3 };
}

export const vonMises3 = (s1: number, s2: number, s3: number) => Math.sqrt(((s1 - s2) ** 2 + (s2 - s3) ** 2 + (s3 - s1) ** 2) / 2);
