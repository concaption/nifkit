"use client";
// Hebrew calendar: today's Hebrew date (turning at sunset at the user's place), a Hebrew month grid with
// holidays and the Gregorian dates, a two-way converter and the molad. Calendar arithmetic is our own
// (_jewish/hdate, checked day by day against the browser's Hebrew calendar 1900-2100); nothing is sent anywhere.
import { useEffect, useMemo, useState } from "react";
import { CalendarDays, Moon } from "@/components/icons";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Segmented, fmt, type ToolProps, ErrorText, SettingsCard, SettingsGroup } from "./kit";
import { useStoredSettings } from "./_pdf-3/settings";
import { Note, Toggle } from "./_pdf-3/ui";
import { DateInput } from "./_utilities-2/ui";
import { CalendarGrid, type DotTone, type GridDay } from "./_faith/CalendarGrid";
import { PlacePicker, placeTx } from "./_faith/place";
import { useAstro } from "./_faith/useAstro";
import { DAY, isoDay, parseIsoDay, todayIn, ymdFromDay } from "./_faith/zone";
import { clock, dateLabel, num, pageLang, weekdayName } from "./_faith/format";
import { hebrewNumeral } from "./_faith/translit";
import { fromHebrew, fromHebrewStrict, hebrewDateEn, hebrewDateHe, isLeapYear, molad, monthLength, monthName, monthNameHe, monthOrder, toHebrew, daysInYear } from "./_jewish/hdate";
import { holidayName, holidayNameHe, holidaysInRange, type HolidayEvent } from "./_jewish/holidays";
import { parshaOn, parshaNameEn, parshaNameHe } from "./_jewish/parsha";
import { He, HDateLabel, RabbiNote, ScheduleSwitch, hebrewToday, placeIsIsrael, useJewishPlace, useNow } from "./_jewish/ui";

type Settings = { israel: boolean; israelSet: boolean; letters: boolean; minor: boolean };
const DEFAULTS: Settings = { israel: false, israelSet: false, letters: false, minor: true };
const TONE: Record<HolidayEvent["cat"], DotTone | null> = { major: "brand", fast: "warning", modern: "success", minor: "muted", shabbat: null, roshchodesh: "muted", mevarchim: null };

