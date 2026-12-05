// Auto-fill for the school timetable: place each subject's weekly lessons across the class periods, spread over
// the week (at most ceil(perWeek / days) lessons of a subject on one day while other subjects still need slots).

export type Sub = { id: string; perWeek: number };

/** Deterministic shuffle with a seed so "Auto-fill again" gives a different but reproducible layout. */
function seeded(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

/**
 * Returns grid keyed `${day}-${periodId}` -> subject id. `days` are day indexes, `periods` the class period ids.
 * Locked cells (already filled and in `keep`) stay as they are.
 */
export function autoFill(days: number[], periods: string[], subs: Sub[], seed: number, keep: Record<string, string> = {}) {
  const rnd = seeded(seed);
  const grid: Record<string, string> = { ...keep };
  const need = new Map<string, number>();
  for (const s of subs) need.set(s.id, Math.max(0, Math.round(s.perWeek)));
  for (const v of Object.values(keep)) if (need.has(v)) need.set(v, Math.max(0, need.get(v)! - 1));
  // One entry per lesson to place, round-robin over subjects so no subject grabs all the good slots.
  const lessons: string[] = [];
  for (let more = true; more; ) {
    more = false;
    for (const s of [...subs].sort((a, b) => b.perWeek - a.perWeek)) {
      const n = need.get(s.id)!;
      if (n > 0) {
        lessons.push(s.id);
        need.set(s.id, n - 1);
        more = true;
      }
    }
  }
  const count = (id: string, d: number) => periods.filter((p) => grid[`${d}-${p}`] === id).length;
  const used = (d: number) => periods.filter((p) => grid[`${d}-${p}`]).length;
  let unplaced = 0;
  for (const id of lessons) {
    const free = days.filter((d) => periods.some((p) => !grid[`${d}-${p}`]));
    if (!free.length) {
      unplaced++;
      continue;
    }
    // Day where this subject has the fewest lessons, then the emptiest day, then random.
    const score = (d: number) => count(id, d) * 1000 + used(d) * 10 + rnd();
    const day = free.reduce((a, b) => (score(b) < score(a) ? b : a));
    const slots = periods.filter((p) => !grid[`${day}-${p}`]);
    grid[`${day}-${slots[Math.floor(rnd() * slots.length)]}`] = id;
  }
  return { grid, unplaced };
}
