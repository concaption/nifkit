"use client";
// Strings and locale for the themed date and time pickers. The locale layout fills this from ui.picker
// (src/components/UiProvider.tsx); outside it the English defaults below apply.
import { createContext, useContext } from "react";

export const PICKER_EN = {
  pickDate: "Pick a date",
  pickTime: "Pick a time",
  pickMonth: "Pick a month",
  anyDate: "Any date",
  date: "Date",
  time: "Time",
  month: "Month",
  dateRange: "Date range",
  clear: "Clear",
  apply: "Apply",
  cancel: "Cancel",
  today: "Today",
  now: "Now",
  prevMonth: "Previous month",
  nextMonth: "Next month",
  prevYear: "Previous year",
  nextYear: "Next year",
  pickFirst: "Pick the first day.",
  pickLast: "Now pick the last day.",
  days: "{n} days",
  oneDay: "1 day",
  tooLong: "Pick a range of {n} days or less.",
  presets: "Presets",
  hour: "Hour",
  minute: "Minute",
  second: "Second",
  am: "AM",
  pm: "PM",
  // Shared by Select and SearchInput (2026-12-06). Missing in a locale file falls back to these.
  noMatches: "No matches",
  noOptions: "No options",
  clearSearch: "Clear search",
  preset: {
    today: "Today",
    yesterday: "Yesterday",
    last7: "Last 7 days",
    last30: "Last 30 days",
    last90: "Last 90 days",
    next7: "Next 7 days",
    next30: "Next 30 days",
    thisMonth: "This month",
    lastMonth: "Last month",
    thisYear: "This year",
  } as Record<string, string>,
};
export type PickerStrings = typeof PICKER_EN;

const Ctx = createContext<{ locale: string; t: PickerStrings }>({ locale: "en", t: PICKER_EN });

export function PickerUiProvider({ locale, strings, children }: { locale: string; strings?: Partial<PickerStrings>; children: React.ReactNode }) {
  const t = { ...PICKER_EN, ...strings, preset: { ...PICKER_EN.preset, ...strings?.preset } };
  return <Ctx.Provider value={{ locale, t }}>{children}</Ctx.Provider>;
}
export const usePickerUi = () => useContext(Ctx);
