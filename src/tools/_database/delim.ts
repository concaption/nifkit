import { parseCsv } from "../csv";

/** Guess the delimiter from the first lines: the candidate with the most consistent, highest count wins. */
export function sniffDelimiter(text: string): string {
  const lines = text.split(/\r?\n/).filter((l) => l.trim()).slice(0, 20);
  let best = ",";
  let bestScore = -1;
  for (const d of [",", "\t", ";", "|"]) {
    const counts = lines.map((l) => l.split(d).length - 1);
    if (!counts.length || counts[0] === 0) continue;
    const same = counts.filter((n) => n === counts[0]).length;
    const score = same * 100 + counts[0];
    if (score > bestScore) {
      bestScore = score;
      best = d;
    }
  }
  return best;
}

export function parseDelimited(text: string, delim: string | "auto") {
  const d = delim === "auto" ? sniffDelimiter(text) : delim;
  return { rows: parseCsv(text.replace(/^\uFEFF/, ""), d), delim: d };
}
