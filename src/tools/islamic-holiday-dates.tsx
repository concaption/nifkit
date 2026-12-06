"use client";
// Expected dates of Ramadan, Eid al-Fitr, Eid al-Adha, the Day of Arafah, Ashura, the Islamic New Year
// and other Islamic days for many years, from the Umm al-Qura calendar (or the arithmetic civil
// calendar), with countdowns, a -2..+2 day adjustment for local moon sighting and .ics / CSV export.
import { useEffect, useMemo, useState } from "react";
import { CalendarPlus, Download, Info } from "@/components/icons";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import { download, fmt, type ToolProps } from "./kit";
import { useStoredSettings } from "./_pdf-3/settings";
import { Group, Note, SettingsPanel } from "./_pdf-3/ui";
import { fromHijri, toHijri, todayDay, type HijriCal } from "./_islamic/hijri";
import { ICS_MIME, toIcs } from "./_faith/events";
import { dateLabel, num, pageLang, toCsv, weekdayName } from "./_faith/format";

const DAY = 86400000;
const EVENTS = [
  { key: "newYear", m: 1, d: 1 },
  { key: "ashura", m: 1, d: 10 },
  { key: "mawlid", m: 3, d: 12 },
  { key: "miraj", m: 7, d: 27 },
  { key: "barat", m: 8, d: 15 },
  { key: "ramadan", m: 9, d: 1, major: true },
  { key: "qadr", m: 9, d: 27 },
  { key: "fitr", m: 10, d: 1, major: true },
  { key: "arafah", m: 12, d: 9 },
  { key: "adha", m: 12, d: 10, major: true },
] as const;
type S = { cal: HijriCal; adj: number; span: number; filter: "all" | "major" };

