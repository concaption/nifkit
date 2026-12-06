// Books of the Bible: ids, names (en, es, fr, ar), sections, chapter counts and which canons include them.
// Pure data, shared by books-of-the-bible, bible-reader, bible-reading-plan, random-bible-verse and the quiz.
//
// Ids are lowercase USFM-style codes and match the file names in public/data/scripture/<translation>/.
// Chapter counts follow the Protestant / KJV versification for the 66 books; the deuterocanonical books use
// the counts of the World English Bible. Catholic Esther and Daniel have extra chapters (see `catholicCh`).
//
//   BOOKS.filter(b => b.canon.includes("P"))        // the 66 books of the Protestant canon
//   orderFor("C")                                     // Catholic order (73 books)
//   bookName("1co", "es")                             // "1 Corintios"
//   findBook("1 cor")                                 // the First Corinthians entry (also "1co", "1 Corinthians")

export type Canon = "P" | "C" | "O";
export type Section = "law" | "history" | "wisdom" | "major" | "minor" | "deutero" | "gospels" | "acts" | "pauline" | "general" | "apocalypse";
export type Book = {
  id: string;
  /** Testament: Old, New, or deuterocanonical / apocrypha. */
  t: "OT" | "NT" | "DC";
  section: Section;
  ch: number;
  /** Chapters in Catholic editions where they differ (Esther 16, Daniel 14). */
  catholicCh?: number;
  /** Canons that include the book: Protestant, Catholic, (Eastern) Orthodox. */
  canon: Canon[];
  /** Usual English name, then Spanish, French and Arabic (Van Dyck / Catholic usage), and common abbreviations. */
  en: string;
  es: string;
  fr: string;
  ar: string;
  abbr: string[];
};

const b = (id: string, t: Book["t"], section: Section, ch: number, canon: string, en: string, es: string, fr: string, ar: string, abbr: string, catholicCh?: number): Book => ({
  id,
  t,
  section,
  ch,
  canon: canon.split("") as Canon[],
  en,
  es,
  fr,
  ar,
  abbr: abbr ? abbr.split(" ") : [],
  ...(catholicCh ? { catholicCh } : {}),
});

