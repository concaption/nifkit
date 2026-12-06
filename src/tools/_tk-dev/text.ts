// Pure text helpers for the tk-dev-text pack: compare-lists, remove-line-breaks, remove-formatting.
// No DOM here (HTML to text lives in ./html.ts) so these run in a node unit check.

/* ---------------------------------------------------------------- compare-lists */

export type ListOpts = { ignoreCase: boolean; trim: boolean; skipEmpty: boolean; dedupe: boolean; sort: "none" | "az" | "za" };
export type ListResult = { onlyA: string[]; onlyB: string[]; both: string[]; either: string[]; countA: number; countB: number; dupA: number; dupB: number };

export function splitList(s: string, sep: "lines" | "comma" | "auto" = "lines"): string[] {
  if (!s) return [];
  const useComma = sep === "comma" || (sep === "auto" && !/\n/.test(s.trim()) && s.includes(","));
  return useComma ? s.split(",") : s.split(/\r\n|\r|\n/);
}

const collator = typeof Intl !== "undefined" ? new Intl.Collator(undefined, { numeric: true, sensitivity: "base" }) : null;

export function compareLists(a: string[], b: string[], o: ListOpts): ListResult {
  const norm = (x: string) => {
    let v = o.trim ? x.trim() : x;
    if (o.ignoreCase) v = v.toLocaleLowerCase();
    return v;
  };
  const prep = (list: string[]) => {
    const items: { raw: string; key: string }[] = [];
    let dup = 0;
    const seen = new Set<string>();
    for (const x of list) {
      const raw = o.trim ? x.trim() : x;
      if (o.skipEmpty && raw.trim() === "") continue;
      const key = norm(x);
      if (seen.has(key)) {
        dup++;
        if (o.dedupe) continue;
      }
      seen.add(key);
      items.push({ raw, key });
    }
    return { items, keys: seen, dup };
  };
  const A = prep(a);
  const B = prep(b);
  const onlyA = A.items.filter((x) => !B.keys.has(x.key)).map((x) => x.raw);
  const onlyB = B.items.filter((x) => !A.keys.has(x.key)).map((x) => x.raw);
  const both = A.items.filter((x) => B.keys.has(x.key)).map((x) => x.raw);
  const eitherSeen = new Set<string>();
  const either: string[] = [];
  for (const x of [...A.items, ...B.items]) {
    if (o.dedupe) {
      if (eitherSeen.has(x.key)) continue;
      eitherSeen.add(x.key);
    }
    either.push(x.raw);
  }
  const sorter = (l: string[]) => {
    if (o.sort === "none") return l;
    const s = [...l].sort((x, y) => (collator ? collator.compare(x, y) : x < y ? -1 : x > y ? 1 : 0));
    return o.sort === "za" ? s.reverse() : s;
  };
  return { onlyA: sorter(onlyA), onlyB: sorter(onlyB), both: sorter(both), either: sorter(either), countA: A.items.length, countB: B.items.length, dupA: A.dup, dupB: B.dup };
}

/* ---------------------------------------------------------------- remove-line-breaks */

export type BreakMode = "paragraphs" | "all";
export type BreakOpts = { mode: BreakMode; hyphens: boolean; spaces: boolean; joinWith: "space" | "none" | "custom"; custom: string; keepLists: boolean };

const LIST_START = /^\s*(?:[-*+•◦▪]\s|\d{1,3}[.)]\s|[a-z][.)]\s)/i;

/** Join the lines of one paragraph. A line ending in "word-" followed by a lowercase letter is a split word. */
function joinLines(lines: string[], o: BreakOpts): string {
  const sep = o.joinWith === "space" ? " " : o.joinWith === "none" ? "" : o.custom;
  let out = "";
  lines.forEach((raw, i) => {
    const line = o.spaces ? raw.trim() : raw.replace(/[\r]+$/, "");
    if (i === 0) {
      out = line;
      return;
    }
    if (o.keepLists && LIST_START.test(raw)) {
      out += "\n" + line;
      return;
    }
    if (!line) return;
    if (o.hyphens && /\p{L}-$/u.test(out) && /^\p{Ll}/u.test(line)) {
      out = out.slice(0, -1) + line;
      return;
    }
    if (o.hyphens && /\p{L}-$/u.test(out) && /^[\p{Lu}\d]/u.test(line)) {
      out += line; // "Well-\nKnown" keeps its hyphen
      return;
    }
    if (o.hyphens && /\p{L}\u00AD$/u.test(out)) {
      out = out.slice(0, -1) + line;
      return;
    }
    out += (sep === " " ? (out.endsWith(" ") ? "" : " ") : sep) + line;
  });
  return out;
}

