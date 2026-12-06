"use client";
// Sunrise and sunset times: sunrise, sunset, solar noon, day length, civil / nautical / astronomical
// twilight, golden and blue hour for any place and date, a colour bar of the day, the sun's position now,
// and a printable month table. astronomy-engine is loaded on demand; nothing leaves the device.
import { useEffect, useMemo, useState } from "react";
import { Download, Print, Sun } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { Segmented, Stat, Stats, download, fmt, type ToolProps } from "./kit";
import { useStoredSettings } from "./_pdf-3/settings";
import { Group, Note, SettingsPanel, Toggle } from "./_pdf-3/ui";
import { DateInput } from "./_utilities-2/ui";
import { PlacePicker, placeTx, usePlace } from "./_faith/place";
import { useAstro } from "./_faith/useAstro";
import type { Astro, SunDay, SunDef } from "./_faith/astro";
import { DAY, dayFromYmd, isoDay, localMidnight, parseIsoDay, todayIn, ymdFromDay } from "./_faith/zone";
import { clock, dateLabel, deltaMinSec, duration, num, pageLang, printTable, toCsv, weekdayName, type ClockMode } from "./_faith/format";

type DefId = "standard" | "center" | "centerRefr" | "upperNoRefr";
type Settings = { def: DefId; elev: number; dip: boolean; clock: ClockMode };
const DEFAULTS: Settings = { def: "standard", elev: 0, dip: false, clock: "auto" };
const DEFS: Record<DefId, SunDef> = {
  standard: { limb: "upper", refraction: true },
  center: { limb: "center", refraction: false },
  centerRefr: { limb: "center", refraction: true },
  upperNoRefr: { limb: "upper", refraction: false },
};

const compass = (b: number) => ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"][Math.round((((b % 360) + 360) % 360) / 22.5) % 16];

export default function SunriseSunsetTimes({ t }: ToolProps) {
  const lang = pageLang();
  const { astro } = useAstro();
  const { place, setCity, setPoint } = usePlace({ fallback: "London|GB" });
  const [s, set, reset, changed] = useStoredSettings("sunrise-sunset-times", DEFAULTS);
  const [date, setDate] = useState("");
  const [now, setNow] = useState(0);
  const [view, setView] = useState<"day" | "month">("day");

  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);
  // Default to today in the place's zone.
  useEffect(() => {
    if (place && !date) setDate(isoDay(todayIn(place.tz)));
  }, [place, date]);

  if (!place || !astro || !date) return <div className="panel h-96 skeleton" aria-busy="true" />;
  const day = parseIsoDay(date) ?? todayIn(place.tz);
  const spot = { lat: place.lat, lng: place.lng, tz: place.tz, elev: s.elev };
  const def = { ...DEFS[s.def], dip: s.dip };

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
        <Segmented
          label={t.view}
          value={view}
          onChange={setView}
          options={[
            { value: "day", label: t.viewDay },
            { value: "month", label: t.viewMonth },
          ]}
        />
        {view === "day" ? <DayView t={t} lang={lang} astro={astro} day={day} spot={spot} def={def} mode={s.clock} now={now} placeName={place.name} /> : <MonthView t={t} lang={lang} astro={astro} day={day} spot={spot} def={def} mode={s.clock} placeName={place.name} />}
      </div>

      <SettingsPanel title={t.settings} reset={t.reset} changed={changed} onReset={reset} footer={t.privacy}>
        <Group title={t.definition}>
          <Select
            label={t.sunriseDef}
            value={s.def}
            onChange={(v) => set({ def: v as DefId })}
            options={[
              { value: "standard", label: t.defStandard, description: t.defStandardHint },
              { value: "center", label: t.defCenter, description: t.defCenterHint },
              { value: "centerRefr", label: t.defCenterRefr, description: t.defCenterRefrHint },
              { value: "upperNoRefr", label: t.defUpperNoRefr, description: t.defUpperNoRefrHint },
            ]}
          />
          <NumberField label={t.elevation} value={s.elev} min={0} max={9000} step={10} suffix="m" onChange={(v) => set({ elev: Math.max(0, Math.min(9000, v ?? 0)) })} />
          <Toggle label={t.dip} hint={t.dipHint} v={s.dip} set={(v) => set({ dip: v })} />
        </Group>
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

