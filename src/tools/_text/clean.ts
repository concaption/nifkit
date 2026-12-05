// Character-level cleanups shared by smart-quotes, text-cleaner and fancy-to-plain-text.

export function straightQuotes(s: string) {
  return s
    .replace(/[\u2018\u2019\u201A\u201B\u2032\u0060\u00B4\uFF07]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F\u2033\u00AB\u00BB\uFF02\u301D\u301E]/g, '"');
}

export function straightDashes(s: string) {
  return s.replace(/[\u2012\u2013\u2014\u2015\u2212\uFE58\uFE63\uFF0D]/g, "-");
}

export function straightEllipsis(s: string) {
  return s.replace(/\u2026/g, "...");
}

/** Straight to typographic quotes (English rules: apostrophes, opening after space/bracket). */
export function curlyQuotes(s: string) {
  return s
    .replace(/(^|[\s([{\u2014\u2013-])"/g, "$1\u201C")
    .replace(/"/g, "\u201D")
    .replace(/(\p{L})'(\p{L})/gu, "$1\u2019$2")
    .replace(/(^|[\s([{\u2014\u2013-])'/g, "$1\u2018")
    .replace(/'/g, "\u2019");
}

export const INVISIBLE = /[\u200B-\u200D\u2060\uFEFF\u00AD\u180E\u2061-\u2064\u202A-\u202E\u2066-\u2069]/g;
export const SPACES = /[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/g;
export const EMOJI = /(?:\p{Extended_Pictographic}|\p{Regional_Indicator})(?:\uFE0F|\u200D(?:\p{Extended_Pictographic})|[\u{1F3FB}-\u{1F3FF}])*/gu;

/** Styled letters that NFKC does not fold (all non-ASCII, so plain text is never changed). */
const EXTRA: Record<string, string> = {};
const pair = (from: string, to: string, into: Record<string, string>) => [...from].forEach((ch, i) => (into[ch] = [...to][i]));
pair("ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀꜱᴛᴜᴠᴡʏᴢ", "abcdefghijklmnopqrstuvwyz", EXTRA);
for (let i = 0; i < 26; i++) {
  EXTRA[String.fromCodePoint(0x1f150 + i)] = String.fromCharCode(65 + i); // negative circled
  EXTRA[String.fromCodePoint(0x1f170 + i)] = String.fromCharCode(65 + i); // negative squared
  EXTRA[String.fromCodePoint(0x1f1e6 + i)] = String.fromCharCode(65 + i); // regional indicators
}

/** Upside-down text map (applied only when flipped text is detected and the option is on). */
const FLIP: Record<string, string> = {};
pair("ɐqɔpǝɟƃɥᴉɾʞlɯuodbɹsʇnʌʍxʎz", "abcdefghijklmnopqrstuvwxyz", FLIP);
pair("∀ꓭƆꓷƎℲ⅁HIſꓘ˥WNOԀꝹꓤSꓕՈɅMX⅄Z", "ABCDEFGHIJKLMNOPQRSTUVWXYZ", FLIP);
pair("¿¡˙'„", "?!.,\"", FLIP);
pair("⇂ᄅƐㄣϛ9ㄥ86", "123456789", FLIP);
const FLIP_HINT = /[ɐǝɹʇʍʎɥɯɔɟƃᴉʞ∀ƎԀꓤꓕ⅄]/;

const COMBINING_STYLE = /[\u0300-\u036F\u20D0-\u20FF\u1AB0-\u1AFF\u1DC0-\u1DFF\uFE20-\uFE2F]/g;
/** Only the decorations (underline, strike, slash, enclosing marks), keeping accents like é. */
const STYLE_ONLY = /[\u0332\u0333\u0335-\u0338\u0305\u033F\u20D0-\u20FF\u1AB0-\u1AFF\uFE20-\uFE2F]/g;

/** Turn Unicode "fancy" text (bold/italic math letters, fullwidth, circled, small caps, strike-through...) into plain text. */
export function fancyToPlain(s: string, o: { combining: boolean; upsideDown: boolean; keepAccents: boolean }) {
  const flipped = o.upsideDown && FLIP_HINT.test(s);
  let out = "";
  for (const ch of s) {
    if (flipped && FLIP[ch]) out += FLIP[ch];
    else if (EXTRA[ch]) out += EXTRA[ch];
    else out += ch.normalize("NFKC");
  }
  if (o.combining) {
    out = out.normalize("NFD").replace(o.keepAccents ? STYLE_ONLY : COMBINING_STYLE, "").normalize("NFC");
  }
  if (flipped) out = out.split("\n").map((l) => [...l].reverse().join("")).reverse().join("\n");
  return out;
}
