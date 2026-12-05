// Pinball physics: a ball against line segments (walls, guides, targets), round bumpers that kick, and two
// flippers modelled as rotating capsules whose surface speed is added to the bounce. No DOM, no library.
export const W = 360;
export const H = 600;
export const BALL_R = 8;
const G = 820;

export type Seg = { ax: number; ay: number; bx: number; by: number; kick?: number; target?: number; slings?: boolean };
export type Bumper = { x: number; y: number; r: number; lit: number };
export type Flipper = { px: number; py: number; len: number; rest: number; up: number; a: number; w: number; side: 1 | -1; held: boolean };
export type Ball = { x: number; y: number; vx: number; vy: number };
export type Table = { ball: Ball; walls: Seg[]; bumpers: Bumper[]; flippers: [Flipper, Flipper]; targets: boolean[]; balls: number; score: number; mult: number; plunger: number; inLane: boolean; flash: number };

function arc(cx: number, cy: number, r: number, a0: number, a1: number, n: number): Seg[] {
  const out: Seg[] = [];
  for (let i = 0; i < n; i++) {
    const p = a0 + ((a1 - a0) * i) / n;
    const q = a0 + ((a1 - a0) * (i + 1)) / n;
    out.push({ ax: cx + Math.cos(p) * r, ay: cy + Math.sin(p) * r, bx: cx + Math.cos(q) * r, by: cy + Math.sin(q) * r });
  }
  return out;
}

export const LANE_X = 326;
export const PLUNGE_Y = 560;

export function newTable(): Table {
  const walls: Seg[] = [
    { ax: 12, ay: 150, bx: 12, by: 440 },
    { ax: 12, ay: 440, bx: 92, by: 512 },
    { ax: 348, ay: 150, bx: 348, by: 592 },
    { ax: LANE_X, ay: 200, bx: LANE_X, by: 440 },
    { ax: LANE_X, ay: 440, bx: 268, by: 512 },
    { ax: LANE_X, ay: 440, bx: LANE_X, by: 592 },
    { ax: LANE_X, ay: 592, bx: 348, by: 592 },
    ...arc(180, 168, 168, Math.PI, Math.PI * 2, 18),
    // Slingshots above the flippers.
    { ax: 52, ay: 380, bx: 82, by: 450, kick: 260, slings: true },
    { ax: 274, ay: 380, bx: 244, by: 450, kick: 260, slings: true },
    { ax: 52, ay: 380, bx: 52, by: 430 },
    { ax: 274, ay: 380, bx: 274, by: 430 },
    // Three targets under the top arc.
    { ax: 118, ay: 112, bx: 148, by: 104, target: 0 },
    { ax: 165, ay: 100, bx: 195, by: 100, target: 1 },
    { ax: 212, ay: 104, bx: 242, by: 112, target: 2 },
  ];
  const bumpers: Bumper[] = [
    { x: 118, y: 210, r: 22, lit: 0 },
    { x: 236, y: 210, r: 22, lit: 0 },
    { x: 177, y: 284, r: 22, lit: 0 },
  ];
  const fl = (px: number, side: 1 | -1): Flipper => {
    const rest = side === 1 ? 0.52 : Math.PI - 0.52;
    const up = side === 1 ? -0.45 : Math.PI + 0.45;
    return { px, py: 516, len: 62, rest, up, a: rest, w: 0, side, held: false };
  };
  return { ball: { x: 337, y: PLUNGE_Y, vx: 0, vy: 0 }, walls, bumpers, flippers: [fl(92, 1), fl(268, -1)], targets: [false, false, false], balls: 3, score: 0, mult: 1, plunger: 0, inLane: true, flash: 0 };
}

export function tip(f: Flipper): [number, number] {
  return [f.px + Math.cos(f.a) * f.len, f.py + Math.sin(f.a) * f.len];
}

function closest(px: number, py: number, s: { ax: number; ay: number; bx: number; by: number }) {
  const dx = s.bx - s.ax;
  const dy = s.by - s.ay;
  const l2 = dx * dx + dy * dy || 1;
  const u = Math.max(0, Math.min(1, ((px - s.ax) * dx + (py - s.ay) * dy) / l2));
  return [s.ax + u * dx, s.ay + u * dy] as [number, number];
}

