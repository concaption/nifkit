"use client";
// Lent and Holy Week Dates: Ash Wednesday (Western) or Clean Monday (Orthodox Great Lent) for any year, which
// day of Lent today is, the Sundays of Lent with their traditional names, Holy Week day by day, and a
// calendar file. Both traditions are shown side by side; neither is presented as the correct one.
import { useState } from "react";
import { Info } from "@/components/icons";
import { CopyButton, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { easterOrthodox, easterWestern } from "./_faith/computus";
import { dateLabel, num, pageLang } from "./_faith/format";
import { DAY, todayIn, ymdFromDay } from "./_faith/zone";
import { FeastTable, YearStepper, relDays } from "./_christian/EasterParts";
import { daysBetween, type FeastDay } from "./_christian/feasts";
import { BigResult, CalendarButtons, Note } from "./_christian/ui";

type Trad = "western" | "orthodox";

const WEST: [string, number][] = [
  ["ash", -46], ["lent1", -42], ["lent2", -35], ["lent3", -28], ["lent4", -21], ["lent5", -14], ["palm", -7],
  ["holyMonday", -6], ["holyTuesday", -5], ["spyWednesday", -4], ["maundy", -3], ["goodFriday", -2], ["holySaturday", -1], ["easter", 0],
];
const EAST: [string, number][] = [
  ["cheesefare", -49], ["cleanMonday", -48], ["orthodoxy", -42], ["palamas", -35], ["cross", -28], ["climacus", -21], ["maryEgypt", -14],
  ["lazarus", -8], ["palmO", -7], ["holyMondayO", -6], ["holyTuesdayO", -5], ["holyWednesdayO", -4], ["holyThursdayO", -3], ["holyFriday", -2], ["holySaturdayO", -1], ["pascha", 0],
];

export default function LentHolyWeekDates({ t, c }: ToolProps) {
  const lang = pageLang();
  const today = todayIn();
  const thisYear = ymdFromDay(today).y;
  const [trad, setTrad] = useState<Trad>("western");
  const [year, setYear] = useState(() => (today > easterWestern(thisYear) ? thisYear + 1 : thisYear));
  const easter = trad === "western" ? easterWestern(year) : easterOrthodox(year);
  const list = (trad === "western" ? WEST : EAST).map(([id, offset]): FeastDay => ({ id, offset, day: easter + offset * DAY }));
  const start = list[trad === "western" ? 0 : 1].day;
  // Western Lent: 40 days from Ash Wednesday to Holy Saturday, Sundays not counted.
  // Orthodox Great Lent: 40 days from Clean Monday to the Friday before Lazarus Saturday, then Holy Week.
  const lentEnd = trad === "western" ? easter - DAY : easter - 9 * DAY;
  let lentDay = 0;
  if (today >= start && today <= lentEnd) {
    for (let d = start; d <= today; d += DAY) if (trad === "orthodox" || ymdFromDay(d).wd !== 0) lentDay++;
    if (trad === "western" && ymdFromDay(today).wd === 0) lentDay = 0;
  }
  const inHolyWeek = today >= easter - 7 * DAY && today < easter;
  const full = dateLabel(start, lang, "full");
  const startKey = trad === "western" ? "ashIn" : "cleanIn";

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <section className="panel space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <YearStepper year={year} setYear={setYear} label={t.year} prev={t.prevYear} next={t.nextYear} />
          <Segmented
            label={t.tradition}
            value={trad}
            onChange={setTrad}
            options={[
              { value: "western", label: t.western },
              { value: "orthodox", label: t.orthodox },
            ]}
          />
        </div>
        <BigResult label={fmt(t[startKey], { y: num(year, lang) })} value={full} sub={relDays(start, t, lang)} action={<CopyButton text={full} c={c} />} />
        <Stats className="sm:grid-cols-3 lg:grid-cols-3">
          <Stat
            label={t.todayIs}
            live
            value={lentDay ? fmt(t.dayOfLent, { n: num(lentDay, lang) }) : inHolyWeek && year === thisYear ? t.holyWeekNow : today >= start && today <= easter && year === thisYear ? t.lentSunday : "-"}
            hint={trad === "western" ? t.countWestern : t.countOrthodox}
          />
          <Stat label={trad === "western" ? t.easterLabel : t.paschaLabel} value={dateLabel(easter, lang, "medium")} hint={relDays(easter, t, lang)} />
          <Stat label={t.length} value={fmt(t.daysN, { n: num(daysBetween(start, easter), lang) })} hint={t.lengthHint} />
        </Stats>
      </section>

      <section className="panel space-y-3" aria-label={t.calendar}>
        <h2 className="text-sm font-semibold text-text-primary">{fmt(t.calendarYear, { y: num(year, lang) })}</h2>
        <FeastTable rows={list} t={{ ...t, colFromEaster: trad === "western" ? t.colFromEaster : t.colFromPascha }} lang={lang} highlight={inHolyWeek ? undefined : list.find((r) => r.day >= today)?.id} />
        <CalendarButtons events={list.map((r) => ({ title: t["ev_" + r.id], start: r.day }))} filename={`lent-${trad}-${year}.ics`} calName={fmt(t.calName, { y: year })} icsLabel={t.addAll} />
      </section>

      <Note icon={<Info size={15} />}>{trad === "western" ? t.noteWestern : t.noteOrthodox}</Note>
    </div>
  );
}
