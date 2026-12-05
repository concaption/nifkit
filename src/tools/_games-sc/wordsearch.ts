// Word search generator.
export type Placed = { word: string; cells: number[] };
export type Opts = { size: number; diagonal: boolean; backwards: boolean };

const BASE = [[0, 1], [1, 0], [1, 1], [-1, 1]]; // right, down, down-right, up-right

export function directions(o: Opts): [number, number][] {
  let d = BASE.filter(([dr, dc]) => o.diagonal || dr === 0 || dc === 0) as [number, number][];
  if (o.backwards) d = [...d, ...d.map(([a, b]) => [-a, -b] as [number, number])];
  return d;
}

export function cleanWords(text: string): string[] {
  const seen = new Set<string>();
  return text
    .split(/[\n,;]+/)
    .map((w) => w.toUpperCase().replace(/[^A-Z]/g, ""))
    .filter((w) => w.length >= 2 && !seen.has(w) && (seen.add(w), true));
}

/** Place words longest first, allowing shared letters; returns the grid, placements and words that did not fit. */
export function build(words: string[], o: Opts, rnd: (n: number) => number): { grid: string[]; placed: Placed[]; skipped: string[] } {
  const n = o.size;
  const grid: string[] = Array(n * n).fill("");
  const dirs = directions(o);
  const placed: Placed[] = [];
  const skipped: string[] = [];
  for (const word of [...words].sort((a, b) => b.length - a.length)) {
    if (word.length > n) {
      skipped.push(word);
      continue;
    }
    let done = false;
    for (let attempt = 0; attempt < 400 && !done; attempt++) {
      const [dr, dc] = dirs[rnd(dirs.length)];
      const r0 = rnd(n), c0 = rnd(n);
      const rEnd = r0 + dr * (word.length - 1), cEnd = c0 + dc * (word.length - 1);
      if (rEnd < 0 || rEnd >= n || cEnd < 0 || cEnd >= n) continue;
      const cells: number[] = [];
      let ok = true;
      for (let k = 0; k < word.length; k++) {
        const i = (r0 + dr * k) * n + c0 + dc * k;
        if (grid[i] && grid[i] !== word[k]) {
          ok = false;
          break;
        }
        cells.push(i);
      }
      if (!ok) continue;
      cells.forEach((i, k) => (grid[i] = word[k]));
      placed.push({ word, cells });
      done = true;
    }
    if (!done) skipped.push(word);
  }
  const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  for (let i = 0; i < grid.length; i++) if (!grid[i]) grid[i] = A[rnd(26)];
  return { grid, placed, skipped };
}

/** Cells on the straight line from a to b (row, column or 45-degree diagonal), or null. */
export function line(a: number, b: number, n: number): number[] | null {
  const ar = Math.floor(a / n), ac = a % n, br = Math.floor(b / n), bc = b % n;
  const dr = Math.sign(br - ar), dc = Math.sign(bc - ac);
  const len = Math.max(Math.abs(br - ar), Math.abs(bc - ac));
  if (ar !== br && ac !== bc && Math.abs(br - ar) !== Math.abs(bc - ac)) return null;
  return Array.from({ length: len + 1 }, (_, k) => (ar + dr * k) * n + ac + dc * k);
}
