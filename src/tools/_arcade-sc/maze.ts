// Maze Chomper rules: grid maze, dots and power dots, four chasers with different targeting, frightened mode.
// Entities move centre-to-centre on the grid; decisions are made at cell centres. No DOM.
export const MAP = [
  "###################",
  "#........#........#",
  "#o##.###.#.###.##o#",
  "#.................#",
  "#.##.#.#####.#.##.#",
  "#....#...#...#....#",
  "####.###.#.###.####",
  "####.#.......#.####",
  "####.#.##-##.#.####",
  "    ...#GGG#...    ",
  "####.#.#####.#.####",
  "####.#.......#.####",
  "####.#.#####.#.####",
  "#........#........#",
  "#.##.###.#.###.##.#",
  "#o.#.....P.....#.o#",
  "##.#.#.#####.#.#.##",
  "#....#...#...#....#",
  "#.######.#.######.#",
  "#.................#",
  "###################",
];
export const MW = MAP[0].length;
export const MH = MAP.length;
export const TUNNEL_ROW = 9;
export const DOOR: [number, number] = [9, 8];
export const OUT: [number, number] = [9, 7];
export const HOME: [number, number] = [9, 9];

export type Dir = [number, number];
export const DIRS: Dir[] = [[0, -1], [-1, 0], [0, 1], [1, 0]];
export type Mover = { fx: number; fy: number; dir: Dir; t: number; moving: boolean };
export type GhostMode = "house" | "leaving" | "chase" | "fright" | "eaten";
export type Ghost = Mover & { id: number; mode: GhostMode; release: number };
export type Maze = { cells: string[][]; dots: number; pac: Mover; want: Dir; ghosts: Ghost[]; fright: number; combo: number; score: number; lives: number; level: number; clock: number; scatter: boolean };

export const pos = (m: Mover): [number, number] => [m.fx + m.dir[0] * m.t, m.fy + m.dir[1] * m.t];
const wrapX = (x: number) => (x + MW) % MW;

function cellAt(z: Maze, x: number, y: number) {
  if (y < 0 || y >= MH) return "#";
  return z.cells[y][wrapX(x)];
}
export function open(z: Maze, x: number, y: number, ghost?: Ghost) {
  const c = cellAt(z, x, y);
  if (c === "#") return false;
  if (c === "-" || c === "G") return !!ghost && (ghost.mode === "leaving" || ghost.mode === "eaten" || ghost.mode === "house");
  if (x < 0 || x >= MW) return y === TUNNEL_ROW;
  return true;
}

export function newMaze(level = 1, score = 0, lives = 3): Maze {
  const cells = MAP.map((r) => [...r]);
  let dots = 0;
  let px = 9;
  let py = 15;
  cells.forEach((row, y) =>
    row.forEach((c, x) => {
      if (c === "." || c === "o") dots++;
      if (c === "P") (px = x), (py = y), (row[x] = " ");
    }),
  );
  const z: Maze = { cells, dots, pac: { fx: px, fy: py, dir: [-1, 0], t: 0, moving: false }, want: [-1, 0], ghosts: [], fright: 0, combo: 0, score, lives, level, clock: 0, scatter: true };
  resetActors(z);
  return z;
}

export function resetActors(z: Maze) {
  z.pac = { fx: 9, fy: 15, dir: [-1, 0], t: 0, moving: false };
  z.want = [-1, 0];
  z.fright = 0;
  z.clock = 0;
  const starts: [number, number][] = [OUT, [8, 9], [9, 9], [10, 9]];
  z.ghosts = starts.map(([x, y], id) => ({ id, fx: x, fy: y, dir: [-1, 0] as Dir, t: 0, moving: true, mode: (id === 0 ? "chase" : "house") as GhostMode, release: [0, 2, 5, 8][id] }));
}

const same = (a: Dir, b: Dir) => a[0] === b[0] && a[1] === b[1];
const opp = (a: Dir): Dir => [-a[0], -a[1]];

function target(z: Maze, g: Ghost): [number, number] {
  const [px, py] = [z.pac.fx, z.pac.fy];
  if (g.mode === "leaving") return OUT;
  if (g.mode === "eaten") return HOME;
  if (z.scatter) return ([[MW - 2, -2], [1, -2], [MW - 1, MH], [0, MH]] as [number, number][])[g.id];
  if (g.id === 0) return [px, py];
  if (g.id === 1) return [px + z.pac.dir[0] * 4, py + z.pac.dir[1] * 4];
  if (g.id === 2) {
    const b = z.ghosts[0];
    return [2 * (px + z.pac.dir[0] * 2) - b.fx, 2 * (py + z.pac.dir[1] * 2) - b.fy];
  }
  // The fourth chases when far away and retreats to its corner when close.
  return (px - g.fx) ** 2 + (py - g.fy) ** 2 > 64 ? [px, py] : [0, MH];
}