type ViewProps = { t: Record<string, string>; lang: string; astro: Astro; day: number; spot: { lat: number; lng: number; tz: string; elev: number }; def: SunDef; mode: ClockMode; placeName: string };

function DayView({ t, lang, astro, day, spot, def, mode, now, placeName }: ViewProps & { now: number }) {
  const ev = useMemo(() => astro.sunEvents(day, spot, def), [astro, day, spot.lat, spot.lng, spot.tz, spot.elev, def.limb, def.refraction, def.dip]); // eslint-disable-line react-hooks/exhaustive-deps
  const prev = useMemo(() => astro.sunEvents(day - DAY, spot, def), [astro, day, spot.lat, spot.lng, spot.tz, spot.elev, def.limb, def.refraction, def.dip]); // eslint-disable-line react-hooks/exhaustive-deps
  const isToday = day === todayIn(spot.tz);
  const c = (ms: number) => clock(ms, spot.tz, mode, lang);
  const pos = isToday && now ? astro.sunPosition(now, spot) : null;
  const change = ev.length - prev.length;

  const rows: [string, number, string?][] = [
    [t.astroDawn, ev.astroDawn, t.astroHint],
    [t.nauticalDawn, ev.nauticalDawn, t.nauticalHint],
    [t.civilDawn, ev.civilDawn, t.civilHint],
    [t.blueAmEnd, ev.blueAmEnd, t.blueHint],
    [t.sunrise, ev.rise],
    [t.goldenAmEnd, ev.goldenAmEnd, t.goldenHint],
    [t.solarNoon, ev.noon, fmt(t.noonAltitude, { deg: num(ev.noonAlt, lang, 1) })],
    [t.goldenPmStart, ev.goldenPmStart, t.goldenHint],
    [t.sunset, ev.set],
    [t.bluePmStart, ev.bluePmStart, t.blueHint],
    [t.civilDusk, ev.civilDusk, t.civilHint],
    [t.nauticalDusk, ev.nauticalDusk, t.nauticalHint],
    [t.astroDusk, ev.astroDusk, t.astroHint],
  ];

  return (
    <div className="space-y-4">
      <section className="panel space-y-3" aria-label={t.summary}>
        <p className="text-sm text-text-secondary">
          {placeName} · {weekdayName(day, lang, "long")}, {dateLabel(day, lang, "long")}
        </p>
        {ev.polar ? (
          <p className="text-xl font-semibold text-text-primary" aria-live="polite">
            {ev.polar === "day" ? t.polarDay : t.polarNight}
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-3" aria-live="polite">
            <div>
              <p className="text-sm text-text-tertiary">{t.sunrise}</p>
              <p className="text-3xl font-semibold tabular-nums text-text-primary sm:text-4xl">{c(ev.rise)}</p>
            </div>
            <div>
              <p className="text-sm text-text-tertiary">{t.sunset}</p>
              <p className="text-3xl font-semibold tabular-nums text-text-primary sm:text-4xl">{c(ev.set)}</p>
            </div>
          </div>
        )}
        <DayBar astro={astro} day={day} spot={spot} now={isToday ? now : null} t={t} lang={lang} mode={mode} />
      </section>

      <Stats className="lg:grid-cols-3">
        <Stat label={t.dayLength} value={duration(ev.length, t.hm, lang)} hint={Number.isFinite(change) && !ev.polar ? fmt(t.vsYesterday, { d: deltaMinSec(change, t.ms, lang) }) : undefined} />
        <Stat label={t.solarNoon} value={c(ev.noon)} hint={fmt(t.noonAltitude, { deg: num(ev.noonAlt, lang, 1) })} />
        <Stat label={t.sunNow} value={pos ? `${num(pos.alt, lang, 1)}°` : "-"} hint={pos ? fmt(t.azimuth, { deg: num(pos.az, lang, 0), dir: compass(pos.az) }) : t.sunNowHint} live />
      </Stats>

      <section className="panel" aria-label={t.timeline}>
        <h2 className="mb-1 text-sm font-semibold text-text-primary">{t.timeline}</h2>
        <ul className="divide-y divide-border">
          {rows.map(([label, ms, hint]) => (
            <li key={label} className={cn("flex items-center justify-between gap-3 py-2", (label === t.sunrise || label === t.sunset) && "font-semibold")}>
              <span className="min-w-0">
                <span className="block text-sm text-text-primary">{label}</span>
                {hint && <span className="block text-xs text-text-tertiary">{hint}</span>}
              </span>
              <span className="shrink-0 tabular-nums text-text-primary">{Number.isFinite(ms) ? c(ms) : <span className="text-text-tertiary">{t.none}</span>}</span>
            </li>
          ))}
        </ul>
      </section>
      <Note icon={<Sun size={15} />}>{t.accuracyNote}</Note>
    </div>
  );
}

