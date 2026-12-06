// Which fonts a document's PDF needs, and loading them on demand from pinned CDN URLs.
// Light on purpose: DocumentTool imports it statically to show the "downloads a font" note.
// Latin-1-only documents keep pdf-lib's built-in Helvetica and download nothing.

import { staleKeys } from "../../_storage/prune";

export type Family = "base" | "arabic" | "hebrew" | "devanagari" | "bengali" | "gurmukhi" | "gujarati" | "tamil" | "telugu" | "kannada" | "malayalam" | "thai" | "sc" | "jp" | "kr";
export type Weight = "reg" | "bold";

const CDN = "https://cdn.jsdelivr.net/npm/@expo-google-fonts";
/** Noto Sans static TTFs (SIL OFL) from the @expo-google-fonts packages, exact versions. Sizes in bytes (regular). */
const FONTS: Record<Family, { pkg: string; file: string; size: number; bold: boolean }> = {
  base: { pkg: "noto-sans@0.4.2", file: "NotoSans", size: 629_024, bold: true },
  arabic: { pkg: "noto-sans-arabic@0.4.3", file: "NotoSansArabic", size: 194_176, bold: true },
  hebrew: { pkg: "noto-sans-hebrew@0.4.1", file: "NotoSansHebrew", size: 48_036, bold: true },
  devanagari: { pkg: "noto-sans-devanagari@0.4.2", file: "NotoSansDevanagari", size: 217_048, bold: true },
  bengali: { pkg: "noto-sans-bengali@0.4.4", file: "NotoSansBengali", size: 141_064, bold: true },
  gurmukhi: { pkg: "noto-sans-gurmukhi@0.4.1", file: "NotoSansGurmukhi", size: 58_724, bold: true },
  gujarati: { pkg: "noto-sans-gujarati@0.4.2", file: "NotoSansGujarati", size: 175_148, bold: true },
  tamil: { pkg: "noto-sans-tamil@0.4.3", file: "NotoSansTamil", size: 78_988, bold: true },
  telugu: { pkg: "noto-sans-telugu@0.4.2", file: "NotoSansTelugu", size: 179_900, bold: true },
  kannada: { pkg: "noto-sans-kannada@0.4.3", file: "NotoSansKannada", size: 148_988, bold: true },
  malayalam: { pkg: "noto-sans-malayalam@0.4.2", file: "NotoSansMalayalam", size: 106_808, bold: true },
  thai: { pkg: "noto-sans-thai@0.4.2", file: "NotoSansThai", size: 47_484, bold: true },
  // CJK fonts are 6-11 MB each, so only the regular weight is fetched; bold is drawn as a stroked regular.
  sc: { pkg: "noto-sans-sc@0.4.4", file: "NotoSansSC", size: 10_559_284, bold: false },
  jp: { pkg: "noto-sans-jp@0.4.4", file: "NotoSansJP", size: 5_731_428, bold: false },
  kr: { pkg: "noto-sans-kr@0.4.4", file: "NotoSansKR", size: 6_191_364, bold: false },
};

/** HarfBuzz (MIT) shaper as an ES module + wasm, pinned. Needed for Arabic, Hebrew, Indic and Thai text. */
export const HARFBUZZ_URL = "https://cdn.jsdelivr.net/npm/harfbuzzjs@1.6.4/dist/index.mjs";
const HARFBUZZ_BYTES = 85_257 + 32_099 + 444_394;

/** Scripts that need a shaper (joining, reordering, marks) or bidi. */
export const COMPLEX: ReadonlySet<Family> = new Set(["arabic", "hebrew", "devanagari", "bengali", "gurmukhi", "gujarati", "tamil", "telugu", "kannada", "malayalam", "thai"]);

const EXTRA = "€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ";
/** Characters the built-in Helvetica (WinAnsi) can draw. */
export function latin1(ch: string) {
  const c = ch.codePointAt(0)!;
  return (c >= 32 && c <= 126) || (c >= 160 && c <= 255) || EXTRA.includes(ch) || ch === "\t" || ch === "\n" || ch === "\r" || c === 0x202f;
}

/**
 * The font family a code point belongs to. "base" = Latin/Greek/Cyrillic letters and symbols Noto Sans has;
 * null = a neutral character (space, digit, punctuation, mark) that joins the font of its neighbours.
 */
export function familyOf(cp: number, hasKana = false): Family | null {
  if (cp < 0x80) return (cp >= 65 && cp <= 90) || (cp >= 97 && cp <= 122) ? "base" : null;
  if (cp >= 0x0300 && cp <= 0x036f) return null;
  if (cp >= 0x0590 && cp <= 0x05ff) return "hebrew";
  if ((cp >= 0x0600 && cp <= 0x06ff) || (cp >= 0x0750 && cp <= 0x077f) || (cp >= 0x0870 && cp <= 0x08ff) || (cp >= 0xfb50 && cp <= 0xfdff) || (cp >= 0xfe70 && cp <= 0xfeff)) return cp === 0xfeff ? null : "arabic";
  if (cp >= 0xfb1d && cp <= 0xfb4f) return "hebrew";
  if ((cp >= 0x0900 && cp <= 0x097f) || (cp >= 0xa8e0 && cp <= 0xa8ff)) return "devanagari";
  if (cp >= 0x0980 && cp <= 0x09ff) return "bengali";
  if (cp >= 0x0a00 && cp <= 0x0a7f) return "gurmukhi";
  if (cp >= 0x0a80 && cp <= 0x0aff) return "gujarati";
  if (cp >= 0x0b80 && cp <= 0x0bff) return "tamil";
  if (cp >= 0x0c00 && cp <= 0x0c7f) return "telugu";
  if (cp >= 0x0c80 && cp <= 0x0cff) return "kannada";
  if (cp >= 0x0d00 && cp <= 0x0d7f) return "malayalam";
  if (cp >= 0x0e00 && cp <= 0x0e7f) return "thai";
  if ((cp >= 0x1100 && cp <= 0x11ff) || (cp >= 0x3130 && cp <= 0x318f) || (cp >= 0xac00 && cp <= 0xd7af)) return "kr";
  if ((cp >= 0x3040 && cp <= 0x30ff) || (cp >= 0x31f0 && cp <= 0x31ff) || (cp >= 0xff66 && cp <= 0xff9f)) return "jp";
  if ((cp >= 0x2e80 && cp <= 0x2fdf) || (cp >= 0x3000 && cp <= 0x303f) || (cp >= 0x3400 && cp <= 0x4dbf) || (cp >= 0x4e00 && cp <= 0x9fff) || (cp >= 0xf900 && cp <= 0xfaff) || (cp >= 0xff00 && cp <= 0xffef) || (cp >= 0x20000 && cp <= 0x3134f))
    return hasKana ? "jp" : "sc";
  if (cp >= 0x2000 && cp <= 0x206f) return null; // general punctuation, ZWJ/ZWNJ, bidi marks
  return /\p{L}/u.test(String.fromCodePoint(cp)) ? "base" : null;
}

