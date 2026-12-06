// Thai lunar calendar (Pakatimat / Athikawan / Athikamat years) as used for Buddhist holy days in Thailand,
// Laos and Cambodia (Mahanikaya practice). Arithmetic port of the method in python-holidays
// (holidays/calendars/thai.py, MIT licence, (c) Vacanza team and contributors), itself based on Ninenik
// Narkdee's implementation; the year lists come from the 1757-2157 (B.E. 2300-2700) Thai lunar calendar.
//
// A lunar year starts on the day after the previous year's last day. Common years have 12 months of
// 29 / 30 days alternately (354 days); Athikawan years add a day to month 7 (355); Athikamat years repeat
// month 8 ("8.8", 384 days). Uposatha (wan phra) falls on the 8th and 15th waxing and the 8th and last waning days.
//
//   thaiYearStart(2026)         // day number of 1st waxing of month 1 of the lunar year that begins late in 2025
//   thaiLunar(day)              // { year, month, second, waxing, n, monthDays, yearKind } or null outside 1914-2157
//   uposathaThai(from, to)      // [{ day, kind: "waxing8" | "full" | "waning8" | "new" }]
import { DAY, dayFromYmd } from "../_faith/zone";

/** Gregorian years whose Thai lunar year has an extra day (month 7 has 30 days). */
const ATHIKAWAN = new Set([
  1914, 1917, 1925, 1929, 1933, 1936, 1945, 1949, 1952, 1957, 1963, 1970, 1973, 1979, 1987, 1990, 1997, 2000,
  2006, 2009, 2016, 2020, 2025, 2032, 2035, 2041, 2046, 2052, 2055, 2058, 2067, 2071, 2076, 2083, 2086, 2092,
  2097, 2103, 2109, 2111, 2117, 2121, 2126, 2133, 2136, 2142, 2147, 2153,
]);
/** Gregorian years whose Thai lunar year has an extra month (8.8). */
const ATHIKAMAT = new Set([
  1915, 1918, 1920, 1923, 1926, 1928, 1931, 1934, 1937, 1939, 1942, 1944, 1947, 1950, 1953, 1956, 1958, 1961,
  1964, 1966, 1969, 1972, 1975, 1977, 1980, 1983, 1985, 1988, 1991, 1993, 1996, 1999, 2002, 2004, 2007, 2010,
  2012, 2015, 2018, 2021, 2023, 2026, 2029, 2031, 2034, 2037, 2040, 2043, 2045, 2048, 2050, 2053, 2056, 2059,
  2062, 2064, 2066, 2069, 2072, 2074, 2077, 2080, 2082, 2085, 2088, 2091, 2094, 2096, 2099, 2101, 2104, 2107,
  2112, 2114, 2116, 2119, 2122, 2124, 2127, 2130, 2132, 2135, 2138, 2141, 2144, 2146, 2149, 2151, 2154, 2157,
]);

export const THAI_FIRST = 1914;
export const THAI_LAST = 2157;
const START = dayFromYmd(1913, 11, 28);

export type YearKind = "common" | "athikawan" | "athikamat";
export const yearKind = (y: number): YearKind => (ATHIKAMAT.has(y) ? "athikamat" : ATHIKAWAN.has(y) ? "athikawan" : "common");

const starts = new Map<number, number>();
/** Day number of the 1st waxing day of month 1 of the lunar year labelled y (it begins in Nov/Dec of y - 1). */
export function thaiYearStart(y: number): number | null {
  if (y < THAI_FIRST || y > THAI_LAST + 1) return null;
  const hit = starts.get(y);
  if (hit !== undefined) return hit;
  let d = 0;
  for (let k = THAI_FIRST; k < y; k++) d += 354 + (ATHIKAMAT.has(k) ? 30 : ATHIKAWAN.has(k) ? 1 : 0);
  const v = START + d * DAY;
  starts.set(y, v);
  return v;
}

export type ThaiMonth = { month: number; second: boolean; start: number; days: number };
/** The months of lunar year y in order: month 8 appears twice (the second is "8.8") in an Athikamat year. */
export function thaiMonths(y: number): ThaiMonth[] {
  const s = thaiYearStart(y);
  if (s === null) return [];
  const kind = yearKind(y);
  const list: [number, boolean, number][] = [];
  for (let m = 1; m <= 12; m++) {
    list.push([m, false, m % 2 ? 29 : 30]);
    if (m === 8 && kind === "athikamat") list.push([8, true, 30]);
  }
  if (kind === "athikawan") list[6][2] += 1;
  // Past the last listed year only the first two months are known (their lengths do not depend on the year type).
  if (y > THAI_LAST) list.length = 2;
  let cur = s;
  return list.map(([month, second, days]) => {
    const r = { month, second, start: cur, days };
    cur += days * DAY;
    return r;
  });
}

export type ThaiLunarDate = { year: number; month: number; second: boolean; waxing: boolean; n: number; monthDays: number; yearKind: YearKind };
/** Thai lunar date of a day: waxing 1-15, then waning 1-14 (or 15 in a 30-day month). */
export function thaiLunar(day: number): ThaiLunarDate | null {
  for (let y = new Date(day).getUTCFullYear(); y <= new Date(day).getUTCFullYear() + 1; y++) {
    for (const m of thaiMonths(y)) {
      const i = Math.round((day - m.start) / DAY);
      if (i >= 0 && i < m.days) return { year: y, month: m.month, second: m.second, waxing: i < 15, n: i < 15 ? i + 1 : i - 14, monthDays: m.days, yearKind: yearKind(y) };
    }
  }
  return null;
}

export type UposathaKind = "waxing8" | "full" | "waning8" | "new";
/** Uposatha days (wan phra) between two days, inclusive. */
export function uposathaThai(from: number, to: number) {
  const out: { day: number; kind: UposathaKind; month: number; second: boolean }[] = [];
  const y0 = new Date(from).getUTCFullYear();
  const y1 = new Date(to).getUTCFullYear() + 1;
  for (let y = y0; y <= y1; y++)
    for (const m of thaiMonths(y))
      for (const [off, kind] of [[7, "waxing8"], [14, "full"], [22, "waning8"], [m.days - 1, "new"]] as [number, UposathaKind][]) {
        const d = m.start + off * DAY;
        if (d >= from && d <= to) out.push({ day: d, kind, month: m.month, second: m.second });
      }
  return out.sort((a, b) => a.day - b.day);
}

/** Day of the n-th waxing (1-15) or waning day of a Thai lunar month in year y (month 8 with second=true is 8.8). */
export function thaiDay(y: number, month: number, waxing: boolean, n: number, second = false): number | null {
  const m = thaiMonths(y).find((x) => x.month === month && x.second === second);
  return m ? m.start + ((waxing ? 0 : 15) + n - 1) * DAY : null;
}
