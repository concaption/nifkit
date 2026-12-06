"use client";
// Weekly Torah portion (parsha): this week's reading with its book and verses, the reading for any Shabbat,
// the full list for a Hebrew year on the Israel or Diaspora schedule (with the weeks where they differ and
// the festival Shabbatot), and the dates a chosen portion is read in the coming years. The schedule is
// computed on the device from the calendar rules; nothing is sent anywhere.
import { useEffect, useMemo, useState } from "react";
import { BookOpen, CalendarPlus, ChevronLeft, ChevronRight, Download, Print } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { download, fmt, type ToolProps } from "./kit";
import { useStoredSettings } from "./_pdf-3/settings";
import { Group, SettingsPanel, Toggle } from "./_pdf-3/ui";
import { DateInput } from "./_utilities-2/ui";
import { ICS_MIME, toIcs } from "./_faith/events";
import { DAY, isoDay, parseIsoDay, todayIn } from "./_faith/zone";
import { dateLabel, num, pageLang, printTable, toCsv, weekdayName } from "./_faith/format";
import { TISHREI, fromHebrew, hebrewDateEn, monthName, toHebrew } from "./_jewish/hdate";
import { hebrewNumeral } from "./_faith/translit";
import { holidayName, holidaysOn, type HolidayEvent } from "./_jewish/holidays";
import { BOOKS_EN, BOOKS_HE, PARSHA_EN, PARSHA_HE, datesOfParsha, parshaNameEn, parshaNameHe, parshaOn, parshaRef, saturdayOnOrAfter } from "./_jewish/parsha";
import { He, RabbiNote, ScheduleSwitch } from "./_jewish/ui";

type Settings = { israel: boolean; showOther: boolean };
const DEFAULTS: Settings = { israel: false, showOther: true };

type Row = { day: number; ids: number[] | null; other: number[] | null; special: HolidayEvent[]; festival: HolidayEvent[] };

