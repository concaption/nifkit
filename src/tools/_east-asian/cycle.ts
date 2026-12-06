// Names for the East Asian calendar tools: stems and branches in Chinese, pinyin, Vietnamese, Korean and
// Japanese; elements; lunar month and day names per calendar; the 24 solar terms in each language.
// Pure data and string helpers. The engines live in ../_faith/lunisolar.ts (makeLunisolar, ganzhiYear,
// ganzhiDay); this file only names their output.
//
//   cycleIndex(stem, branch)      // 0..59 (0 = 甲子)
//   cycleText(i, "vi")            // "Giáp Tý"
//   monthLabel("zh", 8, false)    // "八月"; monthLabel("vi", 1, true) -> "Tháng Giêng nhuận"
//   dayLabel("zh", 15)            // "十五"
import { BRANCHES, STEMS } from "../_faith/lunisolar";

export { STEMS, BRANCHES };
export type Script = "zh" | "zht" | "vi" | "ko" | "ja" | "pinyin";

export const STEM_PINYIN = ["jiǎ", "yǐ", "bǐng", "dīng", "wù", "jǐ", "gēng", "xīn", "rén", "guǐ"];
export const BRANCH_PINYIN = ["zǐ", "chǒu", "yín", "mǎo", "chén", "sì", "wǔ", "wèi", "shēn", "yǒu", "xū", "hài"];
export const STEM_VI = ["Giáp", "Ất", "Bính", "Đinh", "Mậu", "Kỷ", "Canh", "Tân", "Nhâm", "Quý"];
export const BRANCH_VI = ["Tý", "Sửu", "Dần", "Mão", "Thìn", "Tỵ", "Ngọ", "Mùi", "Thân", "Dậu", "Tuất", "Hợi"];
export const STEM_KO = ["갑", "을", "병", "정", "무", "기", "경", "신", "임", "계"];
export const BRANCH_KO = ["자", "축", "인", "묘", "진", "사", "오", "미", "신", "유", "술", "해"];
export const STEM_JA = ["きのえ", "きのと", "ひのえ", "ひのと", "つちのえ", "つちのと", "かのえ", "かのと", "みずのえ", "みずのと"];
export const BRANCH_JA = ["ね", "うし", "とら", "う", "たつ", "み", "うま", "ひつじ", "さる", "とり", "いぬ", "い"];
/** Japanese eto kanji for the branches' animals as used in nengajo (子 丑 寅 ...) are the branches themselves. */

/** Element keys: index = Math.floor(stem / 2). */
export const ELEMENTS = ["wood", "fire", "earth", "metal", "water"] as const;
export type Element = (typeof ELEMENTS)[number];
export const ELEMENT_ZH = ["木", "火", "土", "金", "水"];
export const stemElement = (s: number): Element => ELEMENTS[Math.floor(s / 2)];
/** 0 = yang, 1 = yin. */
export const stemPolarity = (s: number) => s % 2;
/** Main element of each branch (子 water, 丑 earth, 寅 wood ...). */
export const BRANCH_ELEMENT: Element[] = ["water", "earth", "wood", "wood", "earth", "fire", "fire", "earth", "metal", "metal", "earth", "water"];
/** Hidden stems (藏干) of each branch, main qi first. */
export const HIDDEN_STEMS: number[][] = [[9], [5, 9, 7], [0, 2, 4], [1], [4, 1, 9], [2, 6, 4], [3, 5], [5, 3, 1], [6, 8, 4], [7], [4, 7, 3], [8, 0]];

/** Index 0..59 in the sexagenary cycle (甲子 = 0) for a stem and branch of the same parity. */
export const cycleIndex = (stem: number, branch: number) => (((6 * stem - 5 * branch) % 60) + 60) % 60;
export const cycleStem = (i: number) => ((i % 10) + 10) % 10;
export const cycleBranch = (i: number) => ((i % 12) + 12) % 12;

