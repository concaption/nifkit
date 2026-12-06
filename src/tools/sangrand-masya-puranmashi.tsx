"use client";
// Sangrand, Masya and Puranmashi dates for a year. Sangrand: the sidereal (Lahiri) entry of the sun into a
// sign, dated by the Indian Standard Time day, which opens each Sikh month in the SGPC calendar. Masya (new
// moon) and Puranmashi (full moon) with a method choice: the tithi at sunrise in Amritsar (how jantris date
// them) or the IST day of the exact new or full moon. Shows the instant, the month, and exports .ics or CSV.
import { useEffect, useMemo, useState } from "react";
import { CalendarPlus, Download, Info } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { cn } from "@/lib/utils";
import { Segmented, download, fmt, type ToolProps } from "./kit";
import { Note } from "./_pdf-3/ui";
import { useAstro } from "./_faith/useAstro";
import { ICS_MIME, toIcs } from "./_faith/events";
import { DAY, isoDay, todayIn, ymdFromDay } from "./_faith/zone";
import { clock, dateLabel, num, pageLang, toCsv, weekdayName } from "./_faith/format";
import { IST, NS_MONTHS, monthlyDays, sangrands, type MonthlyMethod } from "./_sikh/calendar";
import { GURMUKHI_FONT, useGurmukhiFont } from "./_sikh/font";

type Show = "all" | "sangrand" | "masya" | "puranmashi";
type Row = { kind: "sangrand" | "masya" | "puranmashi"; day: number; ms: number; month: number; adhika: boolean };
const MIN = 1900;
const MAX = 2199;
const TONE = { sangrand: "bg-brand-primary", masya: "bg-text-primary", puranmashi: "bg-semantic-warning" } as const;

export default function SangrandMasyaPuranmashi({ t }: ToolProps) {
  useGurmukhiFont();
  const lang = pageLang();
  const { astro, error } = useAstro();
  const [year, setYear] = useState(2026);
  const [today, setToday] = useState(0);
  const [method, setMethod] = useState<MonthlyMethod>("sunrise");
  const [show, setShow] = useState<Show>("all");
  useEffect(() => {
    const d = todayIn(IST);
    setToday(d);
    setYear(ymdFromDay(d).y);
  }, []);
  const rows = useMemo<Row[]>(() => {
    if (!astro) return [];
    const s: Row[] = sangrands(astro, year).map((x) => ({ kind: "sangrand", day: x.day, ms: x.ms, month: x.month, adhika: false }));
    const m: Row[] = monthlyDays(astro, year, method).map((x) => ({ ...x }));
    // The exact instant is useful in both modes: fill it for the sunrise method from the nearest moon.
    if (method === "sunrise") {
      const exact = monthlyDays(astro, year, "instant");
      for (const r of m) {
        const e = exact.filter((x) => x.kind === r.kind).sort((a, b) => Math.abs(a.day - r.day) - Math.abs(b.day - r.day))[0];
        if (e && Math.abs(e.day - r.day) <= 2 * DAY) r.ms = e.ms;
      }
    }
    return [...s, ...m].sort((a, b) => a.day - b.day || a.kind.localeCompare(b.kind));
  }, [astro, year, method]);
  if (error) return <p className="panel text-sm text-semantic-error">{t.loadError}</p>;
  if (!astro) return <div className="panel h-96 skeleton" aria-busy="true" />;

  const shown = rows.filter((r) => show === "all" || r.kind === show);
  const monthName = (r: Row) => `${r.adhika ? t.adhik + " " : ""}${t[`m_${NS_MONTHS[r.month].key}`]}`;
  const title = (r: Row) => fmt(t[`title_${r.kind}`], { month: monthName(r) });
  const ics = () => toIcs(shown.map((r) => ({ title: title(r), start: r.day, uid: `sikh-${r.kind}-${isoDay(r.day)}@nifkit.com` })), fmt(t.icsName, { year }));
  const csv = () => toCsv([["date", "weekday", "observance", "month", "exact_instant_ist"], ...shown.map((r) => [isoDay(r.day), weekdayName(r.day, "en", "long"), r.kind, monthName(r), Number.isFinite(r.ms) ? `${isoDay(Math.floor((r.ms + 19800000) / DAY) * DAY)} ${clock(r.ms, IST, "24", "en")}` : ""])]);
  const next = rows.find((r) => r.day >= today && (show === "all" || r.kind === show));

  return (
    <div className="space-y-4">
      <section className="panel flex flex-wrap items-end gap-3" aria-label={t.input}>
        <div className="w-36">
          <NumberField label={t.year} value={year} min={MIN} max={MAX} onChange={(v) => v !== null && v >= MIN && v <= MAX && setYear(Math.round(v))} />
        </div>
        <Segmented
          label={t.show}
          showLabel
          value={show}
          onChange={setShow}
          options={[
            { value: "all", label: t.all },
            { value: "sangrand", label: t.sangrand },
            { value: "masya", label: t.masya },
            { value: "puranmashi", label: t.puranmashi },
          ]}
        />
        <Segmented
          label={t.method}
          showLabel
          value={method}
          onChange={setMethod}
          options={[
            { value: "sunrise", label: t.mSunrise },
            { value: "instant", label: t.mInstant },
          ]}
        />
        <div className="ms-auto flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => download(ics(), `sangrand-masya-puranmashi-${year}.ics`, ICS_MIME)}>
            <CalendarPlus size={15} aria-hidden="true" />
            {t.addToCalendar}
          </Button>
          <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => download(csv(), `sangrand-masya-puranmashi-${year}.csv`, "text/csv;charset=utf-8")}>
            <Download size={15} aria-hidden="true" />
            CSV
          </Button>
        </div>
      </section>
      {next && ymdFromDay(today).y === year && (
        <p className="panel text-sm text-text-primary" aria-live="polite">
          {fmt(t.nextUp, { name: title(next), date: dateLabel(next.day, lang, "full"), n: num(Math.round((next.day - today) / DAY), lang) })}
        </p>
      )}
      <section className="panel" aria-label={fmt(t.listTitle, { year })}>
        <ul className="divide-y divide-border">
          {shown.map((r) => (
            <li key={`${r.kind}-${r.day}`} className={cn("grid gap-1 py-3 sm:grid-cols-[11rem_minmax(0,1fr)_auto] sm:items-baseline sm:gap-4", r.day < today && "opacity-60")}>
              <span className="text-sm font-medium text-text-primary">
                {dateLabel(r.day, lang, "medium")} · {weekdayName(r.day, lang)}
              </span>
              <span className="flex min-w-0 items-baseline gap-2 text-sm text-text-primary">
                <span className={cn("inline-block h-2 w-2 shrink-0 rounded-full", TONE[r.kind])} aria-hidden="true" />
                {title(r)}
                <span lang="pa" className="text-text-secondary" style={{ fontFamily: GURMUKHI_FONT }}>
                  {NS_MONTHS[r.month].pa}
                </span>
              </span>
              <span className="text-xs text-text-tertiary">{Number.isFinite(r.ms) ? fmt(r.kind === "sangrand" ? t.ingressAt : t.exactAt, { time: `${dateLabel(Math.floor((r.ms + 19800000) / DAY) * DAY, lang, "short")} ${clock(r.ms, IST, "auto", lang)}` }) : ""}</span>
            </li>
          ))}
        </ul>
      </section>
      <Note icon={<Info size={15} />}>{t.note}</Note>
    </div>
  );
}
