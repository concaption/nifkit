// Extractive summary (TextRank): sentences are nodes, shared content words are edges, PageRank picks the most
// central sentences. Runs offline in any browser.
import { COMMON_WORDS } from "./langs";
import { EN_STOP, normWord, sentencesAt, words, type Sent } from "./text";

let allStop: Set<string> | null = null;
function stops() {
  if (!allStop) {
    allStop = new Set(EN_STOP);
    for (const l of ["es", "fr", "de", "it", "pt", "nl", "sv", "da", "nb", "pl", "tr", "id", "ro", "ru", "uk"]) for (const w of (COMMON_WORDS[l] ?? "").split(/\s+/)) if (w) allStop.add(w);
  }
  return allStop;
}

export type Ranked = Sent & { score: number; idx: number };

/** Every sentence with its TextRank score (original order). */
export function rankSentences(text: string): Ranked[] {
  const ss = sentencesAt(text);
  const st = stops();
  const bags = ss.map((s) => {
    const m = new Map<string, number>();
    for (const w of words(s.text)) {
      const k = normWord(w, true);
      if (k.length < 2 || st.has(k)) continue;
      // Light stemming so "model" and "models" connect.
      const stem = k.length > 4 ? k.replace(/(?:ing|ed|es|s)$/, "") : k;
      m.set(stem, (m.get(stem) ?? 0) + 1);
    }
    return m;
  });
  const n = ss.length;
  if (!n) return [];
  let score = new Float64Array(n).fill(1);
  if (n > 1200) {
    // Very long text: centroid scoring (frequency of a sentence's words across the document), linear time.
    const df = new Map<string, number>();
    for (const b of bags) for (const k of b.keys()) df.set(k, (df.get(k) ?? 0) + 1);
    score = Float64Array.from(bags, (b) => {
      let s = 0;
      for (const k of b.keys()) s += df.get(k)!;
      return b.size ? s / Math.sqrt(b.size + 4) : 0;
    });
  } else {
    const w: number[][] = Array.from({ length: n }, () => []);
    const out = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const a = bags[i];
        const b = bags[j];
        if (!a.size || !b.size) continue;
        let common = 0;
        const [small, big] = a.size < b.size ? [a, b] : [b, a];
        for (const k of small.keys()) if (big.has(k)) common++;
        if (!common) continue;
        const sim = common / (Math.log(a.size + 1) + Math.log(b.size + 1));
        w[i][j] = sim;
        w[j][i] = sim;
        out[i] += sim;
        out[j] += sim;
      }
    }
    const d = 0.85;
    for (let it = 0; it < 40; it++) {
      const next = new Float64Array(n).fill(1 - d);
      let delta = 0;
      for (let i = 0; i < n; i++) {
        let s = 0;
        const row = w[i];
        for (const js in row) {
          const j = +js;
          if (out[j]) s += (row[j] / out[j]) * score[j];
        }
        next[i] += d * s;
        delta += Math.abs(next[i] - score[i]);
      }
      score = next;
      if (delta < 1e-6 * n) break;
    }
  }
  // Small bonus for the opening sentence and very short fragments are penalised.
  return ss.map((s, idx) => {
    const len = bags[idx].size;
    let sc = score[idx] * (idx === 0 ? 1.1 : 1);
    if (len < 3) sc *= 0.5;
    return { ...s, score: sc, idx };
  });
}

/** The `count` best sentences, in their original order. */
export function topSentences(text: string, count: number): Ranked[] {
  const r = rankSentences(text);
  return [...r]
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(1, count))
    .sort((a, b) => a.idx - b.idx);
}

export type SumType = "key-points" | "tldr" | "teaser" | "headline";
export type SumLength = "short" | "medium" | "long";

const COUNT: Record<SumType, Record<SumLength, number>> = {
  "key-points": { short: 3, medium: 5, long: 7 },
  tldr: { short: 1, medium: 3, long: 5 },
  teaser: { short: 1, medium: 3, long: 5 },
  headline: { short: 1, medium: 1, long: 1 },
};
const HEADLINE_WORDS: Record<SumLength, number> = { short: 12, medium: 17, long: 22 };

export function extractiveSummary(text: string, type: SumType, length: SumLength): string {
  const picked = topSentences(text, COUNT[type][length]);
  if (!picked.length) return "";
  if (type === "key-points") return picked.map((s) => `- ${s.text}`).join("\n");
  if (type === "headline") {
    const best = [...picked].sort((a, b) => b.score - a.score)[0].text;
    const ws = best.split(/\s+/);
    const max = HEADLINE_WORDS[length];
    return ws.length <= max ? best.replace(/[.!?]+$/, "") : ws.slice(0, max).join(" ").replace(/[,;:.!?]+$/, "") + "...";
  }
  return picked.map((s) => s.text).join(" ");
}
