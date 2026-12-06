"use client";
// Days until Halloween: live countdown to 31 October at local midnight.
import { ToolTkPumpkin } from "@/components/icons";
import type { ToolProps } from "./kit";
import { dateLabel } from "./_faith/format";
import { DAY, dayFromYmd } from "./_faith/zone";
import Countdown, { type Holiday } from "./_tk-dates/Countdown";

const H: Holiday = {
  id: "halloween",
  date: (y) => dayFromYmd(y, 10, 31),
  extras: (day, _y, _k, lang, t) => [
    { label: t.allSaints, value: dateLabel(day + DAY, lang, "medium") },
    { label: t.dayOfDead, value: dateLabel(day + 2 * DAY, lang, "medium") },
  ],
  icon: <ToolTkPumpkin size={28} aria-hidden="true" className="text-brand-primary" />,
};

export default function HalloweenCountdown(props: ToolProps) {
  return <Countdown {...props} h={H} />;
}
