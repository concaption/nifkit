"use client";
// Days until Valentine's Day: live countdown to 14 February at local midnight.
import { Heart } from "@/components/icons";
import type { ToolProps } from "./kit";
import { dateLabel } from "./_faith/format";
import { DAY, dayFromYmd } from "./_faith/zone";
import Countdown, { type Holiday } from "./_tk-dates/Countdown";

const H: Holiday = {
  id: "valentines-day",
  date: (y) => dayFromYmd(y, 2, 14),
  extras: (day, _y, _k, lang, t) => [{ label: t.orderBy, value: dateLabel(day - 7 * DAY, lang, "medium"), hint: t.orderHint }],
  icon: <Heart size={28} aria-hidden="true" className="text-brand-primary" />,
};

export default function ValentinesDayCountdown(props: ToolProps) {
  return <Countdown {...props} h={H} />;
}
