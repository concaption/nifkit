// Jewish holidays, fasts, special Shabbatot and Rosh Chodesh for a Hebrew year, Israel or Diaspora.
// Written from the calendar rules (deferral of fasts from Shabbat, Israeli law for the modern days), not
// from any GPL library. Every date is the civil day; the observance starts at sundown the evening before.
//
//   holidaysOfYear(5787, false)        // HolidayEvent[] for Tishrei 5787 to Elul 5787
//   holidaysInRange(from, to, israel)  // by Gregorian day numbers
//   yomTovOn(day, israel)              // true on a festival day when work is forbidden
import { ADAR, ADAR_II, AV, CHESHVAN, ELUL, IYYAR, KISLEV, NISAN, SHEVAT, SIVAN, TAMMUZ, TEVET, TISHREI, fromHebrew, isLeapYear, monthLength, monthNameEn, monthNameHe, monthOrder, monthsInYear, toHebrew } from "./hdate";
import { yearReadings } from "./parsha";
import { DAY, ymdFromDay } from "../_faith/zone";

export type HolidayCat = "major" | "fast" | "minor" | "modern" | "shabbat" | "roshchodesh" | "mevarchim";
export type HolidayEvent = {
  /** String key (the tool looks up `h_<id>` in its strings). */
  id: string;
  day: number;
  cat: HolidayCat;
  /** Day number within a multi-day festival (Chol HaMoed day, Chanukah candle). */
  n?: number;
  /** Hebrew month for Rosh Chodesh / Mevarchim. */
  month?: number;
  monthYear?: number;
  /** Festival day on which work is forbidden (candles are lit the evening before). */
  yomTov?: boolean;
  /** Fast observed on a later day because the date fell on Shabbat. */
  observed?: boolean;
};

const wd = (day: number) => ymdFromDay(day).wd;
const SAT = 6;
const satOnOrBefore = (day: number) => day - ((wd(day) + 1) % 7) * DAY;

const yearCache = new Map<string, HolidayEvent[]>();

