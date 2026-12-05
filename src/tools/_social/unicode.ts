// Unicode "font" styles: one mapping helper used by all the fancy-text tools.
// Every map is built from code points so no exotic characters live in this source file.

type Map = Record<string, string>;
const cp = (n: number) => String.fromCodePoint(n);
const UP = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const LO = "abcdefghijklmnopqrstuvwxyz";
const DIG = "0123456789";

/** Mathematical Alphanumeric block: upper/lower/digit starts plus holes filled from Letterlike Symbols. */
function math(upper: number, lower: number | null, digit: number | null, holes: Record<string, number> = {}): Map {
  const m: Map = {};
  for (let i = 0; i < 26; i++) {
    m[UP[i]] = cp(upper + i);
    if (lower !== null) m[LO[i]] = cp(lower + i);
  }
  if (digit !== null) for (let i = 0; i < 10; i++) m[DIG[i]] = cp(digit + i);
  for (const [k, v] of Object.entries(holes)) m[k] = cp(v);
  return m;
}

function fromList(chars: string, points: number[]): Map {
  const m: Map = {};
  [...chars].forEach((ch, i) => {
    if (points[i]) m[ch] = cp(points[i]);
  });
  return m;
}

const circled: Map = (() => {
  const m = math(0x24b6, 0x24d0, null);
  for (let i = 1; i <= 9; i++) m[String(i)] = cp(0x2460 + i - 1);
  m["0"] = cp(0x24ea);
  return m;
})();
const negCircled: Map = (() => {
  const m = math(0x1f150, null, null);
  for (let i = 0; i < 26; i++) m[LO[i]] = m[UP[i]];
  for (let i = 1; i <= 9; i++) m[String(i)] = cp(0x2776 + i - 1);
  m["0"] = cp(0x24ff);
  return m;
})();
const upperOnly = (start: number): Map => {
  const m = math(start, null, null);
  for (let i = 0; i < 26; i++) m[LO[i]] = m[UP[i]];
  return m;
};
const paren: Map = (() => {
  const m = math(0x1f110, 0x249c, null);
  for (let i = 1; i <= 9; i++) m[String(i)] = cp(0x2474 + i - 1);
  return m;
})();
const fullwidth: Map = (() => {
  const m: Map = { " ": cp(0x3000) };
  for (let c = 0x21; c <= 0x7e; c++) m[String.fromCharCode(c)] = cp(c + 0xfee0);
  return m;
})();

const SMALL_CAPS = [0x1d00, 0x299, 0x1d04, 0x1d05, 0x1d07, 0xa730, 0x262, 0x29c, 0x26a, 0x1d0a, 0x1d0b, 0x29f, 0x1d0d, 0x274, 0x1d0f, 0x1d18, 0x1eb, 0x280, 0xa731, 0x1d1b, 0x1d1c, 0x1d20, 0x1d21, 0x78, 0x28f, 0x1d22];
const smallCaps: Map = (() => {
  const m = fromList(LO, SMALL_CAPS);
  for (let i = 0; i < 26; i++) m[UP[i]] = m[LO[i]];
  return m;
})();

const SUPER_LO = [0x1d43, 0x1d47, 0x1d9c, 0x1d48, 0x1d49, 0x1da0, 0x1d4d, 0x2b0, 0x2071, 0x2b2, 0x1d4f, 0x2e1, 0x1d50, 0x207f, 0x1d52, 0x1d56, 0, 0x2b3, 0x2e2, 0x1d57, 0x1d58, 0x1d5b, 0x2b7, 0x2e3, 0x2b8, 0x1dbb];
const superscript: Map = (() => {
  const m = fromList(LO, SUPER_LO);
  for (let i = 0; i < 26; i++) if (m[LO[i]]) m[UP[i]] = m[LO[i]];
  Object.assign(m, fromList(DIG, [0x2070, 0xb9, 0xb2, 0xb3, 0x2074, 0x2075, 0x2076, 0x2077, 0x2078, 0x2079]));
  Object.assign(m, { "+": cp(0x207a), "-": cp(0x207b), "=": cp(0x207c), "(": cp(0x207d), ")": cp(0x207e) });
  return m;
})();

const FLIP_LO = [0x250, 0x71, 0x254, 0x70, 0x1dd, 0x25f, 0x183, 0x265, 0x1d09, 0x27e, 0x29e, 0x6c, 0x26f, 0x75, 0x6f, 0x64, 0x62, 0x279, 0x73, 0x287, 0x6e, 0x28c, 0x28d, 0x78, 0x28e, 0x7a];
const FLIP_UP = [0x2200, 0xa4ed, 0x186, 0xa4f7, 0x18e, 0x2132, 0x2141, 0x48, 0x49, 0xa4e9, 0xa4d8, 0xa4f6, 0x57, 0x4e, 0x4f, 0x500, 0x38c, 0xa4e4, 0x53, 0xa4d5, 0x2229, 0x39b, 0x4d, 0x58, 0x2144, 0x5a];
const flipMap: Map = (() => {
  const m = { ...fromList(LO, FLIP_LO), ...fromList(UP, FLIP_UP) };
  Object.assign(m, fromList(DIG, [0x30, 0x196, 0x1105, 0x190, 0x3123, 0x3db, 0x39, 0x3125, 0x38, 0x36]));
  Object.assign(m, {
    ".": cp(0x2d9),
    ",": "'",
    "'": ",",
    '"': cp(0x201e),
    "?": cp(0xbf),
    "!": cp(0xa1),
    "(": ")",
    ")": "(",
    "[": "]",
    "]": "[",
    "{": "}",
    "}": "{",
    "<": ">",
    ">": "<",
    _: cp(0x203e),
    "&": cp(0x214b),
    ";": cp(0x61b),
  });
  return m;
})();