export function cycleText(i: number, script: Script = "zh") {
  const s = cycleStem(i);
  const b = cycleBranch(i);
  switch (script) {
    case "vi":
      return `${STEM_VI[s]} ${BRANCH_VI[b]}`;
    case "ko":
      return STEM_KO[s] + BRANCH_KO[b];
    case "ja":
      return `${STEM_JA[s]}${BRANCH_JA[b]}`;
    case "pinyin":
      return `${STEM_PINYIN[s]}${BRANCH_PINYIN[b]}`;
    default:
      return STEMS[s] + BRANCHES[b];
  }
}

// ---- Lunar month and day names ----

const ZH_MONTH = ["正", "二", "三", "四", "五", "六", "七", "八", "九", "十", "冬", "腊"];
const ZHT_MONTH = ["正", "二", "三", "四", "五", "六", "七", "八", "九", "十", "冬", "臘"];
const JA_MONTH = ["睦月", "如月", "弥生", "卯月", "皐月", "水無月", "文月", "葉月", "長月", "神無月", "霜月", "師走"];
const VI_MONTH = ["Giêng", "Hai", "Ba", "Tư", "Năm", "Sáu", "Bảy", "Tám", "Chín", "Mười", "Mười Một", "Chạp"];
const ZH_NUM = ["", "一", "二", "三", "四", "五", "六", "七", "八", "九", "十"];

/** Native name of a lunar month. */
export function monthLabel(script: Script, month: number, leap: boolean) {
  switch (script) {
    case "vi":
      return `Tháng ${VI_MONTH[month - 1]}${leap ? " nhuận" : ""}`;
    case "ko":
      return `${leap ? "윤" : ""}${month}월`;
    case "ja":
      return `${leap ? "閏" : ""}${["一", "二", "三", "四", "五", "六", "七", "八", "九", "十", "十一", "十二"][month - 1]}月`;
    case "zht":
      return `${leap ? "閏" : ""}${ZHT_MONTH[month - 1]}月`;
    default:
      return `${leap ? "闰" : ""}${ZH_MONTH[month - 1]}月`;
  }
}
/** Traditional Japanese month name (wafūgetsumei). */
export const japaneseMonthName = (month: number) => JA_MONTH[month - 1];

/** Native name of a lunar day: 初一 ... 三十, Mùng 1, 1일. */
export function dayLabel(script: Script, d: number) {
  if (script === "vi") return d <= 10 ? `Mùng ${d}` : String(d);
  if (script === "ko") return `${d}일`;
  if (script === "ja") return `${d}日`;
  if (d <= 10) return "初" + ZH_NUM[d];
  if (d < 20) return "十" + ZH_NUM[d - 10];
  if (d === 20) return "二十";
  if (d < 30) return "廿" + ZH_NUM[d - 20];
  return "三十";
}

/** Short grid label: the month name on day 1, else the day name. */
export const cellLabel = (script: Script, month: number, leap: boolean, d: number) => (d === 1 ? monthLabel(script, month, leap) : dayLabel(script, d));

// ---- Solar terms (index 0 = 春分 at 0 degrees, as SOLAR_TERM_KEYS in ../_faith/astro) ----