/** Every book, in the Protestant order followed by the deuterocanonical books. */
export const BOOKS: Book[] = [
  b("gen", "OT", "law", 50, "PCO", "Genesis", "Génesis", "Genèse", "التكوين", "gn ge gen"),
  b("exo", "OT", "law", 40, "PCO", "Exodus", "Éxodo", "Exode", "الخروج", "ex exod"),
  b("lev", "OT", "law", 27, "PCO", "Leviticus", "Levítico", "Lévitique", "اللاويين", "lv le"),
  b("num", "OT", "law", 36, "PCO", "Numbers", "Números", "Nombres", "العدد", "nm nb nu"),
  b("deu", "OT", "law", 34, "PCO", "Deuteronomy", "Deuteronomio", "Deutéronome", "التثنية", "dt deut"),
  b("jos", "OT", "history", 24, "PCO", "Joshua", "Josué", "Josué", "يشوع", "josh jsh"),
  b("jdg", "OT", "history", 21, "PCO", "Judges", "Jueces", "Juges", "القضاة", "judg jg jue"),
  b("rut", "OT", "history", 4, "PCO", "Ruth", "Rut", "Ruth", "راعوث", "ru rt"),
  b("1sa", "OT", "history", 31, "PCO", "1 Samuel", "1 Samuel", "1 Samuel", "صموئيل الأول", "1sam 1s"),
  b("2sa", "OT", "history", 24, "PCO", "2 Samuel", "2 Samuel", "2 Samuel", "صموئيل الثاني", "2sam 2s"),
  b("1ki", "OT", "history", 22, "PCO", "1 Kings", "1 Reyes", "1 Rois", "الملوك الأول", "1kgs 1kg 1re 1r"),
  b("2ki", "OT", "history", 25, "PCO", "2 Kings", "2 Reyes", "2 Rois", "الملوك الثاني", "2kgs 2kg 2re 2r"),
  b("1ch", "OT", "history", 29, "PCO", "1 Chronicles", "1 Crónicas", "1 Chroniques", "أخبار الأيام الأول", "1chr 1chron 1cr"),
  b("2ch", "OT", "history", 36, "PCO", "2 Chronicles", "2 Crónicas", "2 Chroniques", "أخبار الأيام الثاني", "2chr 2chron 2cr"),
  b("ezr", "OT", "history", 10, "PCO", "Ezra", "Esdras", "Esdras", "عزرا", "ezra esd"),
  b("neh", "OT", "history", 13, "PCO", "Nehemiah", "Nehemías", "Néhémie", "نحميا", "ne"),
  b("est", "OT", "history", 10, "PCO", "Esther", "Ester", "Esther", "أستير", "es esth", 16),
  b("job", "OT", "wisdom", 42, "PCO", "Job", "Job", "Job", "أيوب", "jb"),
  b("psa", "OT", "wisdom", 150, "PCO", "Psalms", "Salmos", "Psaumes", "المزامير", "ps psalm pss sal sl"),
  b("pro", "OT", "wisdom", 31, "PCO", "Proverbs", "Proverbios", "Proverbes", "الأمثال", "prov pr prv"),
  b("ecc", "OT", "wisdom", 12, "PCO", "Ecclesiastes", "Eclesiastés", "Ecclésiaste", "الجامعة", "eccl qoh ec"),
  b("sng", "OT", "wisdom", 8, "PCO", "Song of Songs", "Cantares", "Cantique des cantiques", "نشيد الأنشاد", "song sos cant ct songofsolomon"),
  b("isa", "OT", "major", 66, "PCO", "Isaiah", "Isaías", "Ésaïe", "إشعياء", "is"),
  b("jer", "OT", "major", 52, "PCO", "Jeremiah", "Jeremías", "Jérémie", "إرميا", "je jr"),
  b("lam", "OT", "major", 5, "PCO", "Lamentations", "Lamentaciones", "Lamentations", "مراثي إرميا", "la lm"),
  b("ezk", "OT", "major", 48, "PCO", "Ezekiel", "Ezequiel", "Ézéchiel", "حزقيال", "ezek eze ez"),
  b("dan", "OT", "major", 12, "PCO", "Daniel", "Daniel", "Daniel", "دانيال", "dn da", 14),
  b("hos", "OT", "minor", 14, "PCO", "Hosea", "Oseas", "Osée", "هوشع", "ho os"),
  b("jol", "OT", "minor", 3, "PCO", "Joel", "Joel", "Joël", "يوئيل", "joel jl"),
  b("amo", "OT", "minor", 9, "PCO", "Amos", "Amós", "Amos", "عاموس", "am"),
  b("oba", "OT", "minor", 1, "PCO", "Obadiah", "Abdías", "Abdias", "عوبديا", "ob obad ab"),
  b("jon", "OT", "minor", 4, "PCO", "Jonah", "Jonás", "Jonas", "يونان", "jnh"),
  b("mic", "OT", "minor", 7, "PCO", "Micah", "Miqueas", "Michée", "ميخا", "mi"),
  b("nam", "OT", "minor", 3, "PCO", "Nahum", "Nahúm", "Nahum", "ناحوم", "na nah"),
  b("hab", "OT", "minor", 3, "PCO", "Habakkuk", "Habacuc", "Habacuc", "حبقوق", "hb"),
  b("zep", "OT", "minor", 3, "PCO", "Zephaniah", "Sofonías", "Sophonie", "صفنيا", "zeph zp sof"),
  b("hag", "OT", "minor", 2, "PCO", "Haggai", "Hageo", "Aggée", "حجي", "hg ag"),
  b("zec", "OT", "minor", 14, "PCO", "Zechariah", "Zacarías", "Zacharie", "زكريا", "zech zc za"),
  b("mal", "OT", "minor", 4, "PCO", "Malachi", "Malaquías", "Malachie", "ملاخي", "ml"),
  b("tob", "DC", "deutero", 14, "CO", "Tobit", "Tobías", "Tobit", "طوبيا", "tb tobit"),
  b("jdt", "DC", "deutero", 16, "CO", "Judith", "Judit", "Judith", "يهوديت", "jdth jth"),
  b("1ma", "DC", "deutero", 16, "CO", "1 Maccabees", "1 Macabeos", "1 Maccabées", "المكابيين الأول", "1macc 1mac 1mc"),
  b("2ma", "DC", "deutero", 15, "CO", "2 Maccabees", "2 Macabeos", "2 Maccabées", "المكابيين الثاني", "2macc 2mac 2mc"),
  b("wis", "DC", "deutero", 19, "CO", "Wisdom", "Sabiduría", "Sagesse", "الحكمة", "ws wisd sab sg"),
  b("sir", "DC", "deutero", 51, "CO", "Sirach", "Eclesiástico", "Siracide", "يشوع بن سيراخ", "ecclus si eclo"),
  b("bar", "DC", "deutero", 6, "CO", "Baruch", "Baruc", "Baruch", "باروخ", "ba"),
  b("1es", "DC", "deutero", 9, "O", "1 Esdras", "1 Esdras (III Esdras)", "1 Esdras", "عزرا الأول (اليوناني)", "1esd"),
  b("man", "DC", "deutero", 1, "O", "Prayer of Manasseh", "Oración de Manasés", "Prière de Manassé", "صلاة منسى", "prman pma"),
  b("ps2", "DC", "deutero", 1, "O", "Psalm 151", "Salmo 151", "Psaume 151", "المزمور 151", "ps151"),
  b("3ma", "DC", "deutero", 7, "O", "3 Maccabees", "3 Macabeos", "3 Maccabées", "المكابيين الثالث", "3macc 3mac"),
  b("4ma", "DC", "deutero", 18, "", "4 Maccabees", "4 Macabeos", "4 Maccabées", "المكابيين الرابع", "4macc 4mac"),
  b("2es", "DC", "deutero", 16, "", "2 Esdras", "2 Esdras (IV Esdras)", "2 Esdras", "عزرا الثاني (الرابع)", "4ezra 2esd"),
  // Greek additions printed as separate books in KJV and WEB (inside Esther and Daniel in Catholic and Orthodox Bibles).
  b("esg", "DC", "deutero", 10, "", "Esther (Greek)", "Ester (griego)", "Esther (grec)", "أستير (اليوناني)", "esthgr"),
  b("dag", "DC", "deutero", 14, "", "Daniel (Greek)", "Daniel (griego)", "Daniel (grec)", "دانيال (اليوناني)", "dangr"),
  b("aza", "DC", "deutero", 1, "", "Prayer of Azariah", "Oración de Azarías", "Prière d'Azarias", "صلاة عزريا", "praz"),
  b("sus", "DC", "deutero", 1, "", "Susanna", "Susana", "Suzanne", "سوسنة", "sus"),
  b("bel", "DC", "deutero", 1, "", "Bel and the Dragon", "Bel y el dragón", "Bel et le dragon", "بال والتنين", "bel"),
  b("mat", "NT", "gospels", 28, "PCO", "Matthew", "Mateo", "Matthieu", "متى", "mt matt mateo"),
  b("mrk", "NT", "gospels", 16, "PCO", "Mark", "Marcos", "Marc", "مرقس", "mk mr mar mc"),
  b("luk", "NT", "gospels", 24, "PCO", "Luke", "Lucas", "Luc", "لوقا", "lk lu lc"),
  b("jhn", "NT", "gospels", 21, "PCO", "John", "Juan", "Jean", "يوحنا", "jn joh jo jean"),
  b("act", "NT", "acts", 28, "PCO", "Acts", "Hechos", "Actes", "أعمال الرسل", "ac hch hech"),
  b("rom", "NT", "pauline", 16, "PCO", "Romans", "Romanos", "Romains", "رومية", "ro rm"),
  b("1co", "NT", "pauline", 16, "PCO", "1 Corinthians", "1 Corintios", "1 Corinthiens", "كورنثوس الأولى", "1cor"),
  b("2co", "NT", "pauline", 13, "PCO", "2 Corinthians", "2 Corintios", "2 Corinthiens", "كورنثوس الثانية", "2cor"),
  b("gal", "NT", "pauline", 6, "PCO", "Galatians", "Gálatas", "Galates", "غلاطية", "ga"),
  b("eph", "NT", "pauline", 6, "PCO", "Ephesians", "Efesios", "Éphésiens", "أفسس", "ep ef"),
  b("php", "NT", "pauline", 4, "PCO", "Philippians", "Filipenses", "Philippiens", "فيلبي", "phil flp fil"),
  b("col", "NT", "pauline", 4, "PCO", "Colossians", "Colosenses", "Colossiens", "كولوسي", "cl"),
  b("1th", "NT", "pauline", 5, "PCO", "1 Thessalonians", "1 Tesalonicenses", "1 Thessaloniciens", "تسالونيكي الأولى", "1thess 1ts"),
  b("2th", "NT", "pauline", 3, "PCO", "2 Thessalonians", "2 Tesalonicenses", "2 Thessaloniciens", "تسالونيكي الثانية", "2thess 2ts"),
  b("1ti", "NT", "pauline", 6, "PCO", "1 Timothy", "1 Timoteo", "1 Timothée", "تيموثاوس الأولى", "1tim 1tm"),
  b("2ti", "NT", "pauline", 4, "PCO", "2 Timothy", "2 Timoteo", "2 Timothée", "تيموثاوس الثانية", "2tim 2tm"),
  b("tit", "NT", "pauline", 3, "PCO", "Titus", "Tito", "Tite", "تيطس", "ti tt"),
  b("phm", "NT", "pauline", 1, "PCO", "Philemon", "Filemón", "Philémon", "فليمون", "philem flm"),
  b("heb", "NT", "general", 13, "PCO", "Hebrews", "Hebreos", "Hébreux", "العبرانيين", "he hb"),
  b("jas", "NT", "general", 5, "PCO", "James", "Santiago", "Jacques", "يعقوب", "jm jam stg sant"),
  b("1pe", "NT", "general", 5, "PCO", "1 Peter", "1 Pedro", "1 Pierre", "بطرس الأولى", "1pet 1pt 1p"),
  b("2pe", "NT", "general", 3, "PCO", "2 Peter", "2 Pedro", "2 Pierre", "بطرس الثانية", "2pet 2pt 2p"),
  b("1jn", "NT", "general", 5, "PCO", "1 John", "1 Juan", "1 Jean", "يوحنا الأولى", "1jo 1john 1jn"),
  b("2jn", "NT", "general", 1, "PCO", "2 John", "2 Juan", "2 Jean", "يوحنا الثانية", "2jo 2john"),
  b("3jn", "NT", "general", 1, "PCO", "3 John", "3 Juan", "3 Jean", "يوحنا الثالثة", "3jo 3john"),
  b("jud", "NT", "general", 1, "PCO", "Jude", "Judas", "Jude", "يهوذا", "jude jd"),
  b("rev", "NT", "apocalypse", 22, "PCO", "Revelation", "Apocalipsis", "Apocalypse", "رؤيا يوحنا", "rv re apoc ap apocalypse revelations"),
];