export default function HebrewCalendar({ t }: ToolProps) {
  const lang = pageLang();
  const { astro } = useAstro();
  const { place, setCity, setPoint } = useJewishPlace();
  const [s, set, reset, changed] = useStoredSettings("hebrew-calendar", DEFAULTS);
  const now = useNow();
  const israel = s.israelSet ? s.israel : placeIsIsrael(place);
  const [view, setView] = useState<{ y: number; m: number } | null>(null);
  const [sel, setSel] = useState<number | null>(null);

  const today = place ? todayIn(place.tz) : null;
  const ht = astro && place && now ? hebrewToday(astro, place.tz, place.lat, place.lng, now) : null;
  useEffect(() => {
    if (!view && today !== null) {
      const h = toHebrew(today);
      setView({ y: h.y, m: h.m });
      setSel(today);
    }
  }, [today, view]);

  const label = (e: HolidayEvent) => holidayName(e, t, lang, (y, m) => monthName(y, m, lang));

  if (!place || !view || today === null) return <div className="panel h-96 skeleton" aria-busy="true" />;

  const order = monthOrder(view.y);
  const step = (n: number) => {
    let { y, m } = view;
    let i = monthOrder(y).indexOf(m) + n;
    while (i < 0) (y -= 1), (i += monthOrder(y).length);
    while (i >= monthOrder(y).length) (i -= monthOrder(y).length), (y += 1);
    m = monthOrder(y)[i];
    setView({ y, m });
  };
  const start = fromHebrew(view.y, view.m, 1);
  const len = monthLength(view.y, view.m);
  const events = holidaysInRange(start, start + (len - 1) * DAY, israel).filter((e) => s.minor || (e.cat !== "minor" && e.cat !== "modern" && e.cat !== "mevarchim"));
  const byDay = new Map<number, HolidayEvent[]>();
  for (const e of events) byDay.set(e.day, [...(byDay.get(e.day) ?? []), e]);
  const days: GridDay[] = Array.from({ length: len }, (_, i) => {
    const day = start + i * DAY;
    const ev = byDay.get(day) ?? [];
    const g = ymdFromDay(day);
    return {
      day,
      label: s.letters ? hebrewNumeral(i + 1, { punct: false }) : num(i + 1, lang),
      sub: `${num(g.d, lang)} ${new Intl.DateTimeFormat(lang, { timeZone: "UTC", month: "short" }).format(day)}`,
      dots: ev.map((e) => TONE[e.cat]).filter((x): x is DotTone => !!x),
      title: ev.map(label).join(", ") || undefined,
      accent: g.wd === 6 || ev.some((e) => e.yomTov),
    };
  });
  const gFirst = ymdFromDay(start);
  const gLast = ymdFromDay(start + (len - 1) * DAY);
  const sub = gFirst.m === gLast.m ? new Intl.DateTimeFormat(lang, { timeZone: "UTC", month: "long", year: "numeric" }).format(start) : `${new Intl.DateTimeFormat(lang, { timeZone: "UTC", month: "short", year: gFirst.y === gLast.y ? undefined : "numeric" }).format(start)} - ${new Intl.DateTimeFormat(lang, { timeZone: "UTC", month: "short", year: "numeric" }).format(start + (len - 1) * DAY)}`;
  const mol = molad(view.y, view.m);

  const selEvents = sel !== null ? holidaysInRange(sel, sel, israel) : [];
  const selParsha = sel !== null ? parshaOn(sel, israel) : null;
  const todayEvents = ht ? holidaysInRange(fromHebrew(ht.hebrew.y, ht.hebrew.m, ht.hebrew.d), fromHebrew(ht.hebrew.y, ht.hebrew.m, ht.hebrew.d), israel) : [];

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start">
      <div className="min-w-0 space-y-4">
        <section className="panel space-y-3" aria-label={t.todayTitle} aria-live="polite">
          <p className="text-sm text-text-secondary">
            {weekdayName(today, lang, "long")}, {dateLabel(today, lang, "long")} · {place.name}
          </p>
          {ht ? (
            <>
              <HDateLabel day={fromHebrew(ht.hebrew.y, ht.hebrew.m, ht.hebrew.d)} lang={lang} big />
              <p className="text-xs text-text-tertiary">{ht.after ? fmt(t.afterSunsetNow, { time: clock(ht.sunset, place.tz, "auto", lang) }) : Number.isFinite(ht.sunset) ? fmt(t.beforeSunsetNow, { time: clock(ht.sunset, place.tz, "auto", lang) }) : t.noSunset}</p>
              {todayEvents.length > 0 && <p className="text-sm font-medium text-brand-primary">{todayEvents.map(label).join(" · ")}</p>}
            </>
          ) : (
            <div className="h-16 skeleton" />
          )}
        </section>

        <CalendarGrid
          title={
            <span className="inline-flex flex-wrap items-baseline justify-center gap-x-2">
              <span>
                {monthName(view.y, view.m, lang)} {num(view.y, lang)}
              </span>
              <He className="text-base font-normal text-text-secondary">
                {monthNameHe(view.y, view.m)} {hebrewNumeral(view.y)}
              </He>
            </span>
          }
          subtitle={sub}
          days={days}
          lang={lang}
          weekStart={0}
          today={today}
          selected={sel}
          onSelect={setSel}
          onPrev={() => step(-1)}
          onNext={() => step(1)}
          onToday={() => {
            const h = toHebrew(today);
            setView({ y: h.y, m: h.m });
            setSel(today);
          }}
          labels={{ prev: t.prevMonth, next: t.nextMonth, today: t.today, grid: t.grid }}
        >
          {sel !== null && (
            <div className="space-y-1.5">
              <p className="font-medium text-text-primary">
                {weekdayName(sel, lang, "long")}, {dateLabel(sel, lang, "long")}
              </p>
              <p className="text-text-secondary">
                {hebrewDateEn(toHebrew(sel), lang)} · <He>{hebrewDateHe(toHebrew(sel))}</He>
              </p>
              <p className="text-xs text-text-tertiary">{fmt(t.startsEvening, { date: dateLabel(sel - DAY, lang, "medium") })}</p>
              {selEvents.map((e, i) => (
                <p key={i} className="text-text-primary">
                  {label(e)} <He className="text-text-tertiary">{holidayNameHe(e)}</He>
                </p>
              ))}
              {selParsha?.kind === "parsha" && (
                <p className="text-text-primary">
                  {fmt(t.parshaLine, { name: parshaNameEn(selParsha.ids) })} <He className="text-text-tertiary">{parshaNameHe(selParsha.ids)}</He>
                </p>
              )}
            </div>
          )}
        </CalendarGrid>

        <section className="panel space-y-1 text-sm" aria-label={t.monthInfo}>
          <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold text-text-primary">
            <Moon size={16} aria-hidden="true" />
            {t.monthInfo}
          </h2>
          <p className="text-text-secondary">{fmt(t.moladLine, { day: weekdayName(Date.UTC(2026, 0, 4) + mol.dow * DAY, lang, "long"), h: num(mol.hours, lang), m: String(mol.minutes).padStart(2, "0"), p: num(mol.chalakim, lang) })}</p>
          <p className="text-text-secondary">{fmt(t.monthLen, { n: num(len, lang) })}</p>
          <p className="text-text-secondary">{fmt(isLeapYear(view.y) ? t.yearLeap : t.yearCommon, { y: num(view.y, lang), n: num(daysInYear(view.y), lang), m: num(order.length, lang) })}</p>
          <p className="text-xs text-text-tertiary">{t.moladHint}</p>
        </section>

        <Converter t={t} lang={lang} israel={israel} />
        <RabbiNote>{t.rabbiNote}</RabbiNote>
      </div>

      <SettingsCard title={t.settings} resetLabel={t.reset} changed={changed} onReset={reset} footer={t.privacy}>
        <SettingsGroup label={t.place}>
          <PlacePicker place={place} setCity={setCity} setPoint={setPoint} tx={placeTx(t)} locale={lang} />
          <p className="text-xs text-text-tertiary">{t.placeHint}</p>
        </SettingsGroup>
        <SettingsGroup label={t.display}>
          <ScheduleSwitch israel={israel} set={(v) => set({ israel: v, israelSet: true })} t={t} />
          <Toggle label={t.letters} hint={t.lettersHint} v={s.letters} set={(v) => set({ letters: v })} />
          <Toggle label={t.showMinor} v={s.minor} set={(v) => set({ minor: v })} />
        </SettingsGroup>
      </SettingsCard>
    </div>
  );
}

