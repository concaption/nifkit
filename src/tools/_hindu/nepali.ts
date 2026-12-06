// Bikram Sambat (Nepal's official calendar) by table. Nepal's month lengths are fixed each year by the Nepal
// Panchanga Nirnayak Samiti from a sidereal solar reckoning, so they are looked up, not computed. The table below
// covers 2000-2090 BS (14 April 1943 to April 2034). It was cross-checked to agree in every year between two
// independent open-source packages: nepali-date-converter 3.4.2 (MIT) and bikram-sambat 1.8.1 (Apache-2.0).
// Years after the current one are projections and can change when the Samiti publishes the official calendar.
import { DAY, dayFromYmd } from "../_faith/zone";

/** Each year: 12 digits, month length minus 29 (Baisakh first). */
const ENC = "132321110102,223222101011,223321101011,232321110012,132321110102,223222101011,223321101011,232321110012,222322011002,223222101011,223321101011,232321110012,222322011011,223222101011,223321101011,232321110012,222322011011,223222101011,232321101011,232321110102,222322101011,223222101011,232321110011,232321110102,222322101011,223222101011,232321110012,132321110102,223222101011,223231101011,232321110012,132321110102,223222101011,223321101011,232321110012,132322011002,223222101011,223321101011,232321110012,222322011011,223222101011,223321101011,232321110012,222322011011,223222101011,232321101011,232321110012,222322101011,223222101011,232321110011,232321110102,222322101011,223222101011,232321110011,232321110102,223222101011,223231101011,232321110012,132321110102,223222101011,223321101011,232321110012,132322010102,223222101011,223321101011,232321110012,222322011002,223222101011,223321101011,232321110012,222322011011,223222101011,232321101011,232321110012,222322101011,223222101011,232321110011,232321110102,222322101011,223222101011,232321110011,232321110102,223222101011,223222101011,223221110111,232312110111,132321110111,223222110111,123312110111,132321110111,132321110111";
export const BS_FIRST = 2000;
const LENS = ENC.split(",").map((y) => [...y].map((c) => 29 + Number(c)));
export const BS_LAST = BS_FIRST + LENS.length - 1;
/** 1 Baisakh 2000 BS. */
const EPOCH = dayFromYmd(1943, 4, 14);
const YEAR_START: number[] = [];
{
  let d = EPOCH;
  for (const y of LENS) {
    YEAR_START.push(d);
    d += y.reduce((a, b) => a + b, 0) * DAY;
  }
  YEAR_START.push(d);
}

export const NEPALI_MONTHS = ["बैशाख", "जेठ", "असार", "साउन", "भदौ", "असोज", "कात्तिक", "मंसिर", "पुस", "माघ", "फागुन", "चैत"];
export const NEPALI_MONTHS_EN = ["Baisakh", "Jestha", "Asar", "Shrawan", "Bhadra", "Asoj", "Kartik", "Mangsir", "Poush", "Magh", "Falgun", "Chaitra"];
export const NEPALI_WEEKDAYS = ["आइतबार", "सोमबार", "मंगलबार", "बुधबार", "बिहीबार", "शुक्रबार", "शनिबार"];

/** Days in a BS month (m 1-12); 0 when outside the table. */
export function bsMonthLength(y: number, m: number) {
  return LENS[y - BS_FIRST]?.[m - 1] ?? 0;
}

/** Day number of a BS date, or null if outside the table or invalid. */
export function bsToDay(y: number, m: number, d: number): number | null {
  const lens = LENS[y - BS_FIRST];
  if (!lens || m < 1 || m > 12 || d < 1 || d > lens[m - 1]) return null;
  let day = YEAR_START[y - BS_FIRST];
  for (let i = 0; i < m - 1; i++) day += lens[i] * DAY;
  return day + (d - 1) * DAY;
}

/** BS date of a day number, or null outside 2000-2090 BS. */
export function dayToBs(day: number): { y: number; m: number; d: number } | null {
  if (day < YEAR_START[0] || day >= YEAR_START[YEAR_START.length - 1]) return null;
  let i = 0;
  while (YEAR_START[i + 1] <= day) i++;
  let rest = Math.round((day - YEAR_START[i]) / DAY);
  const lens = LENS[i];
  let m = 0;
  while (rest >= lens[m]) rest -= lens[m++];
  return { y: BS_FIRST + i, m: m + 1, d: rest + 1 };
}

/** Western digits to Devanagari digits. */
export const nepaliDigits = (s: string | number) => String(s).replace(/[0-9]/g, (c) => "०१२३४५६७८९"[Number(c)]);
