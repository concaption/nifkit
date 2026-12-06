"use client";
// Zmanim (halachic times) for a place and date: alot hashachar, misheyakir, netz, the latest times for
// Shema and Tefillah (GRA and Magen Avraham), chatzot, mincha, plag, shkiah and tzeit, each with the opinion
// the user picks, plus a month table. Our own calculation on astronomy-engine; nothing is sent anywhere.
import { useEffect, useMemo, useState } from "react";
import { Download, Print, Sun } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { Segmented, Stat, Stats, download, fmt, type ToolProps } from "./kit";
import { useStoredSettings } from "./_pdf-3/settings";
import { Group, SettingsPanel, Toggle } from "./_pdf-3/ui";
import { DateInput } from "./_utilities-2/ui";
import { PlacePicker, placeTx } from "./_faith/place";
import { useAstro } from "./_faith/useAstro";
import type { Astro } from "./_faith/astro";
import { DAY, dayFromYmd, isoDay, parseIsoDay, todayIn, ymdFromDay } from "./_faith/zone";
import { clock, dateLabel, duration, pageLang, printTable, toCsv, weekdayName, type ClockMode } from "./_faith/format";
import { ZoneSelect } from "./_sky-calendar/ZoneSelect";
import { hebrewDateEn, toHebrew } from "./_jewish/hdate";
import { roundMinute, zmanimFor, type Zmanim } from "./_jewish/zmanim";
import { RabbiNote, spotOf, useJewishPlace, useNow } from "./_jewish/ui";

type Settings = { alot: string; misheyakir: string; mga: string; tzeit: string; plag: string; tanya: boolean; elev: number; seconds: boolean; clock: string; tz: string; tzFor: string };
const DEFAULTS: Settings = { alot: "alot161", misheyakir: "misheyakir115", mga: "Mga72", tzeit: "tzeit85", plag: "plagGra", tanya: false, elev: 0, seconds: false, clock: "auto", tz: "", tzFor: "" };

type Row = { key: string; label: string; hint: string; ms: number; round: "floor" | "ceil" | "nearest"; strong?: boolean };

function rowsFor(z: Zmanim, s: Settings, t: Record<string, string>): Row[] {
  const k = (name: string) => z[name as keyof Zmanim] as number;
  const alotHint: Record<string, string> = { alot161: t.deg161, alot198: t.deg198, alot72: t.min72, alot90: t.min90, alotTanya: t.deg169 };
  const mishHint: Record<string, string> = { misheyakir115: t.deg115, misheyakir110: t.deg11, misheyakir102: t.deg102 };
  const mgaHint: Record<string, string> = { Mga72: t.mga72, Mga161: t.mga161, Mga198: t.mga198 };
  const tzeitHint: Record<string, string> = { tzeit85: t.deg85, tzeit7083: t.deg7083, tzeit42: t.min42, tzeit50: t.min50, tzeit72: t.tzeit72 };
  const rows: Row[] = [
    { key: "alot", label: t.alot, hint: alotHint[s.alot], ms: k(s.alot), round: "ceil" },
    { key: "misheyakir", label: t.misheyakir, hint: mishHint[s.misheyakir], ms: k(s.misheyakir), round: "ceil" },
    { key: "sunrise", label: t.sunrise, hint: s.elev > 0 ? t.sunriseElev : t.sunriseSea, ms: z.sunrise, round: "ceil", strong: true },
    { key: "shmaMga", label: t.shmaMga, hint: mgaHint[s.mga], ms: k(`sofZmanShma${s.mga}`), round: "floor" },
    { key: "shmaGra", label: t.shmaGra, hint: t.gra, ms: z.sofZmanShmaGra, round: "floor", strong: true },
    { key: "tfillaMga", label: t.tfillaMga, hint: mgaHint[s.mga], ms: k(`sofZmanTfilla${s.mga}`), round: "floor" },
    { key: "tfillaGra", label: t.tfillaGra, hint: t.gra, ms: z.sofZmanTfillaGra, round: "floor" },
  ];
  if (s.tanya) rows.push({ key: "shmaTanya", label: t.shmaTanya, hint: t.tanya, ms: z.sofZmanShmaTanya, round: "floor" }, { key: "tfillaTanya", label: t.tfillaTanya, hint: t.tanya, ms: z.sofZmanTfillaTanya, round: "floor" });
  rows.push(
    { key: "chatzot", label: t.chatzot, hint: t.chatzotHint, ms: z.chatzot, round: "nearest", strong: true },
    { key: "minchaGedola", label: t.minchaGedola, hint: t.minchaGedolaHint, ms: z.minchaGedolaGra, round: "ceil" },
    { key: "minchaKetana", label: t.minchaKetana, hint: t.minchaKetanaHint, ms: z.minchaKetanaGra, round: "ceil" },
    { key: "plag", label: t.plag, hint: s.plag === "plagGra" ? t.plagGra : t.plagMga, ms: k(s.plag), round: "ceil" },
    { key: "sunset", label: t.sunset, hint: s.elev > 0 ? t.sunriseElev : t.sunriseSea, ms: z.sunset, round: "floor", strong: true },
    { key: "tzeit", label: t.tzeit, hint: tzeitHint[s.tzeit], ms: k(s.tzeit), round: "ceil", strong: true },
    { key: "chatzotNight", label: t.chatzotNight, hint: t.chatzotNightHint, ms: z.chatzotNight, round: "nearest" },
  );
  return rows;
}

