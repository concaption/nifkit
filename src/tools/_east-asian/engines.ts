"use client";
// One place that builds the four lunisolar engines (Chinese UTC+8, Vietnamese UTC+7, Korean KST history,
// Japanese kyureki UTC+9) on top of the lazily loaded astronomy core, plus small date helpers shared by
// the east-asian tools. Engines are cached per page, so switching calendars is instant.
//
//   const E = useEngines();            // null while astronomy-engine loads
//   E.cal("vi").fromDay(day)           // { year, month, leap, day, monthDays }
//   lunarYearOf(E.cal("zh"), day)      // the lunar year a day belongs to
import { useEffect, useState } from "react";
import { loadAstro, type Astro } from "../_faith/astro";
import { LUNISOLAR, makeLunisolar, type Lunisolar } from "../_faith/lunisolar";
import { DAY, dayFromYmd, ymdFromDay } from "../_faith/zone";

export type CalId = "zh" | "vi" | "ko" | "ja";
/** UTC offset (minutes) of each calendar's day for the solar-term and new-moon dating notes. */
export const CAL_ZONE: Record<CalId, string> = { zh: "Asia/Shanghai", vi: "Asia/Ho_Chi_Minh", ko: "Asia/Seoul", ja: "Asia/Tokyo" };
/** Years each engine is offered for. The Chinese engine is checked against HKO for 1901-2100. */
export const YEAR_MIN = 1800;
export const YEAR_MAX = 2200;

export type Engines = { astro: Astro; cal: (id: CalId) => Lunisolar };

let cached: Engines | null = null;
let pending: Promise<Engines> | null = null;
export function loadEngines(): Promise<Engines> {
  if (cached) return Promise.resolve(cached);
  if (!pending)
    pending = loadAstro().then((astro) => {
      const made = new Map<CalId, Lunisolar>();
      const cfg = { zh: LUNISOLAR.chinese, vi: LUNISOLAR.vietnamese, ko: LUNISOLAR.korean, ja: LUNISOLAR.japanese };
      const cal = (id: CalId) => {
        let L = made.get(id);
        if (!L) made.set(id, (L = makeLunisolar(astro, cfg[id])));
        return L;
      };
      cached = { astro, cal };
      return cached;
    });
  return pending;
}

/** Engines for components; `error` is set when the astronomy module failed to load (offline first visit). */
export function useEngines() {
  const [e, setE] = useState<Engines | null>(cached);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (cached) return;
    let live = true;
    loadEngines().then(
      (v) => live && setE(v),
      () => live && setError(true),
    );
    return () => {
      live = false;
    };
  }, []);
  return { E: e, error };
}

/** Day number of the Gregorian date, clamped to the supported range. */
export const clampYear = (y: number) => Math.min(YEAR_MAX, Math.max(YEAR_MIN, Math.round(y)));
export const inRange = (day: number) => {
  const y = ymdFromDay(day).y;
  return y >= YEAR_MIN && y <= YEAR_MAX;
};

/** Days of a Gregorian month. */
export function gregMonthDays(y: number, m: number) {
  const out: number[] = [];
  for (let d = dayFromYmd(y, m, 1); ymdFromDay(d).m === m; d += DAY) out.push(d);
  return out;
}

/** Next occurrence (on or after `from`) of lunar month/day in the regular month, trying up to `years` lunar years. */
export function nextLunar(L: Lunisolar, from: number, month: number, d: number, opts: { leap?: boolean; shortRule?: "prev" | "next" | "skip" } = {}) {
  const y0 = L.fromDay(from).year;
  for (let y = y0; y < y0 + 3; y++) {
    const r = lunarToDay(L, y, month, d, opts);
    if (r !== null && r >= from) return r;
  }
  return null;
}

/**
 * Day of a lunar date in lunar year y. Day 30 in a 29-day month follows `shortRule` (default "prev": the 29th).
 * With leap true and no leap month of that number this year, the regular month is used.
 */
export function lunarToDay(L: Lunisolar, y: number, month: number, d: number, opts: { leap?: boolean; shortRule?: "prev" | "next" | "skip" } = {}) {
  const months = L.yearMonths(y);
  const m = months.find((x) => x.month === month && x.leap === !!opts.leap) ?? months.find((x) => x.month === month && !x.leap);
  if (!m) return null;
  if (d <= m.days) return m.start + (d - 1) * DAY;
  const rule = opts.shortRule ?? "prev";
  if (rule === "skip") return null;
  return rule === "prev" ? m.start + (m.days - 1) * DAY : m.start + m.days * DAY;
}

/** The last day of lunar year y (New Year's Eve: 除夕, giao thừa, 섣달 그믐). */
export const lunarYearEnd = (L: Lunisolar, y: number) => L.newYear(y + 1) - DAY;
