"use client";
// Equinox and solstice dates: the exact moments of the March and September equinoxes and the June and
// December solstices for any year from 1000 to 3000, in UTC and a chosen time zone, the length of each
// astronomical season, a countdown to the next one, and a multi-year table with CSV and .ics export.
import { useEffect, useMemo, useState } from "react";
import { CalendarPlus, Download, Sun } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { Stat, Stats, download, fmt, type ToolProps } from "./kit";
import { useStoredSettings } from "./_pdf-3/settings";
import { Group, Note, SettingsPanel } from "./_pdf-3/ui";
import { ZoneSelect } from "./_sky-calendar/ZoneSelect";
import { useAstro } from "./_faith/useAstro";
import type { Astro, Seasons } from "./_faith/astro";
import { ICS_MIME, toIcs } from "./_faith/events";
import { DAY, dayOf, isoDay, localZone, offsetLabel } from "./_faith/zone";
import { clock, dateLabel, dateTime, num, pageLang, toCsv, weekdayName, type ClockMode } from "./_faith/format";

type Settings = { tz: string; clock: ClockMode };
const KEYS: (keyof Seasons)[] = ["marEquinox", "junSolstice", "sepEquinox", "decSolstice"];

export default function EquinoxSolsticeDates({ t }: ToolProps) {
  const lang = pageLang();
  const { astro } = useAstro();
  const [s, set, reset, changed] = useStoredSettings<Settings>("equinox-solstice-dates", { tz: "", clock: "auto" });
  const [now, setNow] = useState(0);
  const [year, setYear] = useState<number | null>(null);
  const [span, setSpan] = useState("10");
  useEffect(() => {
    setNow(Date.now());
    setYear(new Date().getFullYear());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const tz = s.tz || (now ? localZone() : "UTC");
  const y = year !== null && year >= 1000 && year <= 3000 ? year : null;
  const ev = useMemo(() => (astro && y !== null ? astro.seasons(y) : null), [astro, y]);
  const nextYear = useMemo(() => (astro && y !== null ? astro.seasons(y + 1).marEquinox : NaN), [astro, y]);
  if (!astro || !now || year === null) return <div className="panel h-96 skeleton" aria-busy="true" />;

  const nextEvent = (() => {
    const cy = new Date(now).getUTCFullYear();
    for (const yy of [cy, cy + 1]) {
      const ss = astro.seasons(yy);
      for (const k of KEYS) if (ss[k] > now) return { k, ms: ss[k] };
    }
    return null;
  })();

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start">
      <div className="min-w-0 space-y-4">
        <div className="panel flex flex-wrap items-end gap-3">
          <div className="w-36">
            <NumberField label={t.year} value={year} min={1000} max={3000} step={1} onChange={(v) => setYear(v === null ? null : Math.round(v))} />
          </div>
          {year !== new Date(now).getFullYear() && (
            <Button type="button" size="sm" variant="ghost" onClick={() => setYear(new Date(now).getFullYear())}>
              {t.thisYear}
            </Button>
          )}
          {nextEvent && (
            <p className="ms-auto text-sm text-text-secondary" aria-live="off">
              {fmt(t.nextIn, { event: t[nextEvent.k], time: countdown(nextEvent.ms - now, t) })}
            </p>
          )}
        </div>
        {y === null || !ev ? (
          <p className="panel text-sm text-semantic-error">{t.badYear}</p>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              {KEYS.map((k) => {
                const ms = ev[k];
                const d = dayOf(ms, tz);
                return (
                  <section key={k} className={cn("panel space-y-1", nextEvent?.k === k && nextEvent.ms === ms && "border-brand-primary")} aria-label={t[k]}>
                    <p className="text-sm font-semibold text-text-primary">{t[k]}</p>
                    <p className="text-xs text-text-tertiary">{t[`${k}Hint`]}</p>
                    <p className="pt-1 text-2xl font-semibold text-text-primary">
                      {weekdayName(d, lang, "short")}, {dateLabel(d, lang, "long")}
                    </p>
                    <p className="tabular-nums text-text-secondary">
                      {clock(ms, tz, s.clock, lang, true)} <span className="text-xs text-text-tertiary">{offsetLabel(ms, tz)}</span>
                    </p>
                    <p className="text-xs tabular-nums text-text-tertiary" dir="ltr">
                      UTC {new Date(ms).toISOString().slice(0, 19).replace("T", " ")}
                    </p>
                  </section>
                );
              })}
            </div>
            <section className="panel space-y-3" aria-label={t.seasonLengths}>
              <h2 className="text-sm font-semibold text-text-primary">{t.seasonLengths}</h2>
              <Stats className="lg:grid-cols-4">
                <Stat label={t.springNorth} value={fmt(t.daysHours, len(ev.junSolstice - ev.marEquinox, lang))} hint={t.autumnSouth} />
                <Stat label={t.summerNorth} value={fmt(t.daysHours, len(ev.sepEquinox - ev.junSolstice, lang))} hint={t.winterSouth} />
                <Stat label={t.autumnNorth} value={fmt(t.daysHours, len(ev.decSolstice - ev.sepEquinox, lang))} hint={t.springSouth} />
                <Stat label={t.winterNorth} value={fmt(t.daysHours, len(nextYear - ev.decSolstice, lang))} hint={t.summerSouth} />
              </Stats>
              <p className="text-xs text-text-tertiary">{fmt(t.yearLength, yearParts(nextYear - ev.marEquinox, lang))}</p>
            </section>
            <Table t={t} lang={lang} astro={astro} from={y} span={+span} setSpan={setSpan} tz={tz} mode={s.clock} />
          </>
        )}
        <Note icon={<Sun size={15} />}>{t.note}</Note>
      </div>
      <SettingsPanel title={t.settings} reset={t.reset} changed={changed} onReset={reset} footer={t.privacy}>
        <Group title={t.display}>
          <ZoneSelect label={t.timeZone} search={t.searchZone} value={tz} onChange={(v) => set({ tz: v })} />
          <Select
            label={t.clock}
            value={s.clock}
            onChange={(v) => set({ clock: v as ClockMode })}
            options={[
              { value: "auto", label: t.clockAuto },
              { value: "12", label: t.clock12 },
              { value: "24", label: t.clock24 },
            ]}
            searchable={false}
          />
        </Group>
      </SettingsPanel>
    </div>
  );
}

const yearParts = (ms: number, lang: string) => {
  const min = Math.round(ms / 60000);
  return { d: num(Math.floor(min / 1440), lang), h: num(Math.floor((min % 1440) / 60), lang), m: num(min % 60, lang) };
};
const len = (ms: number, lang: string) => ({ d: num(Math.floor(ms / DAY), lang), h: num(Math.floor((ms % DAY) / 3600000), lang) });

function countdown(ms: number, t: Record<string, string>) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400);
  const p = (n: number) => String(n).padStart(2, "0");
  return fmt(t.countdown, { d, hms: `${p(Math.floor((s % 86400) / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}` });
}

