// Page replacement: FIFO, LRU, Optimal, LFU, MFU and Clock (second chance), with the frame table per reference.

export type PAlgo = "fifo" | "lru" | "opt" | "lfu" | "mfu" | "clock";
export const PALGOS: PAlgo[] = ["fifo", "lru", "opt", "lfu", "mfu", "clock"];

export type PStep = { ref: number; frames: (number | null)[]; hit: boolean; slot: number; victim: number | null; bits?: number[]; pointer?: number; counts?: (number | null)[] };
export type PResult = { steps: PStep[]; faults: number; hits: number };

export function simulatePaging(refs: number[], nFrames: number, algo: PAlgo): PResult {
  const frames: (number | null)[] = Array(nFrames).fill(null);
  const loaded: number[] = Array(nFrames).fill(-1); // time loaded
  const used: number[] = Array(nFrames).fill(-1); // last use
  const count: number[] = Array(nFrames).fill(0);
  const bit: number[] = Array(nFrames).fill(0);
  let ptr = 0;
  const steps: PStep[] = [];
  let faults = 0;
  refs.forEach((ref, time) => {
    let slot = frames.indexOf(ref);
    let victim: number | null = null;
    const hit = slot >= 0;
    if (hit) {
      used[slot] = time;
      count[slot]++;
      bit[slot] = 1;
    } else {
      faults++;
      const empty = frames.indexOf(null);
      if (algo === "clock") {
        if (empty >= 0 && empty === ptr) slot = empty;
        else if (empty >= 0) slot = empty;
        else {
          while (bit[ptr]) {
            bit[ptr] = 0;
            ptr = (ptr + 1) % nFrames;
          }
          slot = ptr;
        }
        ptr = (slot + 1) % nFrames;
      } else if (empty >= 0) slot = empty;
      else {
        const idx = frames.map((_, i) => i);
        const by = (score: (i: number) => number) => idx.reduce((b, i) => (score(i) > score(b) || (score(i) === score(b) && loaded[i] < loaded[b]) ? i : b), 0);
        if (algo === "fifo") slot = by((i) => -loaded[i]);
        else if (algo === "lru") slot = by((i) => -used[i]);
        else if (algo === "lfu") slot = by((i) => -count[i]);
        else if (algo === "mfu") slot = by((i) => count[i]);
        else {
          const next = (i: number) => {
            const k = refs.indexOf(frames[i]!, time + 1);
            return k < 0 ? Infinity : k;
          };
          slot = by(next);
        }
      }
      victim = frames[slot];
      frames[slot] = ref;
      loaded[slot] = time;
      used[slot] = time;
      count[slot] = 1;
      bit[slot] = 0;
    }
    steps.push({
      ref,
      frames: frames.slice(),
      hit,
      slot,
      victim,
      bits: algo === "clock" ? bit.slice() : undefined,
      pointer: algo === "clock" ? ptr : undefined,
      counts: algo === "lfu" || algo === "mfu" ? frames.map((f, i) => (f === null ? null : count[i])) : undefined,
    });
  });
  return { steps, faults, hits: refs.length - faults };
}
