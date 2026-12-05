// Falling-blocks rules: 10x20 well, seven tetromino shapes from a shuffled bag, rotation with wall kicks,
// hold, hard drop, line clears and level-based gravity. No DOM, testable in node.
export const COLS = 10;
export const ROWS = 20;
export type Kind = "I" | "O" | "T" | "S" | "Z" | "J" | "L";
export const KINDS: Kind[] = ["I", "O", "T", "S", "Z", "J", "L"];

const SHAPES: Record<Kind, number[][]> = {
  I: [[0, 0, 0, 0], [1, 1, 1, 1], [0, 0, 0, 0], [0, 0, 0, 0]],
  O: [[1, 1], [1, 1]],
  T: [[0, 1, 0], [1, 1, 1], [0, 0, 0]],
  S: [[0, 1, 1], [1, 1, 0], [0, 0, 0]],
  Z: [[1, 1, 0], [0, 1, 1], [0, 0, 0]],
  J: [[1, 0, 0], [1, 1, 1], [0, 0, 0]],
  L: [[0, 0, 1], [1, 1, 1], [0, 0, 0]],
};

export type Piece = { kind: Kind; m: number[][]; x: number; y: number };
export type Board = (Kind | null)[][];
export type Game = { board: Board; cur: Piece; next: Kind[]; hold: Kind | null; canHold: boolean; score: number; lines: number; level: number; over: boolean; bag: Kind[] };

export function rotate(m: number[][], dir: 1 | -1): number[][] {
  const n = m.length;
  const r = Array.from({ length: n }, () => Array(n).fill(0));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (dir === 1) r[x][n - 1 - y] = m[y][x];
    else r[n - 1 - x][y] = m[y][x];
  }
  return r;
}

export function cells(p: Piece): [number, number][] {
  const out: [number, number][] = [];
  p.m.forEach((row, y) => row.forEach((v, x) => v && out.push([p.x + x, p.y + y])));
  return out;
}

export function fits(b: Board, p: Piece) {
  return cells(p).every(([x, y]) => x >= 0 && x < COLS && y < ROWS && (y < 0 || !b[y][x]));
}

function spawn(kind: Kind): Piece {
  const m = SHAPES[kind].map((r) => [...r]);
  return { kind, m, x: Math.floor((COLS - m.length) / 2), y: kind === "I" ? -1 : 0 };
}

function draw(g: Game, rnd: () => number): Kind {
  if (!g.bag.length) {
    const b = [...KINDS];
    for (let i = b.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [b[i], b[j]] = [b[j], b[i]];
    }
    g.bag = b;
  }
  return g.bag.pop()!;
}

export function newGame(rnd: () => number, startLevel = 1): Game {
  const g: Game = { board: Array.from({ length: ROWS }, () => Array(COLS).fill(null)), cur: spawn("T"), next: [], hold: null, canHold: true, score: 0, lines: 0, level: startLevel, over: false, bag: [] };
  for (let i = 0; i < 4; i++) g.next.push(draw(g, rnd));
  g.cur = spawn(g.next.shift()!);
  g.next.push(draw(g, rnd));
  return g;
}

export function move(g: Game, dx: number, dy: number) {
  const p = { ...g.cur, x: g.cur.x + dx, y: g.cur.y + dy };
  if (!fits(g.board, p)) return false;
  g.cur = p;
  return true;
}

const KICKS = [[0, 0], [-1, 0], [1, 0], [0, -1], [-2, 0], [2, 0], [-1, -1], [1, -1]];
export function turn(g: Game, dir: 1 | -1) {
  if (g.cur.kind === "O") return true;
  const m = rotate(g.cur.m, dir);
  for (const [kx, ky] of KICKS) {
    const p = { ...g.cur, m, x: g.cur.x + kx, y: g.cur.y + ky };
    if (fits(g.board, p)) {
      g.cur = p;
      return true;
    }
  }
  return false;
}

export function ghostY(g: Game) {
  let y = g.cur.y;
  while (fits(g.board, { ...g.cur, y: y + 1 })) y++;
  return y;
}

const LINE_POINTS = [0, 100, 300, 500, 800];

/** Fix the piece, clear lines, spawn the next one. Returns the number of lines cleared. */
export function lock(g: Game, rnd: () => number): number {
  for (const [x, y] of cells(g.cur)) {
    if (y < 0) {
      g.over = true;
      return 0;
    }
    g.board[y][x] = g.cur.kind;
  }
  let cleared = 0;
  for (let y = ROWS - 1; y >= 0; y--) {
    if (g.board[y].every(Boolean)) {
      g.board.splice(y, 1);
      g.board.unshift(Array(COLS).fill(null));
      cleared++;
      y++;
    }
  }
  if (cleared) {
    g.score += LINE_POINTS[cleared] * g.level;
    g.lines += cleared;
    g.level = Math.max(g.level, Math.floor(g.lines / 10) + 1);
  }
  g.cur = spawn(g.next.shift()!);
  g.next.push(draw(g, rnd));
  g.canHold = true;
  if (!fits(g.board, g.cur)) g.over = true;
  return cleared;
}

export function hardDrop(g: Game, rnd: () => number) {
  const y = ghostY(g);
  g.score += 2 * (y - g.cur.y);
  g.cur = { ...g.cur, y };
  return lock(g, rnd);
}

export function softDrop(g: Game, rnd: () => number) {
  if (move(g, 0, 1)) {
    g.score += 1;
    return -1;
  }
  return lock(g, rnd);
}

export function hold(g: Game, rnd: () => number) {
  if (!g.canHold) return;
  const k = g.cur.kind;
  if (g.hold) g.cur = spawn(g.hold);
  else {
    g.cur = spawn(g.next.shift()!);
    g.next.push(draw(g, rnd));
  }
  g.hold = k;
  g.canHold = false;
}

/** Seconds per row at a level (classic-style curve, floored at 50 ms). */
export function gravity(level: number) {
  return Math.max(0.05, Math.pow(0.8 - (level - 1) * 0.007, level - 1));
}

export function shape(kind: Kind) {
  return SHAPES[kind];
}
