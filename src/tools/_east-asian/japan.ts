// Japanese calendar notes (暦注) from the kyureki (old lunisolar calendar, our engine at UTC+9) and the solar
// terms: rokuyo (六曜), selected days (選日: 天赦日, 一粒万倍日, 不成就日, 寅の日, 巳の日, 己巳の日) and the
// zassetsu (雑節: 節分, 彼岸, 社日 not included, 八十八夜, 入梅, 半夏生, 土用, 二百十日, 二百二十日).
// Cultural and traditional only: no claims about outcomes.
import type { Astro } from "../_faith/astro";
import type { LunarDate } from "../_faith/lunisolar";
import { ganzhiDay } from "../_faith/lunisolar";
import { DAY, dayOf } from "../_faith/zone";
import { cycleIndex } from "./cycle";
import { solarMonth, yearTerms } from "./terms";

export const ROKUYO = ["大安", "赤口", "先勝", "友引", "先負", "仏滅"] as const;
export const ROKUYO_KEY = ["taian", "shakko", "sensho", "tomobiki", "senbu", "butsumetsu"] as const;
export const ROKUYO_KANA = ["たいあん", "しゃっこう", "せんしょう", "ともびき", "せんぶ", "ぶつめつ"];
/** Rokuyo index of a kyureki date: (month + day) mod 6, leap months counted as their base month. */
export const rokuyo = (p: { month: number; day: number }) => (p.month + p.day) % 6;

const JST = "Asia/Tokyo";
// 一粒万倍日: day branches for each solar month (0 = 寅 month from 立春).
const ICHIRYU: number[][] = [[1, 6], [2, 9], [0, 3], [3, 4], [5, 6], [9, 6], [0, 7], [3, 8], [9, 6], [9, 10], [11, 0], [3, 0]];
// 不成就日 by kyureki month: day numbers mod 8 pattern starts.
const FUJOJU_START = [3, 2, 1, 4, 5, 6, 3, 2, 1, 4, 5, 6];

export type Senjitsu = "tenshanichi" | "ichiryu" | "fujoju" | "tora" | "mi" | "tsuchinotomi";

/** Selected days (選日) of a JST civil day. */
export function senjitsu(A: Astro, day: number, p: LunarDate): Senjitsu[] {
  const out: Senjitsu[] = [];
  const g = ganzhiDay(day);
  const idx = cycleIndex(g.stem, g.branch);
  const sm = solarMonth(A, day + 3 * 3600000); // JST noon
  // 天赦日: spring 戊寅, summer 甲午, autumn 戊申, winter 甲子 (seasons from 立春, 立夏, 立秋, 立冬).
  const season = Math.floor(sm.month / 3);
  const tensha = [cycleIndex(4, 2), cycleIndex(0, 6), cycleIndex(4, 8), cycleIndex(0, 0)][season];
  if (idx === tensha) out.push("tenshanichi");
  if (ICHIRYU[sm.month].includes(g.branch)) out.push("ichiryu");
  const st = FUJOJU_START[p.month - 1];
  if (p.day >= st && (p.day - st) % 8 === 0) out.push("fujoju");
  if (g.branch === 2) out.push("tora");
  if (g.branch === 5) out.push(idx === cycleIndex(5, 5) ? "tsuchinotomi" : "mi");
  return out;
}

export type Zassetsu = { key: string; native: string; day: number; last?: number };

const cache = new Map<number, Zassetsu[]>();
/** Zassetsu of Gregorian year y, dated in JST. */
export function zassetsu(A: Astro, y: number): Zassetsu[] {
  const hit = cache.get(y);
  if (hit) return hit;
  const T = yearTerms(A, y);
  const term = (i: number) => dayOf(T.find((x) => x.index === i)!.ms, JST);
  const lon = (deg: number) => {
    const from = Date.UTC(y, 0, 1);
    const r = A.sunLonTimes(deg, from, Date.UTC(y + 1, 0, 1));
    return r.length ? dayOf(r[0], JST) : NaN;
  };
  const risshun = term(21);
  const spring = term(0);
  const autumn = term(12);
  const out: Zassetsu[] = [
    { key: "setsubun", native: "節分", day: risshun - DAY },
    { key: "higanSpring", native: "春の彼岸", day: spring - 3 * DAY, last: spring + 3 * DAY },
    { key: "hachijuhachiya", native: "八十八夜", day: risshun + 87 * DAY },
    { key: "nyubai", native: "入梅", day: lon(80) },
    { key: "hangesho", native: "半夏生", day: lon(100) },
    { key: "doyoWinter", native: "冬の土用", day: lon(297), last: risshun - DAY },
    { key: "doyoSpring", native: "春の土用", day: lon(27), last: term(3) - DAY },
    { key: "doyoSummer", native: "夏の土用", day: lon(117), last: term(9) - DAY },
    { key: "nihyakutoka", native: "二百十日", day: risshun + 209 * DAY },
    { key: "nihyakuhatsuka", native: "二百二十日", day: risshun + 219 * DAY },
    { key: "higanAutumn", native: "秋の彼岸", day: autumn - 3 * DAY, last: autumn + 3 * DAY },
    { key: "doyoAutumn", native: "秋の土用", day: lon(207), last: term(15) - DAY },
  ];
  out.sort((a, b) => a.day - b.day);
  cache.set(y, out);
  return out;
}
