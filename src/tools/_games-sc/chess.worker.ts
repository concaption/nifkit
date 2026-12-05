// Runs the chess engine off the main thread so the board stays responsive while it thinks.
import { Chess, search } from "./chess";
import { randInt } from "./rng";

type Req = { id: number; fen: string; level: number };
const LEVELS: Record<number, { maxDepth: number; timeMs: number; noise: number }> = {
  1: { maxDepth: 1, timeMs: 400, noise: 180 },
  2: { maxDepth: 2, timeMs: 600, noise: 70 },
  3: { maxDepth: 3, timeMs: 1200, noise: 20 },
  4: { maxDepth: 4, timeMs: 2000, noise: 0 },
  5: { maxDepth: 7, timeMs: 3500, noise: 0 },
};

self.onmessage = (e: MessageEvent<Req>) => {
  const { id, fen, level } = e.data;
  const c = new Chess(fen);
  const r = search(c, { ...(LEVELS[level] ?? LEVELS[3]), rnd: randInt });
  (self as unknown as Worker).postMessage({ id, move: r.move ? { from: r.move.from, to: r.move.to, promo: r.move.promo } : null, depth: r.depth, score: r.score });
};