export default function ZmanimTool({ t }: ToolProps) {
  const lang = pageLang();
  const { astro } = useAstro();
  const { place, setCity, setPoint } = useJewishPlace();
  const [s, set, reset, changed] = useStoredSettings("zmanim", DEFAULTS);
  const [date, setDate] = useState("");
  const [view, setView] = useState<"day" | "month">("day");
  const now = useNow();
  const placeKey = place ? `${place.name}|${place.cc}|${place.lat.toFixed(2)}` : "";
  const spot = place ? { ...spotOf(place, s.tzFor === placeKey ? s.tz : ""), elev: s.elev } : null;
  useEffect(() => {
    if (spot && !date) setDate(isoDay(todayIn(spot.tz)));
  }, [spot, date]);

  if (!place || !astro || !spot || !date) return <div className="panel h-96 skeleton" aria-busy="true" />;
  const day = parseIsoDay(date) ?? todayIn(spot.tz);
  const mode = s.clock as ClockMode;
  const c = (ms: number, r: Row["round"]) => (Number.isFinite(ms) ? clock(s.seconds ? ms : roundMinute(ms, r), spot.tz, mode, lang, s.seconds) : t.none);

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start">
      <div className="min-w-0 space-y-4">
        <div className="panel grid gap-3 md:grid-cols-[minmax(0,1fr)_12rem] md:items-start">
          <PlacePicker place={place} setCity={setCity} setPoint={setPoint} tx={placeTx(t)} locale={lang} />
          <div className="space-y-1">
            <DateInput label={t.date} value={date} onChange={(v) => v && setDate(v)} />
            {day !== todayIn(spot.tz) && (
              <button type="button" className="rounded-sm text-xs text-brand-primary underline-offset-2 hover:underline focus-visible:shadow-focus focus-visible:outline-none" onClick={() => setDate(isoDay(todayIn(spot.tz)))}>
                {t.today}
              </button>
            )}
          </div>
        </div>
        <Segmented label={t.view} value={view} onChange={setView} options={[{ value: "day", label: t.viewDay }, { value: "month", label: t.viewMonth }]} />
        {view === "day" ? <DayView astro={astro} day={day} spot={spot} s={s} t={t} lang={lang} c={c} now={now} /> : <MonthView astro={astro} day={day} spot={spot} s={s} t={t} lang={lang} c={c} placeName={place.name} />}
        <RabbiNote>{t.rabbiNote}</RabbiNote>
      </div>

      <SettingsPanel title={t.settings} reset={t.reset} changed={changed} onReset={reset} footer={t.privacy}>
        <Group title={t.opinions}>
          <Select label={t.alot} value={s.alot} onChange={(v) => set({ alot: v })} searchable={false} options={[{ value: "alot161", label: t.deg161 }, { value: "alot72", label: t.min72 }, { value: "alot198", label: t.deg198 }, { value: "alot90", label: t.min90 }, { value: "alotTanya", label: t.deg169 }]} />
          <Select label={t.misheyakir} value={s.misheyakir} onChange={(v) => set({ misheyakir: v })} searchable={false} options={[{ value: "misheyakir115", label: t.deg115 }, { value: "misheyakir110", label: t.deg11 }, { value: "misheyakir102", label: t.deg102 }]} />
          <Select label={t.mgaDay} value={s.mga} onChange={(v) => set({ mga: v })} searchable={false} options={[{ value: "Mga72", label: t.mga72 }, { value: "Mga161", label: t.mga161 }, { value: "Mga198", label: t.mga198 }]} />
          <Select label={t.plag} value={s.plag} onChange={(v) => set({ plag: v })} searchable={false} options={[{ value: "plagGra", label: t.plagGra }, { value: "plagMga72", label: t.plagMga }]} />
          <Select label={t.tzeit} value={s.tzeit} onChange={(v) => set({ tzeit: v })} searchable={false} options={[{ value: "tzeit85", label: t.deg85 }, { value: "tzeit7083", label: t.deg7083 }, { value: "tzeit42", label: t.min42 }, { value: "tzeit50", label: t.min50 }, { value: "tzeit72", label: t.tzeit72 }]} />
          <Toggle label={t.showTanya} hint={t.showTanyaHint} v={s.tanya} set={(v) => set({ tanya: v })} />
        </Group>
        <Group title={t.display}>
          <NumberField label={t.elevation} hint={t.elevationHint} value={s.elev} min={0} max={5000} step={10} suffix="m" onChange={(v) => set({ elev: Math.max(0, Math.min(5000, v ?? 0)) })} />
          <Toggle label={t.seconds} hint={t.secondsHint} v={s.seconds} set={(v) => set({ seconds: v })} />
          <Select label={t.clock} value={s.clock} onChange={(v) => set({ clock: v })} options={[{ value: "auto", label: t.clockAuto }, { value: "12", label: t.clock12 }, { value: "24", label: t.clock24 }]} searchable={false} />
          <ZoneSelect value={spot.tz} onChange={(v) => set({ tz: v === place.tz ? "" : v, tzFor: placeKey })} label={t.timeZone} search={t.searchZone} />
          <p className="text-xs text-text-tertiary">{t.timeZoneHint}</p>
        </Group>
      </SettingsPanel>
    </div>
  );
}

