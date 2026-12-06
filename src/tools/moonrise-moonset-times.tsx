"use client";
// Moonrise and moonset times: moonrise, moonset and the moon's highest point (transit) for any place and
// date, the phase and lit fraction, where the moon is right now (altitude, direction, distance), and a
// month table with CSV and print. astronomy-engine is loaded on demand; nothing leaves the device.
import { useEffect, useMemo, useState } from "react";
import { Download, Moon, Print } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { Stat, Stats, download, fmt, type ToolProps } from "./kit";
import { useStoredSettings } from "./_pdf-3/settings";
import { Group, Note, SettingsPanel } from "./_pdf-3/ui";
import { DateInput } from "./_utilities-2/ui";
import { PlacePicker, placeTx, usePlace } from "./_faith/place";
import { useAstro } from "./_faith/useAstro";
import { MoonGlyph } from "./_faith/MoonGlyph";
import type { Astro, MoonDay } from "./_faith/astro";
import { DAY, dayFromYmd, isoDay, parseIsoDay, todayIn, ymdFromDay } from "./_faith/zone";
import { clock, dateLabel, num, pageLang, printTable, toCsv, weekdayName, type ClockMode } from "./_faith/format";

type Settings = { clock: ClockMode };
type Spot = { lat: number; lng: number; tz: string };

const compass = (b: number) => ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"][Math.round((((b % 360) + 360) % 360) / 22.5) % 16];
const c24 = (ms: number, tz: string) => (Number.isFinite(ms) ? clock(ms, tz, "24", "en-GB") : "");

export default function MoonriseMoonsetTimes({ t }: ToolProps) {
  const lang = pageLang();
  const { astro } = useAstro();
  const { place, setCity, setPoint } = usePlace({ fallback: "London|GB" });
  const [s, set, reset, changed] = useStoredSettings<Settings>("moonrise-moonset-times", { clock: "auto" });
  const [date, setDate] = useState("");
  const [now, setNow] = useState(0);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (place && !date) setDate(isoDay(todayIn(place.tz)));
  }, [place, date]);

  if (!place || !astro || !date || !now) return <div className="panel h-96 skeleton" aria-busy="true" />;
  const day = parseIsoDay(date) ?? todayIn(place.tz);
  const spot: Spot = { lat: place.lat, lng: place.lng, tz: place.tz };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start">
      <div className="min-w-0 space-y-4">
        <div className="panel grid gap-3 md:grid-cols-[minmax(0,1fr)_12rem] md:items-start">
          <PlacePicker place={place} setCity={setCity} setPoint={setPoint} tx={placeTx(t)} locale={lang} />
          <div className="space-y-1">
            <DateInput label={t.date} value={date} onChange={(v) => v && setDate(v)} />
            {day !== todayIn(place.tz) && (
              <button type="button" className="rounded-sm text-xs text-brand-primary underline-offset-2 hover:underline focus-visible:shadow-focus focus-visible:outline-none" onClick={() => setDate(isoDay(todayIn(place.tz)))}>
                {t.today}
              </button>
            )}
          </div>
        </div>
        <DayView t={t} lang={lang} astro={astro} day={day} spot={spot} mode={s.clock} now={now} />
        <MonthView t={t} lang={lang} astro={astro} day={day} spot={spot} mode={s.clock} placeName={place.name} />
        <Note icon={<Moon size={15} />}>{t.note}</Note>
      </div>
      <SettingsPanel title={t.settings} reset={t.reset} changed={changed} onReset={reset} footer={t.privacy}>
        <Group title={t.display}>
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

type ViewProps = { t: Record<string, string>; lang: string; astro: Astro; day: number; spot: Spot; mode: ClockMode };

