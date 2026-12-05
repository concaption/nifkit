// ISO 8601 week helpers on local dates (midnight).
import { DAY } from "../dates";

/** ISO week number and ISO week-year of a date. */
export function isoWeek(d: Date): { week: number; year: number } {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return { week: Math.ceil(((t.getTime() - y0.getTime()) / DAY + 1) / 7), year: t.getUTCFullYear() };
}

/** Monday of ISO week `w` in ISO year `y`. */
export function isoWeekStart(y: number, w: number): Date {
  const jan4 = new Date(y, 0, 4);
  const dow = jan4.getDay() || 7;
  return new Date(y, 0, 4 - dow + 1 + (w - 1) * 7);
}

export const weeksInYear = (y: number) => isoWeek(new Date(y, 11, 28)).week;

export function dayOfYear(d: Date): number {
  return Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d.getFullYear(), 0, 1)) / DAY) + 1;
}

/** US-style week number: weeks start Sunday, week 1 contains Jan 1. */
export function usWeek(d: Date): number {
  const jan1 = new Date(d.getFullYear(), 0, 1);
  return Math.floor((dayOfYear(d) - 1 + jan1.getDay()) / 7) + 1;
}

export const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

export const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
