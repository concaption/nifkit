// Weekly Torah portion (parashat hashavua) for any Shabbat, Israel or Diaspora. Written from the
// traditional rules (Shulchan Aruch OC 428:4 and the fixed anchors), not from any GPL library:
//   - portions are read in order on every Shabbat that is not a festival day, from the Shabbat after
//     Simchat Torah to the last free Shabbat before Sukkot;
//   - up to seven pairs may be read together; which pairs are joined follows from the anchors:
//     Tzav (or Metzora in a leap year) before Pesach, Bamidbar before Shavuot, Devarim on the Shabbat
//     before Tish'a B'Av, Nitzavim before Rosh Hashanah;
//   - in Israel a Diaspora festival day that falls on Shabbat (Pesach VIII, Shavuot II) is an ordinary
//     Shabbat, so Israel reads ahead and catches up by splitting the next pair the Diaspora reads together.
//
//   parshaOn(day, israel)   // { kind: "parsha", ids: [8] } | { kind: "holiday" } | null (not Shabbat)
//   yearReadings(5787, false)  // every Shabbat of the cycle that starts in Tishrei 5787
import { AV, NISAN, SIVAN, TISHREI, fromHebrew, isLeapYear, toHebrew } from "./hdate";
import { DAY, ymdFromDay } from "../_faith/zone";

/** Transliterated names (proper nouns, as printed in most English calendars). Index = portion number. */
export const PARSHA_EN = [
  "Bereshit", "Noach", "Lech-Lecha", "Vayera", "Chayei Sara", "Toldot", "Vayetzei", "Vayishlach", "Vayeshev", "Miketz", "Vayigash", "Vayechi",
  "Shemot", "Vaera", "Bo", "Beshalach", "Yitro", "Mishpatim", "Terumah", "Tetzaveh", "Ki Tisa", "Vayakhel", "Pekudei",
  "Vayikra", "Tzav", "Shmini", "Tazria", "Metzora", "Achrei Mot", "Kedoshim", "Emor", "Behar", "Bechukotai",
  "Bamidbar", "Nasso", "Beha'alotcha", "Sh'lach", "Korach", "Chukat", "Balak", "Pinchas", "Matot", "Masei",
  "Devarim", "Vaetchanan", "Eikev", "Re'eh", "Shoftim", "Ki Teitzei", "Ki Tavo", "Nitzavim", "Vayeilech", "Ha'azinu", "Vezot Haberakhah",
];
export const PARSHA_HE = [
  "בראשית", "נח", "לך לך", "וירא", "חיי שרה", "תולדות", "ויצא", "וישלח", "וישב", "מקץ", "ויגש", "ויחי",
  "שמות", "וארא", "בא", "בשלח", "יתרו", "משפטים", "תרומה", "תצוה", "כי תשא", "ויקהל", "פקודי",
  "ויקרא", "צו", "שמיני", "תזריע", "מצורע", "אחרי מות", "קדושים", "אמור", "בהר", "בחוקותי",
  "במדבר", "נשא", "בהעלותך", "שלח", "קרח", "חקת", "בלק", "פינחס", "מטות", "מסעי",
  "דברים", "ואתחנן", "עקב", "ראה", "שופטים", "כי תצא", "כי תבוא", "נצבים", "וילך", "האזינו", "וזאת הברכה",
];
/** Book (0 Genesis ... 4 Deuteronomy) and verse range of each portion. */
export const PARSHA_REF: [number, string][] = [
  [0, "1:1-6:8"], [0, "6:9-11:32"], [0, "12:1-17:27"], [0, "18:1-22:24"], [0, "23:1-25:18"], [0, "25:19-28:9"], [0, "28:10-32:3"], [0, "32:4-36:43"], [0, "37:1-40:23"], [0, "41:1-44:17"], [0, "44:18-47:27"], [0, "47:28-50:26"],
  [1, "1:1-6:1"], [1, "6:2-9:35"], [1, "10:1-13:16"], [1, "13:17-17:16"], [1, "18:1-20:23"], [1, "21:1-24:18"], [1, "25:1-27:19"], [1, "27:20-30:10"], [1, "30:11-34:35"], [1, "35:1-38:20"], [1, "38:21-40:38"],
  [2, "1:1-5:26"], [2, "6:1-8:36"], [2, "9:1-11:47"], [2, "12:1-13:59"], [2, "14:1-15:33"], [2, "16:1-18:30"], [2, "19:1-20:27"], [2, "21:1-24:23"], [2, "25:1-26:2"], [2, "26:3-27:34"],
  [3, "1:1-4:20"], [3, "4:21-7:89"], [3, "8:1-12:16"], [3, "13:1-15:41"], [3, "16:1-18:32"], [3, "19:1-22:1"], [3, "22:2-25:9"], [3, "25:10-30:1"], [3, "30:2-32:42"], [3, "33:1-36:13"],
  [4, "1:1-3:22"], [4, "3:23-7:11"], [4, "7:12-11:25"], [4, "11:26-16:17"], [4, "16:18-21:9"], [4, "21:10-25:19"], [4, "26:1-29:8"], [4, "29:9-30:20"], [4, "31:1-31:30"], [4, "32:1-32:52"], [4, "33:1-34:12"],
];
export const BOOKS_EN = ["Genesis", "Exodus", "Leviticus", "Numbers", "Deuteronomy"];
export const BOOKS_HE = ["בראשית", "שמות", "ויקרא", "במדבר", "דברים"];

