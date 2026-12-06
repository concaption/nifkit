"use client";
// Malayalam calendar: a month view with the Malayalam date in its own script for each day, era year, tithi, nakshatra
// and sunrise for a place. Shared view in ./_hindu/RegionalCalendar.
import type { ToolProps } from "./kit";
import { RegionalCalendar } from "./_hindu/RegionalCalendar";

export default function MalayalamCalendar({ t }: ToolProps) {
  return <RegionalCalendar t={t} ids={["malayalam"]} storageKey="malayalam-calendar" />;
}
