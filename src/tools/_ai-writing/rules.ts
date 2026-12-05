// Offline, rule-based English checks: common misspellings, confused words, a/an, repeated words, spacing,
// capitalisation, passive voice and very long sentences. Fast enough to run on every keystroke.
import { sentencesAt, words } from "./text";

export type IssueKind = "spelling" | "grammar" | "punctuation" | "capitalization" | "style";
export type Issue = { start: number; end: number; original: string; replacement: string | null; kind: IssueKind; rule: string; note?: string };
export type RuleGroup = "spelling" | "grammar" | "spacing" | "capitalization" | "style";

const MISSPELL: Record<string, string> = Object.fromEntries(
  `recieve receive|recieved received|seperate separate|seperately separately|definately definitely|definatly definitely|occured occurred|occurence occurrence|accomodate accommodate|accomodation accommodation|untill until|wich which|teh the|becuase because|beacuse because|beleive believe|belive believe|enviroment environment|goverment government|tommorow tomorrow|tommorrow tomorrow|wierd weird|neccessary necessary|necessery necessary|adress address|begining beginning|calender calendar|comming coming|existance existence|foward forward|freind friend|grammer grammar|independant independent|knowlege knowledge|occassion occasion|publically publicly|realy really|recomend recommend|reccomend recommend|refered referred|succesful successful|sucessful successful|truely truly|writting writing|thier their|arguement argument|embarass embarrass|harrass harass|millenium millennium|noticable noticeable|persistant persistent|posession possession|priviledge privilege|relevent relevant|sieze seize|supercede supersede|threshhold threshold|accross across|aparent apparent|apparant apparent|basicly basically|buisness business|bussiness business|catagory category|comittee committee|commitee committee|concious conscious|curiousity curiosity|dissapoint disappoint|excercise exercise|finaly finally|fourty forty|gaurd guard|happend happened|immediatly immediately|interupt interrupt|libary library|maintainance maintenance|mispell misspell|neice niece|oppurtunity opportunity|oportunity opportunity|paralel parallel|peice piece|posible possible|prefered preferred|questionaire questionnaire|rythm rhythm|sucess success|suprise surprise|tendancy tendency|togeather together|useing using|vaccuum vacuum|wellcome welcome|alot a lot|irregardless regardless|acheive achieve|acheived achieved|agressive aggressive|apparantly apparently|assasination assassination|beautifull beautiful|calander calendar|cemetary cemetery|changable changeable|collegue colleague|completly completely|consciencious conscientious|definitly definitely|desparate desperate|dilemna dilemma|disipline discipline|ecstacy ecstasy|embarassing embarrassing|enviromental environmental|equiptment equipment|explaination explanation|familar familiar|febuary February|foriegn foreign|fullfil fulfill|guage gauge|garantee guarantee|guarentee guarantee|heighth height|hierachy hierarchy|humourous humorous|hygene hygiene|ignorence ignorance|imediately immediately|incidently incidentally|intresting interesting|jewelery jewellery|liason liaison|lightening lightning|managment management|medecine medicine|momento memento|mischievious mischievous|occasionaly occasionally|occurance occurrence|pasttime pastime|percieve perceive|perseverence perseverance|personell personnel|playwrite playwright|potatos potatoes|preceed precede|presance presence|pronounciation pronunciation|recieving receiving|reciept receipt|refrence reference|religous religious|remeber remember|resistence resistance|responsability responsibility|restaraunt restaurant|sargent sergeant|scedule schedule|shedule schedule|speach speech|strenght strength|sucessfully successfully|supress suppress|surley surely|tatoo tattoo|temperture temperature|tomatos tomatoes|tounge tongue|tradgedy tragedy|transfered transferred|unforseen unforeseen|unfortunatly unfortunately|vaccum vacuum|vehical vehicle|visable visible|wether whether|whereever wherever|withold withhold|dont don't|doesnt doesn't|didnt didn't|isnt isn't|wasnt wasn't|arent aren't|couldnt couldn't|shouldnt shouldn't|wouldnt wouldn't|havent haven't|hasnt hasn't|youre you're|theyre they're|im I'm|ive I've|thats that's`
    .split("|")
    .map((p) => { const i = p.indexOf(" "); return [p.slice(0, i), p.slice(i + 1)] as [string, string]; }),
);

