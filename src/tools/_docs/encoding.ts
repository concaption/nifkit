// Text encoding detection and conversion with the browser's TextDecoder (WHATWG Encoding Standard).
// Detection is a heuristic: BOM, UTF-16 zero-byte pattern, strict UTF-8, then a plausibility score
// for each legacy encoding's decoded text (script mixing, case, rare letters, control characters).

export type Enc = { id: string; label: string; group: "unicode" | "western" | "central" | "cyrillic" | "other" | "cjk" };

export const ENCODINGS: Enc[] = [
  { id: "utf-8", label: "UTF-8", group: "unicode" },
  { id: "utf-16le", label: "UTF-16 LE", group: "unicode" },
  { id: "utf-16be", label: "UTF-16 BE", group: "unicode" },
  { id: "windows-1252", label: "Windows-1252 (Western)", group: "western" },
  { id: "iso-8859-15", label: "ISO-8859-15 (Western, euro)", group: "western" },
  { id: "macintosh", label: "Mac Roman", group: "western" },
  { id: "windows-1250", label: "Windows-1250 (Central European)", group: "central" },
  { id: "iso-8859-2", label: "ISO-8859-2 (Central European)", group: "central" },
  { id: "windows-1257", label: "Windows-1257 (Baltic)", group: "central" },
  { id: "windows-1254", label: "Windows-1254 (Turkish)", group: "central" },
  { id: "windows-1251", label: "Windows-1251 (Cyrillic)", group: "cyrillic" },
  { id: "koi8-r", label: "KOI8-R (Russian)", group: "cyrillic" },
  { id: "koi8-u", label: "KOI8-U (Ukrainian)", group: "cyrillic" },
  { id: "ibm866", label: "CP866 (DOS Cyrillic)", group: "cyrillic" },
  { id: "windows-1253", label: "Windows-1253 (Greek)", group: "other" },
  { id: "windows-1255", label: "Windows-1255 (Hebrew)", group: "other" },
  { id: "windows-1256", label: "Windows-1256 (Arabic)", group: "other" },
  { id: "windows-874", label: "Windows-874 (Thai)", group: "other" },
  { id: "windows-1258", label: "Windows-1258 (Vietnamese)", group: "other" },
  { id: "shift_jis", label: "Shift_JIS (Japanese)", group: "cjk" },
  { id: "euc-jp", label: "EUC-JP (Japanese)", group: "cjk" },
  { id: "gbk", label: "GBK / GB2312 (Simplified Chinese)", group: "cjk" },
  { id: "gb18030", label: "GB18030 (Chinese)", group: "cjk" },
  { id: "big5", label: "Big5 (Traditional Chinese)", group: "cjk" },
  { id: "euc-kr", label: "EUC-KR (Korean)", group: "cjk" },
];

export const encLabel = (id: string) => ENCODINGS.find((e) => e.id === id)?.label ?? id;

// Accented letters by how common they are in real text: tier 1 (Western European), tier 2 (Central European, Nordic, Turkish).
const TIER1 = new Set([..."áàâäãçéèêëíîïñóôöõúùûüßÁÀÂÄÇÉÈÊÍÓÖÚÜÑ"]);
const TIER2 = new Set([..."åæøœšžčćđłńśźżąęěřůňőűğışİĞŞŠŽČĆŁŃŚŹŻĄĘĚŘŮÆØŒÅìòýÿ"]);
// Most frequent letters of the main language of each non-Latin script. A wrong code page spreads letters evenly.
const TOP: Record<string, Set<string>> = {
  cyrillic: new Set([..."оеаинтсрвлкмОЕАИНТСРВЛКМ"]),
  greek: new Set([..."αοειτσνηυρπάέίόςΑΟΕΙΤΣΝ"]),
  hebrew: new Set([..."יוהלאמרבשת"]),
  arabic: new Set([..."اليمونرتبةعأ"]),
  thai: new Set([..."านอรกงมยลวเดทสบปคตหิีุูะัแไใโ่้ำ"]),
};
const THAI_MARK = /(^|[^\u0e01-\u0e2e\u0e31\u0e34-\u0e3a\u0e47-\u0e4e])[\u0e31\u0e34-\u0e3a\u0e47-\u0e4e]/g;

