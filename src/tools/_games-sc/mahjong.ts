// Mahjong solitaire on the classic 144-tile "turtle". Coordinates are in half-tile units: a tile covers
// [x, x+2) x [y, y+2) on layer z. Deals are built by removing random free pairs from the full layout, so the
// removal order is a guaranteed solution.
export type Pos = { x: number; y: number; z: number };
export type Tile = Pos & { id: number; face: number; gone: boolean };

export function turtle(): Pos[] {
  const p: Pos[] = [];
  const row = (y: number, x0: number, x1: number, z: number) => {
    for (let x = x0; x <= x1; x++) p.push({ x: x * 2, y: y * 2, z });
  };
  // Layer 0 (87 tiles)
  row(0, 1, 12, 0); row(1, 3, 10, 0); row(2, 2, 11, 0); row(3, 1, 12, 0);
  row(4, 1, 12, 0); row(5, 2, 11, 0); row(6, 3, 10, 0); row(7, 1, 12, 0);
  p.push({ x: 0, y: 7, z: 0 }, { x: 26, y: 7, z: 0 }, { x: 28, y: 7, z: 0 });
  // Layers 1-3 and the cap
  for (let y = 1; y <= 6; y++) row(y, 4, 9, 1);
  for (let y = 2; y <= 5; y++) row(y, 5, 8, 2);
  for (let y = 3; y <= 4; y++) row(y, 6, 7, 3);
  p.push({ x: 13, y: 7, z: 4 });
  return p;
}

const overlap = (a: Pos, b: Pos) => Math.abs(a.x - b.x) < 2 && Math.abs(a.y - b.y) < 2;

/** Free = nothing on top and at least one long side (left or right) open. */
export function isFree(tiles: Pos[], i: number, alive: (j: number) => boolean): boolean {
  const t = tiles[i];
  let left = false, right = false;
  for (let j = 0; j < tiles.length; j++) {
    if (j === i || !alive(j)) continue;
    const o = tiles[j];
    if (o.z === t.z + 1 && overlap(o, t)) return false;
    if (o.z === t.z && Math.abs(o.y - t.y) < 2) {
      if (o.x === t.x - 2) left = true;
      if (o.x === t.x + 2) right = true;
    }
  }
  return !(left && right);
}

/**
 * Faces 0..33 come in fours (3 suits x 9, 4 winds, 3 dragons); 34..37 are the flowers and 38..41 the seasons
 * (one each). Flowers match any flower, seasons any season.
 */
export const matchGroup = (f: number) => (f < 34 ? f : f < 38 ? 100 : 101);

export function facePairs(rnd: (n: number) => number): [number, number][] {
  const pairs: [number, number][] = [];
  for (let f = 0; f < 34; f++) pairs.push([f, f], [f, f]);
  pairs.push([34, 35], [36, 37], [38, 39], [40, 41]);
  for (let i = pairs.length - 1; i > 0; i--) {
    const j = rnd(i + 1);
    [pairs[i], pairs[j]] = [pairs[j], pairs[i]];
  }
  return pairs;
}

/** Assign faces to the given positions by reverse removal. Null if the removal got stuck (caller retries). */
export function assign(pos: Pos[], pairs: [number, number][], rnd: (n: number) => number, order?: [number, number][]): number[] | null {
  const alive = new Array(pos.length).fill(true);
  const faces = new Array(pos.length).fill(-1);
  for (let p = 0; p < pos.length / 2; p++) {
    const free: number[] = [];
    for (let i = 0; i < pos.length; i++) if (alive[i] && isFree(pos, i, (j) => alive[j])) free.push(i);
    if (free.length < 2) return null;
    // Both tiles must be free at the same time, i.e. in this state, before either is removed.
    const a = free.splice(rnd(free.length), 1)[0];
    const b = free[rnd(free.length)];
    alive[a] = false;
    alive[b] = false;
    order?.push([a, b]);
    faces[a] = pairs[p][0];
    faces[b] = pairs[p][1];
  }
  return faces;
}

export function deal(rnd: (n: number) => number): Tile[] {
  const pos = turtle();
  for (;;) {
    const faces = assign(pos, facePairs(rnd), rnd);
    if (faces) return pos.map((p, id) => ({ ...p, id, face: faces[id], gone: false }));
  }
}

/** Re-deal the faces of the remaining tiles so the position is solvable again. */
export function reshuffle(tiles: Tile[], rnd: (n: number) => number): Tile[] {
  const live = tiles.filter((t) => !t.gone);
  // Keep the same multiset of faces, regrouped into matching pairs.
  const byGroup = new Map<number, number[]>();
  for (const t of live) byGroup.set(matchGroup(t.face), [...(byGroup.get(matchGroup(t.face)) ?? []), t.face]);
  const pairs: [number, number][] = [];
  for (const fs of byGroup.values()) for (let i = 0; i + 1 < fs.length; i += 2) pairs.push([fs[i], fs[i + 1]]);
  if (pairs.length * 2 !== live.length) return tiles;
  for (let attempt = 0; attempt < 500; attempt++) {
    const order = pairs.slice();
    for (let i = order.length - 1; i > 0; i--) {
      const j = rnd(i + 1);
      [order[i], order[j]] = [order[j], order[i]];
    }
    const faces = assign(live, order, rnd);
    if (faces) {
      const map = new Map(live.map((t, k) => [t.id, faces[k]]));
      return tiles.map((t) => (t.gone ? t : { ...t, face: map.get(t.id)! }));
    }
  }
  return tiles;
}

export function freeIds(tiles: Tile[]): number[] {
  const out: number[] = [];
  tiles.forEach((t, i) => {
    if (!t.gone && isFree(tiles, i, (j) => !tiles[j].gone)) out.push(i);
  });
  return out;
}

/** All currently playable matching pairs. */
export function matches(tiles: Tile[]): [number, number][] {
  const free = freeIds(tiles);
  const out: [number, number][] = [];
  for (let a = 0; a < free.length; a++)
    for (let b = a + 1; b < free.length; b++) if (matchGroup(tiles[free[a]].face) === matchGroup(tiles[free[b]].face)) out.push([free[a], free[b]]);
  return out;
}