export default function IslamicHolidayDates({ t }: ToolProps) {
  const lang = pageLang();
  const [s, set, reset, changed] = useStoredSettings<S>("islamic-holiday-dates", { cal: "islamic-umalqura", adj: 0, span: 5, filter: "all" });
  const [today, setToday] = useState(0);
  const [from, setFrom] = useState<number | null>(null);
  useEffect(() => {
    setToday(todayDay());
    setFrom(new Date().getFullYear());
  }, []);
  const list = useMemo(() => {
    if (from === null) return [];
    const a = Date.UTC(from, 0, 1);
    const b = Date.UTC(from + s.span, 0, 1);
    const out: { key: string; day: number; hy: number; major: boolean }[] = [];
    for (let hy = toHijri(a, s.cal).y - 1; hy <= toHijri(b, s.cal).y + 1; hy++)
      for (const e of EVENTS) {
        if (s.filter === "major" && !("major" in e)) continue;
        const day = fromHijri({ y: hy, m: e.m, d: e.d }, s.cal, s.adj);
        if (day !== null && day >= a && day < b) out.push({ key: e.key, day, hy, major: "major" in e });
      }
    return out.sort((x, y) => x.day - y.day);
  }, [from, s]);
  const upcoming = useMemo(() => {
    if (!today) return [];
    const hy = toHijri(today, s.cal, s.adj).y;
    return (["ramadan", "fitr", "adha"] as const).map((key) => {
      const e = EVENTS.find((x) => x.key === key)!;
      for (const y of [hy, hy + 1]) {
        const day = fromHijri({ y, m: e.m, d: e.d }, s.cal, s.adj);
        if (day !== null && day >= today) return { key, day };
      }
      return { key, day: NaN };
    });
  }, [today, s.cal, s.adj]);
  if (from === null || !today) return <div className="panel h-96 skeleton" aria-busy="true" />;

  const rel = (day: number) => {
    const n = Math.round((day - today) / DAY);
    return n === 0 ? t.today : n > 0 ? fmt(t.inDays, { n: num(n, lang) }) : fmt(t.daysAgo, { n: num(-n, lang) });
  };
  const note = t.icsNote;
  const ics = () => toIcs(list.map((x) => ({ title: `${t[x.key]} ${x.hy} AH`, start: x.day, days: x.key === "fitr" ? 3 : x.key === "adha" ? 4 : 1, description: note, uid: `${x.key}-${x.hy}@nifkit.com` })), t.icsName);
  const csv = () => toCsv([["event", "hijri_year", "date", "weekday"], ...list.map((x) => [t[x.key], x.hy, new Date(x.day).toISOString().slice(0, 10), weekdayName(x.day, "en", "long")])]);
  const calName = s.cal === "islamic-umalqura" ? t.calUmmAlQura : s.cal === "islamic-civil" ? t.calCivil : t.calTabular;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start">
      <div className="min-w-0 space-y-4">
        <div className="grid gap-3 sm:grid-cols-3">
          {upcoming.map((u) => (
            <section key={u.key} className="panel space-y-1" aria-label={t[u.key]}>
              <p className="text-sm font-semibold text-text-primary">{t[u.key]}</p>
              <p className="text-xl font-semibold text-text-primary">{Number.isFinite(u.day) ? dateLabel(u.day, lang, "medium") : "-"}</p>
              <p className="text-sm text-brand-primary">{Number.isFinite(u.day) ? rel(u.day) : ""}</p>
              <p className="text-xs text-text-tertiary">{fmt(t.expected, { cal: calName })}</p>
            </section>
          ))}
        </div>
        <section className="panel space-y-3" aria-label={t.table}>
          <div className="flex flex-wrap items-end gap-2">
            <div className="w-32">
              <NumberField label={t.fromYear} value={from} min={1940} max={2150} onChange={(v) => v !== null && setFrom(Math.round(v))} />
            </div>
            <div className="w-28">
              <Select label={t.years} value={String(s.span)} onChange={(v) => set({ span: +v })} options={[1, 2, 5, 10, 20].map((n) => ({ value: String(n), label: num(n, lang) }))} searchable={false} />
            </div>
            <div className="w-40">
              <Select
                label={t.show}
                value={s.filter}
                onChange={(v) => set({ filter: v as S["filter"] })}
                options={[
                  { value: "all", label: t.showAll },
                  { value: "major", label: t.showMajor },
                ]}
                searchable={false}
              />
            </div>
            <div className="ms-auto flex gap-2">
              <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => download(ics(), `islamic-dates-${from}.ics`, ICS_MIME)}>
                <CalendarPlus size={15} aria-hidden="true" />
                {t.addToCalendar}
              </Button>
              <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => download(csv(), `islamic-dates-${from}.csv`, "text/csv;charset=utf-8")}>
                <Download size={15} aria-hidden="true" />
                CSV
              </Button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[28rem] text-sm">
              <thead>
                <tr className="border-b border-border text-xs text-text-tertiary">
                  <th scope="col" className="px-2 py-2 text-start font-medium">{t.event}</th>
                  <th scope="col" className="px-2 py-2 text-start font-medium">{t.hijri}</th>
                  <th scope="col" className="px-2 py-2 text-start font-medium">{t.date}</th>
                  <th scope="col" className="px-2 py-2 text-start font-medium">{t.when}</th>
                </tr>
              </thead>
              <tbody>
                {list.map((x) => (
                  <tr key={`${x.key}-${x.hy}`} className={cn("border-b border-border last:border-0", x.day < today && "opacity-60")}>
                    <td className={cn("px-2 py-1.5 text-text-primary", x.major && "font-semibold")}>{t[x.key]}</td>
                    <td className="px-2 py-1.5 tabular-nums text-text-secondary">{fmt(t.hijriDate, { d: num(EVENTS.find((e) => e.key === x.key)!.d, lang), m: t[`hm${EVENTS.find((e) => e.key === x.key)!.m}`], y: num(x.hy, lang) })}</td>
                    <td className="px-2 py-1.5 tabular-nums text-text-secondary">
                      {weekdayName(x.day, lang)}, {dateLabel(x.day, lang, "medium")}
                    </td>
                    <td className="px-2 py-1.5 text-text-tertiary">{rel(x.day)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-text-tertiary">{t.eveningNote}</p>
        </section>
        <Note icon={<Info size={15} />}>{fmt(t.sightingNote, { cal: calName })}</Note>
      </div>
      <SettingsPanel title={t.settings} reset={t.reset} changed={changed} onReset={reset} footer={t.privacy}>
        <Group title={t.calendar}>
          <Select
            label={t.calendar}
            value={s.cal}
            onChange={(v) => set({ cal: v as HijriCal })}
            options={[
              { value: "islamic-umalqura", label: t.calUmmAlQura, description: t.calUmmAlQuraHint },
              { value: "islamic-civil", label: t.calCivil, description: t.calCivilHint },
              { value: "islamic-tbla", label: t.calTabular, description: t.calTabularHint },
            ]}
            searchable={false}
          />
          <NumberField label={t.adj} hint={t.adjHint} value={s.adj} min={-2} max={2} onChange={(v) => set({ adj: Math.round(v ?? 0) })} />
        </Group>
      </SettingsPanel>
    </div>
  );
}
