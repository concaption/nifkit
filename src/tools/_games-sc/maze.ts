// Maze generation (recursive backtracker or randomized Prim) and BFS solving. Cells hold open-side bits.
export const N = 1, E = 2, S = 4, W = 8;
const DX: Record<number, number> = { [N]: 0, [E]: 1, [S]: 0, [W]: -1 };
const DY: Record<number, number> = { [N]: -1, [E]: 0, [S]: 1, [W]: 0 };
const OPP: Record<number, number> = { [N]: S, [S]: N, [E]: W, [W]: E };
export const SIDES = [N, E, S, W];

export type Maze = { w: number; h: number; open: Uint8Array };

export function generate(w: number, h: number, algo: "backtracker" | "prim", rnd: (n: number) => number): Maze {
  const open = new Uint8Array(w * h);
  const seen = new Uint8Array(w * h);
  const carve = (i: number, side: number) => {
    const x = i % w, y = Math.floor(i / w);
    const j = (y + DY[side]) * w + x + DX[side];
    open[i] |= side;
    open[j] |= OPP[side];
    return j;
  };
  const unvisited = (i: number) => {
    const x = i % w, y = Math.floor(i / w);
    return SIDES.filter((s) => {
      const nx = x + DX[s], ny = y + DY[s];
      return nx >= 0 && nx < w && ny >= 0 && ny < h && !seen[ny * w + nx];
    });
  };
  if (algo === "backtracker") {
    const stack = [rnd(w * h)];
    seen[stack[0]] = 1;
    while (stack.length) {
      const i = stack[stack.length - 1];
      const opts = unvisited(i);
      if (!opts.length) {
        stack.pop();
        continue;
      }
      const j = carve(i, opts[rnd(opts.length)]);
      seen[j] = 1;
      stack.push(j);
    }
  } else {
    // Frontier holds [cell, side] edges from the tree to unvisited cells.
    const start = rnd(w * h);
    seen[start] = 1;
    const frontier: [number, number][] = unvisited(start).map((s) => [start, s]);
    while (frontier.length) {
      const k = rnd(frontier.length);
      const [i, s] = frontier[k];
      frontier[k] = frontier[frontier.length - 1];
      frontier.pop();
      const x = i % w, y = Math.floor(i / w);
      const j = (y + DY[s]) * w + x + DX[s];
      if (seen[j]) continue;
      carve(i, s);
      seen[j] = 1;
      for (const s2 of unvisited(j)) frontier.push([j, s2]);
    }
  }
  return { w, h, open };
}

/** Try to step from cell i in direction side; returns the new cell or -1 if a wall is in the way. */
export function step(m: Maze, i: number, side: number): number {
  if (!(m.open[i] & side)) return -1;
  const x = i % m.w, y = Math.floor(i / m.w);
  return (y + DY[side]) * m.w + x + DX[side];
}

/** Shortest path (cells) from a to b. */
export function solvePath(m: Maze, a: number, b: number): number[] {
  const prev = new Int32Array(m.w * m.h).fill(-1);
  prev[a] = a;
  const q = [a];
  for (let qi = 0; qi < q.length; qi++) {
    const i = q[qi];
    if (i === b) break;
    for (const s of SIDES) {
      const j = step(m, i, s);
      if (j >= 0 && prev[j] < 0) {
        prev[j] = i;
        q.push(j);
      }
    }
  }
  if (prev[b] < 0) return [];
  const path = [b];
  while (path[path.length - 1] !== a) path.push(prev[path[path.length - 1]]);
  return path.reverse();
}

/** SVG markup of the maze (entrance top-left, exit bottom-right), optional solution path. */
/** SVG path data for every wall, with the maze offset by `pad`. */
export function wallPath(m: Maze, cell: number, pad: number): string {
  let d = "";
  for (let y = 0; y < m.h; y++)
    for (let x = 0; x < m.w; x++) {
      const i = y * m.w + x;
      const X = pad + x * cell, Y = pad + y * cell;
      if (!(m.open[i] & N) && !(i === 0)) d += `M${X} ${Y}h${cell}`;
      if (!(m.open[i] & W)) d += `M${X} ${Y}v${cell}`;
      if (y === m.h - 1 && !(i === m.w * m.h - 1)) d += `M${X} ${Y + cell}h${cell}`;
      if (x === m.w - 1) d += `M${X + cell} ${Y}v${cell}`;
    }
  return d;
}

export function toSvg(m: Maze, cell: number, opts: { wall: string; bg: string; path?: number[]; pathColor?: string; stroke?: number }): string {
  const pad = cell / 2;
  const W2 = m.w * cell + pad * 2, H2 = m.h * cell + pad * 2;
  const sw = opts.stroke ?? Math.max(1.5, cell / 8);
  const d = wallPath(m, cell, pad);
  let p = "";
  if (opts.path?.length) {
    const pts = opts.path.map((i) => `${pad + (i % m.w) * cell + cell / 2} ${pad + Math.floor(i / m.w) * cell + cell / 2}`);
    p = `<path d="M${pts.join("L")}" fill="none" stroke="${opts.pathColor ?? "#e5484d"}" stroke-width="${Math.max(1.5, cell / 4)}" stroke-linecap="round" stroke-linejoin="round"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W2}" height="${H2}" viewBox="0 0 ${W2} ${H2}"><rect width="100%" height="100%" fill="${opts.bg}"/>${p}<path d="${d}" stroke="${opts.wall}" stroke-width="${sw}" stroke-linecap="square" fill="none"/></svg>`;
}