export function holidaysOfYear(y: number, israel: boolean): HolidayEvent[] {
  const key = `${y}|${israel}`;
  const hit = yearCache.get(key);
  if (hit) return hit;
  const H = (m: number, d: number) => fromHebrew(y, m, d);
  const out: HolidayEvent[] = [];
  const add = (id: string, day: number, cat: HolidayCat, extra: Partial<HolidayEvent> = {}) => out.push({ id, day, cat, ...extra });
  const leap = isLeapYear(y);
  const adar = leap ? ADAR_II : ADAR;
  const gy = ymdFromDay(H(TISHREI, 1)).y;

  // Tishrei
  add("roshHashana1", H(TISHREI, 1), "major", { yomTov: true });
  add("roshHashana2", H(TISHREI, 2), "major", { yomTov: true });
  const gedaliah = H(TISHREI, 3);
  add("tzomGedaliah", wd(gedaliah) === SAT ? gedaliah + DAY : gedaliah, "fast", { observed: wd(gedaliah) === SAT });
  add("shabbatShuva", satOnOrBefore(H(TISHREI, 9)), "shabbat");
  add("erevYomKippur", H(TISHREI, 9), "major");
  add("yomKippur", H(TISHREI, 10), "major", { yomTov: true });
  add("erevSukkot", H(TISHREI, 14), "major");
  add("sukkot1", H(TISHREI, 15), "major", { yomTov: true });
  if (!israel) add("sukkot2", H(TISHREI, 16), "major", { yomTov: true });
  for (let d = israel ? 16 : 17, n = israel ? 2 : 3; d <= 20; d++, n++) add("sukkotChm", H(TISHREI, d), "major", { n });
  add("hoshanaRaba", H(TISHREI, 21), "major");
  add("shminiAtzeret", H(TISHREI, 22), "major", { yomTov: true });
  if (!israel) add("simchatTorah", H(TISHREI, 23), "major", { yomTov: true });
  if (y >= 5769) {
    // Sigd: 29 Cheshvan, moved to Thursday when it falls on Shabbat.
    const sigd = H(CHESHVAN, 29);
    add("sigd", wd(sigd) === SAT ? sigd - 2 * DAY : sigd, "modern");
  }

  // Chanukah: first candle on the evening of 24 Kislev.
  for (let n = 1; n <= 8; n++) add("chanukah", H(KISLEV, 24) + (n - 1) * DAY, "major", { n });
  add("chanukah8", H(KISLEV, 25) + 7 * DAY, "major");
  // Chag HaBanot: the first day of Rosh Chodesh Tevet (30 Kislev when Kislev is full).
  add("chagHaBanot", monthLength(y, KISLEV) === 30 ? H(KISLEV, 30) : H(TEVET, 1), "minor");
  add("asaraBTevet", H(TEVET, 10), "fast");
  add("tuBiShvat", H(SHEVAT, 15), "minor");

  // Adar
  if (leap) {
    add("purimKatan", H(ADAR, 14), "minor");
    add("shushanPurimKatan", H(ADAR, 15), "minor");
  }
  add("shabbatShekalim", satOnOrBefore(H(adar, 1)), "shabbat");
  add("shabbatZachor", satOnOrBefore(H(adar, 13)), "shabbat");
  const esther = H(adar, 13);
  add("taanitEsther", wd(esther) === SAT ? esther - 2 * DAY : esther, "fast", { observed: wd(esther) === SAT });
  add("erevPurim", H(adar, 13), "major");
  add("purim", H(adar, 14), "major");
  add("shushanPurim", H(adar, 15), "minor");
  if (wd(H(adar, 15)) === SAT) add("purimMeshulash", H(adar, 16), "minor");
  const hachodesh = satOnOrBefore(H(NISAN, 1));
  add("shabbatParah", hachodesh - 7 * DAY, "shabbat");
  add("shabbatHaChodesh", hachodesh, "shabbat");

  // Nisan
  if (y >= 5777) add("yomHaAliyah", H(NISAN, 10), "modern");
  add("shabbatHaGadol", satOnOrBefore(H(NISAN, 14)), "shabbat");
  const bechorot = H(NISAN, 14);
  add("taanitBechorot", wd(bechorot) === SAT ? bechorot - 2 * DAY : bechorot, "fast", { observed: wd(bechorot) === SAT });
  add("erevPesach", H(NISAN, 14), "major");
  add("pesach1", H(NISAN, 15), "major", { yomTov: true });
  if (!israel) add("pesach2", H(NISAN, 16), "major", { yomTov: true });
  for (let d = israel ? 16 : 17, n = israel ? 2 : 3; d <= 20; d++, n++) add("pesachChm", H(NISAN, d), "major", { n });
  add("pesach7", H(NISAN, 21), "major", { yomTov: true });
  if (!israel) add("pesach8", H(NISAN, 22), "major", { yomTov: true });
  if (gy >= 1950) {
    let shoah = H(NISAN, 27);
    if (wd(shoah) === 5) shoah -= DAY;
    else if (wd(shoah) === 0) shoah += DAY;
    add("yomHaShoah", shoah, "modern");
  }
  if (gy >= 1948) {
    let atz = H(IYYAR, 5);
    if (wd(atz) === 5) atz -= DAY;
    else if (wd(atz) === SAT) atz -= 2 * DAY;
    else if (wd(atz) === 1 && y >= 5764) atz += DAY;
    add("yomHaZikaron", atz - DAY, "modern");
    add("yomHaAtzmaut", atz, "modern");
  }
  add("pesachSheni", H(IYYAR, 14), "minor");
  add("lagBaOmer", H(IYYAR, 18), "minor");
  if (y >= 5727) add("yomYerushalayim", H(IYYAR, 28), "modern");

  // Sivan to Elul
  add("erevShavuot", H(SIVAN, 5), "major");
  add("shavuot1", H(SIVAN, 6), "major", { yomTov: true });
  if (!israel) add("shavuot2", H(SIVAN, 7), "major", { yomTov: true });
  const tammuz = H(TAMMUZ, 17);
  add("tzomTammuz", wd(tammuz) === SAT ? tammuz + DAY : tammuz, "fast", { observed: wd(tammuz) === SAT });
  const av9 = H(AV, 9);
  add("shabbatChazon", satOnOrBefore(av9), "shabbat");
  const tishaDeferred = wd(av9) === SAT;
  add("erevTishaBav", av9 - (tishaDeferred ? 0 : DAY), "major");
  add("tishaBav", tishaDeferred ? av9 + DAY : av9, "major", { observed: tishaDeferred });
  add("shabbatNachamu", satOnOrBefore(av9 + 7 * DAY), "shabbat");
  add("tuBAv", H(AV, 15), "minor");
  add("roshHashanaLaBehemot", H(ELUL, 1), "minor");
  // Leil Selichot: the Saturday night at least four days before Rosh Hashanah (Ashkenazi custom).
  const rhNext = fromHebrew(y + 1, TISHREI, 1);
  add("leilSelichot", satOnOrBefore(rhNext - 4 * DAY), "minor");
  add("erevRoshHashana", rhNext - DAY, "major");

  // Shabbat Shirah (Beshalach), from the reading schedule (the cycle that started in Tishrei y).
  const shirah = yearReadings(y, israel).find((r) => r.ids.includes(15));
  if (shirah) add("shabbatShirah", shirah.day, "shabbat");

  // Rosh Chodesh and Shabbat Mevarchim
  const order = monthOrder(y);
  order.forEach((m, i) => {
    if (m === TISHREI) return;
    const prev = order[i - 1];
    const first = H(m, 1);
    if (monthLength(y, prev) === 30) add("roshChodesh", first - DAY, "roshchodesh", { month: m, monthYear: y });
    add("roshChodesh", first, "roshchodesh", { month: m, monthYear: y });
    add("mevarchim", satOnOrBefore(first - DAY - (monthLength(y, prev) === 30 ? DAY : 0)), "mevarchim", { month: m, monthYear: y });
  });
  // Mevarchim for Cheshvan is in Tishrei (above, since Cheshvan follows Tishrei). Elul blesses Tishrei: never announced.

  out.sort((a, b) => a.day - b.day);
  yearCache.set(key, out);
  return out;
}