/** Pairs that may be read together (first index; the second is first + 1). */
const PAIRS = [21, 26, 28, 31, 38, 41, 50];

export type Reading = { day: number; ids: number[] };

/** True when a Shabbat day is a festival day with its own reading (so no weekly portion). */
export function festivalShabbat(day: number, israel: boolean) {
  const h = toHebrew(day);
  if (h.m === TISHREI) {
    if (h.d === 1 || h.d === 2 || h.d === 10) return true;
    if (h.d >= 15 && h.d <= (israel ? 22 : 23)) return true;
  }
  if (h.m === NISAN && h.d >= 15 && h.d <= (israel ? 21 : 22)) return true;
  if (h.m === SIVAN && (h.d === 6 || (!israel && h.d === 7))) return true;
  return false;
}

const saturdayOnOrAfter = (day: number) => day + ((6 - ymdFromDay(day).wd + 7) % 7) * DAY;
const saturdayBefore = (day: number) => day - (((ymdFromDay(day).wd + 1) % 7) || 7) * DAY;

/** Free Shabbatot of the cycle that starts after Simchat Torah of year y. */
function freeShabbatot(y: number, israel: boolean) {
  const out: number[] = [];
  const start = saturdayOnOrAfter(fromHebrew(y, TISHREI, israel ? 23 : 24));
  const end = fromHebrew(y + 1, TISHREI, 15);
  for (let d = start; d < end; d += 7 * DAY) if (!festivalShabbat(d, israel)) out.push(d);
  return out;
}

function group(joins: number) {
  const out: number[][] = [];
  for (let i = 0; i <= 52; i++) {
    const k = PAIRS.indexOf(i);
    if (k >= 0 && joins & (1 << k)) out.push([i, i + 1]), i++;
    else out.push([i]);
  }
  return out;
}
const popcount = (x: number) => x.toString(2).replace(/0/g, "").length;

const cache = new Map<string, Reading[]>();

/** Diaspora cycle: the join set that satisfies every anchor (the anchors fix it uniquely). */
function diasporaCycle(y: number): Reading[] {
  const shabbat = freeShabbatot(y, false);
  const need = 53 - shabbat.length;
  const pesach = fromHebrew(y, NISAN, 15);
  const shavuot = fromHebrew(y, SIVAN, 6);
  const av9 = fromHebrew(y, AV, 9);
  const rh = fromHebrew(y + 1, TISHREI, 1);
  const preP = saturdayBefore(pesach), preS = saturdayBefore(shavuot), chazon = saturdayBefore(av9 + DAY), preRH = saturdayBefore(rh);
  const tzav = isLeapYear(y) ? 27 : 24;
  let best: number[][] | null = null;
  // When several join sets fit, the later pairs are joined first (Matot-Masei before Chukat-Balak).
  for (let j = 127; j >= 0; j--) {
    if (popcount(j) !== need) continue;
    const g = group(j);
    const at = (d: number) => g[shabbat.indexOf(d)];
    const last = (r?: number[]) => (r ? r[r.length - 1] : -1);
    if (last(at(preP)) !== tzav || last(at(preS)) !== 33 || last(at(chazon)) !== 43 || at(chazon)?.length !== 1 || at(preRH)?.[0] !== 50) continue;
    best = g;
    break;
  }
  // Fallback (should not happen): join from the end until it fits.
  if (!best) {
    let j = 0;
    for (let k = PAIRS.length - 1; k >= 0 && popcount(j) < need; k--) j |= 1 << k;
    best = group(j);
  }
  return shabbat.map((day, i) => ({ day, ids: best![i] ?? [] }));
}

