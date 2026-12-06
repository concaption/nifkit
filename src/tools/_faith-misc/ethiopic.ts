// Ethiopian (Amete Mihret) and Coptic (Era of the Martyrs) calendars: twelve months of 30 days and a 13th
// month of 5 days (6 in the year before a Julian leap year: year mod 4 = 3). Pure JDN arithmetic, so it
// works in every browser. Epochs: 1 Meskerem 1 E.C. = JDN 1724221; 1 Thout 1 A.M. = JDN 1825030.
import { dayFromJdn, easterOrthodox, jdnFromDay, julianToJdn } from "../_faith/computus";
import { DAY, dayFromYmd } from "../_faith/zone";

export type EthCal = "ethiopic" | "coptic";
const EPOCH: Record<EthCal, number> = { ethiopic: 1724221, coptic: 1825030 };
export type EDate = { y: number; m: number; d: number };

export const isLeap = (y: number) => ((y % 4) + 4) % 4 === 3;
export const monthDays = (y: number, m: number) => (m < 13 ? 30 : isLeap(y) ? 6 : 5);

export function toJdn(cal: EthCal, { y, m, d }: EDate) {
  return EPOCH[cal] + 365 * (y - 1) + Math.floor(y / 4) + 30 * (m - 1) + d - 1;
}
export function fromJdn(cal: EthCal, jdn: number): EDate {
  const y = Math.floor((4 * (jdn - EPOCH[cal]) + 1463) / 1461);
  const doy = jdn - toJdn(cal, { y, m: 1, d: 1 });
  const m = Math.floor(doy / 30) + 1;
  return { y, m, d: doy - (m - 1) * 30 + 1 };
}
export const toEth = (cal: EthCal, day: number) => fromJdn(cal, jdnFromDay(day));
export function fromEth(cal: EthCal, e: EDate): number | null {
  if (e.m < 1 || e.m > 13 || e.d < 1 || e.d > monthDays(e.y, e.m)) return null;
  return dayFromJdn(toJdn(cal, e));
}

/** Ge'ez (Amharic) month names with transliteration. */
export const ETH_MONTHS = [
  ["መስከረም", "Meskerem"], ["ጥቅምት", "Tikimt"], ["ኅዳር", "Hidar"], ["ታኅሣሥ", "Tahsas"], ["ጥር", "Tir"], ["የካቲት", "Yekatit"],
  ["መጋቢት", "Megabit"], ["ሚያዝያ", "Miyazya"], ["ግንቦት", "Ginbot"], ["ሰኔ", "Sene"], ["ሐምሌ", "Hamle"], ["ነሐሴ", "Nehase"], ["ጳጉሜ", "Pagume"],
] as const;
/** Coptic month names (Bohairic, Latin script) with the Arabic forms used in Egypt. */
export const COPTIC_MONTHS = [
  ["Thout", "توت"], ["Paopi", "بابه"], ["Hathor", "هاتور"], ["Koiak", "كيهك"], ["Tobi", "طوبة"], ["Meshir", "أمشير"],
  ["Paremhat", "برمهات"], ["Parmouti", "برمودة"], ["Pashons", "بشنس"], ["Paoni", "بؤونة"], ["Epip", "أبيب"], ["Mesori", "مسرى"], ["Pi Kogi Enavot", "نسيء"],
] as const;
/** Ethiopian weekday names (Sunday first). */
export const ETH_WEEKDAYS = [["እሑድ", "Ehud"], ["ሰኞ", "Segno"], ["ማክሰኞ", "Maksegno"], ["ረቡዕ", "Rebu"], ["ሐሙስ", "Hamus"], ["ዓርብ", "Arb"], ["ቅዳሜ", "Kidame"]] as const;

/** Christmas in both churches is 25 December of the Julian calendar (7 January from 1901 to 2099). */
export const julianChristmas = (gy: number) => dayFromJdn(julianToJdn(gy - 1, 12, 25));

export type Feast = { key: string; cal: EthCal | "both"; rule: { m: number; d: number } | { easter: number } | { julianXmas: true }; days?: number; fast?: boolean };
export const FEASTS: Feast[] = [
  { key: "enkutatash", cal: "ethiopic", rule: { m: 1, d: 1 } },
  { key: "meskel", cal: "ethiopic", rule: { m: 1, d: 17 } },
  { key: "genna", cal: "ethiopic", rule: { julianXmas: true } },
  { key: "timket", cal: "ethiopic", rule: { m: 5, d: 11 } },
  { key: "hudade", cal: "ethiopic", rule: { easter: -55 }, days: 55, fast: true },
  { key: "hosanna", cal: "both", rule: { easter: -7 } },
  { key: "siklet", cal: "both", rule: { easter: -2 } },
  { key: "fasika", cal: "both", rule: { easter: 0 } },
  { key: "ascension", cal: "both", rule: { easter: 39 } },
  { key: "pentecost", cal: "both", rule: { easter: 49 } },
  { key: "buhe", cal: "ethiopic", rule: { m: 12, d: 13 } },
  { key: "filseta", cal: "ethiopic", rule: { m: 12, d: 1 }, days: 16, fast: true },
  { key: "nayrouz", cal: "coptic", rule: { m: 1, d: 1 } },
  { key: "feastCross", cal: "coptic", rule: { m: 1, d: 17 } },
  { key: "copticXmas", cal: "coptic", rule: { julianXmas: true } },
  { key: "theophany", cal: "coptic", rule: { m: 5, d: 11 } },
  { key: "jonah", cal: "coptic", rule: { easter: -69 }, days: 3, fast: true },
  { key: "greatLent", cal: "coptic", rule: { easter: -55 }, days: 55, fast: true },
  { key: "annunciation", cal: "coptic", rule: { m: 7, d: 29 } },
  { key: "entryEgypt", cal: "coptic", rule: { m: 9, d: 24 } },
  { key: "apostles", cal: "coptic", rule: { m: 11, d: 5 } },
  { key: "transfiguration", cal: "coptic", rule: { m: 12, d: 13 } },
];

/** Feast days (first day) in Gregorian year gy for a calendar's church. */
export function feastsInYear(gy: number, cal: EthCal) {
  const from = dayFromYmd(gy, 1, 1);
  const to = dayFromYmd(gy + 1, 1, 1);
  const out: { f: Feast; day: number }[] = [];
  for (const f of FEASTS) {
    if (f.cal !== "both" && f.cal !== cal) continue;
    const r = f.rule;
    if ("easter" in r) out.push({ f, day: easterOrthodox(gy) + r.easter * DAY });
    else if ("julianXmas" in r) out.push({ f, day: julianChristmas(gy) });
    else {
      const y0 = toEth(cal, from).y;
      for (const y of [y0, y0 + 1]) {
        const d = fromEth(cal, { y, m: r.m, d: r.d });
        if (d !== null) out.push({ f, day: d });
      }
    }
  }
  return out.filter((x) => x.day >= from && x.day < to).sort((a, b) => a.day - b.day);
}

/** Ethiopian clock: hours counted from 6:00 (dawn) and 18:00 (dusk). Returns hour 1-12, minute and day/night. */
export function ethiopianClock(h: number, min: number) {
  const shifted = (h + 18) % 24; // 07:00 becomes 1 in the day
  const hour = shifted % 12 === 0 ? 12 : shifted % 12;
  return { hour, min, night: h < 6 || h >= 18 };
}
