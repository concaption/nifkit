// Counting of the Omer: 49 days from the second night of Pesach (16 Nisan) to the eve of Shavuot.
// Day n belongs to the Hebrew date 16 Nisan + n - 1 and is counted at nightfall on the evening before.
import { NISAN, fromHebrew } from "./hdate";
import { DAY } from "../_faith/zone";

export const SEFIROT = ["Chesed", "Gevurah", "Tiferet", "Netzach", "Hod", "Yesod", "Malkhut"];
export const SEFIROT_HE = ["חסד", "גבורה", "תפארת", "נצח", "הוד", "יסוד", "מלכות"];

/** Civil day (daytime) of Omer day 1 in Hebrew year y. */
export const omerStart = (y: number) => fromHebrew(y, NISAN, 16);
/** Omer day (1-49) of a civil day's daytime, or 0 outside the Omer. */
export function omerDay(day: number, y: number) {
  const n = Math.round((day - omerStart(y)) / DAY) + 1;
  return n >= 1 && n <= 49 ? n : 0;
}

const UNITS = ["", "אחד", "שנים", "שלשה", "ארבעה", "חמשה", "ששה", "שבעה", "שמונה", "תשעה"];
const TENS = ["", "עשרה", "עשרים", "שלשים", "ארבעים"];

/** The day count in Hebrew words (unpointed), e.g. "שלשה ועשרים יום". */
function count(n: number) {
  if (n === 1) return "יום אחד";
  if (n === 2) return "שני ימים";
  if (n <= 9) return `${UNITS[n]} ימים`;
  if (n === 10) return "עשרה ימים";
  if (n < 20) return `${n === 12 ? "שנים" : UNITS[n - 10]} עשר יום`;
  const u = n % 10;
  const tens = TENS[Math.floor(n / 10)];
  return u ? `${UNITS[u]} ו${tens} יום` : `${tens} יום`;
}
const WEEKS = ["", "שבוע אחד", "שני שבועות", "שלשה שבועות", "ארבעה שבועות", "חמשה שבועות", "ששה שבועות", "שבעה שבועות"];
const DAYS = ["", "ויום אחד", "ושני ימים", "ושלשה ימים", "וארבעה ימים", "וחמשה ימים", "וששה ימים"];

/** Full count sentence. nusach "ashkenaz" ends with לעמר, "sefard" with בעמר. */
export function countHebrew(n: number, nusach: "ashkenaz" | "sefard" = "ashkenaz") {
  const w = Math.floor(n / 7);
  const d = n % 7;
  const weeks = n >= 7 ? `, שהם ${WEEKS[w]}${d ? ` ${DAYS[d]}` : ""}` : "";
  return `היום ${count(n)}${weeks} ${nusach === "sefard" ? "בעמר" : "לעמר"}`;
}

export const sefirah = (n: number) => ({ inner: (n - 1) % 7, outer: Math.floor((n - 1) / 7) });

export const BLESSING_HE = "בָּרוּךְ אַתָּה ה׳ אֱלֹהֵינוּ מֶלֶךְ הָעוֹלָם, אֲשֶׁר קִדְּשָׁנוּ בְּמִצְוֹתָיו וְצִוָּנוּ עַל סְפִירַת הָעֹמֶר.";
export const BLESSING_TRANSLIT = "Baruch atah Adonai, Eloheinu melech ha'olam, asher kid'shanu b'mitzvotav v'tzivanu al s'firat ha'omer.";
