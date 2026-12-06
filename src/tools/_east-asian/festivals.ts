// Festival rules for the lunar calendars. A festival is a lunar month/day in the regular (non-leap) month,
// a solar term, "the last day of the year", or a day count from a solar term (Korean Hansik). Dates are
// computed per lunar year, so the Spring Festival of year y and the eve that closes it belong together.
import type { Astro } from "../_faith/astro";
import type { Lunisolar } from "../_faith/lunisolar";
import { DAY, dayOf } from "../_faith/zone";
import { lunarToDay } from "./engines";
import { yearTerms } from "./terms";

export type FestRule =
  | { kind: "lunar"; m: number; d: number }
  | { kind: "eve" }
  | { kind: "term"; index: number }
  | { kind: "afterTerm"; index: number; days: number; prevYear?: boolean };
export type Festival = {
  id: string;
  /** Native name. */
  native: string;
  rule: FestRule;
  /** Days observed (Seollal and Chuseok are three-day holidays starting the day before). */
  span?: number;
  /** Offset of the first observed day from the main day. */
  lead?: number;
  tags: ("major" | "folk" | "taoist" | "public" | "memorial")[];
};

export type FestivalHit = { f: Festival; day: number; first: number; last: number };

/** Main day of a festival in lunar year y (the Gregorian date may fall in y or, for winter rites, y + 1). */
export function festivalDay(A: Astro, L: Lunisolar, tz: string, f: Festival, y: number): number | null {
  const r = f.rule;
  switch (r.kind) {
    case "lunar":
      return lunarToDay(L, y, r.m, r.d);
    case "eve":
      return L.newYear(y + 1) - DAY;
    case "term": {
      // The term that falls inside lunar year y (between its new year and the next).
      const a = L.newYear(y);
      const b = L.newYear(y + 1);
      for (const gy of [y, y + 1]) {
        const t = yearTerms(A, gy).find((x) => x.index === r.index);
        if (!t) continue;
        const d = dayOf(t.ms, tz);
        if (d >= a && d < b) return d;
      }
      return null;
    }
    case "afterTerm": {
      const gy = r.prevYear ? y - 1 : y;
      const t = yearTerms(A, gy).find((x) => x.index === r.index);
      return t ? dayOf(t.ms, tz) + r.days * DAY : null;
    }
  }
}

export function festivalsOfYear(A: Astro, L: Lunisolar, tz: string, list: Festival[], y: number): FestivalHit[] {
  const out: FestivalHit[] = [];
  for (const f of list) {
    const d = festivalDay(A, L, tz, f, y);
    if (d === null) continue;
    const first = d + (f.lead ?? 0) * DAY;
    out.push({ f, day: d, first, last: first + ((f.span ?? 1) - 1) * DAY });
  }
  return out.sort((a, b) => a.day - b.day);
}

// Term indexes: 0 春分, 1 清明, 6 夏至, 18 冬至, 21 立春.
export const CHINESE_FESTIVALS: Festival[] = [
  { id: "spring", native: "春节", rule: { kind: "lunar", m: 1, d: 1 }, tags: ["major", "public"] },
  { id: "caishen", native: "破五 (迎财神)", rule: { kind: "lunar", m: 1, d: 5 }, tags: ["folk"] },
  { id: "yuhuang", native: "玉皇诞", rule: { kind: "lunar", m: 1, d: 9 }, tags: ["taoist"] },
  { id: "lantern", native: "元宵节 (上元)", rule: { kind: "lunar", m: 1, d: 15 }, tags: ["major", "taoist"] },
  { id: "longtaitou", native: "龙抬头", rule: { kind: "lunar", m: 2, d: 2 }, tags: ["folk"] },
  { id: "laojun", native: "太上老君诞", rule: { kind: "lunar", m: 2, d: 15 }, tags: ["taoist"] },
  { id: "shangsi", native: "上巳节", rule: { kind: "lunar", m: 3, d: 3 }, tags: ["folk", "taoist"] },
  { id: "mazu", native: "妈祖诞", rule: { kind: "lunar", m: 3, d: 23 }, tags: ["folk", "taoist"] },
  { id: "qingming", native: "清明节", rule: { kind: "term", index: 1 }, tags: ["major", "public", "memorial"] },
  { id: "duanwu", native: "端午节", rule: { kind: "lunar", m: 5, d: 5 }, tags: ["major", "public"] },
  { id: "guandi", native: "关帝诞", rule: { kind: "lunar", m: 6, d: 24 }, tags: ["taoist"] },
  { id: "qixi", native: "七夕", rule: { kind: "lunar", m: 7, d: 7 }, tags: ["folk"] },
  { id: "zhongyuan", native: "中元节 (盂兰盆)", rule: { kind: "lunar", m: 7, d: 15 }, tags: ["major", "taoist", "memorial"] },
  { id: "midautumn", native: "中秋节", rule: { kind: "lunar", m: 8, d: 15 }, tags: ["major", "public"] },
  { id: "chongyang", native: "重阳节", rule: { kind: "lunar", m: 9, d: 9 }, tags: ["major", "memorial"] },
  { id: "hanyi", native: "寒衣节", rule: { kind: "lunar", m: 10, d: 1 }, tags: ["folk", "memorial"] },
  { id: "xiayuan", native: "下元节", rule: { kind: "lunar", m: 10, d: 15 }, tags: ["taoist"] },
  { id: "dongzhi", native: "冬至", rule: { kind: "term", index: 18 }, tags: ["major"] },
  { id: "laba", native: "腊八节", rule: { kind: "lunar", m: 12, d: 8 }, tags: ["folk"] },
  { id: "xiaonianN", native: "小年 (北方, 祭灶)", rule: { kind: "lunar", m: 12, d: 23 }, tags: ["folk", "taoist"] },
  { id: "xiaonianS", native: "小年 (南方)", rule: { kind: "lunar", m: 12, d: 24 }, tags: ["folk"] },
  { id: "chuxi", native: "除夕", rule: { kind: "eve" }, tags: ["major", "public"] },
];

