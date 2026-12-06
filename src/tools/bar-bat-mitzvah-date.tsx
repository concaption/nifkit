"use client";
// Bar / bat mitzvah date: from a date of birth (Gregorian with an "after sunset" switch, or Hebrew), the 13th
// Hebrew birthday for a bar mitzvah and the 12th or 13th (by custom) for a bat mitzvah, the evening it begins,
// and the Torah portion of the Shabbat on or after it, with the Shabbatot around it for planning.
// Everything runs on the device.
import { useEffect, useMemo } from "react";
import { BookOpen, CalendarPlus, Star } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { Segmented, Stat, Stats, download, fmt, type ToolProps } from "./kit";
import { useStoredSettings } from "./_pdf-3/settings";
import { Group, SettingsPanel } from "./_pdf-3/ui";
import { ICS_MIME, toIcs } from "./_faith/events";
import { DAY, isoDay, todayIn } from "./_faith/zone";
import { dateLabel, num, pageLang, weekdayName } from "./_faith/format";
import { ADAR, ADAR_II, hebrewDateEn, hebrewDateHe, isLeapYear, monthName, toHebrew } from "./_jewish/hdate";
import { hebrewBirthday, moved } from "./_jewish/anniversary";
import { holidayName, holidaysOn } from "./_jewish/holidays";
import { BOOKS_EN, parshaNameEn, parshaNameHe, parshaOn, parshaRef, saturdayOnOrAfter } from "./_jewish/parsha";
import { EventDateFields, useEventDate } from "./_jewish/DateEntry";
import { He, RabbiNote, ScheduleSwitch } from "./_jewish/ui";

type Settings = { kind: string; batAge: number; israel: boolean };
const DEFAULTS: Settings = { kind: "bar", batAge: 12, israel: false };

