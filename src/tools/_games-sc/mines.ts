// Minesweeper board logic.
export type Cell = { mine: boolean; n: number; open: boolean; flag: boolean };

export function neighbours(i: number, w: number, h: number): number[] {
  const x = i % w, y = Math.floor(i / w);
  const out: number[] = [];
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && nx < w && ny >= 0 && ny < h) out.push(ny * w + nx);
    }
  return out;
}

/** Lay mines avoiding the first click and its neighbours (when the board has room). */
export function layMines(w: number, h: number, mines: number, safe: number, rnd: (n: number) => number): Cell[] {
  const total = w * h;
  const avoid = new Set([safe, ...neighbours(safe, w, h)]);
  if (total - avoid.size < mines) avoid.clear(), avoid.add(safe);
  const pool = Array.from({ length: total }, (_, i) => i).filter((i) => !avoid.has(i));
  for (let k = pool.length - 1; k > 0; k--) {
    const j = rnd(k + 1);
    [pool[k], pool[j]] = [pool[j], pool[k]];
  }
  const set = new Set(pool.slice(0, mines));
  const cells: Cell[] = Array.from({ length: total }, (_, i) => ({ mine: set.has(i), n: 0, open: false, flag: false }));
  cells.forEach((c, i) => (c.n = neighbours(i, w, h).filter((j) => cells[j].mine).length));
  return cells;
}

/** Open a cell with flood fill on zeros. Returns a new array and whether a mine was hit. */
export function reveal(cells: Cell[], i: number, w: number, h: number): { cells: Cell[]; boom: boolean } {
  const out = cells.map((c) => ({ ...c }));
  if (out[i].open || out[i].flag) return { cells: out, boom: false };
  if (out[i].mine) {
    out[i].open = true;
    return { cells: out, boom: true };
  }
  const stack = [i];
  while (stack.length) {
    const k = stack.pop()!;
    const c = out[k];
    if (c.open || c.flag) continue;
    c.open = true;
    if (c.n === 0) for (const j of neighbours(k, w, h)) if (!out[j].open && !out[j].mine) stack.push(j);
  }
  return { cells: out, boom: false };
}

/** Chord: on an open number whose flag count matches, open all unflagged neighbours. */
export function chord(cells: Cell[], i: number, w: number, h: number): { cells: Cell[]; boom: boolean } {
  const c = cells[i];
  if (!c.open || !c.n) return { cells, boom: false };
  const nb = neighbours(i, w, h);
  if (nb.filter((j) => cells[j].flag).length !== c.n) return { cells, boom: false };
  let cur = cells, boom = false;
  for (const j of nb) {
    if (cur[j].open || cur[j].flag) continue;
    const r = reveal(cur, j, w, h);
    cur = r.cells;
    boom ||= r.boom;
  }
  return { cells: cur, boom };
}

export const isWon = (cells: Cell[]) => cells.every((c) => c.mine || c.open);