/** A 24-hour bar coloured by the sun's altitude (night, twilights, day), with a "now" marker. */
function DayBar({ astro, day, spot, now, t, lang, mode }: { astro: Astro; day: number; spot: { lat: number; lng: number; tz: string; elev: number }; now: number | null; t: Record<string, string>; lang: string; mode: ClockMode }) {
  const stops = useMemo(() => {
    const out: { pct: number; color: string }[] = [];
    const from = localMidnight(day, spot.tz);
    const to = localMidnight(day + DAY, spot.tz);
    const N = 96;
    for (let i = 0; i <= N; i++) {
      const tm = from + ((to - from) * i) / N;
      const alt = astro.sunPosition(tm, spot, false).alt;
      out.push({ pct: (i / N) * 100, color: alt > 6 ? "var(--sky-day)" : alt > -0.833 ? "var(--sky-golden)" : alt > -6 ? "var(--sky-civil)" : alt > -12 ? "var(--sky-nautical)" : alt > -18 ? "var(--sky-astro)" : "var(--sky-night)" });
    }
    return { out, from, to };
  }, [astro, day, spot.lat, spot.lng, spot.tz]); // eslint-disable-line react-hooks/exhaustive-deps
  const grad = stops.out.map((s) => `${s.color} ${s.pct.toFixed(2)}%`).join(", ");
  const nowPct = now !== null && now >= stops.from && now < stops.to ? ((now - stops.from) / (stops.to - stops.from)) * 100 : null;
  const legend: [string, string][] = [
    ["var(--sky-day)", t.legendDay],
    ["var(--sky-golden)", t.legendGolden],
    ["var(--sky-civil)", t.legendCivil],
    ["var(--sky-nautical)", t.legendNautical],
    ["var(--sky-astro)", t.legendAstro],
    ["var(--sky-night)", t.legendNight],
  ];
  return (
    <div
      className="space-y-1.5"
      style={{ ["--sky-day" as string]: "#8ec5f0", ["--sky-golden" as string]: "#f5c06b", ["--sky-civil" as string]: "#5b7fc4", ["--sky-nautical" as string]: "#34477d", ["--sky-astro" as string]: "#222a4a", ["--sky-night" as string]: "#11142a" }}
    >
      <div className="relative h-6 overflow-hidden rounded-lg border border-border" dir="ltr" style={{ background: `linear-gradient(to right, ${grad})` }} role="img" aria-label={t.dayBar}>
        {nowPct !== null && <span className="absolute inset-y-0 w-0.5 bg-semantic-error" style={{ left: `${nowPct}%` }} title={clock(now!, spot.tz, mode, lang)} />}
      </div>
      <div className="flex justify-between text-[11px] text-text-tertiary tabular-nums" dir="ltr">
        {[0, 6, 12, 18, 24].map((h) => (
          <span key={h}>{String(h).padStart(2, "0")}:00</span>
        ))}
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-text-secondary">
        {legend.map(([col, label]) => (
          <span key={label} className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-sm border border-border" style={{ background: col }} aria-hidden="true" />
            {label}
          </span>
        ))}
      </div>
    </div>
  );
}

