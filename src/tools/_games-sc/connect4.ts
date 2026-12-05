// Connect Four rules and a minimax (alpha-beta) opponent. Board: 6 rows x 7 columns, row 0 at the top.
export const ROWS = 6;
export const COLS = 7;
export type Disc = 0 | 1 | 2;
export type Board = Disc[]; // index r * COLS + c

export const empty = (): Board => Array(ROWS * COLS).fill(0);

/** Row a disc dropped in column c lands on, or -1 when full. */
export function dropRow(b: Board, c: number): number {
  for (let r = ROWS - 1; r >= 0; r--) if (!b[r * COLS + c]) return r;
  return -1;
}

const DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]];

/** Winning line (4+ cells) through any disc, or null. */
export function findWin(b: Board): { who: Disc; cells: number[] } | null {
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) {
      const p = b[r * COLS + c];
      if (!p) continue;
      for (const [dr, dc] of DIRS) {
        const cells = [r * COLS + c];
        for (let k = 1; k < 4; k++) {
          const rr = r + dr * k, cc = c + dc * k;
          if (rr < 0 || rr >= ROWS || cc < 0 || cc >= COLS || b[rr * COLS + cc] !== p) break;
          cells.push(rr * COLS + cc);
        }
        if (cells.length === 4) return { who: p, cells };
      }
    }
  return null;
}

function windowScore(a: Disc, b: Disc, c: Disc, d: Disc, me: Disc): number {
  const op = me === 1 ? 2 : 1;
  let m = 0, o = 0;
  for (const x of [a, b, c, d]) {
    if (x === me) m++;
    else if (x === op) o++;
  }
  if (m && o) return 0;
  if (m === 3) return 5;
  if (m === 2) return 2;
  if (o === 3) return -4;
  if (o === 2) return -1;
  return 0;
}

/** Static evaluation from `me`'s point of view. */
export function evaluate(b: Board, me: Disc): number {
  let s = 0;
  for (let r = 0; r < ROWS; r++) if (b[r * COLS + 3] === me) s += 3;
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      for (const [dr, dc] of DIRS) {
        const r3 = r + dr * 3, c3 = c + dc * 3;
        if (r3 < 0 || r3 >= ROWS || c3 < 0 || c3 >= COLS) continue;
        s += windowScore(b[r * COLS + c], b[(r + dr) * COLS + c + dc], b[(r + 2 * dr) * COLS + c + 2 * dc], b[r3 * COLS + c3], me);
      }
  return s;
}

const ORDER = [3, 2, 4, 1, 5, 0, 6];

function search(b: Board, depth: number, alpha: number, beta: number, turn: Disc, me: Disc, ply: number): number {
  const w = findWin(b);
  if (w) return w.who === me ? 100000 - ply : ply - 100000;
  if (b.every(Boolean)) return 0;
  if (depth === 0) return evaluate(b, me);
  const next: Disc = turn === 1 ? 2 : 1;
  if (turn === me) {
    let v = -Infinity;
    for (const c of ORDER) {
      const r = dropRow(b, c);
      if (r < 0) continue;
      b[r * COLS + c] = turn;
      v = Math.max(v, search(b, depth - 1, alpha, beta, next, me, ply + 1));
      b[r * COLS + c] = 0;
      alpha = Math.max(alpha, v);
      if (alpha >= beta) break;
    }
    return v;
  }
  let v = Infinity;
  for (const c of ORDER) {
    const r = dropRow(b, c);
    if (r < 0) continue;
    b[r * COLS + c] = turn;
    v = Math.min(v, search(b, depth - 1, alpha, beta, next, me, ply + 1));
    b[r * COLS + c] = 0;
    beta = Math.min(beta, v);
    if (alpha >= beta) break;
  }
  return v;
}

/** Best column for `me` searching `depth` plies; ties broken by `rnd`. */
export function bestColumn(board: Board, me: Disc, depth: number, rnd: (n: number) => number): number {
  const b = board.slice();
  const next: Disc = me === 1 ? 2 : 1;
  let best = -Infinity;
  let cols: number[] = [];
  for (const c of ORDER) {
    const r = dropRow(b, c);
    if (r < 0) continue;
    b[r * COLS + c] = me;
    const s = search(b, depth - 1, -Infinity, Infinity, next, me, 1);
    b[r * COLS + c] = 0;
    if (s > best) [best, cols] = [s, [c]];
    else if (s === best) cols.push(c);
  }
  return cols[rnd(cols.length)];
}
