// I Ching structure: trigrams, the King Wen order and the two casting methods. Pure, no DOM.

/** Trigrams in the order 乾 兌 離 震 巽 坎 艮 坤, each as lines bottom to top (1 = solid yang). */
export const TRIGRAMS = [
  { zh: "乾", sym: "☰", key: "qian", lines: [1, 1, 1] },
  { zh: "兌", sym: "☱", key: "dui", lines: [1, 1, 0] },
  { zh: "離", sym: "☲", key: "li", lines: [1, 0, 1] },
  { zh: "震", sym: "☳", key: "zhen", lines: [1, 0, 0] },
  { zh: "巽", sym: "☴", key: "xun", lines: [0, 1, 1] },
  { zh: "坎", sym: "☵", key: "kan", lines: [0, 1, 0] },
  { zh: "艮", sym: "☶", key: "gen", lines: [0, 0, 1] },
  { zh: "坤", sym: "☷", key: "kun", lines: [0, 0, 0] },
] as const;

/** [lower, upper] trigram index for hexagrams 1-64 in the King Wen order (from the received text's 下/上 line). */
export const KING_WEN: [number, number][] = [[0,0],[7,7],[3,5],[5,6],[0,5],[5,0],[5,7],[7,5],[0,4],[1,0],[0,7],[7,0],[2,0],[0,2],[6,7],[7,3],[3,1],[4,6],[1,7],[7,4],[3,2],[2,6],[7,6],[3,7],[3,0],[0,6],[3,6],[4,1],[5,5],[2,2],[6,1],[4,3],[6,0],[0,3],[7,2],[2,7],[2,4],[1,2],[6,5],[5,3],[1,6],[3,4],[0,1],[4,0],[7,1],[4,7],[5,1],[4,5],[2,1],[4,2],[3,3],[6,6],[6,4],[1,3],[2,3],[6,2],[4,4],[1,1],[5,4],[1,5],[1,4],[6,3],[2,5],[5,2]];

/** Six lines (bottom to top, 1 = yang) of hexagram n (1-64). */
export const linesOf = (n: number) => {
  const [lo, up] = KING_WEN[n - 1];
  return [...TRIGRAMS[lo].lines, ...TRIGRAMS[up].lines];
};

const byLines = new Map(KING_WEN.map((_, i) => [linesOf(i + 1).join(""), i + 1]));
/** King Wen number of six lines (bottom to top). */
export const hexOf = (lines: number[]) => byLines.get(lines.join(""))!;

/** Unicode hexagram symbol (U+4DC0 block is in King Wen order). */
export const hexGlyph = (n: number) => String.fromCodePoint(0x4dc0 + n - 1);

export type Method = "coins" | "yarrow";
/** A line value 6 (old yin, changing), 7 (young yang), 8 (young yin) or 9 (old yang, changing). */
export type LineValue = 6 | 7 | 8 | 9;

/**
 * One line from a source of uniform integers. Three coins: each heads 3, tails 2 (6:7:8:9 = 1:3:3:1 of 8).
 * Yarrow stalks: the classic odds 6:7:8:9 = 1:5:7:3 of 16.
 */
export function castLine(method: Method, rand: (n: number) => number): LineValue {
  if (method === "coins") return (6 + rand(2) + rand(2) + rand(2)) as LineValue;
  const r = rand(16);
  return r < 1 ? 6 : r < 6 ? 7 : r < 13 ? 8 : 9;
}

/** Primary and relating hexagrams from six cast values (bottom first). */
export function reading(values: LineValue[]) {
  const primary = values.map((v) => (v === 7 || v === 9 ? 1 : 0));
  const relating = values.map((v, i) => (v === 6 ? 1 : v === 9 ? 0 : primary[i]));
  const changing = values.map((v, i) => (v === 6 || v === 9 ? i + 1 : 0)).filter(Boolean);
  return { primary: hexOf(primary), relating: changing.length ? hexOf(relating) : null, changing };
}