export const VIETNAMESE_FESTIVALS: Festival[] = [
  { id: "tet", native: "Tết Nguyên Đán", rule: { kind: "lunar", m: 1, d: 1 }, span: 3, tags: ["major", "public"] },
  { id: "nguyentieu", native: "Tết Nguyên Tiêu (Rằm tháng Giêng)", rule: { kind: "lunar", m: 1, d: 15 }, tags: ["major"] },
  { id: "hanthuc", native: "Tết Hàn Thực", rule: { kind: "lunar", m: 3, d: 3 }, tags: ["folk"] },
  { id: "hungvuong", native: "Giỗ Tổ Hùng Vương", rule: { kind: "lunar", m: 3, d: 10 }, tags: ["major", "public", "memorial"] },
  { id: "thanhminh", native: "Tết Thanh Minh", rule: { kind: "term", index: 1 }, tags: ["memorial"] },
  { id: "doanngo", native: "Tết Đoan Ngọ", rule: { kind: "lunar", m: 5, d: 5 }, tags: ["folk"] },
  { id: "vulan", native: "Lễ Vu Lan (Rằm tháng Bảy)", rule: { kind: "lunar", m: 7, d: 15 }, tags: ["major", "memorial"] },
  { id: "trungthu", native: "Tết Trung Thu", rule: { kind: "lunar", m: 8, d: 15 }, tags: ["major"] },
  { id: "trungcuu", native: "Tết Trùng Cửu", rule: { kind: "lunar", m: 9, d: 9 }, tags: ["folk"] },
  { id: "hado", native: "Tết Hạ Nguyên", rule: { kind: "lunar", m: 10, d: 15 }, tags: ["folk"] },
  { id: "ongtao", native: "Ông Công Ông Táo", rule: { kind: "lunar", m: 12, d: 23 }, tags: ["major", "folk"] },
  { id: "giaothua", native: "Giao thừa", rule: { kind: "eve" }, tags: ["major"] },
];

export const KOREAN_FESTIVALS: Festival[] = [
  { id: "seollal", native: "설날", rule: { kind: "lunar", m: 1, d: 1 }, span: 3, lead: -1, tags: ["major", "public"] },
  { id: "daeboreum", native: "정월 대보름", rule: { kind: "lunar", m: 1, d: 15 }, tags: ["folk"] },
  // Hansik: the 105th day after the winter solstice.
  { id: "hansik", native: "한식", rule: { kind: "afterTerm", index: 18, days: 105, prevYear: true }, tags: ["memorial"] },
  { id: "buddha", native: "부처님 오신 날", rule: { kind: "lunar", m: 4, d: 8 }, tags: ["public"] },
  { id: "dano", native: "단오", rule: { kind: "lunar", m: 5, d: 5 }, tags: ["folk"] },
  { id: "chilseok", native: "칠석", rule: { kind: "lunar", m: 7, d: 7 }, tags: ["folk"] },
  { id: "baekjung", native: "백중", rule: { kind: "lunar", m: 7, d: 15 }, tags: ["folk"] },
  { id: "chuseok", native: "추석", rule: { kind: "lunar", m: 8, d: 15 }, span: 3, lead: -1, tags: ["major", "public"] },
  { id: "dongji", native: "동지", rule: { kind: "term", index: 18 }, tags: ["folk"] },
];