/** Every Shabbat reading of the cycle that starts in Tishrei of year y (Bereshit to Ha'azinu). */
export function yearReadings(y: number, israel: boolean): Reading[] {
  const key = `${y}|${israel}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const dia = diasporaCycle(y);
  let out = dia;
  if (israel) {
    const isr = freeShabbatot(y, true);
    const diaDays = new Set(dia.map((r) => r.day));
    const list = dia.map((r) => r.ids);
    const shavuotIdx = list.findIndex((ids) => ids.includes(33));
    isr.forEach((d, i) => {
      if (diaDays.has(d)) return;
      // Israel-only Shabbat (Pesach VIII or Shavuot II in the Diaspora): Israel reads ahead and splits one
      // pair the Diaspora joins: the last joined pair before Shavuot when there is one, else the next one.
      let j = -1;
      for (let k = shavuotIdx; k >= i; k--) if (list[k]?.length === 2) {
        j = k;
        break;
      }
      if (j < 0) j = list.findIndex((ids, k) => k >= i && ids.length === 2);
      if (j >= 0) list.splice(j, 1, [list[j][0]], [list[j][1]]);
    });
    out = isr.map((day, i) => ({ day, ids: list[i] ?? [] }));
  }
  cache.set(key, out);
  return out;
}

/** The cycle year (Tishrei year whose Bereshit starts the cycle) a day belongs to. */
function cycleYear(day: number, israel: boolean) {
  const h = toHebrew(day);
  const startThisYear = fromHebrew(h.y, TISHREI, israel ? 23 : 24);
  return day >= startThisYear ? h.y : h.y - 1;
}

export type ShabbatReading = { kind: "parsha"; ids: number[] } | { kind: "holiday" };

/** The reading on a Saturday (null when `day` is not a Saturday). */
export function parshaOn(day: number, israel: boolean): ShabbatReading | null {
  if (ymdFromDay(day).wd !== 6) return null;
  if (festivalShabbat(day, israel)) return { kind: "holiday" };
  const r = yearReadings(cycleYear(day, israel), israel).find((x) => x.day === day);
  return r ? { kind: "parsha", ids: r.ids } : { kind: "holiday" };
}

/** The next Saturday on or after a day, with its reading. */
export function nextShabbat(day: number, israel: boolean) {
  const sat = saturdayOnOrAfter(day);
  return { day: sat, reading: parshaOn(sat, israel)! };
}

/** All Shabbatot with portion `id` in the Gregorian years [fromY, toY] (for "when is my portion"). */
export function datesOfParsha(id: number, from: number, to: number, israel: boolean) {
  const out: Reading[] = [];
  const y0 = toHebrew(from).y - 1;
  const y1 = toHebrew(to).y;
  for (let y = y0; y <= y1; y++) for (const r of yearReadings(y, israel)) if (r.day >= from && r.day <= to && r.ids.includes(id)) out.push(r);
  return out;
}

export const parshaNameEn = (ids: number[]) => ids.map((i) => PARSHA_EN[i]).join("-");
export const parshaNameHe = (ids: number[]) => ids.map((i) => PARSHA_HE[i]).join("-");
export function parshaRef(ids: number[]) {
  const a = PARSHA_REF[ids[0]];
  const b = PARSHA_REF[ids[ids.length - 1]];
  return { book: a[0], range: `${a[1].split("-")[0]}-${b[1].split("-")[1]}` };
}
export { saturdayOnOrAfter, saturdayBefore };
