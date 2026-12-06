// Names for days of the Roman calendar from the locale data file public/data/christian/roman-calendar/<lang>.json.
import { fmt } from "../kit";
import { dateLabel, weekdayName } from "../_faith/format";
import type { Celebration, LitDay } from "./roman";

export type RomanData = {
  lang: string;
  ordinals: string[];
  temporal: Record<string, string>;
  /** id: [name, short description] */
  celebrations: Record<string, [string, string]>;
};

const pretty = (id: string) => id.replace(/-/g, " ").replace(/^./, (s) => s.toUpperCase());

/** Name of a celebration on a given day (temporal names need the day's week and weekday). */
export function celName(c: Celebration, x: LitDay, data: RomanData | null, lang: string): string {
  if (!data) return pretty(c.id);
  const own = data.celebrations[c.id];
  if (own) return own[0];
  let key = c.id;
  if (key === "lent-weekday" && x.week === 0) key = "lent-weekday-0";
  const tpl = data.temporal[key];
  if (!tpl) return pretty(c.id);
  const wdName = weekdayName(x.day, data.lang === lang.slice(0, 2) ? lang : data.lang, "long");
  return fmt(tpl, { weekday: wdName, ord: data.ordinals[x.week - 1] ?? String(x.week), n: x.week, date: dateLabel(x.day, data.lang === lang.slice(0, 2) ? lang : data.lang, "long") });
}

export const celBio = (c: Celebration, data: RomanData | null) => data?.celebrations[c.id]?.[1] ?? "";

/** String key in the tool's t for the grade label. */
export function gradeKey(c: Celebration, x: LitDay): string {
  if (c.id === "all-souls") return "gradeAllSouls";
  if (c.grade === "D") return new Date(x.day).getUTCDay() === 0 ? "gradeSunday" : "gradeWeekday";
  return { S: "gradeS", F: "gradeF", M: "gradeM", m: "gradem", C: "gradeC" }[c.grade];
}
