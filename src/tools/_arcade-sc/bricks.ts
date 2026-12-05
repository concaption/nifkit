// Brick Breaker rules: one ball, a paddle that steers by hit position, bricks with 1-3 hits, levels from patterns.
export const W = 400;
export const H = 520;
export const PW = 76;
export const PH = 12;
export const PY = H - 40;
export const BR = 7;
export const BCOLS = 10;
export const BW = 36;
export const BH = 16;
export const BX0 = (W - BCOLS * (BW + 2)) / 2 + 1;
export const BY0 = 60;

export type Brick = { x: number; y: number; hp: number; max: number };
export type Ball = { x: number; y: number; vx: number; vy: number; stuck: boolean };
export type Breaker = { px: number; ball: Ball; bricks: Brick[]; lives: number; score: number; level: number; speed: number };

// Rows of digits: 0 empty, 1-3 hit points.
const LEVELS = [
  ["1111111111", "1111111111", "2222222222", "2222222222", "1111111111"],
  ["0011111100", "0122222210", "1233333321", "0122222210", "0011111100"],
  ["1010101010", "0101010101", "2020202020", "0202020202", "3030303030", "0303030303"],
  ["3333333333", "1000000001", "1022222201", "1020000201", "1022222201", "1000000001", "3333333333"],
  ["2112112112", "1221221221", "3113113113", "1331331331", "2222222222", "1111111111"],
];
export const LEVEL_COUNT = LEVELS.length;

export function bricksFor(level: number): Brick[] {
  const pat = LEVELS[(level - 1) % LEVELS.length];
  const out: Brick[] = [];
  pat.forEach((row, r) =>
    [...row].forEach((ch, c) => {
      const hp = Number(ch) + (level > LEVELS.length && ch !== "0" ? 1 : 0);
      if (hp) out.push({ x: BX0 + c * (BW + 2), y: BY0 + r * (BH + 3), hp: Math.min(hp, 4), max: Math.min(hp, 4) });
    }),
  );
  return out;
}

export function newBreaker(speed = 300): Breaker {
  return { px: W / 2, ball: { x: W / 2, y: PY - BR - 1, vx: 0, vy: 0, stuck: true }, bricks: bricksFor(1), lives: 3, score: 0, level: 1, speed };
}

export function launch(b: Breaker) {
  if (!b.ball.stuck) return;
  const s = b.speed * (1 + (b.level - 1) * 0.06);
  const a = -Math.PI / 2 + 0.35;
  b.ball = { ...b.ball, vx: Math.cos(a) * s, vy: Math.sin(a) * s, stuck: false };
}

/** Steer by where the ball hits the paddle: centre goes straight up, edges up to 60 degrees out. */
export function paddleBounce(ball: Ball, px: number) {
  const off = Math.max(-1, Math.min(1, (ball.x - px) / (PW / 2)));
  const s = Math.hypot(ball.vx, ball.vy);
  const a = off * (Math.PI / 3);
  ball.vx = Math.sin(a) * s;
  ball.vy = -Math.abs(Math.cos(a) * s);
}

export type Event = "brick" | "break" | "wall" | "paddle" | "lost" | "clear" | null;

/** One physics step (call with small dt). */
export function step(b: Breaker, dt: number): Event {
  const ball = b.ball;
  if (ball.stuck) {
    ball.x = b.px;
    ball.y = PY - BR - 1;
    return null;
  }
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  let ev: Event = null;
  if (ball.x < BR) (ball.x = BR), (ball.vx = Math.abs(ball.vx)), (ev = "wall");
  if (ball.x > W - BR) (ball.x = W - BR), (ball.vx = -Math.abs(ball.vx)), (ev = "wall");
  if (ball.y < BR) (ball.y = BR), (ball.vy = Math.abs(ball.vy)), (ev = "wall");
  if (ball.vy > 0 && ball.y + BR >= PY && ball.y + BR <= PY + PH + 8 && Math.abs(ball.x - b.px) <= PW / 2 + BR) {
    ball.y = PY - BR;
    paddleBounce(ball, b.px);
    ev = "paddle";
  }
  for (const k of b.bricks) {
    if (k.hp <= 0) continue;
    const nx = Math.max(k.x, Math.min(ball.x, k.x + BW));
    const ny = Math.max(k.y, Math.min(ball.y, k.y + BH));
    const dx = ball.x - nx;
    const dy = ball.y - ny;
    if (dx * dx + dy * dy > BR * BR) continue;
    // Reflect on the axis of least penetration.
    const ox = Math.min(Math.abs(ball.x + BR - k.x), Math.abs(k.x + BW - (ball.x - BR)));
    const oy = Math.min(Math.abs(ball.y + BR - k.y), Math.abs(k.y + BH - (ball.y - BR)));
    if (ox < oy) ball.vx = ball.x < k.x + BW / 2 ? -Math.abs(ball.vx) : Math.abs(ball.vx);
    else ball.vy = ball.y < k.y + BH / 2 ? -Math.abs(ball.vy) : Math.abs(ball.vy);
    k.hp--;
    b.score += k.hp === 0 ? 10 * k.max : 5;
    ev = k.hp === 0 ? "break" : "brick";
    break;
  }
  // Keep the ball from going nearly horizontal forever.
  const s = Math.hypot(ball.vx, ball.vy);
  if (Math.abs(ball.vy) < s * 0.25) {
    ball.vy = Math.sign(ball.vy || -1) * s * 0.25;
    ball.vx = Math.sign(ball.vx) * Math.sqrt(s * s - ball.vy * ball.vy);
  }
  if (ball.y - BR > H) {
    b.lives--;
    b.ball = { x: b.px, y: PY - BR - 1, vx: 0, vy: 0, stuck: true };
    return "lost";
  }
  if (b.bricks.every((k) => k.hp <= 0)) {
    b.level++;
    b.bricks = bricksFor(b.level);
    b.ball = { x: b.px, y: PY - BR - 1, vx: 0, vy: 0, stuck: true };
    return "clear";
  }
  return ev;
}
