"use client";
// Yahrzeit and Hebrew birthday calculator: from the date of a passing (or a birth), entered as a Gregorian
// date with an "after sunset" switch or directly as a Hebrew date, the Hebrew anniversary for the coming
// years with the evening it begins. Handles 30 Cheshvan / 30 Kislev and Adar in leap years (with the custom
// as a setting). Download as a calendar file, CSV or print. Everything runs on the device.
import { useEffect, useMemo } from "react";
import { CalendarPlus, Download, Flame, Print } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { Field, Segmented, Stat, Stats, download, fmt, type ToolProps } from "./kit";
import { useStoredSettings } from "./_pdf-3/settings";
import { Group, SettingsPanel } from "./_pdf-3/ui";
import { ICS_MIME, toIcs } from "./_faith/events";
import { DAY, isoDay, todayIn } from "./_faith/zone";
import { dateLabel, num, pageLang, printTable, toCsv, weekdayName } from "./_faith/format";
import { ADAR, hebrewDateEn, hebrewDateHe, isLeapYear, toHebrew } from "./_jewish/hdate";
import { hebrewBirthday, moved, yahrzeit, type AdarRule } from "./_jewish/anniversary";
import { EventDateFields, useEventDate } from "./_jewish/DateEntry";
import { He, RabbiNote } from "./_jewish/ui";

type Settings = { kind: string; adar: string; years: number; name: string };
const DEFAULTS: Settings = { kind: "yahrzeit", adar: "adar1", years: 15, name: "" };

