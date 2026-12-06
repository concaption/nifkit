// Script helpers for the faith tools. Pure functions, no dependencies. Algorithmic (rule-based), so they
// are good for display and search, not a substitute for a scholarly edition's transliteration.
//
//   devanagariToLatin("गायत्री मन्त्र")            // "gāyatrī mantra"   (IAST)
//   devanagariToLatin("ॐ", "iso")                  // "ōṁ"               (ISO 15919)
//   gurmukhiToLatin("ਸਤਿ ਨਾਮੁ")                     // "sati nāmu"
//   gurmukhiToShahmukhi("ਸਤਿ ਨਾਮੁ")                 // approximate Shahmukhi (Perso-Arabic) spelling
//   stripNiqqud("בְּרֵאשִׁית")                        // "בראשית"
//   hebrewNumeral(5787)                            // "תשפ״ז" (thousands omitted by default, as in dates)
//   gematria("שלום")                               // 376 (standard); methods: "standard" | "gadol" | "ordinal" | "katan"

// ---- Devanagari ----

const DEV_CONS: Record<string, [string, string]> = {
  क: ["k", "k"], ख: ["kh", "kh"], ग: ["g", "g"], घ: ["gh", "gh"], ङ: ["ṅ", "ṅ"],
  च: ["c", "c"], छ: ["ch", "ch"], ज: ["j", "j"], झ: ["jh", "jh"], ञ: ["ñ", "ñ"],
  ट: ["ṭ", "ṭ"], ठ: ["ṭh", "ṭh"], ड: ["ḍ", "ḍ"], ढ: ["ḍh", "ḍh"], ण: ["ṇ", "ṇ"],
  त: ["t", "t"], थ: ["th", "th"], द: ["d", "d"], ध: ["dh", "dh"], न: ["n", "n"],
  प: ["p", "p"], फ: ["ph", "ph"], ब: ["b", "b"], भ: ["bh", "bh"], म: ["m", "m"],
  य: ["y", "y"], र: ["r", "r"], ल: ["l", "l"], व: ["v", "v"], ळ: ["ḷ", "ḷ"],
  श: ["ś", "ś"], ष: ["ṣ", "ṣ"], स: ["s", "s"], ह: ["h", "h"],
};
// Consonant + nukta (U+093C) and the precomposed forms.
const DEV_NUKTA: Record<string, string> = { क: "q", ख: "k͟h", ग: "ġ", ज: "z", फ: "f", ड: "ṛ", ढ: "ṛh", य: "ẏ", "क़": "q", "ख़": "k͟h", "ग़": "ġ", "ज़": "z", "फ़": "f", "ड़": "ṛ", "ढ़": "ṛh", "य़": "ẏ" };
const DEV_VOWEL: Record<string, [string, string]> = {
  अ: ["a", "a"], आ: ["ā", "ā"], इ: ["i", "i"], ई: ["ī", "ī"], उ: ["u", "u"], ऊ: ["ū", "ū"], ऋ: ["ṛ", "r̥"], ॠ: ["ṝ", "r̥̄"], ऌ: ["ḷ", "l̥"],
  ए: ["e", "ē"], ऐ: ["ai", "ai"], ओ: ["o", "ō"], औ: ["au", "au"], ऍ: ["ê", "ê"], ऑ: ["ô", "ô"], ऎ: ["e", "e"], ऒ: ["o", "o"],
};
const DEV_SIGN: Record<string, [string, string]> = {
  "ा": ["ā", "ā"], "ि": ["i", "i"], "ी": ["ī", "ī"], "ु": ["u", "u"], "ू": ["ū", "ū"], "ृ": ["ṛ", "r̥"], "ॄ": ["ṝ", "r̥̄"], "ॢ": ["ḷ", "l̥"],
  "े": ["e", "ē"], "ै": ["ai", "ai"], "ो": ["o", "ō"], "ौ": ["au", "au"], "ॅ": ["ê", "ê"], "ॉ": ["ô", "ô"], "ॆ": ["e", "e"], "ॊ": ["o", "o"],
};
const DEV_MARK: Record<string, [string, string]> = { "ं": ["ṃ", "ṁ"], "ः": ["ḥ", "ḥ"], "ँ": ["m̐", "m̐"], ऽ: ["'", "'"], "।": [".", "."], "॥": ["..", ".."], ॐ: ["oṃ", "ōṁ"] };
const VIRAMA = "्";
const NUKTA = "़";

