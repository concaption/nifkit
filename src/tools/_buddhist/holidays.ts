// Buddhist holidays by tradition and country, for a Gregorian year. Each tradition uses its own calendar:
//   Thailand, Laos, Cambodia: the Thai/Khmer arithmetic lunar calendar (./thai.ts)
//   Sri Lanka: Poya days (./uposatha.ts)
//   China, Taiwan, Hong Kong, Vietnam, Korea: the East Asian lunisolar calendars (../_faith/lunisolar.ts)
//   Japan: fixed Gregorian dates (Meiji reform) and the equinoxes
//   Tibet: the Phugpa calendar (./tibetan.ts)
import type { Astro } from "../_faith/astro";
import { LUNISOLAR, makeLunisolar } from "../_faith/lunisolar";
import { DAY, dayFromYmd } from "../_faith/zone";
import { THAI_FIRST, THAI_LAST, thaiDay, yearKind } from "./thai";
import { poyaDays } from "./uposatha";
import { losar, tibDay } from "./tibetan";

export type Tradition = "thailand" | "laos" | "cambodia" | "sriLanka" | "myanmar" | "chinese" | "vietnam" | "korea" | "japan" | "tibet";
export const TRADITIONS: Tradition[] = ["thailand", "laos", "cambodia", "sriLanka", "myanmar", "chinese", "vietnam", "korea", "japan", "tibet"];

export type BHoliday = {
  id: string;
  tradition: Tradition;
  day: number;
  /** Last day for multi-day observances (inclusive). */
  end?: number;
  /** Lunar date in the tradition's calendar, as a label key and numbers (for display). */
  lunar?: string;
  /** Rests on an estimate (no published list or a calendar we approximate). */
  approx?: boolean;
  /** Vesak / Buddha's birthday in that tradition (used for the Vesak comparison). */
  vesak?: boolean;
};

function thai(y: number, tr: "thailand" | "laos" | "cambodia"): BHoliday[] {
  if (y < THAI_FIRST || y > THAI_LAST) return [];
  const am = yearKind(y) === "athikamat";
  const khmer = tr === "cambodia";
  const d = (m: number, waxing: boolean, n: number, second = false) => thaiDay(y, m, waxing, n, second)!;
  const lunar = (m: number, waxing: boolean, n: number, second = false) => `${second ? "8.8" : m}|${waxing ? "waxing" : "waning"}|${n}`;
  const makhaM = am && !khmer ? 4 : 3;
  const visM = am && !khmer ? 7 : 6;
  const asalha = d(8, true, 15, am);
  const okPhansa = d(11, true, 15);
  const out: BHoliday[] = [
    { id: tr === "laos" ? "bounMakha" : tr === "cambodia" ? "meakBochea" : "makhaBucha", tradition: tr, day: d(makhaM, true, 15), lunar: lunar(makhaM, true, 15) },
    { id: tr === "laos" ? "bounVisakha" : tr === "cambodia" ? "visakBochea" : "visakhaBucha", tradition: tr, day: d(visM, true, 15), lunar: lunar(visM, true, 15), vesak: true },
    { id: "atthamiBucha", tradition: tr, day: d(visM, false, 8), lunar: lunar(visM, false, 8) },
  ];
  if (tr === "thailand") {
    out.push(
      { id: "asalhaBucha", tradition: tr, day: asalha, lunar: lunar(8, true, 15, am) },
      { id: "khaoPhansa", tradition: tr, day: asalha + DAY, end: okPhansa, lunar: lunar(8, false, 1, am) },
      { id: "okPhansa", tradition: tr, day: okPhansa, lunar: lunar(11, true, 15) },
      { id: "kathina", tradition: tr, day: okPhansa + DAY, end: d(12, true, 15), lunar: lunar(11, false, 1) },
      { id: "loyKrathong", tradition: tr, day: d(12, true, 15), lunar: lunar(12, true, 15) },
    );
  } else if (tr === "laos") {
    // Lao Buddhist Lent begins on the Asalha full moon itself, a day before the Thai one.
    out.push(
      { id: "bounKhaoPhansa", tradition: tr, day: asalha, end: okPhansa, lunar: lunar(8, true, 15, am) },
      { id: "bounKhaoPadapdin", tradition: tr, day: d(9, false, 14), lunar: lunar(9, false, 14) },
      { id: "bounKhaoSalak", tradition: tr, day: d(10, true, 15), lunar: lunar(10, true, 15) },
      { id: "bounOkPhansa", tradition: tr, day: okPhansa, lunar: lunar(11, true, 15) },
      { id: "bounThatLuang", tradition: tr, day: d(12, true, 15), lunar: lunar(12, true, 15) },
    );
  } else {
    const pchum = d(10, false, 15);
    out.push(
      { id: "cholVassa", tradition: tr, day: asalha + DAY, end: okPhansa, lunar: lunar(8, false, 1, am) },
      { id: "pchumBen", tradition: tr, day: pchum - 14 * DAY, end: pchum, lunar: lunar(10, false, 15) },
      { id: "chenVassa", tradition: tr, day: okPhansa, lunar: lunar(11, true, 15) },
      { id: "kathina", tradition: tr, day: okPhansa + DAY, end: d(12, true, 15), lunar: lunar(11, false, 1) },
    );
  }
  return out;
}