export default function YahrzeitCalculator({ t }: ToolProps) {
  const lang = pageLang();
  const [s, set, reset, changed] = useStoredSettings("yahrzeit-calculator", DEFAULTS);
  const e = useEventDate("");
  useEffect(() => e.seed(isoDay(todayIn() - 365 * DAY)), []); // eslint-disable-line react-hooks/exhaustive-deps
  const kind = s.kind === "birthday" ? "birthday" : "yahrzeit";
  const adar = (s.adar === "adar2" ? "adar2" : "adar1") as AdarRule;
  const h = e.hdate;
  const adarCase = !!h && h.m === ADAR && !isLeapYear(h.y);

  const rows = useMemo(() => {
    if (!h) return [];
    const today = todayIn();
    const firstY = Math.max(h.y + 1, toHebrew(today).y - 1);
    const out: { y: number; day: number; moved: boolean }[] = [];
    for (let y = firstY; out.length < s.years && y < h.y + 400; y++) {
      const day = kind === "yahrzeit" ? yahrzeit(h, y, adar) : hebrewBirthday(h, y);
      if (day === null || day < today) continue;
      out.push({ y, day, moved: moved(h, day) });
    }
    return out;
  }, [h, kind, adar, s.years]);

  const label = s.name.trim() ? fmt(kind === "yahrzeit" ? t.titleNamedY : t.titleNamedB, { name: s.name.trim() }) : kind === "yahrzeit" ? t.yahrzeit : t.birthday;
  const fileBase = `${kind}-${(s.name.trim() || "dates").toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  const first = rows[0];
  const exportIcs = () =>
    download(
      toIcs(
        rows.map((r) => ({ title: label, start: r.day, description: `${hebrewDateEn(toHebrew(r.day), "en")} · ${fmt(t.beginsEvening, { date: dateLabel(r.day - DAY, "en", "medium") })}`, uid: `${fileBase}-${r.y}@nifkit.com`, alarm: kind === "yahrzeit" ? 18 * 60 : undefined })),
        label,
      ),
      `${fileBase}.ics`,
      ICS_MIME,
    );
  const exportCsv = () => download(toCsv([["hebrew_year", "hebrew_date", "date", "begins_evening_of"], ...rows.map((r) => [r.y, hebrewDateEn(toHebrew(r.day), "en"), isoDay(r.day), isoDay(r.day - DAY)])]), `${fileBase}.csv`, "text/csv;charset=utf-8");

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start">
      <div className="min-w-0 space-y-4">
        <section className="panel space-y-4">
          <Segmented
            label={t.kind}
            value={kind}
            onChange={(v) => set({ kind: v })}
            options={[
              { value: "yahrzeit", label: t.yahrzeit },
              { value: "birthday", label: t.birthday },
            ]}
          />
          <Field label={t.name} htmlFor="yz-name" hint={t.nameHint}>
            <Input id="yz-name" value={s.name} onChange={(ev) => set({ name: ev.target.value })} placeholder={t.namePlaceholder} dir="auto" />
          </Field>
          <EventDateFields e={e} t={t} lang={lang} dateLabel={kind === "yahrzeit" ? t.dateOfPassing : t.dateOfBirth} />
          {adarCase && kind === "yahrzeit" && <p className="text-sm text-text-secondary">{adar === "adar1" ? t.adarNote1 : t.adarNote2}</p>}
        </section>

        {first && (
          <Stats className="lg:grid-cols-3">
            <Stat label={t.next} value={`${weekdayName(first.day, lang, "short")}, ${dateLabel(first.day, lang, "medium")}`} hint={fmt(t.beginsEvening, { date: dateLabel(first.day - DAY, lang, "medium") })} />
            <Stat label={t.hebrewDate} value={<He>{hebrewDateHe(toHebrew(first.day))}</He>} hint={hebrewDateEn(toHebrew(first.day), lang)} />
            <Stat label={t.daysUntil} value={num(Math.round((first.day - todayIn()) / DAY), lang)} live />
          </Stats>
        )}

        {rows.length > 0 && (
          <section className="panel space-y-3" aria-label={label}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-text-primary">
                <Flame size={16} className="text-brand-primary" aria-hidden="true" />
                {label}
              </h2>
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={exportIcs}>
                  <CalendarPlus size={15} aria-hidden="true" />
                  {t.addCalendar}
                </Button>
                <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={exportCsv}>
                  <Download size={15} aria-hidden="true" />
                  CSV
                </Button>
                <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => printTable(label, h ? hebrewDateEn(h, lang) : "", [t.colHebrewYear, t.colDate, t.colBegins], rows.map((r) => [String(r.y), `${weekdayName(r.day, lang)} ${dateLabel(r.day, lang, "medium")}`, dateLabel(r.day - DAY, lang, "medium")]), lang === "ar" || lang === "ur" ? "rtl" : "ltr")}>
                  <Print size={15} aria-hidden="true" />
                  {t.print}
                </Button>
              </div>
            </div>
            <ul className="divide-y divide-border">
              {rows.map((r) => (
                <li key={r.y} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2">
                  <span className="min-w-0">
                    <span className="block text-sm text-text-primary">
                      {weekdayName(r.day, lang, "short")}, {dateLabel(r.day, lang, "long")}
                    </span>
                    <span className="block text-xs text-text-tertiary">
                      {fmt(t.beginsEvening, { date: `${weekdayName(r.day - DAY, lang, "short")} ${dateLabel(r.day - DAY, lang, "medium")}` })}
                      {r.moved ? ` · ${t.movedNote}` : ""}
                    </span>
                  </span>
                  <span className={cn("shrink-0 text-end text-sm", r.moved ? "text-brand-primary" : "text-text-secondary")}>
                    {hebrewDateEn(toHebrew(r.day), lang)}
                    <He className="ms-2 text-text-tertiary">{hebrewDateHe(toHebrew(r.day))}</He>
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}
        <RabbiNote>{kind === "yahrzeit" ? t.rabbiNoteY : t.rabbiNoteB}</RabbiNote>
      </div>

      <SettingsPanel title={t.settings} reset={t.reset} changed={changed} onReset={reset} footer={t.privacy}>
        <Group title={t.custom}>
          <Select
            label={t.adarRule}
            value={adar}
            onChange={(v) => set({ adar: v })}
            options={[
              { value: "adar1", label: t.adar1, description: t.adar1Hint },
              { value: "adar2", label: t.adar2, description: t.adar2Hint },
            ]}
            searchable={false}
          />
          <p className="text-xs text-text-tertiary">{t.adarRuleHint}</p>
        </Group>
        <Group title={t.display}>
          <Select label={t.yearsShown} value={String(s.years)} onChange={(v) => set({ years: +v })} options={[10, 15, 25, 50].map((n) => ({ value: String(n), label: fmt(t.yearsN, { n: String(n) }) }))} searchable={false} />
        </Group>
      </SettingsPanel>
    </div>
  );
}