export const hasKana = (text: string) => /[぀-ヿㇰ-ㇿ]/.test(text);

export type FontPlan = { families: Family[]; complex: boolean; bytes: number };

/** Fonts needed to draw `text`, or null when the built-in Helvetica covers it all. */
export function fontPlan(text: string): FontPlan | null {
  if ([...text].every(latin1)) return null;
  const kana = hasKana(text);
  const fams = new Set<Family>(["base"]);
  for (const ch of text) {
    const f = familyOf(ch.codePointAt(0)!, kana);
    if (f) fams.add(f);
  }
  const families = [...fams];
  const complex = families.some((f) => COMPLEX.has(f));
  const bytes = families.reduce((a, f) => a + FONTS[f].size * (FONTS[f].bold ? 2 : 1), 0) + (complex ? HARFBUZZ_BYTES : 0);
  return { families, complex, bytes };
}

export function fontUrl(f: Family, w: Weight): string {
  const d = FONTS[f];
  const style = w === "bold" && d.bold ? "700Bold" : "400Regular";
  return `${CDN}/${d.pkg}/${style}/${d.file}_${style}.ttf`;
}
export const hasBold = (f: Family) => FONTS[f].bold;

export function planUrls(p: FontPlan): string[] {
  return p.families.flatMap((f) => (hasBold(f) ? [fontUrl(f, "reg"), fontUrl(f, "bold")] : [fontUrl(f, "reg")]));
}

const CACHE = "nifkit-fonts-v1";

/** True when every font of the plan is already in this browser's font cache. */
export async function planCached(p: FontPlan): Promise<boolean> {
  try {
    const c = await caches.open(CACHE);
    for (const u of planUrls(p)) if (!(await c.match(u))) return false;
    return true;
  } catch {
    return false;
  }
}

/** Font bytes, from the Cache API when present, else fetched once and stored. */
export async function fetchFont(url: string): Promise<Uint8Array> {
  let c: Cache | null = null;
  try {
    c = await caches.open(CACHE);
    const hit = await c.match(url);
    if (hit) return new Uint8Array(await hit.arrayBuffer());
  } catch {
    c = null;
  }
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Font download failed (HTTP ${res.status})`);
  const buf = await res.arrayBuffer();
  try {
    await c?.put(url, new Response(buf, { headers: { "content-type": "font/ttf" } }));
    if (c) await pruneFonts(c);
  } catch {
    /* quota: works without the cache */
  }
  return new Uint8Array(buf);
}

/** Remove fonts of earlier pinned package versions (their URLs differ), so a version bump does not keep two copies. */
async function pruneFonts(c: Cache) {
  const keep = (Object.keys(FONTS) as Family[]).flatMap((f) => [fontUrl(f, "reg"), fontUrl(f, "bold")]);
  for (const url of staleKeys((await c.keys()).map((r) => r.url), keep)) await c.delete(url);
}

/** Where fonts and the shaper come from. The browser uses the CDN; tests pass local files. */
export type FontSource = {
  font(f: Family, w: Weight): Promise<Uint8Array>;
  /** The harfbuzzjs module, or null when it cannot load (then a simpler built-in shaper is used). */
  harfbuzz(): Promise<HarfBuzz | null>;
};

let hbMod: Promise<HarfBuzz | null> | null = null;
export const browserSource: FontSource = {
  font: (f, w) => fetchFont(fontUrl(f, w)),
  harfbuzz: () =>
    (hbMod ??= (import(/* webpackIgnore: true */ HARFBUZZ_URL as string) as Promise<HarfBuzz>).catch(() => {
      hbMod = null;
      return null;
    })),
};

// Minimal types for the parts of harfbuzzjs 1.6 used here.
export type HbFont = object;
export type HbBuffer = {
  addText(text: string): void;
  setDirection(dir: number): void;
  guessSegmentProperties(): void;
  getGlyphInfos(): { codepoint: number; cluster: number }[];
  getGlyphPositions(): { xAdvance: number; yAdvance: number; xOffset: number; yOffset: number }[];
};
export type HarfBuzz = {
  Blob: new (data: Uint8Array | ArrayBuffer) => object;
  Face: new (blob: object, index?: number) => { upem: number };
  Font: new (face: object) => HbFont;
  Buffer: new () => HbBuffer;
  Direction: { LTR: number; RTL: number };
  shape(font: HbFont, buffer: HbBuffer): void;
};
