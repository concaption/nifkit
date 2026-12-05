// Case conversion shared by the single-purpose case pages (camel-case, snake-case, ...).

export type CaseMode =
  | "camel"
  | "pascal"
  | "snake"
  | "kebab"
  | "constant"
  | "dot"
  | "path"
  | "lower"
  | "upper"
  | "title"
  | "sentence";

export type CaseOpts = {
  /** Identifier cases: convert each line on its own (true) or the whole text as one name. */
  perLine: boolean;
  /** Identifier cases: strip accents (é -> e). */
  ascii: boolean;
  /** camel/pascal: keep all-caps words such as HTTP or ID as they are. */
  keepAcronyms: boolean;
  /** title/sentence: keep words written in all caps (NASA, API). */
  keepCaps: boolean;
  /** title: "smart" keeps short words lowercase, "all" capitalises every word. */
  titleStyle: "smart" | "all";
  /** lower/upper: locale for special rules ("" = default, "tr" = Turkish dotted i). */
  locale: string;
};

export const DEFAULT_OPTS: CaseOpts = { perLine: true, ascii: false, keepAcronyms: false, keepCaps: true, titleStyle: "smart", locale: "" };

export const IDENT_MODES: CaseMode[] = ["camel", "pascal", "snake", "kebab", "constant", "dot", "path"];

const stripAccents = (s: string) => s.normalize("NFD").replace(/\p{M}+/gu, "").normalize("NFC");

/** Split any text or identifier into words: "XMLHttpRequest v2_id" -> [XML, Http, Request, v2, id]. */
export function splitWords(s: string, ascii = false): string[] {
  let x = ascii ? stripAccents(s) : s;
  x = x
    .replace(/['\u2019]/g, "")
    .replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, "$1 $2")
    .replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, "$1 $2");
  return x.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

// Judge the stem before a possessive or contraction, so "NASA's" counts as all caps.
const isCaps = (word: string) => {
  const w = word.replace(/['\u2019]\p{L}*$/u, "");
  return w.length > 1 && w === w.toUpperCase() && w !== w.toLowerCase();
};
const cap = (w: string) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();

function ident(line: string, mode: CaseMode, o: CaseOpts): string {
  const w = splitWords(line, o.ascii);
  switch (mode) {
    case "camel":
      return w.map((x, i) => (i === 0 ? x.toLowerCase() : o.keepAcronyms && isCaps(x) ? x : cap(x))).join("");
    case "pascal":
      return w.map((x) => (o.keepAcronyms && isCaps(x) ? x : cap(x))).join("");
    case "snake":
      return w.map((x) => x.toLowerCase()).join("_");
    case "kebab":
      return w.map((x) => x.toLowerCase()).join("-");
    case "constant":
      return w.map((x) => x.toUpperCase()).join("_");
    case "dot":
      return w.map((x) => x.toLowerCase()).join(".");
    case "path":
      return w.map((x) => x.toLowerCase()).join("/");
    default:
      return line;
  }
}

const SMALL = new Set(
  "a an and as at but by en for from if in into nor of off on onto or over per so than the to up via vs with yet".split(" "),
);

function titleCase(s: string, o: CaseOpts): string {
  return s
    .split("\n")
    .map((line) => {
      // Tokens: words (with inner apostrophes / hyphens) and everything else.
      const parts = line.split(/(\p{L}[\p{L}\p{N}'\u2019]*)/u);
      const wordIdx = parts.map((p, i) => (/^\p{L}/u.test(p) ? i : -1)).filter((i) => i >= 0);
      const first = wordIdx[0];
      const last = wordIdx[wordIdx.length - 1];
      let afterColon = false;
      return parts
        .map((p, i) => {
          if (!/^\p{L}/u.test(p)) {
            if (/[:.!?\u2014]\s*$/.test(p)) afterColon = true;
            return p;
          }
          const force = afterColon;
          afterColon = false;
          if (o.keepCaps && isCaps(p)) return p;
          const lower = p.toLowerCase();
          const prev = parts[i - 1] ?? "";
          const inHyphen = prev.endsWith("-");
          if (o.titleStyle === "smart" && i !== first && i !== last && !force && !inHyphen && SMALL.has(lower)) return lower;
          return lower.charAt(0).toUpperCase() + lower.slice(1);
        })
        .join("");
    })
    .join("\n");
}

function sentenceCase(s: string, o: CaseOpts): string {
  const parts = s.split(/(\p{L}[\p{L}\p{N}'\u2019]*)/u);
  let start = true;
  return parts
    .map((p) => {
      if (!/^\p{L}/u.test(p)) {
        if (/[.!?]\s*$/.test(p) || /[.!?]["')\]]*\s+$/.test(p) || /\n/.test(p)) start = true;
        return p;
      }
      let out: string;
      if (o.keepCaps && isCaps(p)) out = p;
      else {
        const lower = p.toLowerCase();
        out = start || lower === "i" || /^i['\u2019]/.test(lower) ? lower.charAt(0).toUpperCase() + lower.slice(1) : lower;
      }
      start = false;
      return out;
    })
    .join("");
}

export function convertCase(s: string, mode: CaseMode, o: CaseOpts = DEFAULT_OPTS): string {
  if (mode === "lower") return o.locale ? s.toLocaleLowerCase(o.locale) : s.toLowerCase();
  if (mode === "upper") return o.locale ? s.toLocaleUpperCase(o.locale) : s.toUpperCase();
  if (mode === "title") return titleCase(s, o);
  if (mode === "sentence") return sentenceCase(s, o);
  if (o.perLine) return s.split("\n").map((l) => ident(l, mode, o)).join("\n");
  return ident(s, mode, o);
}