const PARTICIPLES = new Set(
  "written made done given taken seen known shown built sent paid held told found kept left brought bought caught taught thought sold spent won lost chosen driven eaten forgotten hidden broken spoken stolen frozen woken worn torn born drawn grown thrown blown flown beaten bitten put set cut hit read run begun said heard felt meant led fed bound sought understood".split(
    " ",
  ),
);
const NOT_PASSIVE = new Set(
  "tired interested excited bored married located based supposed used concerned involved worried pleased scared surprised satisfied related advanced detailed limited experienced skilled qualified prepared determined committed dedicated focused aged armed balanced complicated crowded talented ashamed amazed annoyed confused disappointed embarrassed exhausted frightened relaxed shocked stressed unexpected need".split(" "),
);
// Words starting with a vowel letter but a consonant sound ("a user"), and the reverse ("an hour").
const A_EXCEPT = /^(?:u[nst][aeiou]|uni(?!n)|use|usu|ur[aeiou]|uti|one|once|eu|ewe|ukr|ufo|uk\b)/i;
const AN_EXCEPT = /^(?:hour|honest|honou?r|heir|herb\b)/i;

function caseLike(src: string, rep: string) {
  if (src === src.toUpperCase() && src.length > 1) return rep.toUpperCase();
  if (src[0] === src[0].toUpperCase()) return rep[0].toUpperCase() + rep.slice(1);
  return rep;
}

type R = { re: RegExp; kind: IssueKind; group: RuleGroup; rule: string; fix?: (m: RegExpExecArray) => string | null; span?: (m: RegExpExecArray) => [number, number]; skip?: (m: RegExpExecArray, s: string) => boolean };