/** Reflect the ball off a point contact with given surface velocity. Returns impact speed. */
function bounce(b: Ball, cx: number, cy: number, rad: number, e: number, svx = 0, svy = 0) {
  const dx = b.x - cx;
  const dy = b.y - cy;
  const d = Math.hypot(dx, dy);
  if (d >= rad || d === 0) return -1;
  const nx = dx / d;
  const ny = dy / d;
  b.x = cx + nx * rad;
  b.y = cy + ny * rad;
  const rvx = b.vx - svx;
  const rvy = b.vy - svy;
  const vn = rvx * nx + rvy * ny;
  if (vn >= 0) return 0;
  b.vx -= (1 + e) * vn * nx;
  b.vy -= (1 + e) * vn * ny;
  return -vn;
}

export type Hit = { kind: "bumper" | "sling" | "target" | "wall" | "flipper"; points: number };

export function step(T: Table, dt: number): { hits: Hit[]; drained: boolean } {
  const hits: Hit[] = [];
  for (const f of T.flippers) {
    const goal = f.held ? f.up : f.rest;
    const speed = 22;
    const prev = f.a;
    const diff = goal - f.a;
    const mv = Math.sign(diff) * Math.min(Math.abs(diff), speed * dt);
    f.a += mv;
    f.w = (f.a - prev) / dt;
  }
  T.flash = Math.max(0, T.flash - dt);
  for (const bm of T.bumpers) bm.lit = Math.max(0, bm.lit - dt);
  const b = T.ball;
  if (T.inLane && b.x > LANE_X && b.y >= PLUNGE_Y - 1 && Math.abs(b.vy) < 1) {
    b.y = PLUNGE_Y;
    return { hits, drained: false };
  }
  b.vy += G * dt;
  b.x += b.vx * dt;
  b.y += b.vy * dt;
  if (b.x < LANE_X - BALL_R) T.inLane = false;
  for (const s of T.walls) {
    const [cx, cy] = closest(b.x, b.y, s);
    const imp = bounce(b, cx, cy, BALL_R, s.kick ? 0.4 : 0.45);
    if (imp <= 0) continue;
    if (s.kick && imp > 60) {
      const nx = (b.x - cx) / BALL_R;
      const ny = (b.y - cy) / BALL_R;
      b.vx += nx * s.kick;
      b.vy += ny * s.kick;
      hits.push({ kind: "sling", points: 10 * T.mult });
    } else if (s.target !== undefined && imp > 40 && !T.targets[s.target]) {
      T.targets[s.target] = true;
      hits.push({ kind: "target", points: 100 * T.mult });
      if (T.targets.every(Boolean)) {
        T.mult = Math.min(5, T.mult + 1);
        T.targets = [false, false, false];
        T.flash = 1;
        hits.push({ kind: "target", points: 500 });
      }
    }
  }
  for (const bm of T.bumpers) {
    const imp = bounce(b, bm.x, bm.y, bm.r + BALL_R, 0.9);
    if (imp > 0) {
      const nx = (b.x - bm.x) / (bm.r + BALL_R);
      const ny = (b.y - bm.y) / (bm.r + BALL_R);
      b.vx += nx * 230;
      b.vy += ny * 230;
      bm.lit = 0.15;
      hits.push({ kind: "bumper", points: 50 * T.mult });
    }
  }
  for (const f of T.flippers) {
    const [tx, ty] = tip(f);
    const [cx, cy] = closest(b.x, b.y, { ax: f.px, ay: f.py, bx: tx, by: ty });
    // Surface velocity of the flipper at the contact point (w x r).
    const rx = cx - f.px;
    const ry = cy - f.py;
    const imp = bounce(b, cx, cy, BALL_R + 5, 0.35, -f.w * ry, f.w * rx);
    if (imp > 0 && Math.abs(f.w) > 1) hits.push({ kind: "flipper", points: 0 });
  }
  // Speed cap keeps tunnelling away at the step size used.
  const sp = Math.hypot(b.vx, b.vy);
  if (sp > 1500) (b.vx *= 1500 / sp), (b.vy *= 1500 / sp);
  T.score += hits.reduce((s, h) => s + h.points, 0);
  return { hits, drained: b.y > H + 20 };
}

export function launch(T: Table) {
  if (!T.inLane || T.ball.y < PLUNGE_Y - 2) return;
  T.ball.vy = -(700 + 700 * T.plunger);
  T.plunger = 0;
}

export function resetBall(T: Table) {
  T.ball = { x: 337, y: PLUNGE_Y, vx: 0, vy: 0 };
  T.inLane = true;
  T.plunger = 0;
}
