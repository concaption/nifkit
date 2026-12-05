// Text helpers for the social text tools: platform-aware length counting,
// hashtag / mention extraction, thread splitting.

export function graphemes(s: string): string[] {
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    const seg = new Intl.Segmenter(undefined, { granularity: "grapheme" });
    return Array.from(seg.segment(s), (x) => x.segment);
  }
  return Array.from(s);
}

export const URL_RE = /\bhttps?:\/\/[^\s<>"']+|\b(?:www\.)[^\s<>"']+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|io|co|ai|dev|app|me|ly|gg|tv|uk|de|fr|es|in|pk|us|ca|au)\b(?:\/[^\s<>"']*)?/gi;
const EMOJI_RE = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;

/** X (Twitter) weighted length: most Latin text counts 1, CJK and emoji count 2, every link counts 23. */
export function xLength(s: string): number {
  const text = s.normalize("NFC");
  let n = 0;
  let rest = text.replace(URL_RE, () => {
    n += 23;
    return "";
  });
  rest = rest.replace(/\r\n/g, "\n");
  for (const g of graphemes(rest)) {
    if (EMOJI_RE.test(g)) {
      n += 2;
      continue;
    }
    const c = g.codePointAt(0)!;
    const light = c <= 4351 || (c >= 8192 && c <= 8205) || (c >= 8208 && c <= 8223) || (c >= 8242 && c <= 8247);
    n += light ? 1 : 2;
  }
  return n;
}

/** Mastodon: links count 23, @user@domain counts only the @user part. */
export function mastodonLength(s: string): number {
  let n = 0;
  const rest = s
    .replace(URL_RE, () => {
      n += 23;
      return "";
    })
    .replace(/(@[A-Za-z0-9_]+)@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "$1");
  return n + Array.from(rest).length;
}

export type Counter = "x" | "mastodon" | "graphemes" | "codepoints" | "utf16";

export function measure(s: string, how: Counter): number {
  switch (how) {
    case "x":
      return xLength(s);
    case "mastodon":
      return mastodonLength(s);
    case "graphemes":
      return graphemes(s).length;
    case "codepoints":
      return Array.from(s).length;
    default:
      return s.length;
  }
}

export type Platform = { id: string; name: string; key: string; limit: number; how: Counter; fold?: number };

/** name = plain platform name, key = t-string for what is being counted. */
export const PLATFORMS: Platform[] = [
  { id: "x", name: "X", key: "kPost", limit: 280, how: "x" },
  { id: "threads", name: "Threads", key: "kPost", limit: 500, how: "codepoints" },
  { id: "bluesky", name: "Bluesky", key: "kPost", limit: 300, how: "graphemes" },
  { id: "mastodon", name: "Mastodon", key: "kPost", limit: 500, how: "mastodon" },
  { id: "instagram", name: "Instagram", key: "kCaption", limit: 2200, how: "codepoints", fold: 125 },
  { id: "linkedin", name: "LinkedIn", key: "kPost", limit: 3000, how: "codepoints", fold: 210 },
  { id: "linkedin-headline", name: "LinkedIn", key: "kHeadline", limit: 220, how: "codepoints" },
  { id: "linkedin-comment", name: "LinkedIn", key: "kComment", limit: 1250, how: "codepoints" },
  { id: "facebook", name: "Facebook", key: "kPost", limit: 63206, how: "utf16", fold: 477 },
  { id: "tiktok", name: "TikTok", key: "kCaption", limit: 4000, how: "codepoints" },
  { id: "youtube-title", name: "YouTube", key: "kTitle", limit: 100, how: "codepoints" },
  { id: "youtube-desc", name: "YouTube", key: "kDescription", limit: 5000, how: "codepoints" },
  { id: "pinterest-title", name: "Pinterest", key: "kTitle", limit: 100, how: "codepoints" },
  { id: "pinterest-desc", name: "Pinterest", key: "kDescription", limit: 800, how: "codepoints" },
  { id: "instagram-bio", name: "Instagram", key: "kBio", limit: 150, how: "codepoints" },
  { id: "x-bio", name: "X", key: "kBio", limit: 160, how: "codepoints" },
  { id: "tiktok-bio", name: "TikTok", key: "kBio", limit: 80, how: "codepoints" },
];