export function removeLineBreaks(s: string, o: BreakOpts): string {
  const text = s.replace(/\r\n?/g, "\n");
  let out: string;
  if (o.mode === "all") out = joinLines(text.split("\n").filter((l) => l.trim() !== ""), o);
  else
    out = text
      .split(/\n[ \t]*\n+/)
      .map((p) => joinLines(p.split("\n"), o))
      .filter((p) => p.trim() !== "")
      .join("\n\n");
  if (o.spaces) out = out.replace(/[ \t ]{2,}/g, " ").replace(/ +$/gm, "").replace(/^ +/gm, (m) => (o.keepLists ? m : ""));
  return out.trim();
}

/* ---------------------------------------------------------------- remove-formatting */

export type InputKind = "html" | "markdown" | "plain";

export function detectKind(s: string): InputKind {
  const head = s.slice(0, 20000);
  const tags = (head.match(/<\/?(?:p|div|span|br|a|b|i|strong|em|ul|ol|li|h[1-6]|table|tr|td|img|html|body|font|section|article)\b[^>]*>/gi) || []).length;
  if (tags >= 2 || /^\s*<!doctype html|^\s*<html/i.test(head)) return "html";
  let md = 0;
  if (/^#{1,6}\s+\S/m.test(head)) md += 2;
  if (/\*\*[^*\n]+\*\*|__[^_\n]+__/.test(head)) md += 2;
  if (/\[[^\]\n]+\]\([^)\s]+\)/.test(head)) md += 2;
  if (/^```/m.test(head)) md += 2;
  if (/^\s*[-*+]\s+\S/m.test(head)) md += 1;
  if (/^>\s/m.test(head)) md += 1;
  if (/`[^`\n]+`/.test(head)) md += 1;
  if (/^\s*\|.*\|\s*$/m.test(head) && /^\s*\|?\s*:?-{3,}/m.test(head)) md += 2;
  return md >= 2 ? "markdown" : "plain";
}

export type MdOpts = { keepLinks: boolean; keepLists: boolean };

/** Markdown to plain text: drops syntax, keeps the words, list markers optional, link URLs optional. */
export function markdownToText(md: string, o: MdOpts): string {
  const lines = md.replace(/\r\n?/g, "\n").split("\n");
  const out: string[] = [];
  let fence: string | null = null;
  for (let line of lines) {
    const f = line.match(/^\s*(```+|~~~+)/);
    if (f) {
      if (!fence) fence = f[1][0];
      else if (f[1][0] === fence) fence = null;
      continue;
    }
    if (fence) {
      out.push(line);
      continue;
    }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
      out.push("");
      continue;
    }
    if (/^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/.test(line)) continue; // table divider
    if (/^\s*=+\s*$|^\s*-+\s*$/.test(line) && out.length && out[out.length - 1].trim()) continue; // setext underline
    line = line.replace(/^\s{0,3}#{1,6}\s+/, "").replace(/\s+#+\s*$/, "");
    line = line.replace(/^(\s*>\s?)+/, "");
    const list = line.match(/^(\s*)([-*+]|\d{1,3}[.)])\s+(\[[ xX]\]\s+)?/);
    if (list) line = list[1] + (o.keepLists ? (/\d/.test(list[2]) ? list[2] + " " : "- ") : "") + line.slice(list[0].length);
    if (/^\s*\|.*\|\s*$/.test(line))
      line = line
        .trim()
        .replace(/^\||\|$/g, "")
        .split("|")
        .map((c) => c.trim())
        .join("\t");
    out.push(inlineMd(line, o));
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

function inlineMd(s: string, o: MdOpts): string {
  return s
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g, (_, t: string, u: string) => (o.keepLinks && u !== t ? `${t} (${u})` : t))
    .replace(/\[([^\]]+)\]\[[^\]]*\]/g, "$1")
    .replace(/<(https?:\/\/[^>\s]+)>/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/(\*\*|__)(?=\S)([\s\S]*?\S)\1/g, "$2")
    .replace(/(^|[^\w*])\*(?=\S)([^*\n]*?\S)\*(?!\*)/g, "$1$2")
    .replace(/(^|[^\w_])_(?=\S)([^_\n]*?\S)_(?!\w)/g, "$1$2")
    .replace(/~~(?=\S)([\s\S]*?\S)~~/g, "$1")
    .replace(/==(?=\S)([^=\n]*?\S)==/g, "$1")
    .replace(/<\/?[a-z][^>]*>/gi, "")
    .replace(/\\([\\`*_{}[\]()#+\-.!>|~])/g, "$1");
}
