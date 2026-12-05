// Billiards puzzle physics: equal-mass elastic ball collisions, rolling friction, cushions and six pockets.
export const TW = 440;
export const TH = 240;
export const BR = 9;
export const PR = 17;
export const POCKETS: [number, number][] = [
  [3, 3], [TW / 2, -2], [TW - 3, 3],
  [3, TH - 3], [TW / 2, TH + 2], [TW - 3, TH - 3],
];

export type PBall = { x: number; y: number; vx: number; vy: number; color: number; potted: boolean; cue?: boolean };
export type Level = { cue: [number, number]; balls: [number, number][]; shots: number };

// Original puzzle layouts in table units (fractions of width and height).
export const LEVELS: Level[] = [
  { cue: [0.25, 0.5], balls: [[0.75, 0.5]], shots: 1 },
  { cue: [0.2, 0.5], balls: [[0.6, 0.3], [0.6, 0.7]], shots: 2 },
  { cue: [0.5, 0.75], balls: [[0.5, 0.3], [0.85, 0.2], [0.15, 0.2]], shots: 3 },
  { cue: [0.2, 0.5], balls: [[0.7, 0.5], [0.74, 0.43], [0.74, 0.57]], shots: 3 },
  { cue: [0.15, 0.2], balls: [[0.35, 0.8], [0.5, 0.5], [0.65, 0.2], [0.85, 0.8]], shots: 4 },
  { cue: [0.2, 0.5], balls: [[0.65, 0.5], [0.7, 0.44], [0.7, 0.56], [0.75, 0.38], [0.75, 0.5], [0.75, 0.62]], shots: 6 },
  { cue: [0.5, 0.5], balls: [[0.1, 0.15], [0.9, 0.15], [0.1, 0.85], [0.9, 0.85], [0.5, 0.15], [0.5, 0.85]], shots: 6 },
  { cue: [0.15, 0.5], balls: [[0.45, 0.5], [0.55, 0.35], [0.55, 0.65], [0.7, 0.2], [0.7, 0.8], [0.85, 0.5], [0.9, 0.3]], shots: 7 },
];

export function setup(level: number): PBall[] {
  const L = LEVELS[level % LEVELS.length];
  const out: PBall[] = [{ x: L.cue[0] * TW, y: L.cue[1] * TH, vx: 0, vy: 0, color: -1, potted: false, cue: true }];
  L.balls.forEach(([x, y], i) => out.push({ x: x * TW, y: y * TH, vx: 0, vy: 0, color: i, potted: false }));
  return out;
}

export function moving(balls: PBall[]) {
  return balls.some((b) => !b.potted && (b.vx !== 0 || b.vy !== 0));
}

/** Advance; returns the balls potted in this step. */
export function step(balls: PBall[], dt: number): PBall[] {
  const potted: PBall[] = [];
  for (const b of balls) {
    if (b.potted) continue;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    const sp = Math.hypot(b.vx, b.vy);
    if (sp > 0) {
      // Rolling resistance: constant deceleration plus a little drag.
      const ns = Math.max(0, sp - (90 + sp * 0.35) * dt);
      if (ns < 4) b.vx = b.vy = 0;
      else (b.vx *= ns / sp), (b.vy *= ns / sp);
    }
    for (const [px, py] of POCKETS)
      if ((b.x - px) ** 2 + (b.y - py) ** 2 < PR * PR) {
        b.potted = true;
        b.vx = b.vy = 0;
        potted.push(b);
        break;
      }
    if (b.potted) continue;
    const e = 0.78;
    if (b.x < BR) (b.x = BR), (b.vx = Math.abs(b.vx) * e);
    if (b.x > TW - BR) (b.x = TW - BR), (b.vx = -Math.abs(b.vx) * e);
    if (b.y < BR) (b.y = BR), (b.vy = Math.abs(b.vy) * e);
    if (b.y > TH - BR) (b.y = TH - BR), (b.vy = -Math.abs(b.vy) * e);
  }
  for (let i = 0; i < balls.length; i++)
    for (let j = i + 1; j < balls.length; j++) {
      const a = balls[i];
      const c = balls[j];
      if (a.potted || c.potted) continue;
      let dx = c.x - a.x;
      let dy = c.y - a.y;
      const d = Math.hypot(dx, dy);
      if (d >= 2 * BR || d === 0) continue;
      // Rewind both balls to the exact moment of contact so the contact normal (and so the cut angle) is exact.
      const rvx = c.vx - a.vx;
      const rvy = c.vy - a.vy;
      const qa = rvx * rvx + rvy * rvy;
      let back = 0;
      if (qa > 0) {
        const qb = -2 * (dx * rvx + dy * rvy);
        const qc = dx * dx + dy * dy - 4 * BR * BR;
        const disc = qb * qb - 4 * qa * qc;
        // qc < 0 (overlapping), so the roots have opposite signs; the positive one is how far to rewind.
        if (disc >= 0) back = Math.max(0, Math.min(dt, (-qb + Math.sqrt(disc)) / (2 * qa)));
      }
      a.x -= a.vx * back;
      a.y -= a.vy * back;
      c.x -= c.vx * back;
      c.y -= c.vy * back;
      dx = c.x - a.x;
      dy = c.y - a.y;
      const dd = Math.hypot(dx, dy) || 1;
      const nx = dx / dd;
      const ny = dy / dd;
      if (dd < 2 * BR) {
        const overlap = 2 * BR - dd;
        a.x -= (nx * overlap) / 2;
        a.y -= (ny * overlap) / 2;
        c.x += (nx * overlap) / 2;
        c.y += (ny * overlap) / 2;
      }
      const rel = (a.vx - c.vx) * nx + (a.vy - c.vy) * ny;
      if (rel > 0) {
        const k = (rel * (1 + 0.96)) / 2;
        a.vx -= k * nx;
        a.vy -= k * ny;
        c.vx += k * nx;
        c.vy += k * ny;
      }
      a.x += a.vx * back;
      a.y += a.vy * back;
      c.x += c.vx * back;
      c.y += c.vy * back;
    }
  return potted;
}

export const MAX_POWER = 900;

/** First ball the cue would touch along a direction (for the aim guide). */
export function firstContact(balls: PBall[], cue: PBall, dx: number, dy: number): { t: number; ball: PBall | null } {
  let best = Infinity;
  let hit: PBall | null = null;
  for (const b of balls) {
    if (b === cue || b.potted) continue;
    const fx = b.x - cue.x;
    const fy = b.y - cue.y;
    const proj = fx * dx + fy * dy;
    if (proj <= 0) continue;
    const perp2 = fx * fx + fy * fy - proj * proj;
    const r2 = 4 * BR * BR;
    if (perp2 > r2) continue;
    const tt = proj - Math.sqrt(r2 - perp2);
    if (tt < best) (best = tt), (hit = b);
  }
  return { t: best, ball: hit };
}
