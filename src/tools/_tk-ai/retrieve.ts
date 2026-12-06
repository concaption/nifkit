// Pick the parts of a long document that matter for a question, so only those are sent to the model.
// A small BM25 ranker over page-tagged chunks; runs in the browser, no model involved.
export type Chunk = { page: number; text: string };

const seg = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter(undefined, { granularity: "word" }) : null;
const STOP = new Set("a an and are as at be by for from has have how i in is it its of on or that the this to was were what when where which who why will with you your".split(" "));

export function terms(s: string): string[] {
  const low = s.toLowerCase();
  const out: string[] = [];
  if (seg) {
    for (const x of seg.segment(low)) if (x.isWordLike && !STOP.has(x.segment)) out.push(x.segment);
  } else for (const w of low.match(/[\p{L}\p{N}]+/gu) ?? []) if (!STOP.has(w)) out.push(w);
  return out;
}

/** Split pages into chunks of about `size` characters on paragraph or line breaks, keeping the page number. */
export function chunkPages(pages: { n: number; text: string }[], size = 1200): Chunk[] {
  const out: Chunk[] = [];
  for (const p of pages) {
    let cur = "";
    for (const para of p.text.split(/\n+/)) {
      if (cur && cur.length + para.length > size) {
        out.push({ page: p.n, text: cur.trim() });
        cur = "";
      }
      cur += para + "\n";
      while (cur.length > size * 1.5) {
        out.push({ page: p.n, text: cur.slice(0, size).trim() });
        cur = cur.slice(size);
      }
    }
    if (cur.trim()) out.push({ page: p.n, text: cur.trim() });
  }
  return out;
}

/** Chunks ranked by BM25 against the query, best first, until `budget` characters. Returned in document order. */
export function topChunks(chunks: Chunk[], query: string, budget: number): Chunk[] {
  const q = [...new Set(terms(query))];
  const docs = chunks.map((c) => terms(c.text));
  const N = docs.length || 1;
  const avg = docs.reduce((s, d) => s + d.length, 0) / N || 1;
  const df = new Map<string, number>();
  for (const d of docs) for (const w of new Set(d)) df.set(w, (df.get(w) ?? 0) + 1);
  const scored = chunks.map((c, i) => {
    const d = docs[i];
    const tf = new Map<string, number>();
    for (const w of d) tf.set(w, (tf.get(w) ?? 0) + 1);
    let s = 0;
    for (const w of q) {
      const f = tf.get(w) ?? 0;
      if (!f) continue;
      const idf = Math.log(1 + (N - (df.get(w) ?? 0) + 0.5) / ((df.get(w) ?? 0) + 0.5));
      s += (idf * f * 2.2) / (f + 1.2 * (0.25 + 0.75 * (d.length / avg)));
    }
    return { i, s };
  });
  // No matching words (e.g. "summarize this"): fall back to the start of the document.
  const order = scored.some((x) => x.s > 0) ? scored.sort((a, b) => b.s - a.s) : scored;
  const pick: number[] = [];
  let used = 0;
  for (const { i } of order) {
    if (used + chunks[i].text.length > budget && pick.length) continue;
    pick.push(i);
    used += chunks[i].text.length;
    if (used >= budget) break;
  }
  return pick.sort((a, b) => a - b).map((i) => chunks[i]);
}

export const withPages = (chunks: Chunk[]) => chunks.map((c) => `[Page ${c.page}]\n${c.text}`).join("\n\n");
