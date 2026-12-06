// Pure pruning helpers for tool storage (IndexedDB, Cache Storage, localStorage). No browser APIs here, so they can be
// unit tested in Node (scripts/test/storage-prune.test.mjs).

/**
 * Newest-first list with a total size budget: entries are kept as they are while their running size fits in `budget`;
 * the ones that do not fit go through `strip` (which should drop the heavy part and make `size` return 0).
 * Returns the input array itself when nothing had to change.
 */
export function fitBudget<T>(items: T[], size: (x: T) => number, budget: number, strip: (x: T) => T): T[] {
  let used = 0;
  let out: T[] | null = null;
  for (let i = 0; i < items.length; i++) {
    const s = Math.max(0, size(items[i]) || 0);
    if (used + s <= budget) {
      used += s;
      continue;
    }
    out ??= items.slice();
    out[i] = strip(items[i]);
  }
  return out ?? items;
}

/** Keys in `have` that are not in `keep` (what to delete from a store or cache). */
export function staleKeys(have: Iterable<string>, keep: Iterable<string>): string[] {
  const k = new Set(keep);
  const out: string[] = [];
  for (const h of have) if (!k.has(h)) out.push(h);
  return out;
}
