// Folk-calendar arithmetic for the kua, yakudoshi and omikuji tools. Pure functions, no DOM.

export type Formula = "male" | "female";

/** Eight Mansions kua for a solar (Lichun) year. Male: (11 - y mod 9) mod 9; female: (y mod 9 + 4) mod 9; 0 means 9; 5 becomes 2 (male) or 8 (female). */
export function kuaOf(year: number, f: Formula) {
  const r = ((year % 9) + 9) % 9;
  let k = f === "male" ? (((11 - r) % 9) + 9) % 9 : (r + 4) % 9;
  if (k === 0) k = 9;
  if (k === 5) k = f === "male" ? 2 : 8;
  return k;
}

/** Counted age (kazoedoshi): 1 at birth, plus 1 each new year. */
export const kazoe = (year: number, birthYear: number) => year - birthYear + 1;

/** Main yakudoshi ages in counted years. `taiyaku` marks the great unlucky year. 61 for women is observed at some shrines only. */
export const YAKU_AGES: Record<Formula, { age: number; taiyaku?: boolean; some?: boolean }[]> = {
  male: [{ age: 25 }, { age: 42, taiyaku: true }, { age: 61 }],
  female: [{ age: 19 }, { age: 33, taiyaku: true }, { age: 37 }, { age: 61, some: true }],
};

export type YakuYear = { year: number; age: number; kind: "mae" | "hon" | "ato"; main: number; taiyaku: boolean; some: boolean };

/** Every maeyaku / honyaku / atoyaku year for a birth year (in the year-counting used for the birth year). */
export function yakuYears(birthYear: number, f: Formula): YakuYear[] {
  const out: YakuYear[] = [];
  for (const a of YAKU_AGES[f])
    for (const [kind, d] of [["mae", -1], ["hon", 0], ["ato", 1]] as const) {
      const age = a.age + d;
      out.push({ year: birthYear + age - 1, age, kind, main: a.age, taiyaku: !!a.taiyaku, some: !!a.some });
    }
  return out;
}

/** Longevity celebrations (長寿祝い) by counted age; kanreki is traditionally at 61 counted (60 full). */
export const CELEBRATIONS = [
  { key: "kanreki", ja: "還暦", age: 61 },
  { key: "koki", ja: "古稀", age: 70 },
  { key: "kiju", ja: "喜寿", age: 77 },
  { key: "sanju", ja: "傘寿", age: 80 },
  { key: "beiju", ja: "米寿", age: 88 },
  { key: "sotsuju", ja: "卒寿", age: 90 },
  { key: "hakuju", ja: "白寿", age: 99 },
  { key: "hyakuju", ja: "百寿", age: 100 },
] as const;

/** Omikuji levels with weights (per 100 draws), in order from best to worst. */
export const OMIKUJI = [
  { key: "daikichi", ja: "大吉", w: 16, tone: 0 },
  { key: "chukichi", ja: "中吉", w: 20, tone: 0 },
  { key: "shokichi", ja: "小吉", w: 14, tone: 1 },
  { key: "kichi", ja: "吉", w: 20, tone: 1 },
  { key: "suekichi", ja: "末吉", w: 12, tone: 1 },
  { key: "kyo", ja: "凶", w: 15, tone: 2 },
  { key: "daikyo", ja: "大凶", w: 3, tone: 2 },
] as const;
export const OMIKUJI_TOPICS = [
  { key: "wish", ja: "願望" },
  { key: "awaited", ja: "待人" },
  { key: "lost", ja: "失物" },
  { key: "travel", ja: "旅行" },
  { key: "business", ja: "商売" },
  { key: "study", ja: "学問" },
  { key: "love", ja: "恋愛" },
  { key: "health", ja: "病気" },
] as const;

/** Uniform integer in [0, n) from a random source of 32-bit words (rejection sampling, no modulo bias). */
export function randInt(n: number, word: () => number) {
  const lim = Math.floor(0x100000000 / n) * n;
  for (;;) {
    const x = word();
    if (x < lim) return x % n;
  }
}

/** A weighted pick from OMIKUJI. */
export function drawLevel(word: () => number) {
  const total = OMIKUJI.reduce((s, l) => s + l.w, 0);
  let r = randInt(total, word);
  for (let i = 0; i < OMIKUJI.length; i++) {
    if (r < OMIKUJI[i].w) return i;
    r -= OMIKUJI[i].w;
  }
  return OMIKUJI.length - 1;
}

export const cryptoWord = () => crypto.getRandomValues(new Uint32Array(1))[0];
