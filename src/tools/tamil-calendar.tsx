"use client";
// Tamil calendar: a month view with the Tamil date in its own script for each day, era year, tithi, nakshatra
// and sunrise for a place. Shared view in ./_hindu/RegionalCalendar.
import type { ToolProps } from "./kit";
import { RegionalCalendar } from "./_hindu/RegionalCalendar";

export default function TamilCalendar({ t }: ToolProps) {
  return <RegionalCalendar t={t} ids={["tamil"]} storageKey="tamil-calendar" />;
}