/** Devanagari to Latin: "iast" (default) or "iso" (ISO 15919). Keeps the inherent "a" (Sanskrit reading). */
export function devanagariToLatin(s: string, scheme: "iast" | "iso" = "iast") {
  const k = scheme === "iso" ? 1 : 0;
  const chars = [...s.normalize("NFC")];
  let out = "";
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const code = ch.codePointAt(0)!;
    if (code >= 0x966 && code <= 0x96f) {
      out += String(code - 0x966);
      continue;
    }
    let cons: string | undefined;
    if (DEV_CONS[ch] || DEV_NUKTA[ch]) {
      if (chars[i + 1] === NUKTA && DEV_NUKTA[ch]) {
        cons = DEV_NUKTA[ch];
        i++;
      } else cons = DEV_NUKTA[ch] && !DEV_CONS[ch] ? DEV_NUKTA[ch] : DEV_CONS[ch][k];
      const next = chars[i + 1];
      if (next === VIRAMA) {
        out += cons;
        i++;
      } else if (next && DEV_SIGN[next]) {
        out += cons + DEV_SIGN[next][k];
        i++;
      } else out += cons + "a";
      continue;
    }
    if (DEV_VOWEL[ch]) out += DEV_VOWEL[ch][k];
    else if (DEV_MARK[ch]) out += DEV_MARK[ch][k];
    else if (DEV_SIGN[ch]) out += DEV_SIGN[ch][k];
    else if (ch !== NUKTA && ch !== VIRAMA) out += ch;
  }
  return out;
}

// ---- Gurmukhi ----

const GUR_CONS: Record<string, [string, string]> = {
  ਕ: ["k", "ک"], ਖ: ["kh", "کھ"], ਗ: ["g", "گ"], ਘ: ["gh", "گھ"], ਙ: ["ṅ", "ن"],
  ਚ: ["c", "چ"], ਛ: ["ch", "چھ"], ਜ: ["j", "ج"], ਝ: ["jh", "جھ"], ਞ: ["ñ", "ن"],
  ਟ: ["ṭ", "ٹ"], ਠ: ["ṭh", "ٹھ"], ਡ: ["ḍ", "ڈ"], ਢ: ["ḍh", "ڈھ"], ਣ: ["ṇ", "ݨ"],
  ਤ: ["t", "ت"], ਥ: ["th", "تھ"], ਦ: ["d", "د"], ਧ: ["dh", "دھ"], ਨ: ["n", "ن"],
  ਪ: ["p", "پ"], ਫ: ["ph", "پھ"], ਬ: ["b", "ب"], ਭ: ["bh", "بھ"], ਮ: ["m", "م"],
  ਯ: ["y", "ی"], ਰ: ["r", "ر"], ਲ: ["l", "ل"], ਵ: ["v", "و"], ੜ: ["ṛ", "ڑ"], ਸ: ["s", "س"], ਹ: ["h", "ہ"],
  ਸ਼: ["sh", "ش"], ਖ਼: ["ḳh", "خ"], ਗ਼: ["ġ", "غ"], ਜ਼: ["z", "ز"], ਫ਼: ["f", "ف"], ਲ਼: ["ḷ", "ل"],
};
const GUR_NUKTA: Record<string, string> = { ਸ: "ਸ਼", ਖ: "ਖ਼", ਗ: "ਗ਼", ਜ: "ਜ਼", ਫ: "ਫ਼", ਲ: "ਲ਼" };
const GUR_VOWEL: Record<string, [string, string]> = { ਅ: ["a", "ا"], ਆ: ["ā", "آ"], ਇ: ["i", "ا"], ਈ: ["ī", "ای"], ਉ: ["u", "ا"], ਊ: ["ū", "او"], ਏ: ["e", "اے"], ਐ: ["ai", "اے"], ਓ: ["o", "او"], ਔ: ["au", "او"] };
const GUR_SIGN: Record<string, [string, string]> = { "ਾ": ["ā", "ا"], "ਿ": ["i", ""], "ੀ": ["ī", "ی"], "ੁ": ["u", ""], "ੂ": ["ū", "و"], "ੇ": ["e", "ے"], "ੈ": ["ai", "ے"], "ੋ": ["o", "و"], "ੌ": ["au", "و"] };
const GUR_NASAL = new Set(["ਂ", "ੰ"]);
const ADDAK = "ੱ";
const GUR_VIRAMA = "੍";
const GUR_NUKTA_MARK = "਼";