// Hashtags: # + letters/digits/underscore, must contain a non-digit; not part of a word, URL fragment or HTML entity.
export const HASHTAG_RE = /(^|[^\p{L}\p{N}_&/#])[#＃]([\p{L}\p{M}\p{N}_]*[\p{L}\p{M}_][\p{L}\p{M}\p{N}_]*)/gu;
// Mentions: @handle, optionally @handle@instance.domain (Mastodon). Not inside emails.
export const MENTION_RE = /(^|[^\p{L}\p{N}_.@])[@＠]([A-Za-z0-9_](?:[A-Za-z0-9_.]*[A-Za-z0-9_])?)(@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+)?/gu;

export function findHashtags(s: string): string[] {
  return Array.from(s.matchAll(HASHTAG_RE), (m) => m[2]);
}
export function findMentions(s: string): string[] {
  return Array.from(s.matchAll(MENTION_RE), (m) => m[2] + (m[3] ?? ""));
}

/** Split text into pieces that each fit `limit` when measured, preferring paragraph, then sentence, then word breaks. */
export function splitThread(text: string, limit: number, how: Counter, reserve: (i: number, total: number) => string, position: "start" | "end", keepParagraphs: boolean): string[] {
  const clean = text.replace(/\r\n/g, "\n").trim();
  if (!clean) return [];
  const paras = keepParagraphs ? clean.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean) : [clean.replace(/\s*\n\s*/g, " ")];
  const units: { text: string; para: boolean }[] = [];
  const segSentence = (p: string) => {
    if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
      return Array.from(new Intl.Segmenter(undefined, { granularity: "sentence" }).segment(p), (x) => x.segment);
    }
    return p.match(/[^.!?]+[.!?]*\s*/g) ?? [p];
  };
  paras.forEach((p, i) => segSentence(p).forEach((s, j) => units.push({ text: s, para: i > 0 && j === 0 })));

  let total = 1;
  let out: string[] = [];
  for (let pass = 0; pass < 4; pass++) {
    out = pack(units, (i) => limit - measure(reserve(i, total), how), how);
    if (out.length === total) break;
    total = out.length;
  }
  const n = out.length;
  return out.map((p, i) => {
    const tag = reserve(i, n);
    if (!tag) return p;
    return position === "start" ? tag + p : p + tag;
  });
}

function pack(units: { text: string; para: boolean }[], room: (i: number) => number, how: Counter): string[] {
  const posts: string[] = [];
  let cur = "";
  const flush = () => {
    if (cur.trim()) posts.push(cur.trim());
    cur = "";
  };
  const fits = (s: string) => measure(s.trim(), how) <= Math.max(10, room(posts.length));
  for (const u of units) {
    const joiner = cur ? (u.para ? "\n\n" : "") : "";
    const next = cur + joiner + u.text;
    if (fits(next)) {
      cur = next;
      continue;
    }
    flush();
    if (fits(u.text)) {
      cur = u.text;
      continue;
    }
    // sentence too long: go word by word, hard-cut words that are longer than a post
    for (const w of u.text.split(/(\s+)/)) {
      if (fits(cur + w)) {
        cur += w;
        continue;
      }
      flush();
      let word = w.trimStart();
      while (word && !fits(word)) {
        const g = graphemes(word);
        let k = g.length;
        while (k > 1 && !fits(g.slice(0, k).join(""))) k = Math.floor(k * 0.9);
        posts.push(g.slice(0, k).join(""));
        word = g.slice(k).join("");
      }
      cur = word;
    }
  }
  flush();
  return posts;
}
