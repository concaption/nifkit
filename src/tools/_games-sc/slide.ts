// Sliding (15) puzzle: tiles 1..n*n-1, 0 = gap. Solved = 1,2,...,0.
export const solvedBoard = (n: number) => [...Array.from({ length: n * n - 1 }, (_, i) => i + 1), 0];

/** Solvability: odd width needs even inversions; even width needs inversions + gap row-from-bottom to be odd. */
export function solvable(b: number[], n: number): boolean {
  const tiles = b.filter(Boolean);
  let inv = 0;
  for (let i = 0; i < tiles.length; i++) for (let j = i + 1; j < tiles.length; j++) if (tiles[i] > tiles[j]) inv++;
  if (n % 2 === 1) return inv % 2 === 0;
  const rowFromBottom = n - Math.floor(b.indexOf(0) / n);
  return (inv + rowFromBottom) % 2 === 1;
}

export const isSolved = (b: number[]) => b.every((v, i) => v === (i === b.length - 1 ? 0 : i + 1));

/** Random solvable, unsolved board. */
export function scramble(n: number, rnd: (k: number) => number): number[] {
  for (;;) {
    const b = solvedBoard(n);
    for (let i = b.length - 1; i > 0; i--) {
      const j = rnd(i + 1);
      [b[i], b[j]] = [b[j], b[i]];
    }
    if (solvable(b, n) && !isSolved(b)) return b;
  }
}

/** Slide the tile at index i (and any tiles between it and the gap on the same row/column) into the gap. */
export function slideAt(b: number[], n: number, i: number): number[] | null {
  const g = b.indexOf(0);
  const gr = Math.floor(g / n), gc = g % n, r = Math.floor(i / n), c = i % n;
  if (i === g || (gr !== r && gc !== c)) return null;
  const out = b.slice();
  const step = gr === r ? (c > gc ? 1 : -1) : (r > gr ? n : -n);
  for (let k = g; k !== i; k += step) out[k] = out[k + step];
  out[i] = 0;
  return out;
}
