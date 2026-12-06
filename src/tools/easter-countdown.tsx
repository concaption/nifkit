"use client";
// Days until Easter: Western Easter (Gregorian computus) or Orthodox Pascha (Julian computus), computed for any
// year, with Ash Wednesday, Good Friday and Pentecost. For the full date tables see easter-date-calculator.
import { ToolTkEgg } from "@/components/icons";
import type { ToolProps } from "./kit";
import { easterOrthodox, easterWestern } from "./_faith/computus";
import { dateLabel } from "./_faith/format";
import { DAY } from "./_faith/zone";
import Countdown, { type Holiday } from "./_tk-dates/Countdown";

const H: Holiday = {
  id: "easter",
  kinds: ["western", "orthodox"],
  date: (y, k) => (k === "orthodox" ? easterOrthodox(y) : easterWestern(y)),
  extras: (day, _y, k, lang, t) => [
    k === "orthodox" ? { label: t.cleanMonday, value: dateLabel(day - 48 * DAY, lang, "medium") } : { label: t.ashWed, value: dateLabel(day - 46 * DAY, lang, "medium") },
    { label: t.goodFriday, value: dateLabel(day - 2 * DAY, lang, "medium") },
    { label: t.pentecost, value: dateLabel(day + 49 * DAY, lang, "medium") },
  ],
  icon: <ToolTkEgg size={28} aria-hidden="true" className="text-brand-primary" />,
};

export default function EasterCountdown(props: ToolProps) {
  return <Countdown {...props} h={H} />;
}
