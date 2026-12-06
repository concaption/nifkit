"use client";
// Jewish holidays for a Gregorian or Hebrew year, Israel or Diaspora schedule: festivals, fasts (with their
// deferral from Shabbat), minor and modern Israeli days, special Shabbatot and Rosh Chodesh. Each row says
// when it begins at sundown. Export as .ics, CSV or print. Rules are our own (_jewish/holidays, checked
// against published calendars 1960-2070); nothing is sent anywhere.
import { useEffect, useMemo, useState } from "react";
import { CalendarPlus, Download, Print } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { cn } from "@/lib/utils";
import { Check, Segmented, download, fmt, type ToolProps } from "./kit";
import { useStoredSettings } from "./_pdf-3/settings";
import { Group, SettingsPanel, Toggle } from "./_pdf-3/ui";
import { ICS_MIME, toIcs } from "./_faith/events";
import { DAY, dayFromYmd, isoDay, todayIn } from "./_faith/zone";
import { dateLabel, num, pageLang, printTable, toCsv, weekdayName } from "./_faith/format";
import { hebrewNumeral } from "./_faith/translit";
import { TISHREI, fromHebrew, hebrewDateEn, monthName, toHebrew } from "./_jewish/hdate";
import { holidayName, holidayNameHe, holidaysInRange, holidaysOfYear, type HolidayCat, type HolidayEvent } from "./_jewish/holidays";
import { He, RabbiNote, ScheduleSwitch } from "./_jewish/ui";

type Settings = { israel: boolean; major: boolean; fast: boolean; minor: boolean; modern: boolean; shabbat: boolean; roshchodesh: boolean; erev: boolean; yearKind: string };
const DEFAULTS: Settings = { israel: false, major: true, fast: true, minor: true, modern: true, shabbat: false, roshchodesh: false, erev: false, yearKind: "gregorian" };
const CATS: (HolidayCat & keyof Settings)[] = ["major", "fast", "minor", "modern", "shabbat", "roshchodesh"];
const CAT_CLASS: Record<HolidayCat, string> = {
  major: "bg-brand-primary/10 text-brand-primary",
  fast: "bg-semantic-warning/10 text-semantic-warning",
  minor: "bg-surface-section text-text-secondary",
  modern: "bg-semantic-success/10 text-semantic-success",
  shabbat: "bg-surface-section text-text-secondary",
  roshchodesh: "bg-surface-section text-text-secondary",
  mevarchim: "bg-surface-section text-text-secondary",
};

type Row = { e: HolidayEvent; end: number; name: string; he: string };