function gurmukhi(s: string, k: 0 | 1, finalA: boolean) {
  const chars = [...s.normalize("NFC")];
  const out: string[] = [];
  let pendingDouble = false;
  for (let i = 0; i < chars.length; i++) {
    let ch = chars[i];
    const code = ch.codePointAt(0)!;
    if (code >= 0xa66 && code <= 0xa6f) {
      out.push(k ? String.fromCodePoint(0x6f0 + code - 0xa66) : String(code - 0xa66));
      continue;
    }
    if (ch === "ੴ") {
      out.push(k ? "اک اونکار" : "ik oaṅkār");
      continue;
    }
    if (ch === ADDAK) {
      pendingDouble = true;
      continue;
    }
    if (chars[i + 1] === GUR_NUKTA_MARK && GUR_NUKTA[ch]) {
      ch = GUR_NUKTA[ch];
      i++;
    }
    if (GUR_CONS[ch]) {
      const c = GUR_CONS[ch][k];
      let syl = k ? c + (pendingDouble ? "ّ" : "") : (pendingDouble ? c[0] : "") + c;
      pendingDouble = false;
      const next = chars[i + 1];
      const atEnd = !next || /[\s.,;:!?।॥]/.test(next);
      if (next === GUR_VIRAMA) {
        i++;
      } else if (next && GUR_SIGN[next]) {
        let v = GUR_SIGN[next][k];
        // Shahmukhi: ے only at the end of a word, ی inside it.
        if (k && v === "ے" && chars[i + 2] && !/\s/.test(chars[i + 2])) v = "ی";
        syl += v;
        i++;
      } else if (!k && (!atEnd || finalA) && !GUR_NASAL.has(next ?? "")) syl += "a";
      else if (!k && GUR_NASAL.has(next ?? "")) syl += "a";
      out.push(syl);
      continue;
    }
    if (GUR_VOWEL[ch]) out.push(GUR_VOWEL[ch][k]);
    else if (GUR_SIGN[ch]) out.push(GUR_SIGN[ch][k]);
    else if (GUR_NASAL.has(ch)) {
      const atEnd = !chars[i + 1] || /\s/.test(chars[i + 1]);
      out.push(k ? (atEnd ? "ں" : "ن") : "ṃ");
    } else if (ch === "ਃ") out.push(k ? "ہ" : "ḥ");
    else if (ch === "।") out.push(k ? "۔" : ".");
    else if (ch === "॥") out.push(k ? "۔۔" : "..");
    else if (ch !== GUR_VIRAMA && ch !== GUR_NUKTA_MARK) out.push(ch);
  }
  return out.join("");
}

/** Gurmukhi to Latin. The inherent "a" is dropped at the end of a word unless `finalA` (Punjabi reading). */
export const gurmukhiToLatin = (s: string, finalA = false) => gurmukhi(s, 0, finalA);
/** Gurmukhi to Shahmukhi (Perso-Arabic). Approximate: short vowels are not written, as in normal Shahmukhi. */
export const gurmukhiToShahmukhi = (s: string) => gurmukhi(s, 1, false);

