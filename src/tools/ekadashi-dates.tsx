"use client";
// Ekadashi dates for a year and place: the Smarta (householder) and Vaishnava fast days, the ekadashi tithi span,
// and the parana (fast-breaking) window the next morning, after Hari Vasara and within dwadashi where possible.
// Exports an .ics calendar and CSV.
import { useMemo, useState } from "react";
import { CalendarPlus, Download } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Segmented, download, fmt, type ToolProps } from "./kit";
import { ICS_MIME, toIcs } from "./_faith/events";
import { dateLabel, toCsv, weekdayName } from "./_faith/format";
import { dayOf, isoDay, todayIn, ymdFromDay } from "./_faith/zone";
import { MASA_EN, MASA_HI } from "./_hindu/names";
import { ekadashisInYear, type Ekadashi } from "./_hindu/festivals";
import { MethodNote, MethodSettings, Pill, timeAt, useHindu } from "./_hindu/ui";
import { PlacePicker, placeTx } from "./_faith/place";

export default function EkadashiDates({ t }: ToolProps) {
  const h = useHindu("ekadashi-dates");
  const { astro, place, spot, s, opts, lang, hi } = h;
  const [year, setYear] = useState<number | null>(null);
  const [trad, setTrad] = useState<"smarta" | "vaishnava">("smarta");
  const gy = year ?? (place ? ymdFromDay(todayIn(place.tz)).y : 2026);

  const list = useMemo<Ekadashi[]>(() => (astro && spot ? ekadashisInYear(astro, gy, spot, opts) : []), [astro, gy, spot?.lat, spot?.lng, spot?.tz, opts.ayanamsa, opts.sunrise]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!astro || !place || !spot) return <div className="panel h-96 skeleton" aria-busy="true" />;
  const tz = spot.tz;
  const today = todayIn(tz);
  const fast = (e: Ekadashi) => (trad === "smarta" ? e.smarta : e.vaishnava);
  const par = (e: Ekadashi) => (trad === "smarta" ? e.paranaSmarta : e.paranaVaishnava);
  const tm = (ms: number, base: number) => timeAt(ms, tz, s.clock, lang, base);
  const name = (e: Ekadashi) => fmt(t.ekadashiName, { name: e.name });
  const month = (e: Ekadashi) => {
    const m = e.krishna && s.months === "purnimanta" && !e.adhika ? (e.month + 1) % 12 : e.month;
    const n = (hi ? MASA_HI : MASA_EN)[m];
    return `${e.adhika ? fmt(t.adhikaMonth, { m: n }) : n} ${e.krishna ? t.krishna : t.shukla}`;
  };
  const next = list.find((e) => fast(e) >= today);
  const slug = place.name.toLowerCase().replace(/\W+/g, "-");

  const ics = () => {
    const ev = list.flatMap((e) => {
      const p = par(e);
      return [
        { title: name(e), start: fast(e), description: `${month(e)} · ${t.icsNote}`, uid: `ekadashi-${trad}-${isoDay(fast(e))}@nifkit.com` },
        { title: fmt(t.paranaTitle, { name: e.name }), start: p.from, timed: true, minutes: Math.max(1, Math.round((p.to - p.from) / 60000)), description: `${place.name} (${tz})`, uid: `parana-${trad}-${isoDay(p.day)}@nifkit.com` },
      ];
    });
    download(toIcs(ev, fmt(t.icsName, { year: gy })), `ekadashi-${gy}-${trad}-${slug}.ics`, ICS_MIME);
  };
  const csv = () => {
    const c = (ms: number) => timeAt(ms, tz, "24", "en-GB");
    const rows: (string | number)[][] = [["name", "month", "smarta_fast", "vaishnava_fast", "ekadashi_begins", "ekadashi_ends", "parana_date", "parana_from", "parana_to", "time_zone"]];
    for (const e of list) {
      const p = par(e);
      rows.push([e.name, month(e), isoDay(e.smarta), isoDay(e.vaishnava), `${isoDay(dayOf(e.span.start, tz))} ${c(e.span.start)}`, `${isoDay(dayOf(e.span.end, tz))} ${c(e.span.end)}`, isoDay(p.day), c(p.from), c(p.to), tz]);
    }
    download(toCsv(rows), `ekadashi-${gy}-${slug}.csv`, "text/csv;charset=utf-8");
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
            label={t.tradition}
            value={trad}
            onChange={setTrad}
            options={[
              { value: "smarta", label: t.smarta },
              { value: "vaishnava", label: t.vaishnava },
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
        <p className="text-sm text-text-secondary">{trad === "smarta" ? t.smartaHint : t.vaishnavaHint}</p>
        <ul className="space-y-2">
          {list.map((e) => {
            const d = fast(e);
            const p = par(e);
            const differs = e.smarta !== e.vaishnava;
            return (
              <li key={e.span.start} className="panel grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
                <div className="min-w-0">
                  <p className="font-semibold text-text-primary">
                    {name(e)} {e === next && <Pill tone="brand">{t.next}</Pill>} {differs && <Pill>{t.differs}</Pill>}
                  </p>
                  <p className="text-sm text-text-secondary">
                    {weekdayName(d, lang, "long")}, {dateLabel(d, lang, "long")} · {month(e)}
                  </p>
                  <p className="text-xs text-text-tertiary tabular-nums">{fmt(t.tithiSpan, { from: tm(e.span.start, d), to: tm(e.span.end, d) })}</p>
                </div>
                <div className="text-sm sm:text-end">
                  <p className="text-text-tertiary">{t.parana}</p>
                  <p className="tabular-nums text-text-primary">
                    {dateLabel(p.day, lang, "medium")}, {tm(p.from, p.day)} - {tm(p.to, p.day)}
                  </p>
                  {p.dwadashiOver && <p className="text-xs text-text-tertiary">{t.dwadashiOver}</p>}
                </div>
              </li>
            );
          })}
        </ul>
        <MethodNote t={t} s={s} extra={t.ekadashiNote} />
      </div>
      <MethodSettings t={t} s={s} set={h.set} reset={h.reset} changed={h.changed} />
    </div>
  );
}