const graphemes = (s: string): string[] => {
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    const seg = new Intl.Segmenter(undefined, { granularity: "grapheme" });
    return Array.from(seg.segment(s), (x) => x.segment);
  }
  return Array.from(s);
};

const mapWith = (m: Map) => (s: string) => Array.from(s, (ch) => m[ch] ?? ch).join("");
/** Add a combining mark after every visible character (skips line breaks). */
const combine = (mark: number) => (s: string) =>
  graphemes(s)
    .map((g) => (g === "\n" || g === "\r" ? g : g + cp(mark)))
    .join("");
const flip = (s: string) =>
  s
    .split("\n")
    .reverse()
    .map((line) => graphemes(line).reverse().map((g) => flipMap[g] ?? g).join(""))
    .join("\n");
const reverse = (s: string) =>
  s
    .split("\n")
    .map((line) => graphemes(line).reverse().join(""))
    .join("\n");

export type StyleId =
  | "bold"
  | "italic"
  | "boldItalic"
  | "sans"
  | "sansBold"
  | "sansItalic"
  | "sansBoldItalic"
  | "script"
  | "boldScript"
  | "fraktur"
  | "boldFraktur"
  | "doubleStruck"
  | "monospace"
  | "fullwidth"
  | "circled"
  | "negCircled"
  | "squared"
  | "negSquared"
  | "parenthesized"
  | "smallCaps"
  | "superscript"
  | "upsideDown"
  | "reversed"
  | "strike"
  | "slash"
  | "underline"
  | "doubleUnderline"
  | "overline"
  | "wavy"
  | "crossAbove";

export const STYLES: Record<StyleId, (s: string) => string> = {
  bold: mapWith(math(0x1d400, 0x1d41a, 0x1d7ce)),
  italic: mapWith(math(0x1d434, 0x1d44e, null, { h: 0x210e })),
  boldItalic: mapWith(math(0x1d468, 0x1d482, 0x1d7ce)),
  sans: mapWith(math(0x1d5a0, 0x1d5ba, 0x1d7e2)),
  sansBold: mapWith(math(0x1d5d4, 0x1d5ee, 0x1d7ec)),
  sansItalic: mapWith(math(0x1d608, 0x1d622, null)),
  sansBoldItalic: mapWith(math(0x1d63c, 0x1d656, 0x1d7ec)),
  script: mapWith(math(0x1d49c, 0x1d4b6, null, { B: 0x212c, E: 0x2130, F: 0x2131, H: 0x210b, I: 0x2110, L: 0x2112, M: 0x2133, R: 0x211b, e: 0x212f, g: 0x210a, o: 0x2134 })),
  boldScript: mapWith(math(0x1d4d0, 0x1d4ea, 0x1d7ce)),
  fraktur: mapWith(math(0x1d504, 0x1d51e, null, { C: 0x212d, H: 0x210c, I: 0x2111, R: 0x211c, Z: 0x2128 })),
  boldFraktur: mapWith(math(0x1d56c, 0x1d586, 0x1d7ce)),
  doubleStruck: mapWith(math(0x1d538, 0x1d552, 0x1d7d8, { C: 0x2102, H: 0x210d, N: 0x2115, P: 0x2119, Q: 0x211a, R: 0x211d, Z: 0x2124 })),
  monospace: mapWith(math(0x1d670, 0x1d68a, 0x1d7f6)),
  fullwidth: mapWith(fullwidth),
  circled: mapWith(circled),
  negCircled: mapWith(negCircled),
  squared: mapWith(upperOnly(0x1f130)),
  negSquared: mapWith(upperOnly(0x1f170)),
  parenthesized: mapWith(paren),
  smallCaps: mapWith(smallCaps),
  superscript: mapWith(superscript),
  upsideDown: flip,
  reversed: reverse,
  strike: combine(0x336),
  slash: combine(0x338),
  underline: combine(0x332),
  doubleUnderline: combine(0x333),
  overline: combine(0x305),
  wavy: combine(0x330),
  crossAbove: combine(0x33d),
};

export const ALL_STYLES = Object.keys(STYLES) as StyleId[];

/** Best-effort reverse mapping back to plain ASCII (for "decode fancy text"). */
let plainMap: Map | null = null;
export function toPlain(s: string): string {
  if (!plainMap) {
    plainMap = {};
    const sample = UP + LO + DIG;
    for (const id of ALL_STYLES) {
      if (["upsideDown", "reversed", "strike", "slash", "underline", "doubleUnderline", "overline", "wavy", "crossAbove", "smallCaps", "superscript"].includes(id)) continue;
      const f = STYLES[id];
      for (const ch of sample) {
        const out = f(ch);
        if (out !== ch && !(out in plainMap)) plainMap[out] = ch;
      }
    }
    for (const ch of LO) {
      const sc = STYLES.smallCaps(ch);
      if (sc !== ch) plainMap[sc] = ch;
    }
    plainMap[cp(0x3000)] = " ";
  }
  return Array.from(s.replace(/\p{M}/gu, ""), (ch) => plainMap![ch] ?? ch).join("");
}
