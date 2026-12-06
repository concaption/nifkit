"use client";
// Marathi and Kannada calendars: amanta lunar months from Chaitra (Gudi Padwa, Ugadi), Shaka years and the
// samvatsara name, each in its own script. Shared view in ./_hindu/RegionalCalendar.
import type { ToolProps } from "./kit";
import { RegionalCalendar } from "./_hindu/RegionalCalendar";

export default function MarathiKannadaCalendar({ t }: ToolProps) {
  return <RegionalCalendar t={t} ids={["marathi", "kannada"]} storageKey="marathi-kannada-calendar" />;
}
