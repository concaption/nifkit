// 2048 rules: slide, merge once per move, spawn a 2 (90%) or 4 (10%).
export type Grid = number[]; // size*size, 0 = empty
export type Dir = "up" | "down" | "left" | "right";

/** Slide one line toward index 0. Returns the new line and points gained. */
export function slideLine(line: number[]): { line: number[]; gained: number } {
  const vals = line.filter(Boolean);
  const out: number[] = [];
  let gained = 0;
  for (let i = 0; i < vals.length; i++) {
    if (i + 1 < vals.length && vals[i] === vals[i + 1]) {
      out.push(vals[i] * 2);
      gained += vals[i] * 2;
      i++;
    } else out.push(vals[i]);
  }
  while (out.length < line.length) out.push(0);
  return { line: out, gained };
}

function indices(size: number, dir: Dir, k: number): number[] {
  const idx: number[] = [];
  for (let j = 0; j < size; j++) {
    if (dir === "left") idx.push(k * size + j);
    else if (dir === "right") idx.push(k * size + (size - 1 - j));
    else if (dir === "up") idx.push(j * size + k);
    else idx.push((size - 1 - j) * size + k);
  }
  return idx;
}

export function move(g: Grid, size: number, dir: Dir): { grid: Grid; gained: number; moved: boolean } {
  const out = g.slice();
  let gained = 0;
  for (let k = 0; k < size; k++) {
    const idx = indices(size, dir, k);
    const r = slideLine(idx.map((i) => g[i]));
    gained += r.gained;
    idx.forEach((i, j) => (out[i] = r.line[j]));
  }
  return { grid: out, gained, moved: out.some((v, i) => v !== g[i]) };
}

export function spawn(g: Grid, rnd: (n: number) => number): Grid {
  const empty = g.map((v, i) => (v ? -1 : i)).filter((i) => i >= 0);
  if (!empty.length) return g;
  const out = g.slice();
  out[empty[rnd(empty.length)]] = rnd(10) === 0 ? 4 : 2;
  return out;
}

export function canMove(g: Grid, size: number): boolean {
  return (["up", "down", "left", "right"] as Dir[]).some((d) => move(g, size, d).moved);
}
