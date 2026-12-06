// Kaomoji search and Markdown-safe copy. Data: kaomoji-data.ts (our own list).
import { KAOMOJI, type Kaomoji } from "./kaomoji-data";

export { KAOMOJI, type Kaomoji };
export const KAO_CATS = [...new Set(KAOMOJI.map((k) => k[0]))];

/** Every word must match the start of a tag word or the category; the face itself also matches literally. */
export function searchKao(q: string, list: Kaomoji[] = KAOMOJI): Kaomoji[] {
  const s = q.trim().toLowerCase();
  if (!s) return list;
  const qs = s.split(/\s+/);
  const hits: [number, Kaomoji][] = [];
  for (const k of list) {
    if (k[1].includes(q.trim())) {
      hits.push([0, k]);
      continue;
    }
    const tags = k[2].split(" ").concat(k[0]);
    let score = 0;
    let all = true;
    for (const w of qs) {
      const exact = tags.includes(w);
      const pre = !exact && tags.some((x) => x.startsWith(w) || (w.length >= 4 && w.startsWith(x) && x.length >= 3));
      if (exact) score += 3;
      else if (pre) score += 1;
      else all = false;
    }
    if (all && score) hits.push([score, k]);
  }
  return hits.sort((a, b) => b[0] - a[0]).map((x) => x[1]);
}

/** Characters that Markdown (Discord, Slack, GitHub, Reddit) eats: ¯\_(ツ)_/¯ loses its arm otherwise. */
const MD = /[\\_*`~|>#[\]]/g;
export const needsEscape = (face: string) => /[\\_*`~|]/.test(face);
export const escapeMarkdown = (face: string) => face.replace(MD, (m) => "\\" + m);
