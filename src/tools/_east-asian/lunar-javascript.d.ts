// Minimal types for lunar-javascript 1.7.8 (MIT, 6tail), used only by chinese-almanac through a dynamic import.
declare module "lunar-javascript" {
  export interface LunarDay {
    getDayYi(): string[];
    getDayJi(): string[];
    getZhiXing(): string;
    getDayTianShen(): string;
    getDayTianShenLuck(): string;
    getDayChongDesc(): string;
    getDaySha(): string;
    getPengZuGan(): string;
    getPengZuZhi(): string;
    getDayNaYin(): string;
    getXiu(): string;
    getXiuLuck(): string;
    getDayPositionXiDesc(): string;
    getDayPositionCaiDesc(): string;
    getDayPositionFuDesc(): string;
    getDayJiShen(): string[];
    getDayXiongSha(): string[];
    getDayInGanZhi(): string;
  }
  export const Solar: { fromYmd(y: number, m: number, d: number): { getLunar(): LunarDay } };
  export const I18n: { setLanguage(lang: string): void; getLanguage(): string };
}
