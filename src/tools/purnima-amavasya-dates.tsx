"use client";
// Purnima (full moon tithi) and Amavasya (new moon tithi) dates for a year and place: the day each tithi prevails
// at sunrise, when it begins and ends, and the lunar month. Exports .ics and CSV.
import { useMemo, useState } from "react";
import { CalendarPlus, Download } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Segmented, download, fmt, type ToolProps } from "./kit";
import { MoonGlyph } from "./_faith/MoonGlyph";
import { ICS_MIME, toIcs } from "./_faith/events";
import { dateLabel, toCsv, weekdayName } from "./_faith/format";
import { dayOf, isoDay, todayIn, ymdFromDay } from "./_faith/zone";
import { MASA_EN, MASA_HI } from "./_hindu/names";
import { moonTithisInYear, type MoonTithi } from "./_hindu/festivals";
import { MethodNote, MethodSettings, Pill, timeAt, useHindu } from "./_hindu/ui";
import { PlacePicker, placeTx } from "./_faith/place";

export default function PurnimaAmavasyaDates({ t }: ToolProps) {
  const h = useHindu("purnima-amavasya-dates");
  const { astro, place, spot, s, opts, lang, hi } = h;
  const [year, setYear] = useState<number | null>(null);
  const [show, setShow] = useState<"both" | "purnima" | "amavasya">("both");
  const gy = year ?? (place ? ymdFromDay(todayIn(place.tz)).y : 2026);
  const all = useMemo<MoonTithi[]>(() => (astro && spot ? moonTithisInYear(astro, gy, spot, opts) : []), [astro, gy, spot?.lat, spot?.lng, spot?.tz, opts.ayanamsa, opts.sunrise]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!astro || !place || !spot) return <div className="panel h-96 skeleton" aria-busy="true" />;
  const tz = spot.tz;
  const today = todayIn(tz);
  const list = all.filter((m) => show === "both" || m.kind === show);
  const next = list.find((m) => m.day >= today);
  const tm = (ms: number, base: number) => timeAt(ms, tz, s.clock, lang, base);
  // Purnima ends a purnimanta month and sits mid-month in amanta; amavasya ends an amanta month. Both carry the
  // amanta month they fall in; in purnimanta naming the amavasya belongs to the following month.
  const month = (m: MoonTithi) => {
    const i = m.kind === "amavasya" && s.months === "purnimanta" && !m.adhika ? (m.month + 1) % 12 : m.month;
    const n = (hi ? MASA_HI : MASA_EN)[i];
    return m.adhika ? fmt(t.adhikaMonth, { m: n }) : n;
  };
  const label = (m: MoonTithi) => `${month(m)} ${m.kind === "purnima" ? t.purnima : t.amavasya}`;
  const slug = place.name.toLowerCase().replace(/\W+/g, "-");
  const ics = () => download(toIcs(list.map((m) => ({ title: label(m), start: m.day, description: t.icsNote, uid: `${m.kind}-${isoDay(m.day)}@nifkit.com` })), fmt(t.icsName, { year: gy })), `purnima-amavasya-${gy}-${slug}.ics`, ICS_MIME);
  const csv = () => {
    const c = (ms: number) => `${isoDay(dayOf(ms, tz))} ${timeAt(ms, tz, "24", "en-GB")}`;
    download(toCsv([["date", "kind", "month", "begins", "ends", "time_zone"], ...list.map((m) => [isoDay(m.day), m.kind, month(m), c(m.span.start), c(m.span.end), tz])]), `purnima-amavasya-${gy}-${slug}.csv`, "text/csv;charset=utf-8");
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start">
      <div className="min-w-0 space-y-4">
        <div className="panel grid gap-3 md:grid-cols-[minmax(0,1fr)_9rem] md:items-start">
          <PlacePicker place={place} setCity={h.setCity} setPoint={h.setPoint} tx={placeTx(t)} locale={lang} />
          <NumberField label={t.year} value={gy} min={1900} max={2100} step={1} onChange={(v) => v !== null && v >= 1900 && v <= 2100 && setYear(Math.round(v))} />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Segmented
            label={t.show}
            value={show}
            onChange={setShow}
            options={[
              { value: "both", label: t.both },
              { value: "purnima", label: t.purnima },
              { value: "amavasya", label: t.amavasya },
            ]}
          />
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={ics}>
              <CalendarPlus size={15} aria-hidden="true" />
              {t.ics}
            </Button>
            <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={csv}>
              <Download size={15} aria-hidden="true" />
              {t.csv}
            </Button>
          </div>
        </div>
        <ul className="grid gap-2 sm:grid-cols-2">
          {list.map((m) => (
            <li key={m.span.start} className="panel flex items-center gap-3">
              <MoonGlyph angle={m.kind === "purnima" ? 180 : 0} size={36} south={spot.lat < 0} />
              <div className="min-w-0">
                <p className="font-semibold text-text-primary">
                  {label(m)} {m === next && <Pill tone="brand">{t.next}</Pill>}
                </p>
                <p className="text-sm text-text-secondary">
                  {weekdayName(m.day, lang, "long")}, {dateLabel(m.day, lang, "long")}
                </p>
                <p className="text-xs tabular-nums text-text-tertiary">{fmt(t.tithiSpan, { from: tm(m.span.start, m.day), to: tm(m.span.end, m.day) })}</p>
              </div>
            </li>
          ))}
        </ul>
        <MethodNote t={t} s={s} extra={t.moonNote} />
      </div>
      <MethodSettings t={t} s={s} set={h.set} reset={h.reset} changed={h.changed} />
    </div>
  );
}