type ViewProps = { astro: Astro; day: number; spot: { lat: number; lng: number; tz: string; elev: number }; s: Settings; t: Record<string, string>; lang: string; c: (ms: number, r: Row["round"]) => string };

function DayView({ astro, day, spot, s, t, lang, c, now }: ViewProps & { now: number }) {
  const z = useMemo(() => zmanimFor(astro, day, spot, { elevation: s.elev > 0 }), [astro, day, spot.lat, spot.lng, spot.tz, spot.elev]); // eslint-disable-line react-hooks/exhaustive-deps
  const rows = rowsFor(z, s, t);
  const isToday = day === todayIn(spot.tz);
  const nextKey = isToday && now ? rows.find((r) => Number.isFinite(r.ms) && r.ms > now)?.key : undefined;
  return (
    <div className="space-y-4">
      <section className="panel" aria-label={t.listTitle}>
        <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold text-text-primary">
            {weekdayName(day, lang, "long")}, {dateLabel(day, lang, "long")}
          </h2>
          <span className="text-xs text-text-tertiary">{hebrewDateEn(toHebrew(day), lang)}</span>
        </div>
        <ul className="divide-y divide-border" aria-live="polite">
          {rows.map((r) => (
            <li key={r.key} className={cn("flex items-center justify-between gap-3 py-2", r.key === nextKey && "rounded-lg bg-brand-primary/5 px-2")}>
              <span className="min-w-0">
                <span className={cn("block text-sm text-text-primary", r.strong && "font-semibold")}>
                  {r.label}
                  {r.key === nextKey && <span className="ms-2 text-xs font-medium text-brand-primary">{t.next}</span>}
                </span>
                <span className="block text-xs text-text-tertiary">{r.hint}</span>
              </span>
              <span className={cn("shrink-0 tabular-nums text-text-primary", r.strong && "font-semibold")}>{c(r.ms, r.round)}</span>
            </li>
          ))}
        </ul>
      </section>
      <Stats className="lg:grid-cols-3">
        <Stat label={t.shaahGra} value={duration(z.shaahZmanitGra, t.hm, lang)} />
        <Stat label={t.shaahMga} value={duration(z.shaahZmanitMga72, t.hm, lang)} />
        <Stat label={t.dayLength} value={duration(z.sunset - z.sunrise, t.hm, lang)} />
      </Stats>
      <p className="flex items-start gap-2 text-xs text-text-tertiary">
        <Sun size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
        {t.roundingNote}
      </p>
    </div>
  );
}