export default function BarBatMitzvahDate({ t }: ToolProps) {
  const lang = pageLang();
  const [s, set, reset, changed] = useStoredSettings("bar-bat-mitzvah-date", DEFAULTS);
  const e = useEventDate("");
  useEffect(() => e.seed(isoDay(todayIn() - 12 * 365 * DAY)), []); // eslint-disable-line react-hooks/exhaustive-deps
  const bar = s.kind !== "bat";
  const age = bar ? 13 : s.batAge === 13 ? 13 : 12;
  const h = e.hdate;

  const res = useMemo(() => {
    if (!h) return null;
    const day = hebrewBirthday(h, h.y + age);
    const sat = saturdayOnOrAfter(day);
    const around = [-7, 0, 7, 14].map((k) => {
      const d = sat + k * DAY;
      const r = parshaOn(d, s.israel)!;
      const ev = holidaysOn(d, s.israel).filter((x) => x.cat === "shabbat" || x.yomTov || x.id === "roshChodesh" || x.id === "chanukah");
      return { day: d, ids: r.kind === "parsha" ? r.ids : null, ev };
    });
    return { day, sat, around, moved: moved(h, day) };
  }, [h, age, s.israel]);

  const mon = (y: number, m: number) => monthName(y, m, lang);
  const title = bar ? t.barTitle : t.batTitle;
  const main = res?.around[1];
  const exportIcs = () =>
    res &&
    download(
      toIcs(
        [
          { title, start: res.day, description: fmt(t.beginsEvening, { date: dateLabel(res.day - DAY, "en", "medium") }), uid: `mitzvah-${isoDay(res.day)}@nifkit.com` },
          ...(main?.ids ? [{ title: fmt(t.icsShabbat, { name: parshaNameEn(main.ids) }), start: res.sat, uid: `mitzvah-shabbat-${isoDay(res.sat)}@nifkit.com` }] : []),
        ],
        title,
      ),
      `${bar ? "bar" : "bat"}-mitzvah-${isoDay(res.day)}.ics`,
      ICS_MIME,
    );

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start">
      <div className="min-w-0 space-y-4">
        <section className="panel space-y-4">
          <Segmented
            label={t.kind}
            value={bar ? "bar" : "bat"}
            onChange={(v) => set({ kind: v })}
            options={[
              { value: "bar", label: t.bar },
              { value: "bat", label: t.bat },
            ]}
          />
          <EventDateFields e={e} t={t} lang={lang} dateLabel={t.dateOfBirth} />
          {h && h.m === ADAR && !isLeapYear(h.y) && isLeapYear(h.y + age) && <p className="text-sm text-text-secondary">{t.adarNote}</p>}
          {h && h.m === ADAR_II && !isLeapYear(h.y + age) && <p className="text-sm text-text-secondary">{t.adar2Note}</p>}
        </section>

        {res && main && (
          <>
            <section className="panel space-y-2" aria-live="polite" aria-label={title}>
              <p className="flex items-center gap-2 text-sm text-text-secondary">
                <Star size={16} className="text-brand-primary" aria-hidden="true" />
                {fmt(t.ageLine, { title, n: String(age) })}
              </p>
              <p className="text-3xl font-semibold text-text-primary">
                {weekdayName(res.day, lang, "long")}, {dateLabel(res.day, lang, "long")}
              </p>
              <p className="flex flex-wrap items-baseline gap-x-3 text-sm text-text-secondary">
                <span>{hebrewDateEn(toHebrew(res.day), lang)}</span>
                <He className="text-base text-text-primary">{hebrewDateHe(toHebrew(res.day))}</He>
              </p>
              <p className="text-sm text-text-secondary">{fmt(t.beginsEvening, { date: `${weekdayName(res.day - DAY, lang, "long")}, ${dateLabel(res.day - DAY, lang, "long")}` })}</p>
              {res.moved && <p className="text-sm text-brand-primary">{t.movedNote}</p>}
              <div className="pt-2">
                <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={exportIcs}>
                  <CalendarPlus size={15} aria-hidden="true" />
                  {t.addCalendar}
                </Button>
              </div>
            </section>

            <Stats className="lg:grid-cols-3">
              <Stat label={t.shabbatPortion} value={main.ids ? parshaNameEn(main.ids) : t.festival} hint={main.ids ? <He>{parshaNameHe(main.ids)}</He> : undefined} />
              <Stat label={t.shabbatDate} value={dateLabel(res.sat, lang, "medium")} hint={res.sat === res.day ? t.sameDay : weekdayName(res.sat, lang, "long")} />
              <Stat label={t.daysUntil} value={res.day >= todayIn() ? num(Math.round((res.day - todayIn()) / DAY), lang) : t.past} live />
            </Stats>

            <section className="panel space-y-3" aria-label={t.around}>
              <h2 className="text-sm font-semibold text-text-primary">{t.around}</h2>
              <ul className="divide-y divide-border">
                {res.around.map((r) => (
                  <li key={r.day} className={cn("flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 py-2", r.day === res.sat && "font-medium")}>
                    <span className="min-w-0">
                      <span className="block text-sm text-text-primary">
                        {r.ids ? parshaNameEn(r.ids) : t.festival}
                        {r.ids && <He className="ms-2 text-text-tertiary">{parshaNameHe(r.ids)}</He>}
                        {r.day === res.sat && <span className="ms-2 text-xs text-brand-primary">{t.firstShabbat}</span>}
                      </span>
                      <span className="flex items-center gap-1.5 text-xs text-text-tertiary">
                        {r.ids && <BookOpen size={12} aria-hidden="true" />}
                        {[r.ids ? `${BOOKS_EN[parshaRef(r.ids).book]} ${parshaRef(r.ids).range}` : "", ...r.ev.map((x) => holidayName(x, t, lang, mon))].filter(Boolean).join(" · ")}
                      </span>
                    </span>
                    <span className="shrink-0 text-xs tabular-nums text-text-secondary">
                      {dateLabel(r.day, lang, "medium")} · {hebrewDateEn(toHebrew(r.day), lang)}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}
        <RabbiNote>{t.rabbiNote}</RabbiNote>
      </div>

      <SettingsPanel title={t.settings} reset={t.reset} changed={changed} onReset={reset} footer={t.privacy}>
        <Group title={t.custom}>
          <Select
            label={t.batAge}
            value={s.batAge === 13 ? "13" : "12"}
            onChange={(v) => set({ batAge: +v })}
            options={[
              { value: "12", label: t.bat12, description: t.bat12Hint },
              { value: "13", label: t.bat13, description: t.bat13Hint },
            ]}
            searchable={false}
          />
          <ScheduleSwitch israel={s.israel} set={(v) => set({ israel: v })} t={t} />
        </Group>
      </SettingsPanel>
    </div>
  );
}
