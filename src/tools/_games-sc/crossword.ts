// Crossword layout generator: greedily places words so each new word crosses the grid, keeping only legal
// adjacency (no letters touching side by side except at crossings). Several attempts; best layout wins.
export type Entry = { answer: string; clue: string };
export type Placement = Entry & { row: number; col: number; dir: "across" | "down"; num: number };
export type Layout = { rows: number; cols: number; placed: Placement[]; skipped: Entry[] };

type Cell = { ch: string; across: boolean; down: boolean };

function attempt(entries: Entry[], rnd: (n: number) => number): { placed: Omit<Placement, "num">[]; skipped: Entry[] } {
  const grid = new Map<string, Cell>();
  const key = (r: number, c: number) => `${r},${c}`;
  const at = (r: number, c: number) => grid.get(key(r, c));
  const placed: Omit<Placement, "num">[] = [];
  const skipped: Entry[] = [];

  const fits = (w: string, r: number, c: number, dir: "across" | "down"): number => {
    const dr = dir === "down" ? 1 : 0, dc = dir === "across" ? 1 : 0;
    if (at(r - dr, c - dc) || at(r + dr * w.length, c + dc * w.length)) return -1;
    let cross = 0;
    for (let k = 0; k < w.length; k++) {
      const rr = r + dr * k, cc = c + dc * k;
      const cell = at(rr, cc);
      if (cell) {
        if (cell.ch !== w[k] || (dir === "across" ? cell.across : cell.down)) return -1;
        cross++;
      } else if (dir === "across" ? at(rr - 1, cc) || at(rr + 1, cc) : at(rr, cc - 1) || at(rr, cc + 1)) return -1;
    }
    return cross;
  };
  const put = (e: Entry, r: number, c: number, dir: "across" | "down") => {
    const dr = dir === "down" ? 1 : 0, dc = dir === "across" ? 1 : 0;
    for (let k = 0; k < e.answer.length; k++) {
      const k2 = key(r + dr * k, c + dc * k);
      const cell = grid.get(k2) ?? { ch: e.answer[k], across: false, down: false };
      if (dir === "across") cell.across = true;
      else cell.down = true;
      grid.set(k2, cell);
    }
    placed.push({ ...e, row: r, col: c, dir });
  };

  const [first, ...rest] = entries;
  put(first, 0, 0, rnd(2) ? "across" : "down");
  let pending = rest;
  // Re-try words that could not be placed yet once more words are on the grid.
  for (let pass = 0; pass < 2; pass++) {
    const next: Entry[] = [];
    for (const e of pending) {
      const w = e.answer;
      const cands: { r: number; c: number; dir: "across" | "down"; score: number }[] = [];
      for (const [k, cell] of grid) {
        const [r0, c0] = k.split(",").map(Number);
        for (let i = 0; i < w.length; i++) {
          if (w[i] !== cell.ch) continue;
          if (!cell.across) {
            const s = fits(w, r0, c0 - i, "across");
            if (s > 0) cands.push({ r: r0, c: c0 - i, dir: "across", score: s });
          }
          if (!cell.down) {
            const s = fits(w, r0 - i, c0, "down");
            if (s > 0) cands.push({ r: r0 - i, c: c0, dir: "down", score: s });
          }
        }
      }
      if (!cands.length) {
        next.push(e);
        continue;
      }
      const top = Math.max(...cands.map((x) => x.score));
      const best = cands.filter((x) => x.score === top);
      const ch = best[rnd(best.length)];
      put(e, ch.r, ch.c, ch.dir);
    }
    pending = next;
  }
  skipped.push(...pending);
  return { placed, skipped };
}

/** Normalise, number and size the layout (top-left at 0,0). */
function finalise(p: Omit<Placement, "num">[], skipped: Entry[]): Layout {
  let minR = Infinity, minC = Infinity, maxR = -Infinity, maxC = -Infinity;
  for (const x of p) {
    const r2 = x.row + (x.dir === "down" ? x.answer.length - 1 : 0);
    const c2 = x.col + (x.dir === "across" ? x.answer.length - 1 : 0);
    minR = Math.min(minR, x.row);
    minC = Math.min(minC, x.col);
    maxR = Math.max(maxR, r2);
    maxC = Math.max(maxC, c2);
  }
  const moved = p.map((x) => ({ ...x, row: x.row - minR, col: x.col - minC }));
  const starts = [...new Set(moved.map((x) => x.row * 1000 + x.col))].sort((a, b) => a - b);
  const placed = moved
    .map((x) => ({ ...x, num: starts.indexOf(x.row * 1000 + x.col) + 1 }))
    .sort((a, b) => a.num - b.num || (a.dir === "across" ? -1 : 1));
  return { rows: maxR - minR + 1, cols: maxC - minC + 1, placed, skipped };
}

export function makeLayout(entries: Entry[], rnd: (n: number) => number, tries = 40): Layout {
  const clean = entries
    .map((e) => ({ answer: e.answer.toUpperCase().replace(/[^A-Z]/g, ""), clue: e.clue.trim() }))
    .filter((e) => e.answer.length >= 2);
  const uniq = clean.filter((e, i) => clean.findIndex((x) => x.answer === e.answer) === i);
  if (!uniq.length) return { rows: 0, cols: 0, placed: [], skipped: [] };
  let best: Layout | null = null;
  let bestScore = -Infinity;
  for (let t = 0; t < tries; t++) {
    // Longest words first, lightly shuffled so attempts differ.
    const order = uniq.map((e) => ({ e, k: e.answer.length + rnd(4) })).sort((a, b) => b.k - a.k).map((x) => x.e);
    const a = attempt(order, rnd);
    const lay = finalise(a.placed, a.skipped);
    const area = lay.rows * lay.cols;
    const squareness = Math.min(lay.rows, lay.cols) / Math.max(lay.rows, lay.cols);
    const score = lay.placed.length * 1000 - area + squareness * 50;
    if (score > bestScore) [best, bestScore] = [lay, score];
  }
  return best!;
}

/** Letter grid: "" for blocks. */
export function solutionGrid(l: Layout): string[] {
  const g = Array(l.rows * l.cols).fill("");
  for (const p of l.placed)
    for (let k = 0; k < p.answer.length; k++) {
      const r = p.row + (p.dir === "down" ? k : 0), c = p.col + (p.dir === "across" ? k : 0);
      g[r * l.cols + c] = p.answer[k];
    }
  return g;
}

/** Parse "WORD - clue" / "WORD: clue" / "WORD, clue" lines. */
export function parseList(text: string): Entry[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const m = line.match(/^([A-Za-z][A-Za-z '-]*?)\s*(?:[-:,=\t]|\s-\s)\s*(.+)$/);
      return m ? { answer: m[1], clue: m[2] } : { answer: line, clue: "" };
    });
}
