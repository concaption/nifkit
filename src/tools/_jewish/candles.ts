// Candle lighting and Havdalah events for a run of days: candles before sunset on the eve of Shabbat or
// Yom Tov, candles after nightfall (from an existing flame) when one sacred day follows another, and
// Havdalah at nightfall when a sacred day is followed by a weekday.
import type { Astro } from "../_faith/astro";
import { DAY, ymdFromDay } from "../_faith/zone";
import { holidaysInRange } from "./holidays";
import { roundMinute, zmanimFor } from "./zmanim";

export type Havdalah = "tzeit85" | "tzeit7083" | "tzeit42" | "tzeit50" | "tzeit72";
export type Item = { kind: "candles" | "candlesAfter" | "havdalah"; day: number; ms: number; label: string; parsha?: string; parshaHe?: string };

const sacred = (day: number, israel: boolean) => ymdFromDay(day).wd === 6 || holidaysInRange(day, day, israel).some((e) => e.yomTov);

export function schedule(astro: Astro, from: number, days: number, spot: { lat: number; lng: number; tz: string; elev: number }, minutes: number, hav: Havdalah, israel: boolean, name: (d: number) => string): Item[] {
  const out: Item[] = [];
  for (let d = from; d < from + days * DAY; d += DAY) {
    const today = sacred(d, israel);
    const tomorrow = sacred(d + DAY, israel);
    if (!today && !tomorrow) continue;
    const z = zmanimFor(astro, d, spot);
    if (!today && tomorrow) out.push({ kind: "candles", day: d, ms: roundMinute(z.sunset - minutes * 60000, "floor"), label: name(d + DAY) });
    // Yom Tov into Shabbat: Shabbat candles still before sunset. Shabbat or Yom Tov into Yom Tov: after nightfall.
    else if (today && tomorrow && ymdFromDay(d + DAY).wd === 6) out.push({ kind: "candles", day: d, ms: roundMinute(z.sunset - minutes * 60000, "floor"), label: name(d + DAY) });
    else if (today && tomorrow) out.push({ kind: "candlesAfter", day: d, ms: roundMinute(z[hav], "ceil"), label: name(d + DAY) });
    else out.push({ kind: "havdalah", day: d, ms: roundMinute(z[hav], "ceil"), label: name(d) });
  }
  return out;
}

