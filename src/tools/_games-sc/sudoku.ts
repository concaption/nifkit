// Sudoku generator and solver (bitmask backtracking with most-constrained-cell first).
export type Grid = number[]; // 81 cells, 0 = empty

const ROW = (i: number) => Math.floor(i / 9);
const COL = (i: number) => i % 9;
const BOX = (i: number) => Math.floor(ROW(i) / 3) * 3 + Math.floor(COL(i) / 3);

/** Indices of the 20 cells that share a row, column or box with i. */
export const PEERS: number[][] = Array.from({ length: 81 }, (_, i) => {
  const s = new Set<number>();
  for (let j = 0; j < 81; j++) if (j !== i && (ROW(j) === ROW(i) || COL(j) === COL(i) || BOX(j) === BOX(i))) s.add(j);
  return [...s];
});

const bits = (m: number) => {
  let c = 0;
  while (m) {
    m &= m - 1;
    c++;
  }
  return c;
};

/** True when no given digit repeats in a row, column or box. */
export function isConsistent(g: Grid): boolean {
  for (let i = 0; i < 81; i++) if (g[i] && PEERS[i].some((j) => g[j] === g[i])) return false;
  return true;
}

/**
 * Count solutions up to `limit`. With `rnd`, tries digits in random order (used to build random full grids).
 * `out` receives the first solution found.
 */
export function solve(g: Grid, limit = 2, rnd?: (n: number) => number, out?: Grid): number {
  const grid = g.slice();
  const rows = new Array(9).fill(0), cols = new Array(9).fill(0), boxes = new Array(9).fill(0);
  for (let i = 0; i < 81; i++) {
    const v = grid[i];
    if (!v) continue;
    const b = 1 << v;
    if (rows[ROW(i)] & b || cols[COL(i)] & b || boxes[BOX(i)] & b) return 0;
    rows[ROW(i)] |= b;
    cols[COL(i)] |= b;
    boxes[BOX(i)] |= b;
  }
  let count = 0;
  const rec = (): boolean => {
    let best = -1, bestMask = 0, bestN = 10;
    for (let i = 0; i < 81; i++) {
      if (grid[i]) continue;
      const mask = ~(rows[ROW(i)] | cols[COL(i)] | boxes[BOX(i)]) & 0x3fe;
      const n = bits(mask);
      if (n < bestN) {
        best = i;
        bestMask = mask;
        bestN = n;
        if (n <= 1) break;
      }
    }
    if (best < 0) {
      count++;
      if (out && count === 1) for (let i = 0; i < 81; i++) out[i] = grid[i];
      return count >= limit;
    }
    if (!bestMask) return false;
    const digits: number[] = [];
    for (let d = 1; d <= 9; d++) if (bestMask & (1 << d)) digits.push(d);
    if (rnd) for (let k = digits.length - 1; k > 0; k--) {
      const j = rnd(k + 1);
      [digits[k], digits[j]] = [digits[j], digits[k]];
    }
    const r = ROW(best), c = COL(best), bx = BOX(best);
    for (const d of digits) {
      const b = 1 << d;
      grid[best] = d;
      rows[r] |= b; cols[c] |= b; boxes[bx] |= b;
      if (rec()) return true;
      rows[r] &= ~b; cols[c] &= ~b; boxes[bx] &= ~b;
      grid[best] = 0;
    }
    return false;
  };
  rec();
  return count;
}

export type Level = "easy" | "medium" | "hard" | "expert";
export const TARGET_CLUES: Record<Level, number> = { easy: 40, medium: 33, hard: 28, expert: 24 };

/** A puzzle with a unique solution, removing clues in symmetric pairs down to the level's target. */
export function generate(level: Level, rnd: (n: number) => number): { puzzle: Grid; solution: Grid } {
  const solution: Grid = new Array(81).fill(0);
  solve(new Array(81).fill(0), 1, rnd, solution);
  const puzzle = solution.slice();
  const order = Array.from({ length: 41 }, (_, i) => i);
  for (let k = order.length - 1; k > 0; k--) {
    const j = rnd(k + 1);
    [order[k], order[j]] = [order[j], order[k]];
  }
  let clues = 81;
  const target = TARGET_CLUES[level];
  for (const i of order) {
    if (clues <= target) break;
    const j = 80 - i;
    const a = puzzle[i], b = puzzle[j];
    puzzle[i] = 0;
    puzzle[j] = 0;
    if (solve(puzzle, 2) !== 1) {
      puzzle[i] = a;
      puzzle[j] = b;
    } else clues -= i === j ? 1 : 2;
  }
  // Second pass with single cells (gives up symmetry) when pairs could not reach the target.
  for (let k = 0; k < 81 && clues > target; k++) {
    const i = rnd(81);
    if (!puzzle[i]) continue;
    const a = puzzle[i];
    puzzle[i] = 0;
    if (solve(puzzle, 2) !== 1) puzzle[i] = a;
    else clues--;
  }
  return { puzzle, solution };
}

/** "53..7....6..195..." style string (0 or . for blanks) to a grid; null if not 81 cells. */
export function parse(s: string): Grid | null {
  const d = s.replace(/[^0-9.]/g, "");
  if (d.length !== 81) return null;
  return d.split("").map((ch) => (ch === "." ? 0 : Number(ch)));
}

export const stringify = (g: Grid) => g.map((v) => (v ? String(v) : ".")).join("");
