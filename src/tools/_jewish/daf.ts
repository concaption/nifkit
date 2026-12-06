// Daf Yomi (one page of the Babylonian Talmud a day). Cycle arithmetic from the start of the 14th cycle
// (5 January 2020, Berakhot 2). Since the 8th cycle (24 June 1975) every cycle has 2711 pages, with
// Shekalim on 22 pages (Yerushalmi) and Meilah, Kinnim, Tamid and Middot learned together.
import { DAY, dayFromYmd } from "../_faith/zone";

/** Tractates in order: [transliterated name, Hebrew name, last daf]. Each starts at daf 2. */
export const TRACTATES: [string, string, number][] = [
  ["Berakhot", "ברכות", 64], ["Shabbat", "שבת", 157], ["Eruvin", "עירובין", 105], ["Pesachim", "פסחים", 121], ["Shekalim", "שקלים", 22], ["Yoma", "יומא", 88], ["Sukkah", "סוכה", 56], ["Beitzah", "ביצה", 40],
  ["Rosh Hashanah", "ראש השנה", 35], ["Taanit", "תענית", 31], ["Megillah", "מגילה", 32], ["Moed Katan", "מועד קטן", 29], ["Chagigah", "חגיגה", 27], ["Yevamot", "יבמות", 122], ["Ketubot", "כתובות", 112], ["Nedarim", "נדרים", 91],
  ["Nazir", "נזיר", 66], ["Sotah", "סוטה", 49], ["Gittin", "גיטין", 90], ["Kiddushin", "קידושין", 82], ["Bava Kamma", "בבא קמא", 119], ["Bava Metzia", "בבא מציעא", 119], ["Bava Batra", "בבא בתרא", 176], ["Sanhedrin", "סנהדרין", 113],
  ["Makkot", "מכות", 24], ["Shevuot", "שבועות", 49], ["Avodah Zarah", "עבודה זרה", 76], ["Horayot", "הוריות", 14], ["Zevachim", "זבחים", 120], ["Menachot", "מנחות", 110], ["Chullin", "חולין", 142], ["Bekhorot", "בכורות", 61],
  ["Arakhin", "ערכין", 34], ["Temurah", "תמורה", 34], ["Keritot", "כריתות", 28], ["Meilah", "מעילה", 37], ["Niddah", "נדה", 73],
];
/** Pages within the combined Meilah unit: Kinnim 22b-25, Tamid 25b-33, Middot 34-37 (labels follow the printed Vilna pages). */
const MEILAH_SPLIT: [string, string, number][] = [["Kinnim", "קינים", 23], ["Tamid", "תמיד", 26], ["Middot", "מידות", 34]];

export const CYCLE_DAYS = TRACTATES.reduce((s, t) => s + t[2] - 1, 0); // 2711
export const CYCLE14_START = dayFromYmd(2020, 1, 5);
export const MODERN_START = CYCLE14_START - 6 * CYCLE_DAYS * DAY; // 24 June 1975 (cycle 8)

export type Daf = { cycle: number; index: number; tractate: number; name: string; nameHe: string; daf: number };

/** The page for a day, or null before the 8th cycle (earlier cycles had a shorter Shekalim). */
export function dafOn(day: number): Daf | null {
  if (day < MODERN_START) return null;
  const since = Math.round((day - MODERN_START) / DAY);
  const cycle = 8 + Math.floor(since / CYCLE_DAYS);
  const index = since % CYCLE_DAYS;
  let rest = index;
  for (let i = 0; i < TRACTATES.length; i++) {
    const n = TRACTATES[i][2] - 1;
    if (rest < n) {
      const daf = rest + 2;
      let [name, nameHe] = TRACTATES[i];
      if (name === "Meilah") for (const [nm, he, from] of MEILAH_SPLIT) if (daf >= from) (name = nm), (nameHe = he);
      return { cycle, index, tractate: i, name, nameHe, daf };
    }
    rest -= n;
  }
  return null;
}

/** First day of a cycle (8 or later). */
export const cycleStart = (cycle: number) => MODERN_START + (cycle - 8) * CYCLE_DAYS * DAY;

/** Day on which a tractate starts in the cycle containing `day`. */
export function tractateStart(day: number, tractate: number) {
  const d = dafOn(day);
  if (!d) return NaN;
  let offset = 0;
  for (let i = 0; i < tractate; i++) offset += TRACTATES[i][2] - 1;
  return cycleStart(d.cycle) + offset * DAY;
}