function DayView({ t, lang, astro, day, spot, mode, now }: ViewProps & { now: number }) {
  const ev = useMemo(() => astro.moonEvents(day, spot), [astro, day, spot.lat, spot.lng, spot.tz]); // eslint-disable-line react-hooks/exhaustive-deps
  const isToday = day === todayIn(spot.tz);
  // Phase at local noon of the chosen day, or right now for today.
  const at = isToday ? now : (Number.isFinite(ev.transit) ? ev.transit : day + DAY / 2);
  const ph = astro.moonPhaseAt(at);
  const pos = isToday ? astro.moonPosition(now, spot) : null;
  const c = (ms: number) => (Number.isFinite(ms) ? clock(ms, spot.tz, mode, lang) : t.none);
  const south = spot.lat < 0;
  return (
    <section className="panel space-y-4" aria-label={t.summary}>
      <div className="flex flex-wrap items-center gap-5">
        <MoonGlyph angle={ph.angle} size={96} south={south} label={t[ph.phase]} />
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-sm text-text-tertiary">
            {weekdayName(day, lang, "long")}, {dateLabel(day, lang, "long")}
          </p>
          <p className="text-lg font-semibold text-text-primary">{t[ph.phase]}</p>
          <p className="text-sm text-text-secondary">{fmt(t.illumAge, { pct: num(Math.round(ph.illum * 100), lang), n: num(ph.age, lang, 1) })}</p>
        </div>
      </div>
      <Stats className="sm:grid-cols-3">
        <Stat label={t.moonrise} value={c(ev.rise)} live />
        <Stat label={t.transit} value={c(ev.transit)} hint={Number.isFinite(ev.transit) ? fmt(t.altitude, { deg: num(ev.transitAlt, lang, 1) }) : undefined} />
        <Stat label={t.moonset} value={c(ev.set)} />
      </Stats>
      {!Number.isFinite(ev.rise) || !Number.isFinite(ev.set) ? <p className="text-xs text-text-tertiary">{t.noEventHint}</p> : null}
      {pos && (
        <div className="rounded-xl bg-surface-section px-3 py-2 text-sm text-text-secondary">
          <p className="font-medium text-text-primary">{t.moonNow}</p>
          <p className="tabular-nums">
            {fmt(pos.alt >= 0 ? t.aboveHorizon : t.belowHorizon, { deg: num(Math.abs(pos.alt), lang, 1) })} · {fmt(t.azimuth, { deg: num(pos.az, lang, 0), dir: compass(pos.az) })} · {fmt(t.distance, { km: new Intl.NumberFormat(lang).format(Math.round(pos.distKm)) })}
          </p>
        </div>
      )}
    </section>
  );
}

function MonthView({ t, lang, astro, day, spot, mode, placeName }: ViewProps & { placeName: string }) {
  const { y, m } = ymdFromDay(day);
  const rows = useMemo(() => {
    const out: { day: number; ev: MoonDay; illum: number }[] = [];
    for (let d = dayFromYmd(y, m, 1); ymdFromDay(d).m === m; d += DAY) {
      const ev = astro.moonEvents(d, spot);
      out.push({ day: d, ev, illum: astro.moonPhaseAt(d + DAY / 2).illum });
    }
    return out;
  }, [astro, y, m, spot.lat, spot.lng, spot.tz]); // eslint-disable-line react-hooks/exhaustive-deps
  const c = (ms: number) => (Number.isFinite(ms) ? clock(ms, spot.tz, mode, lang) : "-");
  const today = todayIn(spot.tz);
  const head = [t.colDate, t.moonrise, t.transit, t.moonset, t.illumination];
  const cells = (r: (typeof rows)[number]) => [`${weekdayName(r.day, lang)} ${dateLabel(r.day, lang, "medium")}`, c(r.ev.rise), c(r.ev.transit), c(r.ev.set), `${num(Math.round(r.illum * 100), lang)}%`];
  const title = fmt(t.monthTitle, { place: placeName, month: new Intl.DateTimeFormat(lang, { timeZone: "UTC", month: "long", year: "numeric" }).format(day) });
  const csv = () =>
    toCsv([
      ["date", "moonrise", "transit", "moonset", "illumination_pct", "time_zone"],
      ...rows.map((r) => [isoDay(r.day), c24(r.ev.rise, spot.tz), c24(r.ev.transit, spot.tz), c24(r.ev.set, spot.tz), Math.round(r.illum * 100), spot.tz]),
    ]);
  return (
    <section className="panel space-y-3" aria-label={title}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-text-primary">{title}</h2>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => download(csv(), `moonrise-moonset-${y}-${String(m).padStart(2, "0")}.csv`, "text/csv;charset=utf-8")}>
            <Download size={15} aria-hidden="true" />
            CSV
          </Button>
          <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => printTable(title, `${spot.lat.toFixed(3)}, ${spot.lng.toFixed(3)} · ${spot.tz}`, head, rows.map(cells), lang === "ar" || lang === "ur" ? "rtl" : "ltr")}>
            <Print size={15} aria-hidden="true" />
            {t.print}
          </Button>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[32rem] text-sm">
          <thead>
            <tr className="border-b border-border text-xs text-text-tertiary">
              {head.map((h) => (
                <th key={h} scope="col" className="px-2 py-2 text-start font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.day} className={cn("border-b border-border last:border-0", r.day === today && "bg-brand-primary/10")} aria-current={r.day === today ? "date" : undefined}>
                {cells(r).map((v, i) => (
                  <td key={i} className={cn("px-2 py-1.5 tabular-nums", i === 0 ? "text-text-secondary" : "text-text-primary")}>
                    {v}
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
