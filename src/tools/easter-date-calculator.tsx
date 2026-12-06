"use client";
// Easter Date Calculator: Western Easter Sunday for any year from 1583 to 4099 (Gregorian computus), with the
// Orthodox date for comparison, the dates counted from Easter (Shrove Tuesday to Corpus Christi), a calendar
// file, and a multi-year table.
import { useState } from "react";
import { Info } from "@/components/icons";
import { Check, CopyButton, fmt, type ToolProps } from "./kit";
import { easterOrthodox, easterWestern } from "./_faith/computus";
import { dateLabel, num, pageLang } from "./_faith/format";
import { DAY, todayIn, ymdFromDay } from "./_faith/zone";
import { FeastTable, MultiYear, YearStepper, relDays } from "./_christian/EasterParts";
import { daysBetween, westernFeasts } from "./_christian/feasts";
import { BigResult, CalendarButtons, Note } from "./_christian/ui";

export default function EasterDateCalculator({ t, c }: ToolProps) {
  const lang = pageLang();
  const today = todayIn();
  const thisYear = ymdFromDay(today).y;
  // After this year's Easter Monday, open on next year.
  const [year, setYear] = useState(() => (today > easterWestern(thisYear) + DAY ? thisYear + 1 : thisYear));
  const [all, setAll] = useState(false);
  const easter = easterWestern(year);
  const orth = easterOrthodox(year);
  const gap = daysBetween(easter, orth);
  const rows = westernFeasts(year, all);
  const full = dateLabel(easter, lang, "full");

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <section className="panel space-y-4">
        <YearStepper year={year} setYear={setYear} label={t.year} prev={t.prevYear} next={t.nextYear} />
        <BigResult label={fmt(t.easterIn, { y: num(year, lang) })} value={full} sub={relDays(easter, t, lang)} action={<CopyButton text={full} c={c} />} />
        <p className="text-sm text-text-secondary">
          {gap === 0 ? t.orthodoxSame : fmt(t.orthodoxLater, { date: dateLabel(orth, lang, "long"), n: num(gap, lang), w: num(gap / 7, lang) })}
        </p>
      </section>

      <section className="panel space-y-3" aria-label={t.related}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-text-primary">{fmt(t.related, { y: num(year, lang) })}</h2>
          <Check label={t.showAll} v={all} set={setAll} />
        </div>
        <FeastTable rows={rows} t={t} lang={lang} highlight="easter" />
        <p className="text-xs text-text-tertiary">{t.ascensionNote}</p>
        <CalendarButtons
          events={rows.map((r) => ({ title: t["ev_" + r.id], start: r.day }))}
          filename={`easter-${year}.ics`}
          calName={fmt(t.calName, { y: year })}
          icsLabel={t.addAll}
        />
      </section>

      <MultiYear
        t={t}
        lang={lang}
        from={year}
        filename="easter-dates"
        title={t.multiYear}
        columns={[
          { key: "w", label: t.western, date: easterWestern },
          { key: "o", label: t.orthodox, date: easterOrthodox },
        ]}
      />

      <Note icon={<Info size={15} />}>{t.method}</Note>
    </div>
  );
}
