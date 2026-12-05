// Word groups puzzle builder: 4 groups of 4 words with no word valid in two chosen groups.
import { GROUPS, type Group } from "./words";
import { shuffle, type Rand } from "./rng";

export type Puzzle = { groups: Group[] }; // each group has exactly 4 words; index = difficulty colour

export function buildPuzzle(rnd: Rand, bank: Group[] = GROUPS): Puzzle {
  for (let attempt = 0; attempt < 200; attempt++) {
    const chosen = shuffle(bank, rnd).slice(0, 4);
    const out: Group[] = [];
    const used = new Set<string>();
    for (const g of chosen) {
      // A word is allowed only if no other chosen group also lists it (no ambiguity).
      const ok = g.words.filter((w) => !used.has(w) && !chosen.some((o) => o !== g && o.words.includes(w)));
      if (ok.length < 4) break;
      const words = shuffle(ok, rnd).slice(0, 4);
      words.forEach((w) => used.add(w));
      out.push({ name: g.name, words });
    }
    if (out.length === 4) return { groups: out };
  }
  throw new Error("Could not build a puzzle from the word bank");
}

/** Parse custom groups: one group per line, "Name: w1, w2, w3, w4". */
export function parseGroups(text: string): Group[] | null {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  if (lines.length !== 4) return null;
  const groups = lines.map((l) => {
    const [name, rest] = l.includes(":") ? [l.slice(0, l.indexOf(":")), l.slice(l.indexOf(":") + 1)] : ["", l];
    return { name: name.trim(), words: rest.split(",").map((w) => w.trim().toUpperCase()).filter(Boolean) };
  });
  if (groups.some((g) => g.words.length !== 4)) return null;
  const all = groups.flatMap((g) => g.words);
  if (new Set(all).size !== 16) return null;
  return groups;
}
