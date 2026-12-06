// Phonetic Latin to Gurmukhi typing for the gurmukhi-transliterator tool. Case matters: capitals mark
// retroflex letters (T D N R L) and a few signs. Consonants are written without a vowel sign for the
// inherent "a" (as Gurmukhi does); a vowel typed after a consonant becomes a matra, anywhere else the
// independent vowel letter (on ੳ ਅ ੲ).
//
//   latinToGurmukhi("satinaam")        // "ਸਤਿਨਾਮ"
//   latinToGurmukhi("vaahiguru")       // "ਵਾਹਿਗੁਰੁ"
//   latinToGurmukhi("<> sat")          // "ੴ ਸਤ"

export const CONS: [string, string][] = [
  ["chh", "ਛ"], ["kh", "ਖ"], ["gh", "ਘ"], ["Ng", "ਙ"], ["ch", "ਚ"], ["jh", "ਝ"], ["Nj", "ਞ"], ["Th", "ਠ"], ["Dh", "ਢ"], ["th", "ਥ"], ["dh", "ਧ"], ["ph", "ਫ"], ["bh", "ਭ"], ["sh", "ਸ਼"], ["Rh", "ੜ੍ਹ"],
  ["k", "ਕ"], ["g", "ਗ"], ["c", "ਚ"], ["j", "ਜ"], ["T", "ਟ"], ["D", "ਡ"], ["N", "ਣ"], ["t", "ਤ"], ["d", "ਦ"], ["n", "ਨ"], ["p", "ਪ"], ["b", "ਬ"], ["m", "ਮ"],
  ["y", "ਯ"], ["r", "ਰ"], ["l", "ਲ"], ["v", "ਵ"], ["w", "ਵ"], ["R", "ੜ"], ["s", "ਸ"], ["h", "ਹ"],
  ["f", "ਫ਼"], ["z", "ਜ਼"], ["x", "ਖ਼"], ["q", "ਕ਼"], ["G", "ਗ਼"], ["L", "ਲ਼"],
];
/** [typed, independent letter, matra after a consonant] ("a" has no matra). */
export const VOWELS: [string, string, string][] = [
  ["aa", "ਆ", "ਾ"], ["ai", "ਐ", "ੈ"], ["au", "ਔ", "ੌ"], ["ii", "ਈ", "ੀ"], ["ee", "ਈ", "ੀ"], ["uu", "ਊ", "ੂ"], ["oo", "ਊ", "ੂ"],
  ["A", "ਆ", "ਾ"], ["I", "ਈ", "ੀ"], ["U", "ਊ", "ੂ"], ["a", "ਅ", ""], ["i", "ਇ", "ਿ"], ["u", "ਉ", "ੁ"], ["e", "ਏ", "ੇ"], ["o", "ਓ", "ੋ"],
];
/** Signs: tippi, bindi, addak, visarga, halant (for pairin letters), dandas, Ik Onkar. */
export const SIGNS: [string, string][] = [
  ["<>", "ੴ"], ["||", "॥"], ["|", "।"], ["M", "ੰ"], ["~", "ਂ"], ["`", "ੱ"], ["H", "ਃ"], ["^", "੍"],
];

const ALL = [...SIGNS.map(([k, v]) => ({ k, v, t: "s" as const })), ...VOWELS.map(([k, v, m]) => ({ k, v, m, t: "v" as const })), ...CONS.map(([k, v]) => ({ k, v, t: "c" as const }))].sort((a, b) => b.k.length - a.k.length);
const DIGITS = "੦੧੨੩੪੫੬੭੮੯";

export function latinToGurmukhi(s: string, digits = false) {
  let out = "";
  let afterCons = false;
  let i = 0;
  while (i < s.length) {
    const hit = ALL.find((x) => s.startsWith(x.k, i));
    if (!hit) {
      const ch = s[i];
      out += digits && ch >= "0" && ch <= "9" ? DIGITS[+ch] : ch;
      afterCons = false;
      i++;
      continue;
    }
    i += hit.k.length;
    if (hit.t === "c") {
      out += hit.v;
      afterCons = true;
    } else if (hit.t === "v") {
      out += afterCons ? hit.m : hit.v;
      afterCons = false;
    } else {
      out += hit.v;
      // A halant joins the next consonant below (pairin ਰ ਹ ਵ); keep consonant context.
      afterCons = hit.k === "^" ? false : hit.k === "M" || hit.k === "~" || hit.k === "`" ? afterCons : false;
    }
  }
  return out;
}