export default function JewishHolidays({ t }: ToolProps) {
  const lang = pageLang();
  const [s, set, reset, changed] = useStoredSettings("jewish-holidays", DEFAULTS);
  const [year, setYear] = useState<number | null>(null);
  const [today, setToday] = useState(0);
  useEffect(() => {
    const d = todayIn();
    setToday(d);
  }, []);
  const hebrewMode = s.yearKind === "hebrew";
  useEffect(() => {
    if (today && year === null) setYear(hebrewMode ? toHebrew(today).y : new Date(today).getUTCFullYear());
  }, [today, year, hebrewMode]);

  const rows = useMemo<Row[]>(() => {
    if (year === null) return [];
    const list = hebrewMode ? holidaysOfYear(year, s.israel) : holidaysInRange(dayFromYmd(year, 1, 1), dayFromYmd(year, 12, 31), s.israel);
    const keep = list.filter((e) => (e.cat === "mevarchim" ? false : (s[e.cat as keyof Settings] as boolean)) && (s.erev || !e.id.startsWith("erev")));
    const out: Row[] = [];
    const lbl = (e: HolidayEvent) => holidayName(e, t, lang, (y, m) => monthName(y, m, lang));
    for (const e of keep) {
      const prev = out[out.length - 1];
      // Collapse runs: Chanukah's eight nights, Chol HaMoed, two-day Rosh Chodesh.
      if (prev && ((e.id === "chanukah" || e.id === "chanukah8") && prev.e.id === "chanukah")) {
        prev.end = e.day;
        continue;
      }
      if (prev && (e.id === "sukkotChm" || e.id === "pesachChm" || e.id === "roshChodesh") && prev.e.id === e.id && e.day - prev.end === DAY && prev.e.month === e.month) {
        prev.end = e.day;
        continue;
      }
      const name = e.id === "chanukah" ? t.chanukahAll : e.id === "sukkotChm" || e.id === "pesachChm" ? (e.id === "sukkotChm" ? t.sukkotChmAll : t.pesachChmAll) : lbl(e);
      out.push({ e, end: e.day, name, he: holidayNameHe(e) });
    }
    return out;
  }, [year, hebrewMode, s, t, lang]);

  if (year === null) return <div className="panel h-96 skeleton" aria-busy="true" />;

  const range = (r: Row) => {
    const from = r.e.id === "chanukah" ? r.e.day + DAY : r.e.day;
    return r.end > from ? `${dateLabel(from, lang, "medium")} - ${dateLabel(r.end, lang, "medium")}` : `${weekdayName(from, lang, "short")}, ${dateLabel(from, lang, "medium")}`;
  };
  const begins = (r: Row) => (r.e.cat === "fast" && r.e.id !== "tishaBav" ? t.fastDawn : r.e.id === "chanukah" ? fmt(t.candleEvening, { date: dateLabel(r.e.day, lang, "medium") }) : fmt(t.beginsSundown, { date: dateLabel(r.e.day - DAY, lang, "medium") }));
  const title = hebrewMode ? fmt(t.titleHebrew, { y: num(year, lang), he: hebrewNumeral(year) }) : fmt(t.titleGregorian, { y: num(year, lang) });
  const nextIdx = rows.findIndex((r) => r.end >= today);
  const fileBase = `jewish-holidays-${year}-${s.israel ? "israel" : "diaspora"}`;
  const icsDays = (r: Row) => (r.e.id === "chanukah" ? Math.round((r.end - r.e.day) / DAY) : Math.round((r.end - r.e.day) / DAY) + 1);

  const exportIcs = () =>
    download(
      toIcs(
        rows.map((r) => ({ title: r.name, start: r.e.id === "chanukah" ? r.e.day + DAY : r.e.day, days: Math.max(1, icsDays(r)), description: `${r.he} · ${begins(r)}`, uid: `${r.e.id}-${isoDay(r.e.day)}-${s.israel ? "il" : "d"}@nifkit.com` })),
        title,
      ),
      `${fileBase}.ics`,
      ICS_MIME,
    );
  const exportCsv = () => download(toCsv([["date", "end", "name", "hebrew_name", "hebrew_date", "category", "begins"], ...rows.map((r) => [isoDay(r.e.day), isoDay(r.end), r.name, r.he, hebrewDateEn(toHebrew(r.e.day), "en"), r.e.cat, begins(r)])]), `${fileBase}.csv`, "text/csv;charset=utf-8");

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start">
      <div className="min-w-0 space-y-4">
        <div className="panel flex flex-wrap items-end gap-3">
          <Segmented
            label={t.yearKind}
            showLabel
            value={hebrewMode ? "hebrew" : "gregorian"}
            onChange={(v) => {
              set({ yearKind: v });
              setYear(v === "hebrew" ? toHebrew(fromHebrewSafe(year, hebrewMode)).y : new Date(fromHebrewSafe(year, hebrewMode)).getUTCFullYear());
            }}
            options={[
              { value: "gregorian", label: t.gregorian },
              { value: "hebrew", label: t.hebrew },
            ]}
          />
          <NumberField className="w-40" label={t.year} value={year} min={hebrewMode ? 3762 : 1} max={hebrewMode ? 9999 : 6000} onChange={(v) => v && setYear(v)} />
          <ScheduleSwitch israel={s.israel} set={(v) => set({ israel: v })} t={t} />
        </div>

        <section className="panel space-y-3" aria-label={title}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-text-primary">
              {title} · {s.israel ? t.israel : t.diaspora}
            </h2>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={exportIcs} disabled={!rows.length}>
                <CalendarPlus size={15} aria-hidden="true" />
                {t.addCalendar}
              </Button>
              <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={exportCsv} disabled={!rows.length}>
                <Download size={15} aria-hidden="true" />
                CSV
              </Button>
              <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => printTable(title, s.israel ? t.israel : t.diaspora, [t.colDate, t.colName, t.colHebrew, t.colBegins], rows.map((r) => [range(r), r.name, r.he, begins(r)]), lang === "ar" || lang === "ur" ? "rtl" : "ltr")}>
                <Print size={15} aria-hidden="true" />
                {t.print}
              </Button>
            </div>
          </div>
          {rows.length === 0 ? (
            <p className="text-sm text-text-tertiary">{t.nothing}</p>
          ) : (
            <ul className="divide-y divide-border" aria-live="polite">
              {rows.map((r, i) => (
                <li key={`${r.e.id}-${r.e.day}`} className={cn("grid gap-1 py-2.5 sm:grid-cols-[11rem_minmax(0,1fr)] sm:gap-3", i === nextIdx && "rounded-lg bg-brand-primary/5 px-2")}>
                  <div className="text-sm tabular-nums text-text-secondary">
                    {range(r)}
                    {i === nextIdx && <span className="ms-2 text-xs font-medium text-brand-primary">{t.next}</span>}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <span className="font-medium text-text-primary">{r.name}</span>
                      {r.he && <He className="text-sm text-text-tertiary">{r.he}</He>}
                      <span className={cn("rounded-md px-1.5 py-0.5 text-[11px] font-medium", CAT_CLASS[r.e.cat])}>{t[`cat_${r.e.cat}`]}</span>
                    </div>
                    <p className="text-xs text-text-tertiary">
                      {hebrewDateEn(toHebrew(r.e.day), lang)} · {begins(r)}
                      {r.e.observed ? ` · ${t.observedNote}` : ""}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
        <RabbiNote>{t.rabbiNote}</RabbiNote>
      </div>

      <SettingsPanel title={t.settings} reset={t.reset} changed={changed} onReset={reset} footer={t.privacy}>
        <Group title={t.show}>
          {CATS.map((c) => (
            <Check key={c} label={t[`cat_${c}`]} v={s[c] as boolean} set={(v) => set({ [c]: v } as Partial<Settings>)} />
          ))}
          <Toggle label={t.showErev} hint={t.showErevHint} v={s.erev} set={(v) => set({ erev: v })} />
        </Group>
      </SettingsPanel>
    </div>
  );
}

/** A day inside the given year (Gregorian or Hebrew), used to switch the year kind. */
function fromHebrewSafe(year: number | null, hebrew: boolean) {
  if (year === null) return todayIn();
  return hebrew ? fromHebrew(year, TISHREI, 1) + 100 * DAY : dayFromYmd(year, 6, 1);
}
