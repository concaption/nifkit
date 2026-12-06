"use client";
// Days until Thanksgiving: the fourth Thursday of November in the US, the second Monday of October in Canada.
import { CalendarCheck } from "@/components/icons";
import type { ToolProps } from "./kit";
import { dateLabel } from "./_faith/format";
import { DAY, dayFromYmd } from "./_faith/zone";
import Countdown, { type Holiday } from "./_tk-dates/Countdown";

/** The n-th given weekday (0 = Sunday) of a month. */
function nthWeekday(y: number, m: number, wd: number, n: number) {
  const first = dayFromYmd(y, m, 1);
  const fw = new Date(first).getUTCDay();
  return first + (((wd - fw + 7) % 7) + (n - 1) * 7) * DAY;
}

const H: Holiday = {
  id: "thanksgiving",
  kinds: ["us", "ca"],
  date: (y, k) => (k === "ca" ? nthWeekday(y, 10, 1, 2) : nthWeekday(y, 11, 4, 4)),
  extras: (day, _y, k, lang, t) =>
    k === "ca" ? [{ label: t.rule, value: t.rule_ca }] : [{ label: t.rule, value: t.rule_us }, { label: t.blackFriday, value: dateLabel(day + DAY, lang, "medium") }],
  icon: <CalendarCheck size={28} aria-hidden="true" className="text-brand-primary" />,
};

export default function ThanksgivingCountdown(props: ToolProps) {
  return <Countdown {...props} h={H} />;
}
