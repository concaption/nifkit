// Snake rules, kept free of DOM so they can be tested in node.
export type Pt = [number, number];
export type Dir = "up" | "down" | "left" | "right";
export type Snake = { cols: number; rows: number; body: Pt[]; dir: Dir; queue: Dir[]; food: Pt; alive: boolean; score: number; wrap: boolean; grow: number };

const D: Record<Dir, Pt> = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
const OPP: Record<Dir, Dir> = { up: "down", down: "up", left: "right", right: "left" };

export function newSnake(cols: number, rows: number, wrap: boolean, rnd: () => number): Snake {
  const y = Math.floor(rows / 2);
  const x = Math.floor(cols / 3);
  const s: Snake = { cols, rows, body: [[x, y], [x - 1, y], [x - 2, y]], dir: "right", queue: [], food: [0, 0], alive: true, score: 0, wrap, grow: 0 };
  s.food = placeFood(s, rnd);
  return s;
}

/** Queue a turn. Reversing into yourself and repeated turns are ignored; at most two turns are buffered. */
export function turn(s: Snake, d: Dir) {
  const last = s.queue.length ? s.queue[s.queue.length - 1] : s.dir;
  if (d === last || d === OPP[last] || s.queue.length >= 2) return;
  s.queue.push(d);
}

export function placeFood(s: Snake, rnd: () => number): Pt {
  const taken = new Set(s.body.map(([x, y]) => y * s.cols + x));
  const free = s.cols * s.rows - taken.size;
  if (free <= 0) return [-1, -1];
  let k = Math.floor(rnd() * free);
  for (let i = 0; i < s.cols * s.rows; i++) {
    if (taken.has(i)) continue;
    if (k-- === 0) return [i % s.cols, Math.floor(i / s.cols)];
  }
  return [-1, -1];
}

/** Advance one cell. Returns "eat" when food was eaten, "die" on a crash. */
export function step(s: Snake, rnd: () => number): "move" | "eat" | "die" {
  if (!s.alive) return "die";
  if (s.queue.length) s.dir = s.queue.shift()!;
  const [dx, dy] = D[s.dir];
  let x = s.body[0][0] + dx;
  let y = s.body[0][1] + dy;
  if (s.wrap) {
    x = (x + s.cols) % s.cols;
    y = (y + s.rows) % s.rows;
  } else if (x < 0 || y < 0 || x >= s.cols || y >= s.rows) {
    s.alive = false;
    return "die";
  }
  const eating = x === s.food[0] && y === s.food[1];
  // The tail moves away this tick unless we are growing, so stepping onto it is allowed.
  const keepTail = eating || s.grow > 0;
  const check = keepTail ? s.body : s.body.slice(0, -1);
  if (check.some(([bx, by]) => bx === x && by === y)) {
    s.alive = false;
    return "die";
  }
  s.body.unshift([x, y]);
  if (eating) {
    s.score += 1;
    s.food = placeFood(s, rnd);
    if (s.food[0] < 0) s.alive = false; // board full: a win, handled by the caller
    return "eat";
  }
  if (s.grow > 0) s.grow--;
  else s.body.pop();
  return "move";
}
