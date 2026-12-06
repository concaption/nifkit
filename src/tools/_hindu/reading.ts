// Latin reading of Devanagari text. Sanskrit keeps every inherent "a" (devanagariToLatin as is). Hindi and Awadhi
// drop the inherent "a" at the end of a word of two or more syllables (राम -> rām, जय -> jay), which covers most
// of the difference; medial schwa deletion is not attempted. Display aid, not a scholarly transliteration.
import { devanagariToLatin } from "../_faith/translit";

const CONS = /[क-हक़-य़]़?$/;
const SIGN = /[ा-ौॢॣँ-ः्]/;
const AKSHARA = /[ऄ-औक-हक़-ॡ](?:़)?(?:्[क-ह](?:़)?)*[ा-ौॢॣ]?/g;

/** Add a virama to a word-final bare consonant when the word has two or more aksharas. */
export function deleteFinalSchwa(s: string) {
  return s.replace(/[\u0900-\u0963\u0966-\u097F]+/g, (w) => {
    if (!CONS.test(w) || SIGN.test(w.slice(-1))) return w;
    const n = (w.match(AKSHARA) ?? []).length;
    return n >= 2 ? w + "्" : w;
  });
}

export const hindiToLatin = (s: string) => devanagariToLatin(deleteFinalSchwa(s)).replace(/\.\./g, "||").replace(/\./g, "|");
export const sanskritToLatin = (s: string) => devanagariToLatin(s).replace(/\.\./g, "||").replace(/\./g, "|");