/** Choose a ghost's direction at a cell centre. */
export function chooseGhost(z: Maze, g: Ghost, rnd: () => number) {
  const opts = DIRS.filter((d) => !same(d, opp(g.dir)) && open(z, g.fx + d[0], g.fy + d[1], g));
  if (!opts.length) {
    g.dir = opp(g.dir);
    return;
  }
  if (g.mode === "fright") {
    g.dir = opts[Math.floor(rnd() * opts.length)];
    return;
  }
  const [tx, ty] = target(z, g);
  let best = opts[0];
  let bd = Infinity;
  for (const d of opts) {
    const dd = (g.fx + d[0] - tx) ** 2 + (g.fy + d[1] - ty) ** 2;
    if (dd < bd) (bd = dd), (best = d);
  }
  g.dir = best;
}

function advance(m: Mover, dist: number, atCentre: () => void) {
  if (!m.moving) {
    atCentre();
    if (!m.moving) return;
  }
  m.t += dist;
  while (m.t >= 1) {
    m.t -= 1;
    m.fx = wrapX(m.fx + m.dir[0]);
    m.fy += m.dir[1];
    atCentre();
    if (!m.moving) {
      m.t = 0;
      return;
    }
  }
}

export type Ev = { ate: number; power: boolean; ghost: number; died: boolean; cleared: boolean };

export function update(z: Maze, dt: number, rnd: () => number): Ev {
  const ev: Ev = { ate: 0, power: false, ghost: 0, died: false, cleared: false };
  z.clock += dt;
  // Scatter for 7 s, chase for 20 s, repeating; shorter scatter on later levels.
  const cycle = z.clock % (27 - Math.min(4, z.level - 1));
  z.scatter = cycle < 7 - Math.min(4, z.level - 1);
  const speedUp = 1 + Math.min(0.3, (z.level - 1) * 0.05);
  const p = z.pac;
  // Reverse at once; other turns wait for the next centre.
  if (p.moving && same(z.want, opp(p.dir))) {
    p.fx = wrapX(p.fx + p.dir[0]);
    p.fy += p.dir[1];
    p.dir = z.want;
    p.t = 1 - p.t;
  }
  advance(p, 7.6 * speedUp * dt, () => {
    const c = z.cells[p.fy]?.[p.fx];
    if (c === "." || c === "o") {
      z.cells[p.fy][p.fx] = " ";
      z.dots--;
      ev.ate++;
      z.score += c === "o" ? 50 : 10;
      if (c === "o") {
        ev.power = true;
        z.fright = Math.max(2, 7 - (z.level - 1));
        z.combo = 0;
        for (const g of z.ghosts) if (g.mode === "chase") (g.mode = "fright"), (g.dir = opp(g.dir));
      }
    }
    if (open(z, p.fx + z.want[0], p.fy + z.want[1])) {
      p.dir = z.want;
      p.moving = true;
    } else p.moving = open(z, p.fx + p.dir[0], p.fy + p.dir[1]);
  });
  if (z.fright > 0) {
    z.fright -= dt;
    if (z.fright <= 0) for (const g of z.ghosts) if (g.mode === "fright") g.mode = "chase";
  }
  for (const g of z.ghosts) {
    if (g.mode === "house") {
      if (z.clock >= g.release) {
        g.mode = "leaving";
        g.fx = HOME[0];
        g.fy = HOME[1];
        g.t = 0;
        g.dir = [0, -1];
      } else continue;
    }
    const sp = g.mode === "eaten" ? 15 : g.mode === "fright" ? 4.2 : (g.fy === TUNNEL_ROW && (g.fx < 4 || g.fx > MW - 5) ? 4 : 7.1) * speedUp;
    advance(g, sp * dt, () => {
      if (g.mode === "leaving" && g.fx === OUT[0] && g.fy === OUT[1]) g.mode = z.fright > 0 ? "fright" : "chase";
      if (g.mode === "eaten" && g.fx === HOME[0] && g.fy === HOME[1]) g.mode = "leaving";
      chooseGhost(z, g, rnd);
    });
  }
  const [ax, ay] = pos(p);
  for (const g of z.ghosts) {
    if (g.mode === "house" || g.mode === "eaten" || g.mode === "leaving") continue;
    const [gx, gy] = pos(g);
    let dx = Math.abs(gx - ax);
    dx = Math.min(dx, MW - dx);
    if (dx * dx + (gy - ay) ** 2 < 0.45) {
      if (g.mode === "fright") {
        g.mode = "eaten";
        z.combo++;
        const pts = 100 * 2 ** z.combo;
        z.score += pts;
        ev.ghost = pts;
      } else {
        ev.died = true;
        z.lives--;
        return ev;
      }
    }
  }
  if (z.dots === 0) ev.cleared = true;
  return ev;
}

/** Cells reachable by the player from its start (used by the tests to check every dot can be eaten). */
export function reachable(z: Maze): Set<string> {
  const seen = new Set<string>([`${z.pac.fx},${z.pac.fy}`]);
  const q: [number, number][] = [[z.pac.fx, z.pac.fy]];
  while (q.length) {
    const [x, y] = q.shift()!;
    for (const d of DIRS) {
      const nx = wrapX(x + d[0]);
      const ny = y + d[1];
      if (!open(z, x + d[0], ny)) continue;
      const k = `${nx},${ny}`;
      if (!seen.has(k)) seen.add(k), q.push([nx, ny]);
    }
  }
  return seen;
}
