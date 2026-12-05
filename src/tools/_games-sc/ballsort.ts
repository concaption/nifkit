// Ball sort puzzle: tubes are arrays bottom -> top. A ball moves onto an empty tube or a matching top colour.
export type Tubes = number[][];

export const canMove = (t: Tubes, a: number, b: number, cap: number) =>
  a !== b && t[a].length > 0 && t[b].length < cap && (t[b].length === 0 || t[b][t[b].length - 1] === t[a][t[a].length - 1]);

/** Move the whole run of same-coloured balls from the top of a, as far as b has room. */
export function apply(t: Tubes, a: number, b: number, cap: number): Tubes {
  const out = t.map((x) => x.slice());
  const col = out[a][out[a].length - 1];
  while (out[a].length && out[a][out[a].length - 1] === col && out[b].length < cap) out[b].push(out[a].pop()!);
  return out;
}

export const isSolved = (t: Tubes, cap: number) => t.every((x) => x.length === 0 || (x.length === cap && x.every((v) => v === x[0])));

const key = (t: Tubes) => t.map((x) => x.join(",")).sort().join("|");

/** Depth-first search with a visited set. Returns a move list or null (unsolvable or node budget hit). */
export function solve(start: Tubes, cap: number, budget = 200000): [number, number][] | null {
  const seen = new Set<string>();
  const path: [number, number][] = [];
  let nodes = 0;
  const rec = (t: Tubes): boolean => {
    if (isSolved(t, cap)) return true;
    if (++nodes > budget) return false;
    const k = key(t);
    if (seen.has(k)) return false;
    seen.add(k);
    const moves: [number, number, number][] = [];
    for (let a = 0; a < t.length; a++) {
      const src = t[a];
      if (!src.length) continue;
      const uniform = src.every((v) => v === src[0]);
      if (uniform && src.length === cap) continue; // finished tube
      let triedEmpty = false;
      for (let b = 0; b < t.length; b++) {
        if (!canMove(t, a, b, cap)) continue;
        if (t[b].length === 0) {
          if (uniform || triedEmpty) continue; // pointless or symmetric
          triedEmpty = true;
        }
        // Prefer moves onto matching colours that build longer runs.
        moves.push([a, b, t[b].length === 0 ? 0 : 1 + t[b].length]);
      }
    }
    moves.sort((x, y) => y[2] - x[2]);
    for (const [a, b] of moves) {
      path.push([a, b]);
      if (rec(apply(t, a, b, cap))) return true;
      path.pop();
    }
    return false;
  };
  return rec(start) ? path.slice() : null;
}

/** Random solvable level: `colours` full tubes shuffled together plus `empty` spare tubes. */
export function generate(colours: number, cap: number, empty: number, rnd: (n: number) => number): Tubes {
  for (let attempt = 0; attempt < 300; attempt++) {
    const balls: number[] = [];
    for (let c = 0; c < colours; c++) for (let k = 0; k < cap; k++) balls.push(c);
    for (let i = balls.length - 1; i > 0; i--) {
      const j = rnd(i + 1);
      [balls[i], balls[j]] = [balls[j], balls[i]];
    }
    const tubes: Tubes = Array.from({ length: colours }, (_, i) => balls.slice(i * cap, i * cap + cap));
    for (let e = 0; e < empty; e++) tubes.push([]);
    if (isSolved(tubes, cap)) continue;
    if (solve(tubes, cap)) return tubes;
  }
  throw new Error("Could not generate a solvable level");
}
