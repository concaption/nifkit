// Pure helpers for the 404 page (src/app/global-not-found.tsx + src/components/NotFound.tsx).
// No React, no server-only imports: the page is one static HTML file for every language, so the locale,
// the guessed words and the "did you mean" match are all worked out in the browser from the URL.
import { isLocale, type Locale } from "./i18n";

/** UI keys the 404 reads from /<locale>/search.json (`ui`), falling back to the English copies baked into the HTML. */
export const NOT_FOUND_UI = [
  "nfTitle",
  "nfHeading",
  "nfBody",
  "nfBest",
  "nfOpen",
  "nfDidYouMean",
  "nfSearchLabel",
  "nfSearch",
  "nfNoMatch",
  "nfHome",
  "nfReport",
  "nfLost",
  "sitemap",
  "allTools",
  "cmdPopular",
  "cmdCategories",
  "contact",
  "toolsCount",
  "searchPlaceholder",
] as const;
export type NotFoundUi = Record<(typeof NOT_FOUND_UI)[number], string>;

/** The URL's path segments, decoded, without empty parts, "index.html"/".html" endings or a trailing query. */
export function segments(pathname: string): string[] {
  return pathname
    .split("/")
    .map((s) => {
      try {
        return decodeURIComponent(s);
      } catch {
        return s;
      }
    })
    .map((s) => s.replace(/(^|\/)index\.html?$/i, "").replace(/\.html?$/i, "").trim())
    .filter(Boolean);
}

/** Locale for the page: the first path segment if it is one, else the browser's languages, else English. */
export function pickLocale(pathname: string, languages: readonly string[] = []): Locale {
  const first = segments(pathname)[0]?.toLowerCase();
  if (first && isLocale(first)) return first;
  for (const l of languages) {
    const code = l.toLowerCase().split("-")[0];
    if (isLocale(code)) return code;
  }
  return "en";
}

/** The bad URL as search words: segments after the locale, split on - _ / . + and spaces. */
export function pathWords(pathname: string): string {
  const segs = segments(pathname);
  if (segs[0] && isLocale(segs[0].toLowerCase())) segs.shift();
  if (segs.length > 1 && (segs[0] === "c" || segs[0] === "t")) segs.shift(); // category / tag route prefix
  return segs
    .join(" ")
    .split(/[-_/.+\s]+/)
    .filter(Boolean)
    .join(" ")
    .toLowerCase()
    .slice(0, 80);
}

/** The segment most likely meant as a tool slug: the last one that is not a locale or a route prefix (c, t). */
export function slugGuess(pathname: string): string {
  const segs = segments(pathname).map((s) => s.toLowerCase());
  for (let i = segs.length - 1; i >= 0; i--) if (!isLocale(segs[i]) && segs[i] !== "c" && segs[i] !== "t") return segs[i].replace(/[_\s]+/g, "-");
  return "";
}

/** Levenshtein distance, stopping early once it passes `max` (returns max + 1 then). */
export function distance(a: string, b: string, max = 4): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      rowMin = Math.min(rowMin, cur[j]);
    }
    if (rowMin > max) return max + 1;
    prev = cur;
  }
  return prev[b.length];
}

export type StrongMatch = { kind: "tool" | "pair" | "category" | "tag"; id: string };

/**
 * One very likely target, or null. Exact slug (a tool path missing or with a wrong locale, e.g. /merge-pdf or
 * /xx/merge-pdf), then a near-miss slug (/en/merge-pdfs/ -> merge-pdf: edit distance 1-2, or 3 for long slugs)
 * that is the unique closest tool. Category and tag ids only match exactly (they are short; fuzzy is too eager).
 */
export function strongMatch(pathname: string, tools: readonly string[], categories: readonly string[] = [], tags: readonly string[] = [], pairs: readonly string[] = []): StrongMatch | null {
  const guess = slugGuess(pathname);
  if (guess.length < 2) return null;
  const segs = segments(pathname).map((s) => s.toLowerCase());
  const prefix = segs[segs.length - 2];
  if (prefix === "c" && categories.includes(guess)) return { kind: "category", id: guess };
  if (prefix === "t" && tags.includes(guess)) return { kind: "tag", id: guess };
  if (tools.includes(guess)) return { kind: "tool", id: guess };
  // Unit-pair pages (/de/cm-to-feet/ where that pair is only built in some languages, or /cm-to-inche).
  if (pairs.includes(guess)) return { kind: "pair", id: guess };
  if (categories.includes(guess)) return { kind: "category", id: guess };
  if (guess.length < 4) return null;
  const max = guess.length >= 14 ? 3 : 2;
  let best = "";
  let bestD = max + 1;
  let ties = 0;
  for (const s of [...tools, ...pairs]) {
    const d = distance(guess, s, max);
    if (d < bestD) {
      best = s;
      bestD = d;
      ties = 0;
    } else if (d === bestD) ties++;
  }
  if (best && bestD <= max && ties === 0) return { kind: pairs.includes(best) ? "pair" : "tool", id: best };
  return null;
}
