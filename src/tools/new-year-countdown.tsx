"use client";
// Days until New Year: live countdown to 1 January at local midnight, with how much of this year is gone.
import { Sparkles } from "@/components/icons";
import type { ToolProps } from "./kit";
import { dateLabel } from "./_faith/format";
import { DAY, dayFromYmd } from "./_faith/zone";
import Countdown, { type Holiday } from "./_tk-dates/Countdown";

const H: Holiday = {
  id: "new-year",
  date: (y) => dayFromYmd(y, 1, 1),
  extras: (day, y, _k, lang, t) => {
    const start = dayFromYmd(y - 1, 1, 1);
    const len = Math.round((day - start) / DAY);
    const gone = Math.max(0, Math.min(len, Math.round((Date.now() - start) / DAY)));
    return [
      { label: t.eve, value: dateLabel(day - DAY, lang, "medium") },
      { label: t.yearDone, value: `${((gone / len) * 100).toFixed(1)}%`, hint: `${gone} / ${len}` },
    ];
  },
  icon: <Sparkles size={28} aria-hidden="true" className="text-brand-primary" />,
};

export default function NewYearCountdown(props: ToolProps) {
  return <Countdown {...props} h={H} />;
}