function script(ch: string): string {
  const c = ch.codePointAt(0)!;
  if (c < 0x80) return "ascii";
  if (c < 0x250) return "latin";
  if (c >= 0x1e00 && c < 0x1f00) return "latin";
  if (c >= 0x370 && c < 0x400) return "greek";
  if (c >= 0x400 && c < 0x530) return "cyrillic";
  if (c >= 0x590 && c < 0x600) return "hebrew";
  if (c >= 0x600 && c < 0x700) return "arabic";
  if (c >= 0xe00 && c < 0xe80) return "thai";
  if (c >= 0x3040 && c < 0x3100) return "kana";
  if (c >= 0xff61 && c < 0xffa0) return "halfkana";
  if (c >= 0xac00 && c < 0xd7b0) return "hangul";
  if ((c >= 0x4e00 && c < 0xa000) || (c >= 0x3400 && c < 0x4dc0)) return "han";
  return "other";
}

/** Higher is more plausible. Normalised per character. */
export function plausibility(s: string): number {
  let score = 0;
  const sample = s.length > 200_000 ? s.slice(0, 200_000) : s;
  for (const ch of sample) {
    const c = ch.codePointAt(0)!;
    if (c === 0xfffd) score -= 50;
    else if ((c < 0x20 && c !== 9 && c !== 10 && c !== 13 && c !== 12) || (c >= 0x7f && c < 0xa0)) score -= 20;
  }
  const top: Record<string, [number, number]> = {};
  for (const m of sample.matchAll(/[\p{L}\p{M}]+/gu)) {
    const w = m[0];
    const chars = [...w];
    const scripts = new Set(chars.map(script));
    const nonAscii = chars.filter((x) => x.codePointAt(0)! >= 0x80);
    if (!nonAscii.length) continue;
    const kinds = [...scripts].filter((k) => k !== "ascii");
    const cjk = kinds.every((k) => k === "han" || k === "kana" || k === "hangul");
    if (kinds.length > 1 && !cjk) score -= 10 * nonAscii.length;
    else if (scripts.has("ascii") && kinds[0] !== "latin") score -= (cjk ? 4 : 8) * nonAscii.length;
    else if (kinds[0] === "latin") {
      const t1 = nonAscii.filter((x) => TIER1.has(x)).length;
      const t2 = nonAscii.filter((x) => TIER2.has(x)).length;
      const ratio = nonAscii.length / chars.length;
      // Whole words of accented letters ("Ïðèâåò") are a Cyrillic or Greek text read as Latin.
      if (ratio > 0.85 && chars.length > 3) score -= 5 * nonAscii.length;
      else score += t1 * 2 + t2 - (nonAscii.length - t1 - t2) * 2;
    } else if (kinds[0] === "halfkana") score -= 3 * nonAscii.length;
    else if (kinds[0] === "kana") score += 3 * nonAscii.length;
    // Korean puts spaces between short words; Chinese read as Korean gives long Hangul runs.
    else if (kinds.length === 1 && kinds[0] === "hangul") score += (chars.length <= 6 ? 3 : 1) * nonAscii.length;
    else if (cjk) score += 2 * nonAscii.length;
    else {
      score += nonAscii.length;
      const k = kinds[0];
      if (TOP[k]) {
        const e = (top[k] ??= [0, 0]);
        e[0] += nonAscii.filter((x) => TOP[k].has(x)).length;
        e[1] += nonAscii.length;
      }
    }
    // Position rules: Russian words never start with ь ъ ы; Hebrew final forms only end a word.
    if (/^[ьъыЬЪЫ]/.test(w)) score -= 6;
    if (/[ךםןףץ]$/.test(w)) score += 4;
    if (/[ךםןףץ]./.test(w)) score -= 6;
    // Capital letters inside a lowercase word: typical of a wrong Cyrillic code page.
    if (/\p{Ll}\p{Lu}/u.test(w) && !/^\p{Lu}*$/u.test(w)) score -= 3 * Math.min(4, (w.match(/\p{Ll}\p{Lu}/gu) ?? []).length);
  }
  for (const [, [hit, all]] of Object.entries(top)) score += (hit / all - 0.45) * 4 * all;
  score -= 5 * (sample.match(THAI_MARK) ?? []).length;
  // Symbols glued to letters ("Ã©", "Â±") are mojibake.
  score -= 3 * (sample.match(/\p{L}[¤¦§¨©ª«¬®¯°±²³´µ¶·¸¹º»¼½¾¿×÷]|[¤¦§¨©ª«¬®¯°±²³´µ¶·¸¹º»¼½¾¿×÷]\p{L}/gu) ?? []).length;
  return score / Math.max(1, sample.length);
}

export type Detection = { id: string; bom: boolean; confidence: "certain" | "high" | "guess"; ranked: { id: string; score: number }[] };