/** Events with day in [from, to] (Gregorian day numbers, inclusive). */
export function holidaysInRange(from: number, to: number, israel: boolean) {
  const y0 = toHebrew(from).y;
  const y1 = toHebrew(to).y;
  const out: HolidayEvent[] = [];
  for (let y = y0; y <= y1; y++) for (const e of holidaysOfYear(y, israel)) if (e.day >= from && e.day <= to) out.push(e);
  return out;
}

export const holidaysOn = (day: number, israel: boolean) => holidaysInRange(day, day, israel);
export const yomTovOn = (day: number, israel: boolean) => holidaysOn(day, israel).some((e) => e.yomTov);

/** Display name of an event from a tool's strings (`h_<id>`, with {n} and {month}). */
export function holidayName(e: HolidayEvent, t: Record<string, string>, lang: string, monthLabel: (y: number, m: number) => string) {
  const tpl = t[`h_${e.id}`] ?? e.id;
  return tpl.replace("{n}", String(e.n ?? "")).replace("{month}", e.month ? monthLabel(e.monthYear!, e.month) : "");
}

/** Hebrew name of an event (for showing next to the translation). */
export function holidayNameHe(e: HolidayEvent): string {
  const m = e.month ? monthNameHe(e.monthYear!, e.month) : "";
  const map: Record<string, string> = {
    roshHashana1: "ראש השנה א׳", roshHashana2: "ראש השנה ב׳", erevRoshHashana: "ערב ראש השנה", tzomGedaliah: "צום גדליה", shabbatShuva: "שבת שובה", erevYomKippur: "ערב יום כיפור", yomKippur: "יום כיפור",
    erevSukkot: "ערב סוכות", sukkot1: "סוכות א׳", sukkot2: "סוכות ב׳", sukkotChm: "חול המועד סוכות", hoshanaRaba: "הושענא רבה", shminiAtzeret: "שמיני עצרת", simchatTorah: "שמחת תורה",
    sigd: "סיגד", chanukah: "חנוכה", chanukah8: "זאת חנוכה", chagHaBanot: "חג הבנות", asaraBTevet: "עשרה בטבת", tuBiShvat: "ט״ו בשבט", purimKatan: "פורים קטן", shushanPurimKatan: "שושן פורים קטן",
    shabbatShekalim: "שבת שקלים", shabbatZachor: "שבת זכור", taanitEsther: "תענית אסתר", erevPurim: "ערב פורים", purim: "פורים", shushanPurim: "שושן פורים", purimMeshulash: "פורים המשולש", shabbatParah: "שבת פרה",
    shabbatHaChodesh: "שבת החודש", yomHaAliyah: "יום העלייה", shabbatHaGadol: "שבת הגדול", taanitBechorot: "תענית בכורות", erevPesach: "ערב פסח", pesach1: "פסח א׳", pesach2: "פסח ב׳", pesachChm: "חול המועד פסח",
    pesach7: "שביעי של פסח", pesach8: "אחרון של פסח", yomHaShoah: "יום השואה", yomHaZikaron: "יום הזיכרון", yomHaAtzmaut: "יום העצמאות", pesachSheni: "פסח שני", lagBaOmer: "ל״ג בעומר", yomYerushalayim: "יום ירושלים",
    erevShavuot: "ערב שבועות", shavuot1: "שבועות א׳", shavuot2: "שבועות ב׳", tzomTammuz: "צום י״ז בתמוז", shabbatChazon: "שבת חזון", erevTishaBav: "ערב תשעה באב", tishaBav: "תשעה באב", shabbatNachamu: "שבת נחמו",
    tuBAv: "ט״ו באב", roshHashanaLaBehemot: "ראש השנה למעשר בהמה", leilSelichot: "ליל סליחות", shabbatShirah: "שבת שירה", roshChodesh: `ראש חודש ${m}`, mevarchim: `שבת מברכים ${m}`,
  };
  return map[e.id] ?? "";
}

/** English month label helper for Rosh Chodesh names in tests and fallbacks. */
export const monthLabelEn = (y: number, m: number) => monthNameEn(y, m);
export { monthsInYear };
