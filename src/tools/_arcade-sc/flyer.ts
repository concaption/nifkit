// Tap Flyer physics: constant gravity, a fixed upward kick per tap, gates scrolling left.
export const W = 360;
export const H = 540;
export const GROUND = 500;
export const R = 13;
export const BIRD_X = 90;
export const GATE_W = 58;

export type Gate = { x: number; gapY: number; passed: boolean };
export type Flyer = { y: number; vy: number; gates: Gate[]; score: number; dead: boolean; dist: number; t: number };
export type Tuning = { gravity: number; flap: number; speed: number; gap: number; spacing: number };

export const TUNING: Record<"easy" | "normal" | "hard", Tuning> = {
  easy: { gravity: 1300, flap: 380, speed: 130, gap: 170, spacing: 220 },
  normal: { gravity: 1500, flap: 420, speed: 150, gap: 145, spacing: 210 },
  hard: { gravity: 1700, flap: 450, speed: 175, gap: 125, spacing: 200 },
};

export function newFlyer(): Flyer {
  return { y: H / 2 - 40, vy: 0, gates: [], score: 0, dead: false, dist: 0, t: 0 };
}

export function flap(f: Flyer, k: Tuning) {
  if (!f.dead) f.vy = -k.flap;
}

/** Circle against axis-aligned rectangle. */
export function hitRect(cx: number, cy: number, r: number, x: number, y: number, w: number, h: number) {
  const nx = Math.max(x, Math.min(cx, x + w));
  const ny = Math.max(y, Math.min(cy, y + h));
  return (cx - nx) ** 2 + (cy - ny) ** 2 < r * r;
}

/** Advance the world. Returns true when a gate was passed this step. */
export function update(f: Flyer, k: Tuning, dt: number, rnd: () => number) {
  if (f.dead) return false;
  f.t += dt;
  f.vy = Math.min(f.vy + k.gravity * dt, 900);
  f.y += f.vy * dt;
  f.dist += k.speed * dt;
  for (const g of f.gates) g.x -= k.speed * dt;
  f.gates = f.gates.filter((g) => g.x + GATE_W > -10);
  const lastX = f.gates.length ? f.gates[f.gates.length - 1].x : -Infinity;
  if (lastX <= W + 60 - k.spacing) {
    const margin = 60;
    f.gates.push({ x: f.gates.length ? lastX + k.spacing : W + 60, gapY: margin + k.gap / 2 + rnd() * (GROUND - 2 * margin - k.gap), passed: false });
  }
  let passed = false;
  for (const g of f.gates) {
    if (!g.passed && g.x + GATE_W < BIRD_X - R) {
      g.passed = true;
      f.score++;
      passed = true;
    }
    const top = g.gapY - k.gap / 2;
    const bot = g.gapY + k.gap / 2;
    if (hitRect(BIRD_X, f.y, R - 2, g.x, -50, GATE_W, top + 50) || hitRect(BIRD_X, f.y, R - 2, g.x, bot, GATE_W, GROUND - bot)) f.dead = true;
  }
  if (f.y + R >= GROUND) {
    f.y = GROUND - R;
    f.dead = true;
  }
  if (f.y - R < 0) {
    f.y = R;
    f.vy = 0;
  }
  return passed;
}