export function detect(bytes: Uint8Array): Detection {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return { id: "utf-8", bom: true, confidence: "certain", ranked: [] };
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return { id: "utf-16le", bom: true, confidence: "certain", ranked: [] };
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return { id: "utf-16be", bom: true, confidence: "certain", ranked: [] };
  const n = Math.min(bytes.length, 65536);
  let evenZero = 0,
    oddZero = 0;
  for (let i = 0; i < n; i++) if (bytes[i] === 0) i % 2 ? oddZero++ : evenZero++;
  if (n > 3 && (evenZero + oddZero) / n > 0.2) return { id: oddZero > evenZero ? "utf-16le" : "utf-16be", bom: false, confidence: "high", ranked: [] };
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    return { id: "utf-8", bom: false, confidence: "high", ranked: [] };
  } catch {
    /* not UTF-8 */
  }
  const sample = bytes.length > 262144 ? bytes.subarray(0, 262144) : bytes;
  const ranked = ENCODINGS.filter((e) => e.group !== "unicode" && e.id !== "gb18030" && e.id !== "iso-8859-15" && e.id !== "iso-8859-2" && e.id !== "koi8-u")
    .map((e, i) => {
      let s: string;
      try {
        s = new TextDecoder(e.id).decode(sample);
      } catch {
        return { id: e.id, score: -Infinity };
      }
      // Earlier (more common) encodings win ties.
      return { id: e.id, score: plausibility(s) - i * 1e-4 };
    })
    .sort((a, b) => b.score - a.score);
  const gap = ranked.length > 1 ? ranked[0].score - ranked[1].score : 1;
  return { id: ranked[0].id, bom: false, confidence: gap > 0.05 ? "high" : "guess", ranked };
}

export function decode(bytes: Uint8Array, id: string): string {
  return new TextDecoder(id, { ignoreBOM: false }).decode(bytes);
}

const reverse = new Map<string, Map<string, number[]>>();

/** char -> bytes for a legacy encoding, built by decoding every byte (pair). Cached. */
function table(id: string): Map<string, number[]> {
  const hit = reverse.get(id);
  if (hit) return hit;
  const map = new Map<string, number[]>();
  const dec = new TextDecoder(id);
  const group = ENCODINGS.find((e) => e.id === id)?.group;
  for (let b = 0; b < 256; b++) {
    const ch = dec.decode(new Uint8Array([b]));
    if (ch.length === 1 && ch !== "\ufffd" && !map.has(ch)) map.set(ch, [b]);
  }
  if (group === "cjk") {
    const pair = new Uint8Array(2);
    for (let l = 0x81; l <= 0xfe; l++)
      for (let t = 0x40; t <= 0xfe; t++) {
        pair[0] = l;
        pair[1] = t;
        const ch = dec.decode(pair);
        if (ch.length >= 1 && ch.length <= 2 && !ch.includes("\ufffd") && [...ch].length === 1 && !map.has(ch)) map.set(ch, [l, t]);
      }
  }
  reverse.set(id, map);
  return map;
}

export type Target = "utf-8" | "utf-8-bom" | "utf-16le" | "utf-16be" | string;

export function encode(text: string, target: Target): { bytes: Uint8Array; unmappable: number } {
  if (target === "utf-8" || target === "utf-8-bom") {
    const body = new TextEncoder().encode(text);
    if (target === "utf-8") return { bytes: body, unmappable: 0 };
    const out = new Uint8Array(body.length + 3);
    out.set([0xef, 0xbb, 0xbf]);
    out.set(body, 3);
    return { bytes: out, unmappable: 0 };
  }
  if (target === "utf-16le" || target === "utf-16be") {
    const out = new Uint8Array(2 + text.length * 2);
    const le = target === "utf-16le";
    out.set(le ? [0xff, 0xfe] : [0xfe, 0xff]);
    for (let i = 0; i < text.length; i++) {
      const u = text.charCodeAt(i);
      out[2 + i * 2] = le ? u & 0xff : u >> 8;
      out[3 + i * 2] = le ? u >> 8 : u & 0xff;
    }
    return { bytes: out, unmappable: 0 };
  }
  const map = table(target);
  const out: number[] = [];
  let unmappable = 0;
  for (const ch of text) {
    const b = map.get(ch);
    if (b) out.push(...b);
    else {
      unmappable++;
      out.push(0x3f);
    }
  }
  return { bytes: Uint8Array.from(out), unmappable };
}

export function setLineEndings(s: string, le: "keep" | "lf" | "crlf" | "cr") {
  if (le === "keep") return s;
  const n = s.replace(/\r\n?/g, "\n");
  return le === "lf" ? n : n.replace(/\n/g, le === "crlf" ? "\r\n" : "\r");
}