// ---- Hebrew ----

/** Remove vowel points (niqqud) and cantillation marks, keeping letters, maqaf and sof pasuq. */
export const stripNiqqud = (s: string) => s.replace(/[֑-ְ֯-ׇֽֿׁׂׅׄ]/g, "");
/** Remove only cantillation marks (te'amim), keeping vowel points. */
export const stripCantillation = (s: string) => s.replace(/[֑-֯]/g, "");

const LETTERS: [number, string][] = [
  [400, "ת"], [300, "ש"], [200, "ר"], [100, "ק"], [90, "צ"], [80, "פ"], [70, "ע"], [60, "ס"], [50, "נ"], [40, "מ"], [30, "ל"], [20, "כ"], [10, "י"],
  [9, "ט"], [8, "ח"], [7, "ז"], [6, "ו"], [5, "ה"], [4, "ד"], [3, "ג"], [2, "ב"], [1, "א"],
];
const GERESH = "׳";
const GERSHAYIM = "״";

function letters(n: number) {
  let s = "";
  while (n >= 400) (s += "ת"), (n -= 400);
  // 15 and 16 are written 9+6 and 9+7 to avoid spelling the divine name.
  for (const [v, l] of LETTERS) {
    if (n === 15) return s + "טו";
    if (n === 16) return s + "טז";
    if (n >= v) (s += l), (n -= v);
  }
  return s;
}

/**
 * Hebrew numeral with geresh / gershayim (1-999 per group). `thousands`: also write the thousands
 * (5787 becomes ה׳תשפ״ז); by default they are omitted, as in Hebrew years (תשפ״ז).
 */
export function hebrewNumeral(n: number, o: { thousands?: boolean; punct?: boolean } = {}) {
  if (!Number.isInteger(n) || n <= 0) return "";
  const punct = o.punct ?? true;
  const k = Math.floor(n / 1000);
  const r = n % 1000;
  let s = letters(r);
  if (punct && s) s = s.length === 1 ? s + GERESH : s.slice(0, -1) + GERSHAYIM + s.slice(-1);
  if (o.thousands && k) s = letters(k) + (punct ? GERESH : "") + s;
  else if (!r && k) s = letters(k) + (punct ? GERESH : "");
  return s;
}

const VAL: Record<string, number> = { א: 1, ב: 2, ג: 3, ד: 4, ה: 5, ו: 6, ז: 7, ח: 8, ט: 9, י: 10, כ: 20, ל: 30, מ: 40, נ: 50, ס: 60, ע: 70, פ: 80, צ: 90, ק: 100, ר: 200, ש: 300, ת: 400, ך: 20, ם: 40, ן: 50, ף: 80, ץ: 90 };
const GADOL: Record<string, number> = { ך: 500, ם: 600, ן: 700, ף: 800, ץ: 900 };
const ORDER = "אבגדהוזחטיכלמנסעפצקרשת";
const FINAL_BASE: Record<string, string> = { ך: "כ", ם: "מ", ן: "נ", ף: "פ", ץ: "צ" };

export type GematriaMethod = "standard" | "gadol" | "ordinal" | "katan";

/**
 * Gematria of the Hebrew letters in a string (points and other characters ignored).
 * standard: mispar hechrechi; gadol: final letters 500-900; ordinal: mispar siduri (1-22); katan: mispar katan (units only).
 */
export function gematria(s: string, method: GematriaMethod = "standard") {
  let sum = 0;
  for (const ch of stripNiqqud(s)) {
    const v = VAL[ch];
    if (!v) continue;
    if (method === "gadol") sum += GADOL[ch] ?? v;
    else if (method === "ordinal") sum += ORDER.indexOf(FINAL_BASE[ch] ?? ch) + 1;
    else if (method === "katan") sum += v >= 100 ? v / 100 : v >= 10 ? v / 10 : v;
    else sum += v;
  }
  return sum;
}
