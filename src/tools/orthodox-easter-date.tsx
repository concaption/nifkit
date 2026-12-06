"use client";
// Orthodox Easter (Pascha) Date: the Julian computus shown in the Gregorian (civil) calendar, the Julian
// calendar date as churches print it, the Western date for comparison, the movable days counted from Pascha
// (Cheesefare, Clean Monday, Lazarus Saturday, Holy Week, Thomas Sunday, Ascension, Pentecost, All Saints),
// a calendar file and a multi-year table.
import { useState } from "react";
import { Info } from "@/components/icons";
import { Check, CopyButton, fmt, type ToolProps } from "./kit";
import { easterJulianMD, easterOrthodox, easterWestern } from "./_faith/computus";
import { gregMonthName } from "./_faith/calendar-system";
import { dateLabel, num, pageLang } from "./_faith/format";
import { DAY, todayIn, ymdFromDay } from "./_faith/zone";
import { FeastTable, MultiYear, YearStepper, relDays } from "./_christian/EasterParts";
import { daysBetween, orthodoxFeasts } from "./_christian/feasts";
import { BigResult, CalendarButtons, Note } from "./_christian/ui";

export default function OrthodoxEasterDate({ t, c }: ToolProps) {
  const lang = pageLang();
  const today = todayIn();
  const thisYear = ymdFromDay(today).y;
  const [year, setYear] = useState(() => (today > easterOrthodox(thisYear) + DAY ? thisYear + 1 : thisYear));
  const [all, setAll] = useState(false);
  const pascha = easterOrthodox(year);
  const west = easterWestern(year);
  const gap = daysBetween(west, pascha);
  const jul = easterJulianMD(year);
  const rows = orthodoxFeasts(year, all);
  const full = dateLabel(pascha, lang, "full");

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <section className="panel space-y-4">
        <YearStepper year={year} setYear={setYear} label={t.year} prev={t.prevYear} next={t.nextYear} />
        <BigResult label={fmt(t.paschaIn, { y: num(year, lang) })} value={full} sub={relDays(pascha, t, lang)} action={<CopyButton text={full} c={c} />} />
        <div className="grid gap-2 text-sm text-text-secondary sm:grid-cols-2">
          <p>{fmt(t.julianDate, { d: num(jul.d, lang), month: gregMonthName(jul.m, lang) })}</p>
          <p>{gap === 0 ? t.westernSame : fmt(t.westernEarlier, { date: dateLabel(west, lang, "long"), n: num(gap, lang) })}</p>
        </div>
      </section>

      <section className="panel space-y-3" aria-label={t.related}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-text-primary">{fmt(t.related, { y: num(year, lang) })}</h2>
          <Check label={t.showAll} v={all} set={setAll} />
        </div>
        <FeastTable rows={rows} t={t} lang={lang} prefix="evo_" highlight="pascha" />
        <CalendarButtons events={rows.map((r) => ({ title: t["evo_" + r.id], start: r.day }))} filename={`pascha-${year}.ics`} calName={fmt(t.calName, { y: year })} icsLabel={t.addAll} />
      </section>

      <MultiYear
        t={t}
        lang={lang}
        from={year}
        filename="orthodox-easter-dates"
        title={t.multiYear}
        columns={[
          { key: "o", label: t.orthodox, date: easterOrthodox, extra: (y) => (easterOrthodox(y) === easterWestern(y) ? t.same : fmt(t.weeksLater, { n: num(daysBetween(easterWestern(y), easterOrthodox(y)) / 7, lang) })) },
          { key: "w", label: t.western, date: easterWestern },
        ]}
      />

      <Note icon={<Info size={15} />}>{t.method}</Note>
    </div>
  );
}
