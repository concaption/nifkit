// Offline keyword extraction: RAKE (phrases between stop words, scored by word degree/frequency) and
// TF-IDF (term frequency weighted by rarity across the text's paragraphs), plus a blend of both.
import { normWord, paragraphs, sentences, words } from "./text";

export type Kw = { term: string; score: number; count: number };

const SPLIT = /[.!?,;:()\[\]{}"“”'‘’|\n\r\t/\\。！？、，]+/;

function candidates(text: string, stop: Set<string>, maxWords: number): string[][] {
  const out: string[][] = [];
  for (const chunk of text.split(SPLIT)) {
    let cur: string[] = [];
    const flush = () => {
      if (cur.length) {
        // Long runs are cut into windows of maxWords.
        for (let i = 0; i < cur.length; i += maxWords) out.push(cur.slice(i, i + maxWords));
      }
      cur = [];
    };
    for (const w0 of words(chunk)) {
      const w = normWord(w0, true);
      if (stop.has(w) || w.length < 2 || /^\d+$/.test(w)) flush();
      else cur.push(w);
    }
    flush();
  }
  return out;
}

export function rake(text: string, stop: Set<string>, maxWords: number): Kw[] {
  const cands = candidates(text, stop, maxWords);
  const freq = new Map<string, number>();
  const degree = new Map<string, number>();
  for (const c of cands)
    for (const w of c) {
      freq.set(w, (freq.get(w) ?? 0) + 1);
      degree.set(w, (degree.get(w) ?? 0) + c.length - 1);
    }
  const wscore = (w: string) => ((degree.get(w) ?? 0) + (freq.get(w) ?? 0)) / (freq.get(w) ?? 1);
  const phrases = new Map<string, Kw>();
  for (const c of cands) {
    const term = c.join(" ");
    const p = phrases.get(term);
    if (p) p.count++;
    else phrases.set(term, { term, score: c.reduce((a, w) => a + wscore(w), 0), count: 1 });
  }
  return [...phrases.values()].sort((a, b) => b.score - a.score || b.count - a.count);
}

export function tfidf(text: string, stop: Set<string>, maxWords: number): Kw[] {
  let docs = paragraphs(text);
  if (docs.length < 4) docs = sentences(text);
  const N = Math.max(1, docs.length);
  const tf = new Map<string, number>();
  const df = new Map<string, number>();
  let totalTerms = 0;
  for (const d of docs) {
    const seen = new Set<string>();
    for (const c of candidates(d, stop, maxWords)) {
      // Every 1..maxWords sub-phrase of a candidate is a term.
      for (let n = 1; n <= Math.min(maxWords, c.length); n++)
        for (let i = 0; i + n <= c.length; i++) {
          const term = c.slice(i, i + n).join(" ");
          tf.set(term, (tf.get(term) ?? 0) + 1);
          seen.add(term);
          if (n === 1) totalTerms++;
        }
    }
    for (const s of seen) df.set(s, (df.get(s) ?? 0) + 1);
  }
  const out: Kw[] = [];
  for (const [term, count] of tf) {
    const n = term.split(" ").length;
    // Multi-word terms seen once are noise in TF-IDF.
    if (n > 1 && count < 2) continue;
    const idf = Math.log((N + 1) / ((df.get(term) ?? 0) + 1)) + 1;
    out.push({ term, count, score: (count / Math.max(1, totalTerms)) * idf * (1 + 0.5 * (n - 1)) * 1000 });
  }
  return out.sort((a, b) => b.score - a.score || b.count - a.count);
}

/** Average of both methods' normalised scores (0-1). Phrases found by only one method count half. */
export function blend(a: Kw[], b: Kw[]): Kw[] {
  const norm = (xs: Kw[]) => {
    const max = xs[0]?.score || 1;
    return new Map(xs.map((x) => [x.term, { ...x, score: x.score / max }]));
  };
  const A = norm(a);
  const B = norm(b);
  const out: Kw[] = [];
  for (const term of new Set([...A.keys(), ...B.keys()])) {
    const x = A.get(term);
    const y = B.get(term);
    out.push({ term, count: Math.max(x?.count ?? 0, y?.count ?? 0), score: ((x?.score ?? 0) + (y?.score ?? 0)) / 2 });
  }
  return out.sort((p, q) => q.score - p.score || q.count - p.count);
}

/** Drop single words already covered by a higher-ranked phrase (keeps the list varied). */
export function dedupe(list: Kw[]): Kw[] {
  const out: Kw[] = [];
  for (const k of list) {
    if (!k.term.includes(" ") && out.some((o) => o.term.includes(" ") && o.term.split(" ").includes(k.term))) continue;
    out.push(k);
  }
  return out;
}