export const TERMS: Record<"zh" | "zht" | "ja" | "ko" | "vi", string[]> = {
  zh: ["春分", "清明", "谷雨", "立夏", "小满", "芒种", "夏至", "小暑", "大暑", "立秋", "处暑", "白露", "秋分", "寒露", "霜降", "立冬", "小雪", "大雪", "冬至", "小寒", "大寒", "立春", "雨水", "惊蛰"],
  zht: ["春分", "清明", "穀雨", "立夏", "小滿", "芒種", "夏至", "小暑", "大暑", "立秋", "處暑", "白露", "秋分", "寒露", "霜降", "立冬", "小雪", "大雪", "冬至", "小寒", "大寒", "立春", "雨水", "驚蟄"],
  ja: ["春分", "清明", "穀雨", "立夏", "小満", "芒種", "夏至", "小暑", "大暑", "立秋", "処暑", "白露", "秋分", "寒露", "霜降", "立冬", "小雪", "大雪", "冬至", "小寒", "大寒", "立春", "雨水", "啓蟄"],
  ko: ["춘분", "청명", "곡우", "입하", "소만", "망종", "하지", "소서", "대서", "입추", "처서", "백로", "추분", "한로", "상강", "입동", "소설", "대설", "동지", "소한", "대한", "입춘", "우수", "경칩"],
  vi: ["Xuân phân", "Thanh minh", "Cốc vũ", "Lập hạ", "Tiểu mãn", "Mang chủng", "Hạ chí", "Tiểu thử", "Đại thử", "Lập thu", "Xử thử", "Bạch lộ", "Thu phân", "Hàn lộ", "Sương giáng", "Lập đông", "Tiểu tuyết", "Đại tuyết", "Đông chí", "Tiểu hàn", "Đại hàn", "Lập xuân", "Vũ thủy", "Kinh trập"],
};
export const TERM_PINYIN = ["Chūnfēn", "Qīngmíng", "Gǔyǔ", "Lìxià", "Xiǎomǎn", "Mángzhòng", "Xiàzhì", "Xiǎoshǔ", "Dàshǔ", "Lìqiū", "Chǔshǔ", "Báilù", "Qiūfēn", "Hánlù", "Shuāngjiàng", "Lìdōng", "Xiǎoxuě", "Dàxuě", "Dōngzhì", "Xiǎohán", "Dàhán", "Lìchūn", "Yǔshuǐ", "Jīngzhé"];
/** True for the 12 principal terms (zhongqi, sun longitude a multiple of 30). */
export const isZhongqi = (index: number) => index % 2 === 0;

/** CSS font stack with CJK fallbacks; pass the BCP-47 lang on the element too so the browser picks glyph variants. */
export const CJK_FONT = '"Noto Sans SC", "Noto Sans TC", "Noto Sans JP", "Noto Sans KR", "PingFang SC", "Hiragino Sans", "Microsoft YaHei", "Yu Gothic", "Malgun Gothic", "Apple SD Gothic Neo", sans-serif';
export const CJK_SERIF = '"Noto Serif SC", "Noto Serif TC", "Noto Serif JP", "Songti SC", "SimSun", "Hiragino Mincho ProN", "Yu Mincho", serif';

/** Year stem/branch of lunar year y as a cycle index (甲子 years: 1984, 2044). */
export const yearCycle = (y: number) => ((((y - 4) % 60) + 60) % 60);
/** Month stem/branch of a lunar month by the month-number convention (Vietnamese âm lịch, Korean 월건). */
export const lunarMonthCycle = (y: number, month: number) => cycleIndex((((y * 12 + month + 3) % 10) + 10) % 10, (month + 1) % 12);

/** A lunar date written the way each tradition writes it. */
export function nativeDate(script: Script, p: { year: number; month: number; leap: boolean; day: number }) {
  const yc = yearCycle(p.year);
  switch (script) {
    case "vi":
      return `Ngày ${p.day} tháng ${p.month}${p.leap ? " nhuận" : ""} năm ${cycleText(yc, "vi")}`;
    case "ko":
      return `음력 ${p.year}년 ${p.leap ? "윤" : ""}${p.month}월 ${p.day}일 (${cycleText(yc, "ko")}년)`;
    case "ja":
      return `旧暦 ${p.leap ? "閏" : ""}${p.month}月${p.day}日 (${cycleText(yc, "zh")})`;
    case "zht":
      return `${cycleText(yc, "zh")}年 ${monthLabel("zht", p.month, p.leap)}${dayLabel("zht", p.day)}`;
    default:
      return `${cycleText(yc, "zh")}年 ${monthLabel("zh", p.month, p.leap)}${dayLabel("zh", p.day)}`;
  }
}
export const scriptLang = (s: Script) => (s === "zht" ? "zh-Hant" : s === "pinyin" ? "zh-Latn" : s === "zh" ? "zh-Hans" : s);
