"use client";
// Bengali calendar: West Bengal (solar months from the sun's sidereal ingress, panjika rule) or Bangladesh (the
// fixed Bangla Academy calendar, 1 Boishakh = 14 April). Shared view in ./_hindu/RegionalCalendar.
import type { ToolProps } from "./kit";
import { RegionalCalendar } from "./_hindu/RegionalCalendar";

export default function BengaliCalendar({ t }: ToolProps) {
  return <RegionalCalendar t={t} ids={["bengali", "bengaliBd"]} storageKey="bengali-calendar" />;
}
