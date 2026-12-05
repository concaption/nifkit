// Cache simulator: direct mapped, n-way set associative and fully associative, LRU / FIFO / random,
// with the tag / index / offset breakdown and the 3C miss classification.

export type Policy = "lru" | "fifo" | "random";
export type CacheCfg = { cacheBytes: number; blockBytes: number; ways: number; policy: Policy; addrBits: number };
export type MissType = "compulsory" | "conflict" | "capacity";
export type Access = { addr: number; block: number; tag: number; set: number; offset: number; hit: boolean; miss?: MissType; way: number; evicted: number | null };
export type Line = { valid: boolean; tag: number; block: number; loaded: number; used: number };
export type CacheResult = { accesses: Access[]; sets: Line[][]; hits: number; misses: number; counts: Record<MissType, number>; geo: Geo };
export type Geo = { blocks: number; sets: number; ways: number; offsetBits: number; indexBits: number; tagBits: number };

export const log2 = (x: number) => Math.log2(x);
export const isP2 = (x: number) => Number.isInteger(x) && x > 0 && (x & (x - 1)) === 0;

export function geometry(c: CacheCfg): Geo | string {
  if (!isP2(c.cacheBytes) || !isP2(c.blockBytes)) return "pow2";
  if (c.blockBytes > c.cacheBytes) return "blockTooBig";
  const blocks = c.cacheBytes / c.blockBytes;
  const ways = Math.min(c.ways, blocks);
  if (!isP2(ways)) return "waysPow2";
  const sets = blocks / ways;
  const offsetBits = log2(c.blockBytes), indexBits = log2(sets);
  const tagBits = c.addrBits - offsetBits - indexBits;
  if (tagBits < 0) return "addrBits";
  return { blocks, sets, ways, offsetBits, indexBits, tagBits };
}

export function simulateCache(addrs: number[], c: CacheCfg, seed = 1): CacheResult | string {
  const g = geometry(c);
  if (typeof g === "string") return g;
  const sets: Line[][] = Array.from({ length: g.sets }, () => Array.from({ length: g.ways }, () => ({ valid: false, tag: 0, block: -1, loaded: -1, used: -1 })));
  const seen = new Set<number>();
  // Fully associative LRU shadow cache of the same capacity, to split conflict from capacity misses.
  const fa: number[] = [];
  let rnd = seed >>> 0 || 1;
  const rand = () => ((rnd = (Math.imul(rnd, 1103515245) + 12345) >>> 0) / 2 ** 32);
  const accesses: Access[] = [];
  const counts: Record<MissType, number> = { compulsory: 0, conflict: 0, capacity: 0 };
  let hits = 0;
  addrs.forEach((addr, time) => {
    const block = Math.floor(addr / c.blockBytes);
    const offset = addr % c.blockBytes;
    const set = block % g.sets;
    const tag = Math.floor(block / g.sets);
    const lines = sets[set];
    let way = lines.findIndex((l) => l.valid && l.tag === tag);
    const hit = way >= 0;
    let evicted: number | null = null;
    let miss: MissType | undefined;
    const faIdx = fa.indexOf(block);
    const faHit = faIdx >= 0;
    if (faHit) fa.splice(faIdx, 1);
    fa.push(block);
    if (fa.length > g.blocks) fa.shift();
    if (hit) {
      hits++;
      lines[way].used = time;
    } else {
      miss = !seen.has(block) ? "compulsory" : faHit ? "conflict" : "capacity";
      counts[miss]++;
      way = lines.findIndex((l) => !l.valid);
      if (way < 0) {
        if (c.policy === "random") way = Math.floor(rand() * g.ways);
        else {
          way = 0;
          for (let i = 1; i < g.ways; i++) {
            const k = c.policy === "lru" ? "used" : "loaded";
            if (lines[i][k] < lines[way][k]) way = i;
          }
        }
        evicted = lines[way].block;
      }
      lines[way] = { valid: true, tag, block, loaded: time, used: time };
    }
    seen.add(block);
    accesses.push({ addr, block, tag, set, offset, hit, miss, way, evicted });
  });
  return { accesses, sets, hits, misses: addrs.length - hits, counts, geo: g };
}