export const BOOK = Object.fromEntries(BOOKS.map((x) => [x.id, x])) as Record<string, Book>;

/** Catholic order (73 books). */
const CATHOLIC = "gen exo lev num deu jos jdg rut 1sa 2sa 1ki 2ki 1ch 2ch ezr neh tob jdt est 1ma 2ma job psa pro ecc sng wis sir isa jer lam bar ezk dan hos jol amo oba jon mic nam hab zep hag zec mal".split(" ");
/** Greek Orthodox (Septuagint) order. Churches differ in detail; 4 Maccabees is an appendix. */
const ORTHODOX = "gen exo lev num deu jos jdg rut 1sa 2sa 1ki 2ki 1ch 2ch 1es ezr neh tob jdt est 1ma 2ma 3ma psa ps2 man job pro ecc sng wis sir hos amo mic jol oba jon nam hab zep hag zec mal isa jer bar lam ezk dan".split(" ");
const NT = BOOKS.filter((x) => x.t === "NT").map((x) => x.id);

/** Books of a canon in that tradition's order. */
export function orderFor(canon: Canon): Book[] {
  if (canon === "C") return [...CATHOLIC, ...NT].map((id) => BOOK[id]);
  if (canon === "O") return [...ORTHODOX, ...NT].map((id) => BOOK[id]);
  return BOOKS.filter((x) => x.canon.includes("P"));
}