function MonthView({ t, lang, astro, day, spot, def, mode, placeName }: ViewProps) {
  const { y, m } = ymdFromDay(day);
  const rows = useMemo(() => {
    const out: { day: number; ev: SunDay }[] = [];
    for (let d = dayFromYmd(y, m, 1); ymdFromDay(d).m === m; d += DAY) out.push({ day: d, ev: astro.sunEvents(d, spot, def) });
    return out;
  }, [astro, y, m, spot.lat, spot.lng, spot.tz, spot.elev, def.limb, def.refraction, def.dip]); // eslint-disable-line react-hooks/exhaustive-deps
  const c = (ms: number) => clock(ms, spot.tz, mode, lang);
  const today = todayIn(spot.tz);
  const head = [t.colDate, t.civilDawn, t.sunrise, t.solarNoon, t.sunset, t.civilDusk, t.dayLength];
  const cells = (r: { day: number; ev: SunDay }) => [`${weekdayName(r.day, lang)} ${dateLabel(r.day, lang, "medium")}`, c(r.ev.civilDawn), c(r.ev.rise), c(r.ev.noon), c(r.ev.set), c(r.ev.civilDusk), duration(r.ev.length, t.hm, lang)];
  const title = fmt(t.monthTitle, { place: placeName, month: new Intl.DateTimeFormat(lang, { timeZone: "UTC", month: "long", year: "numeric" }).format(day) });
  const csv = () =>
    toCsv([
      ["date", "civil_dawn", "sunrise", "solar_noon", "sunset", "civil_dusk", "day_length_min", "time_zone"],
      ...rows.map((r) => [isoDay(r.day), c24(r.ev.civilDawn, spot.tz), c24(r.ev.rise, spot.tz), c24(r.ev.noon, spot.tz), c24(r.ev.set, spot.tz), c24(r.ev.civilDusk, spot.tz), Math.round(r.ev.length / 60000), spot.tz]),
    ]);
  const lengths = rows.map((r) => r.ev.length);
  const longest = rows[lengths.indexOf(Math.max(...lengths))];
  const shortest = rows[lengths.indexOf(Math.min(...lengths))];
  return (
    <section className="panel space-y-3" aria-label={title}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-text-primary">{title}</h2>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => download(csv(), `sunrise-sunset-${y}-${String(m).padStart(2, "0")}.csv`, "text/csv;charset=utf-8")}>
            <Download size={15} aria-hidden="true" />
            CSV
          </Button>
          <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => printTable(title, `${spot.lat.toFixed(3)}, ${spot.lng.toFixed(3)} · ${spot.tz}`, head, rows.map(cells), lang === "ar" || lang === "ur" ? "rtl" : "ltr")}>
            <Print size={15} aria-hidden="true" />
            {t.print}
          </Button>
        </div>
      </div>
      <p className="text-xs text-text-tertiary">
        {fmt(t.longestShortest, { long: dateLabel(longest.day, lang, "medium"), longLen: duration(longest.ev.length, t.hm, lang), short: dateLabel(shortest.day, lang, "medium"), shortLen: duration(shortest.ev.length, t.hm, lang) })}
      </p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[38rem] text-sm">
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
                  <td key={i} className={cn("px-2 py-1.5 tabular-nums", i === 0 ? "text-text-secondary" : "text-text-primary", (i === 2 || i === 4) && "font-medium")}>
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

/** 24-hour HH:MM in a zone for CSV files ("" when the event does not happen). */
const c24 = (ms: number, tz: string) => (Number.isFinite(ms) ? clock(ms, tz, "24", "en-GB") : "");
