"use client";
// Gujarati calendar: a month view with the Gujarati date in its own script for each day, era year, tithi, nakshatra
// and sunrise for a place. Shared view in ./_hindu/RegionalCalendar.
import type { ToolProps } from "./kit";
import { RegionalCalendar } from "./_hindu/RegionalCalendar";

export default function GujaratiCalendar({ t }: ToolProps) {
  return <RegionalCalendar t={t} ids={["gujarati"]} storageKey="gujarati-calendar" />;
}