export default function TorahPortion({ t }: ToolProps) {
  const lang = pageLang();
  const [s, set, reset, changed] = useStoredSettings("torah-portion", DEFAULTS);
  const [today, setToday] = useState(0);
  const [pick, setPick] = useState("");
  const [year, setYear] = useState(0);
  const [portion, setPortion] = useState(0);
  useEffect(() => {
    const d = todayIn();
    setToday(d);
    setPick(isoDay(d));
    setYear(toHebrew(d).y);
  }, []);

  const hName = (e: HolidayEvent) => holidayName(e, t, lang, (y, m) => monthName(y, m, lang));
  const rowFor = (day: number): Row => {
    const r = parshaOn(day, s.israel)!;
    const o = parshaOn(day, !s.israel)!;
    const ev = holidaysOn(day, s.israel);
    return {
      day,
      ids: r.kind === "parsha" ? r.ids : null,
      other: o.kind === "parsha" ? o.ids : null,
      special: ev.filter((e) => e.cat === "shabbat" || e.cat === "mevarchim" || e.id === "roshChodesh"),
      festival: ev.filter((e) => e.yomTov || e.id === "sukkotChm" || e.id === "pesachChm"),
    };
  };
  const pickDay = parseIsoDay(pick);
  const sel = useMemo(() => (pickDay === null ? null : rowFor(saturdayOnOrAfter(pickDay))), [pickDay, s.israel, lang]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = useMemo(() => {
    if (!year) return [];
    const out: Row[] = [];
    const end = fromHebrew(year + 1, TISHREI, 1);
    for (let d = saturdayOnOrAfter(fromHebrew(year, TISHREI, 1)); d < end; d += 7 * DAY) out.push(rowFor(d));
    return out;
  }, [year, s.israel, lang]); // eslint-disable-line react-hooks/exhaustive-deps
  const found = useMemo(() => (today ? datesOfParsha(portion, today - 7 * DAY, today + 6 * 366 * DAY, s.israel) : []), [portion, today, s.israel]);

  const same = (a: number[] | null, b: number[] | null) => (a ?? []).join() === (b ?? []).join();
  const reading = (r: Row) => (r.ids ? parshaNameEn(r.ids) : r.festival.map(hName).join(", ") || t.festival);
  const refLine = (ids: number[]) => {
    const ref = parshaRef(ids);
    return `${BOOKS_EN[ref.book]} ${ref.range}`;
  };
  const title = fmt(t.yearTitle, { y: String(year), he: year ? hebrewNumeral(year, { thousands: true }) : "" });
  const fileBase = `torah-portions-${year}-${s.israel ? "israel" : "diaspora"}`;
  const exportCsv = () => download(toCsv([["date", "hebrew_date", "portion", "verses", "special", "other_schedule"], ...rows.map((r) => [isoDay(r.day), hebrewDateEn(toHebrew(r.day), "en"), reading(r), r.ids ? refLine(r.ids) : "", r.special.map(hName).join("; "), same(r.ids, r.other) ? "" : r.other ? parshaNameEn(r.other) : t.festival])]), `${fileBase}.csv`, "text/csv;charset=utf-8");
  const exportIcs = () =>
    download(
      toIcs(
        rows.filter((r) => r.ids).map((r) => ({ title: fmt(t.icsTitle, { name: parshaNameEn(r.ids!) }), start: r.day, description: [refLine(r.ids!), ...r.special.map(hName)].join(" · "), uid: `parsha-${isoDay(r.day)}-${s.israel ? "il" : "d"}@nifkit.com` })),
        title,
      ),
      `${fileBase}.ics`,
      ICS_MIME,
    );

  if (!today || !sel) return <div className="panel h-96 skeleton" aria-busy="true" />;
  const selRef = sel.ids ? parshaRef(sel.ids) : null;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start">
      <div className="min-w-0 space-y-4">
        <section className="panel space-y-4" aria-live="polite" aria-label={t.thisShabbat}>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex items-center gap-2">
              <IconButton label={t.prevWeek} onClick={() => setPick(isoDay(sel.day - 7 * DAY))}>
                <ChevronLeft size={18} className="rtl:rotate-180" />
              </IconButton>
              <DateInput label={t.shabbatOf} value={pick} onChange={(v) => v && setPick(v)} className="w-44" />
              <IconButton label={t.nextWeek} onClick={() => setPick(isoDay(sel.day + 7 * DAY))}>
                <ChevronRight size={18} className="rtl:rotate-180" />
              </IconButton>
            </div>
            {sel.day !== saturdayOnOrAfter(today) && (
              <Button type="button" size="sm" variant="ghost" onClick={() => setPick(isoDay(today))}>
                {t.thisWeek}
              </Button>
            )}
          </div>
          <p className="text-sm text-text-secondary">
            {t.shabbat} · {weekdayName(sel.day, lang, "long")}, {dateLabel(sel.day, lang, "long")} · {hebrewDateEn(toHebrew(sel.day), lang)}
          </p>
          {sel.ids ? (
            <div className="space-y-1">
              <p className="text-3xl font-semibold text-text-primary">{parshaNameEn(sel.ids)}</p>
              <He as="p" className="text-2xl text-text-secondary">
                {`פרשת ${parshaNameHe(sel.ids)}`}
              </He>
              {selRef && (
                <p className="flex flex-wrap items-center gap-x-2 text-sm text-text-primary">
                  <BookOpen size={15} aria-hidden="true" />
                  {BOOKS_EN[selRef.book]} {selRef.range} <He className="text-text-tertiary">{BOOKS_HE[selRef.book]}</He>
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-1">
              <p className="text-2xl font-semibold text-text-primary">{reading(sel)}</p>
              <p className="text-sm text-text-secondary">{t.festivalReading}</p>
            </div>
          )}
          {sel.special.length > 0 && <p className="text-sm text-brand-primary">{sel.special.map(hName).join(" · ")}</p>}
          {!same(sel.ids, sel.other) && <p className="text-sm text-text-secondary">{fmt(s.israel ? t.diasporaReads : t.israelReads, { name: sel.other ? parshaNameEn(sel.other) : t.festival })}</p>}
        </section>

        <section className="panel space-y-3" aria-label={title}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              <IconButton label={t.prevYear} onClick={() => setYear(year - 1)}>
                <ChevronLeft size={18} className="rtl:rotate-180" />
              </IconButton>
              <h2 className="text-sm font-semibold text-text-primary">{title}</h2>
              <IconButton label={t.nextYear} onClick={() => setYear(year + 1)}>
                <ChevronRight size={18} className="rtl:rotate-180" />
              </IconButton>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={exportIcs}>
                <CalendarPlus size={15} aria-hidden="true" />
                {t.addCalendar}
              </Button>
              <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={exportCsv}>
                <Download size={15} aria-hidden="true" />
                CSV
              </Button>
              <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => printTable(title, s.israel ? t.israel : t.diaspora, [t.colDate, t.colPortion, t.colVerses, t.colSpecial], rows.map((r) => [dateLabel(r.day, lang, "medium"), reading(r), r.ids ? refLine(r.ids) : "", r.special.map(hName).join(", ")]), lang === "ar" || lang === "ur" ? "rtl" : "ltr")}>
                <Print size={15} aria-hidden="true" />
                {t.print}
              </Button>
            </div>
          </div>
          <ul className="divide-y divide-border">
            {rows.map((r) => (
              <li key={r.day} className={cn("flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-2", r.day === sel.day && "bg-surface-section")}>
                <span className="min-w-0">
                  <button type="button" className="text-start text-sm text-text-primary hover:underline" onClick={() => setPick(isoDay(r.day))}>
                    <span className={cn(!r.ids && "text-text-secondary")}>{reading(r)}</span>
                    {r.ids && <He className="ms-2 text-text-tertiary">{parshaNameHe(r.ids)}</He>}
                  </button>
                  <span className="block text-xs text-text-tertiary">
                    {[r.ids ? refLine(r.ids) : "", ...r.special.map(hName), s.showOther && !same(r.ids, r.other) ? fmt(s.israel ? t.diasporaShort : t.israelShort, { name: r.other ? parshaNameEn(r.other) : t.festival }) : ""].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <span className="shrink-0 text-xs tabular-nums text-text-secondary">
                  {dateLabel(r.day, lang, "medium")} · {hebrewDateEn(toHebrew(r.day), lang)}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="panel space-y-3" aria-label={t.findTitle}>
          <h2 className="text-sm font-semibold text-text-primary">{t.findTitle}</h2>
          <Select label={t.portion} value={String(portion)} onChange={(v) => setPortion(+v)} options={PARSHA_EN.map((n, i) => ({ value: String(i), label: n, description: `${PARSHA_HE[i]} · ${BOOKS_EN[parshaRef([i]).book]}` }))} />
          <ul className="divide-y divide-border" aria-live="polite">
            {found.map((r) => (
              <li key={r.day} className="flex flex-wrap items-baseline justify-between gap-x-3 py-1.5 text-sm">
                <span className="text-text-primary">
                  {weekdayName(r.day, lang, "short")}, {dateLabel(r.day, lang, "long")}
                </span>
                <span className="text-xs text-text-tertiary">
                  {hebrewDateEn(toHebrew(r.day), lang)}
                  {r.ids.length > 1 ? ` · ${fmt(t.combined, { name: parshaNameEn(r.ids) })}` : ""}
                </span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-text-tertiary">{fmt(t.findHint, { n: num(found.length, lang) })}</p>
        </section>
        <RabbiNote>{t.rabbiNote}</RabbiNote>
      </div>

      <SettingsPanel title={t.settings} reset={t.reset} changed={changed} onReset={reset} footer={t.privacy}>
        <Group title={t.display}>
          <ScheduleSwitch israel={s.israel} set={(v) => set({ israel: v })} t={t} />
          <Toggle label={t.showOther} hint={t.showOtherHint} v={s.showOther} set={(v) => set({ showOther: v })} />
        </Group>
        <p className="text-xs text-text-tertiary">{t.versesNote}</p>
      </SettingsPanel>
    </div>
  );
}