function MonthView({ astro, day, spot, s, t, lang, c, placeName }: ViewProps & { placeName: string }) {
  const { y, m } = ymdFromDay(day);
  const list = useMemo(() => {
    const out: { day: number; z: Zmanim }[] = [];
    for (let d = dayFromYmd(y, m, 1); ymdFromDay(d).m === m; d += DAY) out.push({ day: d, z: zmanimFor(astro, d, spot, { elevation: s.elev > 0 }) });
    return out;
  }, [astro, y, m, spot.lat, spot.lng, spot.tz, spot.elev]); // eslint-disable-line react-hooks/exhaustive-deps
  const cols = ["alot", "sunrise", "shmaMga", "shmaGra", "tfillaGra", "chatzot", "minchaGedola", "plag", "sunset", "tzeit"];
  const labelOf = (k: string) => rowsFor(list[0].z, s, t).find((r) => r.key === k)!.label;
  const head = [t.colDate, ...cols.map(labelOf)];
  const cells = (r: { day: number; z: Zmanim }) => {
    const rows = rowsFor(r.z, s, t);
    return [`${weekdayName(r.day, lang)} ${dateLabel(r.day, lang, "medium")}`, ...cols.map((k) => {
      const row = rows.find((x) => x.key === k)!;
      return c(row.ms, row.round);
    })];
  };
  const title = fmt(t.monthTitle, { place: placeName, month: new Intl.DateTimeFormat(lang, { timeZone: "UTC", month: "long", year: "numeric" }).format(day) });
  const csv = () =>
    toCsv([
      ["date", ...cols, "time_zone"],
      ...list.map((r) => {
        const rows = rowsFor(r.z, s, t);
        return [isoDay(r.day), ...cols.map((k) => {
          const row = rows.find((x) => x.key === k)!;
          return Number.isFinite(row.ms) ? clock(roundMinute(row.ms, row.round), spot.tz, "24", "en-GB") : "";
        }), spot.tz];
      }),
    ]);
  const today = todayIn(spot.tz);
  return (
    <section className="panel space-y-3" aria-label={title}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-text-primary">{title}</h2>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => download(csv(), `zmanim-${y}-${String(m).padStart(2, "0")}.csv`, "text/csv;charset=utf-8")}>
            <Download size={15} aria-hidden="true" />
            CSV
          </Button>
          <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => printTable(title, `${spot.lat.toFixed(3)}, ${spot.lng.toFixed(3)} · ${spot.tz}`, head, list.map(cells), lang === "ar" || lang === "ur" ? "rtl" : "ltr")}>
            <Print size={15} aria-hidden="true" />
            {t.print}
          </Button>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[52rem] text-sm">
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
            {list.map((r) => (
              <tr key={r.day} className={cn("border-b border-border last:border-0", r.day === today && "bg-brand-primary/10", ymdFromDay(r.day).wd === 6 && "font-medium")} aria-current={r.day === today ? "date" : undefined}>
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