function Table({ t, lang, astro, from, span, setSpan, tz, mode }: { t: Record<string, string>; lang: string; astro: Astro; from: number; span: number; setSpan: (v: string) => void; tz: string; mode: ClockMode }) {
  const rows = useMemo(() => {
    const out: { y: number; s: Seasons }[] = [];
    for (let y = from; y < from + span && y <= 3000; y++) out.push({ y, s: astro.seasons(y) });
    return out;
  }, [astro, from, span]);
  const csv = () => toCsv([["year", ...KEYS.flatMap((k) => [`${k}_local`, `${k}_utc`]), "time_zone"], ...rows.map((r) => [r.y, ...KEYS.flatMap((k) => [`${isoDay(dayOf(r.s[k], tz))} ${clock(r.s[k], tz, "24", "en-GB")}`, new Date(r.s[k]).toISOString().slice(0, 16).replace("T", " ")]), tz])]);
  const ics = () =>
    toIcs(
      rows.flatMap((r) => KEYS.map((k) => ({ title: t[k], start: r.s[k], timed: true, minutes: 0, description: `${dateTime(r.s[k], tz, "en", "24")} (${tz})`, uid: `${k}-${r.y}@nifkit.com` }))),
      t.icsName,
    );
  return (
    <section className="panel space-y-3" aria-label={t.table}>
      <div className="flex flex-wrap items-end gap-2">
        <h2 className="me-auto text-sm font-semibold text-text-primary">{t.table}</h2>
        <div className="w-32">
          <Select label={t.years} value={String(span)} onChange={setSpan} options={["1", "5", "10", "25", "50", "100"].map((v) => ({ value: v, label: num(+v, lang) }))} searchable={false} />
        </div>
        <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => download(ics(), `equinoxes-solstices-${from}.ics`, ICS_MIME)}>
          <CalendarPlus size={15} aria-hidden="true" />
          {t.addToCalendar}
        </Button>
        <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => download(csv(), `equinoxes-solstices-${from}.csv`, "text/csv;charset=utf-8")}>
          <Download size={15} aria-hidden="true" />
          CSV
        </Button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[34rem] text-sm">
          <thead>
            <tr className="border-b border-border text-xs text-text-tertiary">
              <th scope="col" className="px-2 py-2 text-start font-medium">
                {t.year}
              </th>
              {KEYS.map((k) => (
                <th key={k} scope="col" className="px-2 py-2 text-start font-medium">
                  {t[`${k}Short`]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.y} className="border-b border-border last:border-0">
                <td className="px-2 py-1.5 font-medium tabular-nums text-text-primary">{num(r.y, lang)}</td>
                {KEYS.map((k) => (
                  <td key={k} className="px-2 py-1.5 tabular-nums text-text-secondary">
                    {dateLabel(dayOf(r.s[k], tz), lang, "medium")} {clock(r.s[k], tz, mode, lang)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
