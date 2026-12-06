"use client";
// Shabbat and Yom Tov times: candle lighting (minutes before sunset by local custom) and Havdalah (by the
// opinion the user follows) for a place and the coming weeks, with the weekly Torah portion. Two-day
// sequences (Shabbat into Yom Tov) light after nightfall from an existing flame and skip Havdalah.
// Sun times from astronomy-engine on the device; nothing is sent anywhere.
import { useMemo } from "react";
import { CalendarPlus, Download, Flame, Print } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { Stat, Stats, download, fmt, type ToolProps } from "./kit";
import { useStoredSettings } from "./_pdf-3/settings";
import { Group, SettingsPanel } from "./_pdf-3/ui";
import { PlacePicker, placeTx, type Place } from "./_faith/place";
import { useAstro } from "./_faith/useAstro";
import { ICS_MIME, toIcs } from "./_faith/events";
import { DAY, isoDay, todayIn, ymdFromDay } from "./_faith/zone";
import { clock, dateLabel, duration, num, pageLang, printTable, toCsv, weekdayName, type ClockMode } from "./_faith/format";
import { ZoneSelect } from "./_sky-calendar/ZoneSelect";
import { hebrewDateEn, monthName, toHebrew } from "./_jewish/hdate";
import { holidayName, holidaysInRange, type HolidayEvent } from "./_jewish/holidays";
import { parshaOn, parshaNameEn, parshaNameHe } from "./_jewish/parsha";
import { schedule, type Havdalah, type Item } from "./_jewish/candles";
import { He, RabbiNote, ScheduleSwitch, placeIsIsrael, spotOf, useJewishPlace, useNow } from "./_jewish/ui";

type Settings = { candleMode: string; candleMin: number; havdalah: string; weeks: number; tz: string; tzFor: string; israel: boolean; israelSet: boolean; clock: string };
const DEFAULTS: Settings = { candleMode: "custom", candleMin: 18, havdalah: "tzeit85", weeks: 8, tz: "", tzFor: "", israel: false, israelSet: false, clock: "auto" };

