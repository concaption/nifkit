// Text helpers shared by the ai-writing pack: tokenising, sentences, syllables, stop words, n-grams.
import { COMMON_WORDS } from "./langs";

const wordSeg = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter(undefined, { granularity: "word" }) : null;
const sentSeg = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter(undefined, { granularity: "sentence" }) : null;

export type Tok = { w: string; i: number };

/** Word tokens with offsets. Intl.Segmenter when present so CJK text works. */
export function wordsAt(s: string): Tok[] {
  if (!s) return [];
  if (wordSeg) return [...wordSeg.segment(s)].filter((x) => x.isWordLike).map((x) => ({ w: x.segment, i: x.index }));
  return [...s.matchAll(/[\p{L}\p{N}][\p{L}\p{N}'’_-]*/gu)].map((m) => ({ w: m[0], i: m.index ?? 0 }));
}

export function words(s: string): string[] {
  return wordsAt(s).map((x) => x.w);
}

export type Sent = { text: string; start: number; end: number };

/** Sentences with offsets into the source (trimmed spans). */
export function sentencesAt(s: string): Sent[] {
  const out: Sent[] = [];
  const push = (seg: string, idx: number) => {
    const lead = seg.length - seg.trimStart().length;
    const text = seg.trim();
    if (!/[\p{L}\p{N}]/u.test(text)) return;
    out.push({ text, start: idx + lead, end: idx + lead + text.length });
  };
  if (sentSeg) {
    for (const x of sentSeg.segment(s)) {
      // Segmenter keeps line breaks inside a "sentence" when no punctuation ends it; split those too.
      let off = 0;
      for (const line of x.segment.split(/\n/)) {
        push(line, x.index + off);
        off += line.length + 1;
      }
    }
    return out;
  }
  const re = /[^.!?。！？\n]+(?:[.!?。！？]+["'”’)\]]*|\n|$)/g;
  for (const m of s.matchAll(re)) push(m[0], m.index ?? 0);
  return out;
}

export function sentences(s: string): string[] {
  return sentencesAt(s).map((x) => x.text);
}

export function paragraphs(s: string): string[] {
  return s
    .split(/\n\s*\n/)
    .map((x) => x.trim())
    .filter(Boolean);
}

/** English syllable estimate. Heuristic, good enough for readability formulas. */
export function syllables(word: string): number {
  let w = word.toLowerCase().replace(/[^a-z]/g, "");
  if (!w) return 0;
  if (w.length <= 3) return 1;
  const special: Record<string, number> = { every: 2, different: 3, business: 2, people: 2, area: 3, idea: 3, really: 2, being: 2, create: 2, created: 3, science: 2, quiet: 2, poem: 2, lion: 2, fire: 1, hour: 1, our: 1, orange: 2, family: 3, beautiful: 3, interesting: 3, chocolate: 3, evening: 2, several: 3, camera: 3, average: 3, general: 3, actually: 4, usually: 4, naturally: 4 };
  if (special[w]) return special[w];
  w = w.replace(/(?:[^laeiouy]es|[^laeiouy]ed|[^laeiouy]e)$/, (m) => m[0]).replace(/^y/, "");
  let n = (w.match(/[aeiouy]{1,2}/g) ?? []).length;
  // "-ia", "-io", "-ua" are usually two syllables.
  n += (w.match(/(?:(?<![tscg])i[ao](?!u)|ua|eo|iu)/g) ?? []).length;
  return Math.max(1, n);
}

export const EN_STOP = new Set(
  `a about above after again against all almost also am an and any are aren't as at be because been before being below between both but by can can't cannot could couldn't did didn't do does doesn't doing don't down during each either else even ever every few for from further get gets got had hadn't has hasn't have haven't having he he'd he'll he's her here here's hers herself him himself his how how's however i i'd i'll i'm i've if in into is isn't it it's its itself just less let's like made make many may me might more most much must mustn't my myself neither no nor not now of off often on once one only or other others ought our ours ourselves out over own per quite rather really same say says shall shan't she she'd she'll she's should shouldn't since so some still such than that that's the their theirs them themselves then there there's these they they'd they'll they're they've this those though through thus to too under until up upon us use used using very via was wasn't we we'd we'll we're we've well were weren't what what's when when's where where's whether which while who who's whom whose why why's will with within without won't would wouldn't yet you you'd you'll you're you've your yours yourself yourselves`.split(/\s+/),
);

export const STOP_LANGS = ["en", "es", "fr", "de", "pt", "it", "nl", "sv", "da", "nb", "pl", "tr", "id", "ro", "cs", "fi", "hu"] as const;

const stopCache = new Map<string, Set<string>>();
/** Stop words for a language: the full English list, or the most common words for other languages. */
export function stopWords(lang: string): Set<string> {
  if (lang === "en") return EN_STOP;
  let s = stopCache.get(lang);
  if (!s) {
    s = new Set((COMMON_WORDS[lang] ?? "").split(/\s+/).filter(Boolean));
    stopCache.set(lang, s);
  }
  return s;
}

export function normWord(w: string, lower: boolean) {
  const x = w.replace(/^['’]+|['’]+$/g, "").replace(/’/g, "'");
  return lower ? x.toLocaleLowerCase() : x;
}

export type Gram = { term: string; count: number };

/**
 * Count n-grams. Phrases never cross sentence punctuation. With a stop list, single words in it are dropped and
 * phrases that start or end with one are dropped (so "of the" does not show up as a top phrase).
 */
export function ngrams(text: string, n: number, opts: { lower?: boolean; stop?: Set<string> | null; minLen?: number; numbers?: boolean } = {}): Gram[] {
  const { lower = true, stop = null, minLen = 1, numbers = true } = opts;
  const counts = new Map<string, number>();
  for (const chunk of text.split(/[.!?;:()\[\]{}"“”|\n\r\t。！？]+/)) {
    const ws = words(chunk).map((w) => normWord(w, lower)).filter(Boolean);
    for (let i = 0; i + n <= ws.length; i++) {
      const g = ws.slice(i, i + n);
      if (!numbers && g.some((w) => /^\d+([.,]\d+)?$/.test(w))) continue;
      if (n === 1 && [...g[0]].length < minLen) continue;
      if (stop) {
        const lw = (w: string) => (lower ? w : w.toLocaleLowerCase());
        if (n === 1 ? stop.has(lw(g[0])) : stop.has(lw(g[0])) || stop.has(lw(g[n - 1]))) continue;
      }
      const k = g.join(" ");
      counts.set(k, (counts.get(k) ?? 0) + 1);
    }
  }
  return [...counts].map(([term, count]) => ({ term, count })).sort((a, b) => b.count - a.count || a.term.localeCompare(b.term));
}

/** Strip HTML to visible text (DOMParser; scripts and styles removed). Optionally keep title, meta description and alt text. */
export function htmlToText(html: string, extras = false): string {
  if (typeof DOMParser === "undefined") return html.replace(/<[^>]+>/g, " ");
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("script,style,noscript,template,svg").forEach((n) => n.remove());
  const parts: string[] = [];
  if (extras) {
    const title = doc.querySelector("title")?.textContent?.trim();
    if (title) parts.push(title);
    const desc = doc.querySelector('meta[name="description" i]')?.getAttribute("content")?.trim();
    if (desc) parts.push(desc);
    doc.querySelectorAll("img[alt]").forEach((i) => {
      const a = i.getAttribute("alt")?.trim();
      if (a) parts.push(a);
    });
  }
  // Block elements become line breaks so phrases do not run across paragraphs.
  doc.body?.querySelectorAll("p,div,li,h1,h2,h3,h4,h5,h6,br,tr,td,th,section,article,header,footer,blockquote,pre").forEach((el) => el.append("\n"));
  parts.push(doc.body?.textContent ?? "");
  return parts.join("\n").replace(/[ \t]+/g, " ").replace(/\n\s*\n+/g, "\n\n").trim();
}

export function looksLikeHtml(s: string) {
  return /<\s*(html|body|head|p|div|h[1-6]|span|a|ul|ol|li|section|article|main|title|meta)\b[^>]*>/i.test(s);
}

export function csvCell(v: string | number) {
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(rows: (string | number)[][]) {
  return rows.map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

export function pct(n: number, digits = 2) {
  return `${(n * 100).toFixed(digits)}%`;
}
