"use client";
// Hindu festival dates for a year and place, computed from tithi rules (which tithi, in which lunar month, at
// which part of the day: sunrise, pradosh, nishita and so on) and solar sankrantis. Each row shows its rule and
// any regional note. Exports .ics and CSV. Dates can differ by region and panchang; the tool says so.
import { useMemo, useState } from "react";
import { CalendarPlus, Download } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Segmented, download, fmt, type ToolProps } from "./kit";
import { ICS_MIME, toIcs } from "./_faith/events";
import { dateLabel, toCsv, weekdayName } from "./_faith/format";
import { isoDay, todayIn, ymdFromDay } from "./_faith/zone";
import { MASA_EN, MASA_HI, RASHI_EN, RASHI_HI } from "./_hindu/names";
import { AT_KEYS, FESTIVALS, HOLIKA_PUBLISHED, festivalsInYear, type FestivalDate, type FestivalDef } from "./_hindu/festivals";
import { MethodNote, MethodSettings, Pill, Script, tithiLabel, useHindu } from "./_hindu/ui";
import { PlacePicker, placeTx } from "./_faith/place";

type Group = "all" | FestivalDef["group"];

export default function HinduFestivalDates({ t }: ToolProps) {
  const h = useHindu("hindu-festival-dates");
  const { astro, place, spot, s, opts, lang, hi } = h;
  const [year, setYear] = useState<number | null>(null);
  const [group, setGroup] = useState<Group>("all");
  const gy = year ?? (place ? ymdFromDay(todayIn(place.tz)).y : 2026);
  const all = useMemo<FestivalDate[]>(() => (astro && spot ? festivalsInYear(astro, gy, spot, opts) : []), [astro, gy, spot?.lat, spot?.lng, spot?.tz, opts.ayanamsa, opts.sunrise]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!astro || !place || !spot) return <div className="panel h-96 skeleton" aria-busy="true" />;
  const today = todayIn(spot.tz);
  const list = all.filter((f) => group === "all" || f.def.group === group);
  const next = list.find((f) => f.day >= today);
  const name = (d: FestivalDef) => (hi ? d.hi : d.en);
  const month = (m: number, krishna: boolean) => (hi ? MASA_HI : MASA_EN)[krishna && s.months === "purnimanta" ? (m + 1) % 12 : m];
  const rule = (d: FestivalDef): string => {
    const r = d.rule;
    if (r.kind === "tithi") return fmt(t.ruleTithi, { tithi: tithiLabel(r.tithi, t, hi), month: month(r.month, r.tithi >= 15), at: t[AT_KEYS[r.at]] });
    if (r.kind === "sankranti") return fmt(t.ruleSankranti, { rashi: (hi ? RASHI_HI : RASHI_EN)[r.rashi], rule: t[`solar_${r.rule}`] });
    if (r.kind === "offset") {
      const base = FESTIVALS.find((x) => x.id === r.of);
      return fmt(r.days < 0 ? t.ruleBefore : t.ruleAfter, { n: Math.abs(r.days), name: base ? name(base) : r.of });
    }
    return t[`rule_${r.kind}`];
  };
  const slug = place.name.toLowerCase().replace(/\W+/g, "-");
  const ics = () => download(toIcs(list.map((f) => ({ title: name(f.def), start: f.day, description: `${rule(f.def)}. ${t.icsNote}`, uid: `${f.def.id}-${isoDay(f.day)}@nifkit.com` })), fmt(t.icsName, { year: gy })), `hindu-festivals-${gy}-${slug}.ics`, ICS_MIME);
  const csv = () => download(toCsv([["date", "weekday", "festival", "group", "rule", "place", "time_zone"], ...list.map((f) => [isoDay(f.day), weekdayName(f.day, "en", "long"), f.def.en, f.def.group, rule(f.def), place.name, spot.tz])]), `hindu-festivals-${gy}-${slug}.csv`, "text/csv;charset=utf-8");
  const groupLabel = { major: t.groupMajor, vrat: t.groupVrat, regional: t.groupRegional };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start">
      <div className="min-w-0 space-y-4">
        <div className="panel grid gap-3 md:grid-cols-[minmax(0,1fr)_9rem] md:items-start">
          <PlacePicker place={place} setCity={h.setCity} setPoint={h.setPoint} tx={placeTx(t)} locale={lang} />
          <NumberField label={t.year} value={gy} min={1900} max={2100} step={1} onChange={(v) => v !== null && v >= 1900 && v <= 2100 && setYear(Math.round(v))} />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Segmented
            label={t.group}
            value={group}
            onChange={setGroup}
            options={[
              { value: "all", label: t.groupAll },
              { value: "major", label: t.groupMajor },
              { value: "vrat", label: t.groupVrat },
              { value: "regional", label: t.groupRegional },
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
        <p className="rounded-md border border-semantic-warning/40 bg-semantic-warning/10 px-3 py-2 text-sm text-text-primary">{t.regionWarning}</p>
        <ul className="divide-y divide-border rounded-lg border border-border bg-surface-card">
          {list.map((f) => (
            <li key={`${f.def.id}-${f.day}`} className="grid gap-1 px-3 py-2.5 sm:grid-cols-[9.5rem_minmax(0,1fr)] sm:gap-3">
              <div className="tabular-nums">
                <p className="font-medium text-text-primary">{dateLabel(f.day, lang, "medium")}</p>
                <p className="text-xs text-text-tertiary">{weekdayName(f.day, lang, "long")}</p>
              </div>
              <div className="min-w-0">
                <p className="font-semibold text-text-primary">
                  {hi ? <Script>{f.def.hi}</Script> : f.def.en} {!hi && <Script className="text-sm font-normal text-text-tertiary">{f.def.hi}</Script>} {f === next && <Pill tone="brand">{t.next}</Pill>} <Pill>{groupLabel[f.def.group]}</Pill>
                </p>
                <p className="text-xs text-text-secondary">{rule(f.def)}</p>
                {f.def.note && <p className="text-xs text-text-tertiary">{t[f.def.note]}</p>}
                {f.def.id === "holika" && HOLIKA_PUBLISHED[gy] && <p className="text-xs text-text-tertiary">{t.holikaOverride}</p>}
              </div>
            </li>
          ))}
        </ul>
        <MethodNote t={t} s={s} extra={fmt(t.festivalNote, { place: place.name })} />
      </div>
      <MethodSettings t={t} s={s} set={h.set} reset={h.reset} changed={h.changed} />
    </div>
  );
}
