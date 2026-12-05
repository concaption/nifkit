// Bubble Shooter grid: hex rows (every other row shifted half a bubble), snap, match-3 pops and dropping
// of bubbles no longer connected to the ceiling. No DOM.
export const R = 17;
export const COLS = 11;
export const ROWH = R * Math.sqrt(3);
export const W = 2 * R * COLS + R;
export const ROWS = 15; // grid rows that fit above the danger line
export const H = Math.round(R + ROWH * ROWS + 90);
export const DANGER = R + ROWH * (ROWS - 1) + R;

export type Grid = (number | null)[][]; // colour index or empty
export type Board = { grid: Grid; shift: 0 | 1 };

export const isOffset = (b: Board, r: number) => (r + b.shift) % 2 === 1;
export const colsIn = (b: Board, r: number) => (isOffset(b, r) ? COLS - 1 : COLS);
export function pos(b: Board, r: number, c: number): [number, number] {
  return [R + c * 2 * R + (isOffset(b, r) ? R : 0), R + r * ROWH];
}

export function neighbours(b: Board, r: number, c: number): [number, number][] {
  const d = isOffset(b, r)
    ? [[-1, 0], [-1, 1], [0, -1], [0, 1], [1, 0], [1, 1]]
    : [[-1, -1], [-1, 0], [0, -1], [0, 1], [1, -1], [1, 0]];
  return d.map(([dr, dc]) => [r + dr, c + dc] as [number, number]).filter(([rr, cc]) => rr >= 0 && rr < b.grid.length && cc >= 0 && cc < colsIn(b, rr));
}

export function newBoard(rows: number, colors: number, rnd: () => number): Board {
  const b: Board = { grid: [], shift: 0 };
  for (let r = 0; r < ROWS + 2; r++) b.grid.push(Array(COLS).fill(null));
  for (let r = 0; r < rows; r++) for (let c = 0; c < colsIn(b, r); c++) b.grid[r][c] = Math.floor(rnd() * colors);
  return b;
}

/** Push a new full row in at the top. */
export function addRow(b: Board, colors: number, rnd: () => number) {
  b.shift = (1 - b.shift) as 0 | 1;
  b.grid.pop();
  const row: (number | null)[] = Array(COLS).fill(null);
  b.grid.unshift(row);
  for (let c = 0; c < colsIn(b, 0); c++) row[c] = Math.floor(rnd() * colors);
  // A shifted row has one cell fewer; clear any value left in the cut cell.
  for (let r = 0; r < b.grid.length; r++) if (colsIn(b, r) < COLS) b.grid[r][COLS - 1] = null;
}

/** Nearest empty cell to a point, among cells touching the point's row. */
export function snap(b: Board, x: number, y: number): [number, number] {
  const r0 = Math.max(0, Math.round((y - R) / ROWH));
  let best: [number, number] = [r0, 0];
  let bd = Infinity;
  for (let r = Math.max(0, r0 - 1); r <= Math.min(b.grid.length - 1, r0 + 1); r++)
    for (let c = 0; c < colsIn(b, r); c++) {
      if (b.grid[r][c] !== null) continue;
      // Only cells attached to something (or on the ceiling) are valid landing spots.
      if (r > 0 && !neighbours(b, r, c).some(([rr, cc]) => b.grid[rr][cc] !== null)) continue;
      const [px, py] = pos(b, r, c);
      const d = (px - x) ** 2 + (py - y) ** 2;
      if (d < bd) (bd = d), (best = [r, c]);
    }
  return best;
}

/** Place a bubble and resolve. Returns popped and dropped counts. */
export function place(b: Board, r: number, c: number, color: number) {
  b.grid[r][c] = color;
  const group: [number, number][] = [];
  const seen = new Set<string>([`${r},${c}`]);
  const stack: [number, number][] = [[r, c]];
  while (stack.length) {
    const [cr, cc] = stack.pop()!;
    group.push([cr, cc]);
    for (const [nr, nc] of neighbours(b, cr, cc)) {
      const k = `${nr},${nc}`;
      if (!seen.has(k) && b.grid[nr][nc] === color) seen.add(k), stack.push([nr, nc]);
    }
  }
  let popped: [number, number][] = [];
  let dropped: [number, number, number][] = [];
  if (group.length >= 3) {
    popped = group;
    for (const [pr, pc] of group) b.grid[pr][pc] = null;
    dropped = floating(b).map(([fr, fc]) => [fr, fc, b.grid[fr][fc] ?? 0] as [number, number, number]);
    for (const [dr, dc] of dropped) b.grid[dr][dc] = null;
  }
  return { popped, dropped };
}

/** Bubbles with no path to the top row. */
export function floating(b: Board): [number, number][] {
  const ok = new Set<string>();
  const stack: [number, number][] = [];
  for (let c = 0; c < colsIn(b, 0); c++) if (b.grid[0][c] !== null) ok.add(`0,${c}`), stack.push([0, c]);
  while (stack.length) {
    const [r, c] = stack.pop()!;
    for (const [nr, nc] of neighbours(b, r, c)) {
      const k = `${nr},${nc}`;
      if (!ok.has(k) && b.grid[nr][nc] !== null) ok.add(k), stack.push([nr, nc]);
    }
  }
  const out: [number, number][] = [];
  b.grid.forEach((row, r) => row.forEach((v, c) => v !== null && c < colsIn(b, r) && !ok.has(`${r},${c}`) && out.push([r, c])));
  return out;
}

export function colorsLeft(b: Board) {
  const s = new Set<number>();
  b.grid.forEach((row) => row.forEach((v) => v !== null && s.add(v)));
  return [...s];
}

export function lowest(b: Board) {
  for (let r = b.grid.length - 1; r >= 0; r--) if (b.grid[r].some((v) => v !== null)) return r;
  return -1;
}