/** Book name in a page language (en, es, fr, ar; others fall back to English). */
export function bookName(id: string, lang: string): string {
  const x = BOOK[id];
  if (!x) return id;
  const l = lang.slice(0, 2);
  return l === "es" ? x.es : l === "fr" ? x.fr : l === "ar" ? x.ar : x.en;
}

const fold = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/^(i{1,3})\s+/, (m) => String(m.trim().length))
    .replace(/^(first|1st)\s+/, "1")
    .replace(/^(second|2nd)\s+/, "2")
    .replace(/^(third|3rd)\s+/, "3")
    .replace(/[\s.]/g, "");

let index: Map<string, string> | null = null;
/** Find a book from a name or abbreviation in English, Spanish, French or Arabic ("1 Cor", "Jn", "Salmos"). */
export function findBook(q: string): Book | null {
  if (!index) {
    index = new Map();
    for (const x of BOOKS) for (const k of [x.id, x.en, x.es, x.fr, x.ar, ...x.abbr]) index.set(fold(k), x.id);
  }
  const k = fold(q);
  if (!k) return null;
  const hit = index.get(k);
  if (hit) return BOOK[hit];
  // Unique prefix match ("gene", "philip" is ambiguous with Philemon, so it fails).
  const c = new Set<string>();
  for (const [name, id] of index) if (name.startsWith(k) && k.length >= 2) c.add(id);
  return c.size === 1 ? BOOK[[...c][0]] : null;
}

export type Ref = { book: Book; ch: number; v1?: number; v2?: number };

/** Parse "John 3:16", "Jn 3:16-18", "Ps 23", "1 Cor 13:4-7", "Gn 1,1" (comma as in Spanish/French). */
export function parseRef(q: string): Ref | null {
  const m = q.trim().match(/^(.+?)\s*(\d+)(?:\s*[:.,]\s*(\d+)(?:\s*[-–]\s*(\d+))?)?\s*$/);
  if (!m) {
    const book = findBook(q);
    return book ? { book, ch: 1 } : null;
  }
  const book = findBook(m[1]);
  if (!book) return null;
  const ch = +m[2];
  const v1 = m[3] ? +m[3] : undefined;
  const v2 = m[4] ? +m[4] : v1;
  return { book, ch, v1, v2: v2 !== undefined && v1 !== undefined && v2 < v1 ? v1 : v2 };
}