/** City customs for candle lighting (minutes before sunset); everywhere else the common 18. */
function cityMinutes(p: Place) {
  if (/^Jerusalem$/i.test(p.name)) return 40;
  if (/^(Haifa|Zikhron Ya'akov|Zichron Yaakov)$/i.test(p.name)) return 30;
  return 18;
}

export default function ShabbatTimes({ t }: ToolProps) {
  const lang = pageLang();
  const { astro } = useAstro();
  const { place, setCity, setPoint } = useJewishPlace();
  const [s, set, reset, changed] = useStoredSettings("shabbat-times", DEFAULTS);
  const now = useNow();
  const israel = s.israelSet ? s.israel : placeIsIsrael(place);
  const mode = s.clock as ClockMode;

  const placeKey = place ? `${place.name}|${place.cc}|${place.lat.toFixed(2)}` : "";
  const spot = place ? spotOf(place, s.tzFor === placeKey ? s.tz : "") : null;
  const minutes = place ? (s.candleMode === "city" ? cityMinutes(place) : s.candleMin) : 18;
  const hav = s.havdalah as Havdalah;
  const dayName = (d: number) => {
    const ev = holidaysInRange(d, d, israel).filter((e) => e.yomTov);
    const lbl = (e: HolidayEvent) => holidayName(e, t, lang, (y, m) => monthName(y, m, lang));
    if (ev.length) return ev.map(lbl).join(", ") + (ymdFromDay(d).wd === 6 ? ` · ${t.shabbat}` : "");
    return t.shabbat;
  };
  const items = useMemo(() => {
    if (!astro || !spot) return [];
    const start = todayIn(spot.tz) - DAY;
    const list = schedule(astro, start, s.weeks * 7 + 2, spot, minutes, hav, israel, dayName);
    for (const it of list) {
      const sat = it.kind === "havdalah" ? it.day : it.day + DAY;
      const r = parshaOn(sat, israel);
      if (r?.kind === "parsha") (it.parsha = parshaNameEn(r.ids)), (it.parshaHe = parshaNameHe(r.ids));
    }
    return list.filter((it) => it.ms >= (now || 0) - 36 * 3600000);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [astro, spot?.lat, spot?.lng, spot?.tz, s.weeks, minutes, hav, israel, lang, now > 0]);

  if (!place || !astro || !spot) return <div className="panel h-96 skeleton" aria-busy="true" />;
  const c = (ms: number) => clock(ms, spot.tz, mode, lang);
  const next = items.find((i) => i.kind !== "havdalah" && i.ms > now);
  const nextHav = next ? items.find((i) => i.kind === "havdalah" && i.ms > next.ms) : undefined;
  const kindLabel = (k: Item["kind"]) => (k === "candles" ? t.candles : k === "candlesAfter" ? t.candlesAfter : t.havdalah);
  const title = fmt(t.tableTitle, { place: place.name });
  const fileBase = `shabbat-times-${place.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  const havLabel: Record<Havdalah, string> = { tzeit85: t.hav85, tzeit7083: t.hav7083, tzeit42: t.hav42, tzeit50: t.hav50, tzeit72: t.hav72 };

  const exportIcs = () =>
    download(
      toIcs(
        items.map((i) => ({ title: `${kindLabel(i.kind)}: ${c(i.ms)}`, start: i.ms, timed: true, minutes: 0, description: [i.label, i.parsha ? fmt(t.parshaLine, { name: i.parsha }) : ""].filter(Boolean).join(" · "), location: place.name, uid: `${i.kind}-${isoDay(i.day)}-${place.lat.toFixed(2)}@nifkit.com`, alarm: i.kind === "havdalah" ? undefined : 30 })),
        title,
      ),
      `${fileBase}.ics`,
      ICS_MIME,
    );
  const exportCsv = () => download(toCsv([["date", "event", "time", "time_zone", "for", "torah_portion"], ...items.map((i) => [isoDay(i.day), i.kind, clock(i.ms, spot.tz, "24", "en-GB"), spot.tz, i.label, i.parsha ?? ""])]), `${fileBase}.csv`, "text/csv;charset=utf-8");

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start">
      <div className="min-w-0 space-y-4">
        <div className="panel">
          <PlacePicker place={place} setCity={setCity} setPoint={setPoint} tx={placeTx(t)} locale={lang} />
        </div>

        {next && (
          <section className="panel space-y-3" aria-live="polite" aria-label={t.nextTitle}>
            <p className="flex items-center gap-2 text-sm text-text-secondary">
              <Flame size={16} className="text-brand-primary" aria-hidden="true" />
              {next.label} · {weekdayName(next.day, lang, "long")}, {dateLabel(next.day, lang, "long")}
            </p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <p className="text-sm text-text-tertiary">{kindLabel(next.kind)}</p>
                <p className="text-3xl font-semibold tabular-nums text-text-primary sm:text-4xl">{c(next.ms)}</p>
              </div>
              {nextHav && (
                <div>
                  <p className="text-sm text-text-tertiary">{t.havdalah}</p>
                  <p className="text-3xl font-semibold tabular-nums text-text-primary sm:text-4xl">{c(nextHav.ms)}</p>
                  <p className="text-xs text-text-tertiary">{weekdayName(nextHav.day, lang, "long")}</p>
                </div>
              )}
            </div>
            {next.parsha && (
              <p className="text-sm text-text-primary">
                {fmt(t.parshaLine, { name: next.parsha })} <He className="text-text-tertiary">{next.parshaHe}</He>
              </p>
            )}
          </section>
        )}

        <Stats className="lg:grid-cols-3">
          <Stat label={t.untilCandles} value={next && now ? duration(next.ms - now, t.hm, lang) : "-"} live />
          <Stat label={t.candleRule} value={fmt(t.minBefore, { n: num(minutes, lang) })} />
          <Stat label={t.havdalahRule} value={havLabel[hav]} />
        </Stats>

        <section className="panel space-y-3" aria-label={title}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-text-primary">{title}</h2>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={exportIcs}>
                <CalendarPlus size={15} aria-hidden="true" />
                {t.addCalendar}
              </Button>
              <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={exportCsv}>
                <Download size={15} aria-hidden="true" />
                CSV
              </Button>
              <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => printTable(title, `${spot.tz} · ${fmt(t.minBefore, { n: String(minutes) })} · ${havLabel[hav]}`, [t.colDate, t.colEvent, t.colTime, t.colFor], items.map((i) => [`${weekdayName(i.day, lang)} ${dateLabel(i.day, lang, "medium")}`, kindLabel(i.kind), c(i.ms), [i.label, i.parsha].filter(Boolean).join(" · ")]), lang === "ar" || lang === "ur" ? "rtl" : "ltr")}>
                <Print size={15} aria-hidden="true" />
                {t.print}
              </Button>
            </div>
          </div>
          <ul className="divide-y divide-border">
            {items.map((i) => (
              <li key={`${i.kind}-${i.day}`} className={cn("flex items-center justify-between gap-3 py-2", i.kind !== "havdalah" && "pt-3")}>
                <span className="min-w-0">
                  <span className="block text-sm text-text-primary">
                    {weekdayName(i.day, lang, "short")}, {dateLabel(i.day, lang, "medium")} · {kindLabel(i.kind)}
                  </span>
                  <span className="block text-xs text-text-tertiary">
                    {i.label} · {hebrewDateEn(toHebrew(i.day), lang)}
                    {i.parsha && i.kind !== "havdalah" ? ` · ${i.parsha}` : ""}
                  </span>
                </span>
                <span className={cn("shrink-0 tabular-nums", i.kind === "havdalah" ? "text-text-secondary" : "font-semibold text-text-primary")}>{c(i.ms)}</span>
              </li>
            ))}
          </ul>
          {items.length === 0 && <p className="text-sm text-text-tertiary">{t.polar}</p>}
        </section>
        <RabbiNote>{t.rabbiNote}</RabbiNote>
      </div>

      <SettingsPanel title={t.settings} reset={t.reset} changed={changed} onReset={reset} footer={t.privacy}>
        <Group title={t.candleRule}>
          <Select
            label={t.candleCustom}
            value={s.candleMode === "city" ? "city" : String(s.candleMin)}
            onChange={(v) => (v === "city" ? set({ candleMode: "city" }) : v === "other" ? set({ candleMode: "custom" }) : set({ candleMode: "custom", candleMin: +v }))}
            options={[
              { value: "city", label: t.candleCity, description: t.candleCityHint },
              { value: "18", label: fmt(t.minBefore, { n: "18" }), description: t.c18 },
              { value: "20", label: fmt(t.minBefore, { n: "20" }), description: t.c20 },
              { value: "22", label: fmt(t.minBefore, { n: "22" }) },
              { value: "30", label: fmt(t.minBefore, { n: "30" }), description: t.c30 },
              { value: "40", label: fmt(t.minBefore, { n: "40" }), description: t.c40 },
              ...([18, 20, 22, 30, 40].includes(s.candleMin) ? [] : [{ value: String(s.candleMin), label: fmt(t.minBefore, { n: String(s.candleMin) }) }]),
            ]}
            searchable={false}
          />
          {s.candleMode !== "city" && <NumberField label={t.minutesBefore} value={s.candleMin} min={0} max={90} suffix="min" onChange={(v) => set({ candleMin: Math.max(0, Math.min(90, v ?? 18)) })} />}
        </Group>
        <Group title={t.havdalahRule}>
          <Select
            label={t.havdalahOpinion}
            value={s.havdalah}
            onChange={(v) => set({ havdalah: v })}
            options={[
              { value: "tzeit85", label: t.hav85, description: t.hav85Hint },
              { value: "tzeit7083", label: t.hav7083, description: t.hav7083Hint },
              { value: "tzeit42", label: t.hav42 },
              { value: "tzeit50", label: t.hav50 },
              { value: "tzeit72", label: t.hav72, description: t.hav72Hint },
            ]}
            searchable={false}
          />
        </Group>
        <Group title={t.display}>
          <ScheduleSwitch israel={israel} set={(v) => set({ israel: v, israelSet: true })} t={t} />
          <Select label={t.weeks} value={String(s.weeks)} onChange={(v) => set({ weeks: +v })} options={[4, 8, 12, 26, 52].map((n) => ({ value: String(n), label: fmt(t.weeksN, { n: String(n) }) }))} searchable={false} />
          <Select label={t.clock} value={s.clock} onChange={(v) => set({ clock: v })} options={[{ value: "auto", label: t.clockAuto }, { value: "12", label: t.clock12 }, { value: "24", label: t.clock24 }]} searchable={false} />
          <ZoneSelect value={spot.tz} onChange={(v) => set({ tz: v === place.tz ? "" : v, tzFor: placeKey })} label={t.timeZone} search={t.searchZone} />
          <p className="text-xs text-text-tertiary">{t.timeZoneHint}</p>
        </Group>
      </SettingsPanel>
    </div>
  );
}
