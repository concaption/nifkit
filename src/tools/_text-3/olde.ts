// Modern English -> archaic ("Shakespearean" / Early Modern) English by word substitution.
// Our own small dictionary. Not real Old English (Anglo-Saxon): the UI says so.

/** Multi-word phrases first (matched case-insensitively on whole words). */
const PHRASES: [string, string][] = [
  ["you are", "thou art"],
  ["are you", "art thou"],
  ["you were", "thou wert"],
  ["were you", "wert thou"],
  ["you have", "thou hast"],
  ["have you", "hast thou"],
  ["you will", "thou wilt"],
  ["will you", "wilt thou"],
  ["you shall", "thou shalt"],
  ["you can", "thou canst"],
  ["can you", "canst thou"],
  ["you do", "thou dost"],
  ["do you", "dost thou"],
  ["you did", "thou didst"],
  ["did you", "didst thou"],
  ["you know", "thou knowest"],
  ["you must", "thou must"],
  ["you would", "thou wouldst"],
  ["would you", "wouldst thou"],
  ["you should", "thou shouldst"],
  ["you could", "thou couldst"],
  ["thank you", "I thank thee"],
  ["thanks", "gramercy"],
  ["good morning", "good morrow"],
  ["good night", "good e'en"],
  ["good evening", "good e'en"],
  ["goodbye", "fare thee well"],
  ["good bye", "fare thee well"],
  ["bye", "farewell"],
  ["of course", "verily"],
  ["right now", "anon"],
  ["a lot", "a great deal"],
  ["i think", "methinks"],
  ["it seems", "methinks"],
  ["it is", "'tis"],
  ["it was", "'twas"],
  ["it will", "'twill"],
  ["over there", "yonder"],
  ["listen to me", "hark"],
  ["why not", "wherefore not"],
];

/** Single words. Values keep the modern word's capitalisation when applied. */
const WORDS: Record<string, string> = {
  you: "thee",
  your: "thy",
  yours: "thine",
  yourself: "thyself",
  "you're": "thou art",
  "you've": "thou hast",
  "you'll": "thou wilt",
  "you'd": "thou wouldst",
  are: "art",
  has: "hath",
  does: "doth",
  doesn: "doth",
  says: "saith",
  said: "quoth",
  "don't": "do not",
  "doesn't": "doth not",
  "didn't": "did not",
  "can't": "cannot",
  "won't": "will not",
  "isn't": "is not",
  "aren't": "art not",
  "it's": "'tis",
  "i'm": "I am",
  hello: "hail",
  hi: "hail",
  hey: "hark",
  yes: "aye",
  yeah: "aye",
  no: "nay",
  nope: "nay",
  maybe: "perchance",
  perhaps: "perchance",
  before: "ere",
  often: "oft",
  soon: "anon",
  later: "anon",
  why: "wherefore",
  where: "whither",
  here: "hither",
  there: "thither",
  among: "amongst",
  while: "whilst",
  until: "till",
  between: "betwixt",
  indeed: "forsooth",
  really: "verily",
  truly: "verily",
  very: "most",
  friend: "good fellow",
  friends: "good fellows",
  man: "sirrah",
  woman: "maiden",
  girl: "lass",
  boy: "lad",
  kids: "younglings",
  children: "bairns",
  sir: "sire",
  madam: "milady",
  lady: "milady",
  guy: "knave",
  guys: "good folk",
  people: "folk",
  everyone: "all ye",
  nothing: "naught",
  anything: "aught",
  something: "somewhat",
  enough: "enow",
  money: "coin",
  stupid: "addle-pated",
  idiot: "knave",
  fool: "varlet",
  crazy: "mad",
  awesome: "wondrous",
  amazing: "wondrous",
  great: "goodly",
  good: "goodly",
  nice: "fair",
  beautiful: "fair",
  pretty: "comely",
  bad: "ill",
  sick: "sickly",
  happy: "merry",
  sad: "woeful",
  angry: "wroth",
  quickly: "apace",
  fast: "swift",
  ok: "'tis well",
  okay: "'tis well",
  please: "prithee",
  sorry: "pardon me",
  wow: "zounds",
  party: "revel",
  drink: "quaff",
  food: "victuals",
  dinner: "supper",
  home: "abode",
  house: "dwelling",
  shop: "shoppe",
  store: "shoppe",
  old: "olde",
  town: "towne",
  knows: "knoweth",
  thinks: "thinketh",
  wants: "desireth",
  want: "desire",
  needs: "needeth",
  goes: "goeth",
  comes: "cometh",
  makes: "maketh",
  takes: "taketh",
  gives: "giveth",
  loves: "loveth",
  speaks: "speaketh",
  seems: "seemeth",
  looks: "looketh",
  sees: "seeth",
  runs: "runneth",
  will: "shall",
  "ain't": "is not",
};

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function matchCase(src: string, out: string): string {
  if (out.startsWith("I ") || out === "I am") return out;
  if (src === src.toUpperCase() && /[A-Z]/.test(src) && src.length > 1) return out.toUpperCase();
  if (src[0] && src[0] === src[0].toUpperCase() && src[0] !== src[0].toLowerCase()) return out.replace(/[a-z]/i, (ch) => ch.toUpperCase());
  return out;
}

export type OldeOpts = { olde: boolean; thouCase: boolean };

const phraseRe = new RegExp("\\b(" + PHRASES.map(([a]) => esc(a).replace(/ /g, "\\s+")).join("|") + ")\\b", "gi");
const phraseMap = new Map(PHRASES.map(([a, b]) => [a, b]));
const wordRe = /[A-Za-z]+(?:['\u2019][A-Za-z]+)?/g;

/** Rewrite text with archaic substitutions; returns the text and how many words were changed. */
export function toOlde(input: string, o: OldeOpts): { out: string; changes: number } {
  let changes = 0;
  // Phrases are marked so the word pass skips them (private-use brackets cannot appear in normal text).
  const L = "\uE000", R = "\uE001";
  let s = input.replace(phraseRe, (m) => {
    const rep = phraseMap.get(m.toLowerCase().replace(/\s+/g, " "));
    if (!rep || rep.toLowerCase() === m.toLowerCase()) return m;
    changes++;
    return L + matchCase(m, rep) + R;
  });
  s = s
    .split(new RegExp(`(${L}[^${R}]*${R})`))
    .map((part) => {
      if (part.startsWith(L)) return part.slice(1, -1);
      return part.replace(wordRe, (w) => {
        const key = w.toLowerCase().replace(/\u2019/g, "'");
        const rep = WORDS[key];
        if (!rep || rep === key) return w;
        changes++;
        return matchCase(w, rep);
      });
    })
    .join("");
  if (o.thouCase) {
    // "you" became "thee" (object form); at a sentence start it is usually the subject, so "thou".
    s = s.replace(/(^|[.!?]\s+|\n)(Thee|thee)\b/g, (_m, p: string, w: string) => p + (w === "Thee" ? "Thou" : "thou"));
  }
  if (o.olde) {
    // Olde spelling flourishes on a few common words.
    s = s.replace(/\bThe\b/g, "Ye").replace(/\bthe\b(?=\s+[A-Z])/g, "ye");
  }
  return { out: s, changes };
}
