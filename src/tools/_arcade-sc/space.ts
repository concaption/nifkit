// Space Shooter rules: a ship at the bottom, waves of aliens in a swaying formation that dive and shoot back.
export const W = 400;
export const H = 560;
export type Shot = { x: number; y: number; vy: number; vx: number };
export type Alien = { hx: number; hy: number; x: number; y: number; hp: number; kind: 0 | 1 | 2; dive: number; dvx: number; alive: boolean };
export type Spark = { x: number; y: number; vx: number; vy: number; life: number; color: string };
export type Space = { x: number; y: number; lives: number; score: number; wave: number; shots: Shot[]; bombs: Shot[]; aliens: Alien[]; sparks: Spark[]; cool: number; invuln: number; t: number; waveDelay: number };

export const SHIP_R = 14;
export const ALIEN_R = 13;

export function newSpace(): Space {
  const s: Space = { x: W / 2, y: H - 50, lives: 3, score: 0, wave: 0, shots: [], bombs: [], aliens: [], sparks: [], cool: 0, invuln: 0, t: 0, waveDelay: 0 };
  nextWave(s);
  return s;
}

export function nextWave(s: Space) {
  s.wave++;
  const rows = Math.min(5, 2 + Math.floor((s.wave + 1) / 2));
  const cols = 8;
  s.aliens = [];
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      const kind = (r === 0 ? 2 : r < 2 ? 1 : 0) as 0 | 1 | 2;
      const hx = 50 + c * 43;
      const hy = 70 + r * 38;
      s.aliens.push({ hx, hy, x: hx, y: hy - 300, hp: kind === 2 ? 2 : 1, kind, dive: 0, dvx: 0, alive: true });
    }
  s.waveDelay = 1.2;
}

export const hit = (ax: number, ay: number, ar: number, bx: number, by: number, br: number) => (ax - bx) ** 2 + (ay - by) ** 2 < (ar + br) ** 2;

/** Advance the game. `move` is -1..1 horizontal input, `fire` whether the trigger is held. */
export function update(s: Space, dt: number, move: number, fire: boolean, rnd: () => number): "hit" | "kill" | "dead" | null {
  let ev: "hit" | "kill" | "dead" | null = null;
  s.t += dt;
  s.x = Math.max(SHIP_R, Math.min(W - SHIP_R, s.x + move * 320 * dt));
  s.cool -= dt;
  s.invuln = Math.max(0, s.invuln - dt);
  if (fire && s.cool <= 0) {
    s.shots.push({ x: s.x, y: s.y - 18, vy: -560, vx: 0 });
    s.cool = 0.22;
  }
  for (const b of s.shots) b.y += b.vy * dt;
  s.shots = s.shots.filter((b) => b.y > -10);
  for (const b of s.bombs) (b.y += b.vy * dt), (b.x += b.vx * dt);
  s.bombs = s.bombs.filter((b) => b.y < H + 10);
  s.waveDelay = Math.max(0, s.waveDelay - dt);
  const sway = Math.sin(s.t * 0.9) * 30;
  const live = s.aliens.filter((a) => a.alive);
  const pace = 1 + (s.wave - 1) * 0.12;
  for (const a of live) {
    const tx = a.hx + sway;
    const ty = a.hy + Math.sin(s.t * 2 + a.hx) * 3;
    if (a.dive > 0) {
      a.dive += dt;
      a.x += a.dvx * dt + Math.sin(a.dive * 3) * 90 * dt;
      a.y += 190 * pace * dt;
      if (a.y > H + 20) {
        a.y = -20;
        a.dive = 0;
      }
    } else {
      a.x += (tx - a.x) * Math.min(1, dt * 3);
      a.y += (ty - a.y) * Math.min(1, dt * 3);
    }
  }
  if (s.waveDelay === 0 && live.length) {
    if (rnd() < dt * (0.35 + s.wave * 0.12)) {
      const a = live[Math.floor(rnd() * live.length)];
      if (a.dive === 0) {
        a.dive = 0.001;
        a.dvx = (s.x - a.x) * 0.4;
      }
    }
    if (rnd() < dt * (0.8 + s.wave * 0.25)) {
      const a = live[Math.floor(rnd() * live.length)];
      const dx = s.x - a.x;
      s.bombs.push({ x: a.x, y: a.y + 10, vy: 200 + s.wave * 12, vx: Math.max(-60, Math.min(60, dx * 0.2)) });
    }
  }
  for (const b of s.shots)
    for (const a of live) {
      if (a.alive && b.y > -5 && hit(b.x, b.y, 3, a.x, a.y, ALIEN_R)) {
        b.y = -100;
        a.hp--;
        if (a.hp <= 0) {
          a.alive = false;
          s.score += [10, 20, 40][a.kind] * (a.dive > 0 ? 2 : 1);
          burst(s, a.x, a.y, ["#22c55e", "#3b82f6", "#a855f7"][a.kind], rnd);
          ev = "kill";
        }
      }
    }
  if (s.invuln === 0) {
    const danger = s.bombs.some((b) => hit(b.x, b.y, 4, s.x, s.y, SHIP_R - 3)) || live.some((a) => a.alive && hit(a.x, a.y, ALIEN_R - 2, s.x, s.y, SHIP_R - 3));
    if (danger) {
      s.lives--;
      burst(s, s.x, s.y, "#f97316", rnd);
      s.bombs = [];
      for (const a of live) if (a.dive > 0) (a.y = -20), (a.dive = 0);
      s.invuln = 2;
      ev = s.lives <= 0 ? "dead" : "hit";
    }
  }
  for (const p of s.sparks) (p.x += p.vx * dt), (p.y += p.vy * dt), (p.life -= dt);
  s.sparks = s.sparks.filter((p) => p.life > 0);
  if (s.aliens.every((a) => !a.alive)) nextWave(s);
  return ev;
}

function burst(s: Space, x: number, y: number, color: string, rnd: () => number) {
  for (let i = 0; i < 14; i++) {
    const a = rnd() * Math.PI * 2;
    const v = 60 + rnd() * 160;
    s.sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.4 + rnd() * 0.3, color });
  }
}
