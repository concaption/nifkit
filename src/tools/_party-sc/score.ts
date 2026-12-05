// Pure scoring for the party-sc questionnaires. No React, so it can be tested in node.

export type AttItem = { axis: "x" | "v"; rev: boolean; text: string };

/**
 * Attachment: mean anxiety (x) and avoidance (v) on 1..7, reversed items flipped (8 - a).
 * Quadrant by the scale midpoint 4: 0 secure, 1 anxious, 2 dismissive-avoidant, 3 fearful-avoidant.
 */
export function scoreAttachment(items: AttItem[], ans: number[]) {
  const sum = { x: 0, v: 0 };
  const n = { x: 0, v: 0 };
  items.forEach((it, i) => {
    const a = ans[i];
    if (!a) return;
    sum[it.axis] += it.rev ? 8 - a : a;
    n[it.axis] += 1;
  });
  const x = n.x ? sum.x / n.x : 4;
  const v = n.v ? sum.v / n.v : 4;
  const hiX = x >= 4;
  const hiV = v >= 4;
  const style = hiX ? (hiV ? 3 : 1) : hiV ? 2 : 0;
  return { x, v, style };
}

/** IPIP 50-item Big-Five markers, standard order. Trait letter and keying for items 1..50. */
export const BIG5_KEYS: [string, 1 | -1][] = (() => {
  const traits = ["E", "A", "C", "N", "O"];
  // Sign per item, grouped by trait in order of appearance (item 1+5k for E, 2+5k for A ...).
  const signs: Record<string, (1 | -1)[]> = {
    E: [1, -1, 1, -1, 1, -1, 1, -1, 1, -1],
    A: [-1, 1, -1, 1, -1, 1, -1, 1, 1, 1],
    C: [1, -1, 1, -1, 1, -1, 1, -1, 1, 1],
    N: [1, -1, 1, -1, 1, 1, 1, 1, 1, 1],
    O: [1, -1, 1, -1, 1, -1, 1, 1, 1, 1],
  };
  return Array.from({ length: 50 }, (_, i) => {
    const tr = traits[i % 5];
    return [tr, signs[tr][Math.floor(i / 5)]] as [string, 1 | -1];
  });
})();

/** Rough adult means and SDs of the item mean (1..5) per trait. For an approximate percentile only. */
export const BIG5_NORMS: Record<string, [number, number]> = { E: [3.2, 0.8], A: [3.8, 0.65], C: [3.5, 0.7], N: [2.8, 0.8], O: [3.8, 0.6] };
export const BIG5_ORDER = ["O", "C", "E", "A", "N"] as const;

/** Per trait: item mean 1..5, percent of range 0..100, approximate percentile 1..99. */
export function scoreBig5(ans: number[], cdf: (z: number) => number) {
  const acc: Record<string, { s: number; n: number }> = {};
  BIG5_KEYS.forEach(([tr, sign], i) => {
    const a = ans[i];
    if (!a) return;
    acc[tr] ??= { s: 0, n: 0 };
    acc[tr].s += sign > 0 ? a : 6 - a;
    acc[tr].n += 1;
  });
  return BIG5_ORDER.map((tr) => {
    const mean = acc[tr]?.n ? acc[tr].s / acc[tr].n : 3;
    const [m, sd] = BIG5_NORMS[tr];
    const pctl = Math.max(1, Math.min(99, Math.round(cdf((mean - m) / sd) * 100)));
    return { trait: tr, mean, pct: Math.round(((mean - 1) / 4) * 100), pctl };
  });
}