const RULES: R[] = [
  // Repeated word: "the the".
  {
    re: /\b([\p{L}']+)(\s+)\1\b/giu,
    kind: "grammar",
    group: "grammar",
    rule: "repeat",
    fix: (m) => m[1],
    skip: (m) => /^(?:had|that|is|bye|very|so|no|yes|ha|really)$/i.test(m[1]) || /\d/.test(m[1]),
  },
  { re: /\b(could|would|should|must|might|may|will) of\b/gi, kind: "grammar", group: "grammar", rule: "ofHave", fix: (m) => `${m[1]} have` },
  { re: /\b(their)( (?:is|are|was|were|will be|has been|have been)\b)/gi, kind: "grammar", group: "grammar", rule: "thereTheir", fix: (m) => caseLike(m[1], "there"), span: (m) => [m.index, m.index + m[1].length] },
  {
    re: /\b(there)( (?:own|car|house|home|team|business|customers|product|products|money|work|names?|families|friends|children|kids|parents|website|company)\b)/gi,
    kind: "grammar",
    group: "grammar",
    rule: "theirThere",
    fix: (m) => caseLike(m[1], "their"),
    span: (m) => [m.index, m.index + m[1].length],
  },
  { re: /\b(its)( (?:a|an|the|not|been|going|very|so|too|time|important|hard|easy|true|possible|likely|just|also|only)\b)/gi, kind: "grammar", group: "grammar", rule: "itsIts", fix: (m) => caseLike(m[1], "it's"), span: (m) => [m.index, m.index + m[1].length] },
  { re: /\b(it's)( (?:own|self)\b)/gi, kind: "grammar", group: "grammar", rule: "itsOwn", fix: (m) => caseLike(m[1], "its"), span: (m) => [m.index, m.index + m[1].length] },
  {
    re: /\b(more|less|often|better|worse|bigger|smaller|faster|slower|greater|higher|lower|rather|other|larger|older|younger|easier|harder|longer|shorter|cheaper|earlier|later) (then)\b/gi,
    kind: "grammar",
    group: "grammar",
    rule: "thenThan",
    fix: (m) => caseLike(m[2], "than"),
    span: (m) => [m.index + m[1].length + 1, m.index + m[0].length],
  },
  { re: /\b(your)( (?:welcome|right|wrong|going|not|being|doing|able|sure|the best)\b)/gi, kind: "grammar", group: "grammar", rule: "youre", fix: (m) => caseLike(m[1], "you're"), span: (m) => [m.index, m.index + m[1].length] },
  { re: /\b(loose)( (?:weight|money|time|the game|your|my|our|their|interest|control)\b)/gi, kind: "grammar", group: "grammar", rule: "lose", fix: (m) => caseLike(m[1], "lose"), span: (m) => [m.index, m.index + m[1].length] },
  { re: /\b(less)( (?:people|items|things|cars|customers|users|mistakes|errors|words|calories|emails|hours|days|students|employees)\b)/gi, kind: "style", group: "style", rule: "fewer", fix: (m) => caseLike(m[1], "fewer"), span: (m) => [m.index, m.index + m[1].length] },
  // a / an
  {
    re: /\b(a) ([aeiou][\p{L}-]*)/giu,
    kind: "grammar",
    group: "grammar",
    rule: "aAn",
    fix: (m) => caseLike(m[1], "an"),
    span: (m) => [m.index, m.index + 1],
    skip: (m) => A_EXCEPT.test(m[2]) || /^[A-Z]{2,}/.test(m[2]),
  },
  {
    re: /\b(an) ([b-df-hj-np-tv-z][\p{L}-]*)/giu,
    kind: "grammar",
    group: "grammar",
    rule: "anA",
    fix: (m) => caseLike(m[1], "a"),
    span: (m) => [m.index, m.index + 2],
    skip: (m) => AN_EXCEPT.test(m[2]) || /^[A-Z]{2,}/.test(m[2]),
  },
  // Spacing and punctuation
  { re: /(?<=\S)( {2,})(?=\S)/g, kind: "punctuation", group: "spacing", rule: "doubleSpace", fix: () => " " },
  { re: /(\s+)([,.;:!?])(?!\d)/g, kind: "punctuation", group: "spacing", rule: "spaceBefore", fix: (m) => m[2], skip: (m, s) => /\n/.test(m[1]) || /\.\.\./.test(s.slice(m.index + m[1].length, m.index + m[1].length + 3)) },
  {
    re: /([,;!?])(?=[\p{L}])/gu,
    kind: "punctuation",
    group: "spacing",
    rule: "spaceAfter",
    fix: (m) => m[1] + " ",
    skip: (m, s) => /(?:https?:\/\/|www\.)\S*$/.test(s.slice(Math.max(0, m.index - 80), m.index)),
  },
  {
    re: /(?<=[\p{Ll}]{2})(\.)(?=[\p{Lu}][\p{Ll}])/gu,
    kind: "punctuation",
    group: "spacing",
    rule: "spaceAfter",
    fix: () => ". ",
    skip: (m, s) => /(?:https?:\/\/|www\.|@)\S*$/.test(s.slice(Math.max(0, m.index - 40), m.index)),
  },
  { re: /([!?]){2,}/g, kind: "punctuation", group: "style", rule: "multiPunct", fix: (m) => m[1] },
  { re: /[ \t]+$/gm, kind: "punctuation", group: "spacing", rule: "trailing", fix: () => "" },
  // Capitalisation
  { re: /(?<=^|\s)(i)(?=\s|'|’|[,.!?]|$)/gm, kind: "capitalization", group: "capitalization", rule: "pronounI", fix: () => "I" },
];

const LONG_SENTENCE = 35;

export function checkText(text: string, groups: Set<RuleGroup>): Issue[] {
  const out: Issue[] = [];
  const add = (start: number, end: number, replacement: string | null, kind: IssueKind, rule: string, note?: string) => {
    if (end <= start) return;
    out.push({ start, end, original: text.slice(start, end), replacement, kind, rule, note });
  };
  if (groups.has("spelling")) {
    for (const m of text.matchAll(/[\p{L}']+/gu)) {
      const w = m[0];
      const rep = MISSPELL[w.toLowerCase()];
      if (!rep) continue;
      // "Im", "ive" etc. only when written as standalone words in lowercase or capitalised form.
      if ((w === "im" || w === "Im" || w === "ive") && !/\s/.test(text[(m.index ?? 0) + w.length] ?? " ")) continue;
      add(m.index ?? 0, (m.index ?? 0) + w.length, /^I'/.test(rep) ? rep : caseLike(w, rep), "spelling", "misspelling");
    }
  }
  for (const r of RULES) {
    if (!groups.has(r.group)) continue;
    r.re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = r.re.exec(text))) {
      if (m[0] === "") {
        r.re.lastIndex++;
        continue;
      }
      if (r.skip?.(m, text)) continue;
      const [s, e] = r.span ? r.span(m) : [m.index, m.index + m[0].length];
      add(s, e, r.fix ? r.fix(m) : null, r.kind, r.rule);
    }
  }
  const ss = sentencesAt(text);
  if (groups.has("capitalization")) {
    for (const s of ss) {
      const first = /[\p{L}]/u.exec(s.text);
      if (!first || first.index > 2) continue;
      const ch = first[0];
      const prev = text.slice(Math.max(0, s.start - 6), s.start);
      if (s.start > 0 && !/\s/.test(text[s.start - 1])) continue;
      if (/\b(?:e\.g\.|i\.e\.|etc\.|vs\.)\s*$/i.test(prev)) continue;
      if (ch !== ch.toLowerCase() || ch === ch.toUpperCase()) continue;
      // Skip lines that look like code, URLs or list items written in lowercase on purpose.
      if (/^(?:https?:|www\.|[a-z]+\.[a-z]{2,}\b|[a-z]+\(|[-*•])/.test(s.text)) continue;
      const at = s.start + first.index;
      add(at, at + ch.length, ch.toUpperCase(), "capitalization", "sentenceStart");
    }
  }
  if (groups.has("style")) {
    const passive = /\b(am|is|are|was|were|be|been|being)\s+(?:(?:not|also|often|always|never|usually|already|then|being|\p{L}+ly)\s+)?([\p{L}]+(?:ed|en)|[\p{L}]+)\b/giu;
    for (const m of text.matchAll(passive)) {
      const p = m[2].toLowerCase();
      const isPart = (/(?:ed|en)$/.test(p) && p.length > 3) || PARTICIPLES.has(p);
      if (!isPart || NOT_PASSIVE.has(p) || /^(?:seven|eleven|garden|even|often|open|kitchen|children|women|men|then|when|been|seen|need|feed|seed|speed|bed|red|shed|hundred|sacred|wicked|naked)$/.test(p)) continue;
      if (/en$/.test(p) && !PARTICIPLES.has(p) && !/(?:ten|ken|zen|wn|ven|den|len|sen)$/.test(p)) continue;
      add(m.index ?? 0, (m.index ?? 0) + m[0].length, null, "style", "passive");
    }
    for (const s of ss) {
      const n = words(s.text).length;
      if (n > LONG_SENTENCE) add(s.start, s.end, null, "style", "longSentence", String(n));
    }
  }
  // Sort, then drop overlaps (earlier and more specific wins; style issues may overlap others).
  out.sort((a, b) => a.start - b.start || b.end - a.end);
  const kept: Issue[] = [];
  let lastEnd = -1;
  for (const i of out) {
    if (i.rule === "longSentence") {
      kept.push(i);
      continue;
    }
    if (i.start < lastEnd) continue;
    kept.push(i);
    lastEnd = i.end;
  }
  return kept;
}

/** Apply replacements (non-overlapping, any order) to text. */
export function applyIssues(text: string, issues: Issue[]): string {
  const fixes = issues.filter((i) => i.replacement !== null && i.rule !== "longSentence").sort((a, b) => b.start - a.start);
  let s = text;
  let guard = Infinity;
  for (const f of fixes) {
    if (f.end > guard) continue;
    s = s.slice(0, f.start) + f.replacement + s.slice(f.end);
    guard = f.start;
  }
  return s;
}
