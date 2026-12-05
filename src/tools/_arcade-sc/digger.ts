// Tunnel Digger rules: dig through dirt, collect gems, rocks and gems fall into empty space and roll off
// round things, a falling rock crushes crawlers (and you). Open the exit by collecting enough gems. No DOM.
export const GW = 16;
export const GH = 14;
export type Cell = "wall" | "dirt" | "empty" | "rock" | "gem" | "exit";
export type Crawler = { x: number; y: number; dx: number; dy: number; alive: boolean };
export type Dig = { g: Cell[][]; falling: boolean[][]; px: number; py: number; ex: number; ey: number; need: number; got: number; total: number; crawlers: Crawler[]; alive: boolean; won: boolean; score: number; level: number };

export function generate(level: number, rnd: () => number, score = 0): Dig {
  const g: Cell[][] = Array.from({ length: GH }, (_, y) => Array.from({ length: GW }, (_, x) => (x === 0 || y === 0 || x === GW - 1 || y === GH - 1 ? "wall" : "dirt")));
  const free = () => {
    for (;;) {
      const x = 1 + Math.floor(rnd() * (GW - 2));
      const y = 1 + Math.floor(rnd() * (GH - 2));
      if (g[y][x] === "dirt" && !(x < 4 && y < 4)) return [x, y];
    }
  };
  g[1][1] = "empty";
  const rocks = 18 + level * 2;
  for (let i = 0; i < rocks; i++) {
    const [x, y] = free();
    g[y][x] = "rock";
  }
  const total = Math.min(20, 8 + level);
  for (let i = 0; i < total; i++) {
    const [x, y] = free();
    g[y][x] = "gem";
  }
  // Pre-dug tunnels, each with a crawler.
  const crawlers: Crawler[] = [];
  const n = Math.min(5, 1 + Math.ceil(level / 2));
  for (let i = 0; i < n; i++) {
    const horizontal = rnd() < 0.6;
    const len = 4 + Math.floor(rnd() * 4);
    const x0 = horizontal ? 2 + Math.floor(rnd() * (GW - len - 3)) : 2 + Math.floor(rnd() * (GW - 4));
    const y0 = horizontal ? 5 + Math.floor(rnd() * (GH - 7)) : 4 + Math.floor(rnd() * (GH - len - 5));
    for (let k = 0; k < len; k++) {
      const x = horizontal ? x0 + k : x0;
      const y = horizontal ? y0 : y0 + k;
      g[y][x] = "empty";
    }
    crawlers.push({ x: x0, y: y0, dx: horizontal ? 1 : 0, dy: horizontal ? 0 : 1, alive: true });
  }
  const [ex, ey] = [GW - 2, GH - 2];
  g[ey][ex] = "dirt";
  // Nothing loose may rest directly above the start.
  if (g[2][1] === "rock" || g[2][1] === "gem") g[2][1] = "dirt";
  const d: Dig = { g, falling: g.map((r) => r.map(() => false)), px: 1, py: 1, ex, ey, need: total - 2, got: 0, total, crawlers, alive: true, won: false, score, level };
  // Let loose things settle before play (so nothing falls on the first frame).
  for (let i = 0; i < GH; i++) physics(d, true);
  d.falling = g.map((r) => r.map(() => false));
  return d;
}

const loose = (c: Cell) => c === "rock" || c === "gem";

/** Try to move the player. Pushing a rock sideways works when the cell beyond is empty. */
export function movePlayer(d: Dig, dx: number, dy: number): "move" | "gem" | "push" | "exit" | null {
  if (!d.alive || d.won) return null;
  const x = d.px + dx;
  const y = d.py + dy;
  const c = d.g[y][x];
  if (c === "wall") return null;
  if (c === "exit") {
    if (d.got < d.need) return null;
    d.px = x;
    d.py = y;
    d.won = true;
    d.score += 100 + (d.got - d.need) * 20;
    return "exit";
  }
  if (c === "rock") {
    if (dy !== 0 || d.falling[y][x]) return null;
    const bx = x + dx;
    if (d.g[y][bx] !== "empty" || d.crawlers.some((k) => k.alive && k.x === bx && k.y === y)) return null;
    d.g[y][bx] = "rock";
    d.g[y][x] = "empty";
    d.px = x;
    d.py = y;
    return "push";
  }
  let r: "move" | "gem" = "move";
  if (c === "gem") {
    d.got++;
    d.score += 10;
    r = "gem";
    if (d.got === d.need) d.g[d.ey][d.ex] = "exit";
  }
  d.g[y][x] = "empty";
  d.px = x;
  d.py = y;
  if (d.crawlers.some((k) => k.alive && k.x === x && k.y === y)) d.alive = false;
  return r;
}

/** One gravity tick, bottom row first. Returns crushed crawler count. */
export function physics(d: Dig, settle = false) {
  let crushed = 0;
  const g = d.g;
  const now = g.map((r) => r.map(() => false));
  for (let y = GH - 2; y >= 1; y--)
    for (let x = 1; x < GW - 1; x++) {
      const c = g[y][x];
      if (!loose(c) || now[y][x]) continue;
      const below = g[y + 1][x];
      const playerBelow = d.px === x && d.py === y + 1;
      const crawler = d.crawlers.find((k) => k.alive && k.x === x && k.y === y + 1);
      if (below === "empty" && !playerBelow && !crawler) {
        g[y + 1][x] = c;
        g[y][x] = "empty";
        now[y + 1][x] = true;
      } else if (below === "empty" && (playerBelow || crawler) && d.falling[y][x] && !settle) {
        // Only something already falling crushes.
        if (crawler) {
          crawler.alive = false;
          crushed++;
          d.score += 50;
          g[y + 1][x] = c;
          g[y][x] = "empty";
          now[y + 1][x] = true;
        } else d.alive = false;
      } else if (loose(below) && !d.falling[y + 1][x]) {
        // Roll off round things into a free diagonal.
        for (const s of [-1, 1]) {
          const nx = x + s;
          const side = g[y][nx] === "empty" && g[y + 1][nx] === "empty";
          const blocked = (d.px === nx && (d.py === y || d.py === y + 1)) || d.crawlers.some((k) => k.alive && k.x === nx && (k.y === y || k.y === y + 1));
          if (side && !blocked) {
            g[y][nx] = c;
            g[y][x] = "empty";
            now[y][nx] = true;
            break;
          }
        }
      }
    }
  d.falling = now;
  return crushed;
}

/** Crawlers move along empty cells, leaning toward the player. */
export function moveCrawlers(d: Dig, rnd: () => number) {
  for (const k of d.crawlers) {
    if (!k.alive) continue;
    const opts = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as [number, number][]).filter(([dx, dy]) => {
      const c = d.g[k.y + dy][k.x + dx];
      return c === "empty" && !d.crawlers.some((o) => o !== k && o.alive && o.x === k.x + dx && o.y === k.y + dy);
    });
    if (!opts.length) continue;
    const forward = opts.filter(([dx, dy]) => !(dx === -k.dx && dy === -k.dy));
    const pool = forward.length ? forward : opts;
    let choice = pool[Math.floor(rnd() * pool.length)];
    if (rnd() < 0.6) {
      let best = Infinity;
      for (const o of pool) {
        const dist = Math.abs(k.x + o[0] - d.px) + Math.abs(k.y + o[1] - d.py);
        if (dist < best) (best = dist), (choice = o);
      }
    }
    k.x += choice[0];
    k.y += choice[1];
    k.dx = choice[0];
    k.dy = choice[1];
    if (k.x === d.px && k.y === d.py) d.alive = false;
  }
}