function Converter({ t, lang, israel }: { t: Record<string, string>; lang: string; israel: boolean }) {
  const [mode, setMode] = useState<"g2h" | "h2g">("g2h");
  const [g, setG] = useState("");
  const [after, setAfter] = useState(false);
  const [hy, setHy] = useState<number | null>(null);
  const [hm, setHm] = useState(7);
  const [hd, setHd] = useState<number | null>(1);
  useEffect(() => {
    const today = todayIn();
    setG(isoDay(today));
    const h = toHebrew(today);
    setHy(h.y);
    setHm(h.m);
    setHd(h.d);
  }, []);
  const gDay = parseIsoDay(g);
  const hres = useMemo(() => (gDay === null ? null : toHebrew(after ? gDay + DAY : gDay)), [gDay, after]);
  const y = hy ?? 5787;
  const months = monthOrder(y);
  const mm = months.includes(hm) ? hm : months[months.length - 1];
  const gres = hd ? fromHebrewStrict(y, mm, hd) : null;
  const ev = (day: number) => holidaysInRange(day, day, israel).map((e) => holidayName(e, t, lang, (yy, m) => monthName(yy, m, lang)));

  return (
    <section className="panel space-y-4" aria-label={t.converter}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-text-primary">
          <CalendarDays size={16} aria-hidden="true" />
          {t.converter}
        </h2>
        <Segmented
          label={t.converter}
          value={mode}
          onChange={setMode}
          options={[
            { value: "g2h", label: t.g2h },
            { value: "h2g", label: t.h2g },
          ]}
        />
      </div>
      {mode === "g2h" ? (
        <div className="grid gap-4 sm:grid-cols-[14rem_minmax(0,1fr)] sm:items-start">
          <div className="space-y-2">
            <DateInput label={t.gregorianDate} value={g} onChange={(v) => v && setG(v)} />
            <Toggle label={t.afterSunset} hint={t.afterSunsetHint} v={after} set={setAfter} />
          </div>
          {hres && (
            <div className="space-y-1" aria-live="polite">
              <p className="text-2xl font-semibold text-text-primary">{hebrewDateEn(hres, lang)}</p>
              <He as="p" className="text-xl text-text-secondary">
                {hebrewDateHe(hres)}
              </He>
              <p className="text-xs text-text-tertiary">{fmt(t.yearOf, { kind: isLeapYear(hres.y) ? t.leapYear : t.commonYear, n: num(daysInYear(hres.y), lang) })}</p>
              {ev(fromHebrew(hres.y, hres.m, hres.d)).length > 0 && <p className="text-sm text-brand-primary">{ev(fromHebrew(hres.y, hres.m, hres.d)).join(" · ")}</p>}
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <NumberField label={t.hebrewYear} value={hy} min={1} max={9999} onChange={(v) => setHy(v)} />
            <Select label={t.hebrewMonth} value={String(mm)} onChange={(v) => setHm(+v)} options={months.map((m) => ({ value: String(m), label: monthName(y, m, lang), description: monthNameHe(y, m) }))} searchable={false} />
            <NumberField label={t.hebrewDay} value={hd} min={1} max={30} onChange={(v) => setHd(v)} />
          </div>
          <div aria-live="polite">
            {gres !== null ? (
              <div className="space-y-1">
                <p className="text-2xl font-semibold text-text-primary">
                  {weekdayName(gres, lang, "long")}, {dateLabel(gres, lang, "long")}
                </p>
                <p className="text-xs text-text-tertiary">{fmt(t.startsEvening, { date: dateLabel(gres - DAY, lang, "medium") })}</p>
                {ev(gres).length > 0 && <p className="text-sm text-brand-primary">{ev(gres).join(" · ")}</p>}
              </div>
            ) : (
              <ErrorText msg={fmt(t.noSuchDay, { n: num(hd ?? 0, lang), month: monthName(y, mm, lang), len: num(monthLength(y, mm), lang) })} className="mt-0" />
            )}
          </div>
        </div>
      )}
      <Note icon={<Moon size={15} />}>{t.sunsetNote}</Note>
    </section>
  );
}