const POYA_MEANING: Record<string, string> = {
  duruthu: "duruthu", navam: "navam", medin: "medin", bak: "bak", vesak: "vesakPoya", poson: "poson", esala: "esala", nikini: "nikini", binara: "binara", vap: "vap", il: "il", unduvap: "unduvap",
};
function sriLanka(A: Astro, y: number): BHoliday[] {
  return poyaDays(A, dayFromYmd(y, 1, 1), dayFromYmd(y, 12, 31)).map((p) => ({
    id: p.adhi ? "adhiPoya" : POYA_MEANING[p.month] ?? "poya",
    tradition: "sriLanka" as const,
    day: p.day,
    lunar: `${p.adhi ? "adhi " : ""}${p.month}`,
    approx: p.estimated,
    vesak: p.month === "vesak" && !p.adhi,
  }));
}

/** Myanmar: full-moon festivals, taken as the astronomical full moon in Myanmar time (approximate). */
function myanmar(A: Astro, y: number): BHoliday[] {
  const poya = poyaDays(A, dayFromYmd(y, 1, 1), dayFromYmd(y, 12, 31)).filter((p) => !p.adhi);
  const mm = (day: number) => {
    const fm = A.fullMoons(day - 3 * DAY, day + 3 * DAY)[0];
    return Math.floor((fm + 390 * 60000) / DAY) * DAY;
  };
  const by = (m: string) => poya.find((p) => p.month === m);
  const list: [string, string, boolean?][] = [["vesak", "kason", true], ["esala", "waso"], ["vap", "thadingyut"], ["il", "tazaungdaing"]];
  return list.flatMap(([m, id, vesak]) => {
    const p = by(m);
    return p ? [{ id, tradition: "myanmar" as const, day: mm(p.day), approx: true, vesak }] : [];
  });
}

const EAST: Record<"chinese" | "vietnam" | "korea", [string, number, number, boolean?][]> = {
  chinese: [
    ["maitreya", 1, 1], ["nirvana", 2, 15], ["guanyinBirth", 2, 19], ["samantabhadra", 2, 21], ["manjushri", 4, 4], ["buddhaBirthday", 4, 8, true],
    ["guanyinEnlight", 6, 19], ["ullambana", 7, 15], ["ksitigarbha", 7, 30], ["guanyinRenounce", 9, 19], ["medicineBuddha", 9, 30], ["amitabha", 11, 17], ["bodhiDay", 12, 8],
  ],
  vietnam: [["phatDan", 4, 15, true], ["vuLan", 7, 15], ["bodhiDay", 12, 8]],
  korea: [["buddhaBirthday", 4, 8, true], ["ullambana", 7, 15], ["bodhiDay", 12, 8]],
};
function eastAsia(A: Astro, y: number, tr: "chinese" | "vietnam" | "korea"): BHoliday[] {
  const cal = makeLunisolar(A, tr === "chinese" ? LUNISOLAR.chinese : tr === "vietnam" ? LUNISOLAR.vietnamese : LUNISOLAR.korean);
  const out: BHoliday[] = [];
  for (const ly of [y - 1, y]) {
    const months = cal.yearMonths(ly);
    for (const [id, m, d, vesak] of EAST[tr]) {
      const mo = months.find((x) => x.month === m && !x.leap);
      if (!mo) continue;
      // A 30th in a 29-day month is kept on the 29th.
      const day = mo.start + (Math.min(d, mo.days) - 1) * DAY;
      if (new Date(day).getUTCFullYear() === y) out.push({ id, tradition: tr, day, lunar: `${m}|${Math.min(d, mo.days)}`, vesak });
    }
  }
  return out;
}

function japan(A: Astro, y: number): BHoliday[] {
  const s = A.seasons(y);
  const jst = (ms: number) => Math.floor((ms + 540 * 60000) / DAY) * DAY;
  const spring = jst(s.marEquinox);
  const autumn = jst(s.sepEquinox);
  return [
    { id: "nehanE", tradition: "japan", day: dayFromYmd(y, 2, 15) },
    { id: "higanSpring", tradition: "japan", day: spring - 3 * DAY, end: spring + 3 * DAY },
    { id: "hanamatsuri", tradition: "japan", day: dayFromYmd(y, 4, 8), vesak: true },
    { id: "obon", tradition: "japan", day: dayFromYmd(y, 8, 13), end: dayFromYmd(y, 8, 16) },
    { id: "higanAutumn", tradition: "japan", day: autumn - 3 * DAY, end: autumn + 3 * DAY },
    { id: "rohatsu", tradition: "japan", day: dayFromYmd(y, 12, 8) },
    { id: "joyaNoKane", tradition: "japan", day: dayFromYmd(y, 12, 31) },
  ];
}

/** Tibetan festivals of Gregorian year y (no astronomy needed). */
export function tibet(y: number): BHoliday[] {
  const l = losar(y);
  const list: [string, number, number, boolean?][] = [["chotrul", 1, 15], ["sagaDawa", 4, 15, true], ["dzamlingChisang", 5, 15], ["chokhor", 6, 4], ["lhabab", 9, 22], ["gandenNgamchoe", 10, 25]];
  return [
    { id: "losar", tradition: "tibet", day: l, end: l + 2 * DAY, lunar: "1|1" },
    ...list.map(([id, m, d, vesak]) => ({ id, tradition: "tibet" as const, day: tibDay(y, m, d), lunar: `${m}|${d}`, vesak })),
  ];
}

/** All holidays of a tradition in Gregorian year y, sorted. */
export function buddhistHolidays(A: Astro, y: number, tr: Tradition): BHoliday[] {
  const list =
    tr === "thailand" || tr === "laos" || tr === "cambodia" ? thai(y, tr)
    : tr === "sriLanka" ? sriLanka(A, y)
    : tr === "myanmar" ? myanmar(A, y)
    : tr === "japan" ? japan(A, y)
    : tr === "tibet" ? tibet(y)
    : eastAsia(A, y, tr);
  return list.sort((a, b) => a.day - b.day);
}
