"use client";
// Chinese lunar calendar (农历): today's date with stem-branch year, month (by solar terms) and day, a month
// grid with lunar days, solar terms and festivals, a two-way converter with leap months, and a year view.
// Our own astronomical engine (UTC+8), checked against the Hong Kong Observatory tables for 1901-2100.
import type { ToolProps } from "./kit";
import { CHINESE_FESTIVALS } from "./_east-asian/festivals";
import { LunarCalendarTool } from "./_east-asian/LunarCalendarTool";

export default function ChineseLunarCalendar(props: ToolProps) {
  return <LunarCalendarTool {...props} cfg={{ slug: "chinese-lunar-calendar", cal: "zh", scripts: ["zh", "zht"], festivals: CHINESE_FESTIVALS, monthCycle: "solar", note: props.t.note }} />;
}
