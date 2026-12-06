"use client";
// Chinese festival dates for any Gregorian year: Spring Festival, Lantern, Qingming, Dragon Boat, Qixi,
// Ghost Festival, Mid-Autumn, Double Ninth, Dongzhi, Laba, Little New Year and New Year's Eve, plus the
// main Taoist feast days (Jade Emperor, Laozi, the Three Origins). Lunar dates from our UTC+8 engine;
// Qingming and Dongzhi from the solar terms. Export to .ics or CSV.
import { useEffect, useMemo, useState } from "react";
import { CalendarPlus, Download, Info } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { cn } from "@/lib/utils";
import { Segmented, download, fmt, type ToolProps } from "./kit";
import { Note } from "./_pdf-3/ui";
import { ICS_MIME, toIcs } from "./_faith/events";
import { DAY, isoDay, todayIn, ymdFromDay } from "./_faith/zone";
import { dateLabel, num, pageLang, toCsv, weekdayName } from "./_faith/format";
import { CJK_FONT, dayLabel, monthLabel } from "./_east-asian/cycle";
import { CAL_ZONE, YEAR_MAX, YEAR_MIN, useEngines } from "./_east-asian/engines";
import { CHINESE_FESTIVALS, festivalsOfYear, type FestivalHit } from "./_east-asian/festivals";

type Filter = "all" | "major" | "taoist" | "folk";

export default function ChineseFestivalDates({ t }: ToolProps) {
  const lang = pageLang();
  const { E, error } = useEngines();
  const [year, setYear] = useState(2026);
  const [today, setToday] = useState(0);
  const [filter, setFilter] = useState<Filter>("major");
  useEffect(() => {
    const d = todayIn();
    setToday(d);
    setYear(ymdFromDay(d).y);
  }, []);
  const list = useMemo(() => {
    if (!E) return [];
    const L = E.cal("zh");
    const hits: FestivalHit[] = [];
    for (const ly of [year - 1, year]) for (const h of festivalsOfYear(E.astro, L, CAL_ZONE.zh, CHINESE_FESTIVALS, ly)) if (ymdFromDay(h.day).y === year) hits.push(h);
    return hits.sort((a, b) => a.day - b.day);
  }, [E, year]);
  if (error) return <p className="panel text-sm text-semantic-error">{t.loadError}</p>;
  if (!E) return <div className="panel h-96 skeleton" aria-busy="true" />;
  const L = E.cal("zh");
  const shown = list.filter((h) => filter === "all" || h.f.tags.includes(filter));
  const name = (h: FestivalHit) => t[`f_${h.f.id}`];
  const ics = () => toIcs(shown.map((h) => ({ title: `${name(h)} (${h.f.native})`, start: h.day, uid: `cn-fest-${h.f.id}-${isoDay(h.day)}@nifkit.com` })), fmt(t.icsName, { year }));
  const csv = () =>
    toCsv([
      ["date", "weekday", "festival", "chinese", "lunar_date"],
      ...shown.map((h) => {
        const p = L.fromDay(h.day);
        return [isoDay(h.day), weekdayName(h.day, "en", "long"), name(h), h.f.native, `${monthLabel("zh", p.month, p.leap)}${dayLabel("zh", p.day)}`];
      }),
    ]);
  const next = list.find((h) => h.day >= today && h.f.tags.includes("major"));

  return (
    <div className="space-y-4">
      <section className="panel flex flex-wrap items-end gap-3" aria-label={t.input}>
        <div className="w-36">
          <NumberField label={t.year} value={year} min={YEAR_MIN + 1} max={YEAR_MAX} onChange={(v) => v !== null && v > YEAR_MIN && v <= YEAR_MAX && setYear(Math.round(v))} />
        </div>
        <Segmented
          label={t.show}
          showLabel
          value={filter}
          onChange={setFilter}
          options={[
            { value: "major", label: t.fMajor },
            { value: "taoist", label: t.fTaoist },
            { value: "folk", label: t.fFolk },
            { value: "all", label: t.fAll },
          ]}
        />
        <div className="ms-auto flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => download(ics(), `chinese-festivals-${year}.ics`, ICS_MIME)}>
            <CalendarPlus size={15} aria-hidden="true" />
            {t.addToCalendar}
          </Button>
          <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => download(csv(), `chinese-festivals-${year}.csv`, "text/csv;charset=utf-8")}>
            <Download size={15} aria-hidden="true" />
            CSV
          </Button>
        </div>
      </section>
      {next && ymdFromDay(today).y === year && (
        <p className="panel text-sm text-text-primary" aria-live="polite">
          {fmt(t.nextUp, { name: name(next), date: dateLabel(next.day, lang, "full"), n: num(Math.round((next.day - today) / DAY), lang) })}
        </p>
      )}
      <section className="panel" aria-label={fmt(t.listTitle, { year })}>
        <ul className="divide-y divide-border">
          {shown.map((h) => {
            const p = L.fromDay(h.day);
            const past = h.day < today;
            return (
              <li key={`${h.f.id}-${h.day}`} className={cn("grid gap-1 py-3 sm:grid-cols-[11rem_minmax(0,1fr)_auto] sm:items-baseline sm:gap-4", past && "opacity-60")}>
                <span className="text-sm font-medium text-text-primary">{dateLabel(h.day, lang, "medium")} · {weekdayName(h.day, lang)}</span>
                <span className="min-w-0">
                  <span className="text-sm text-text-primary">{name(h)}</span>
                  <span lang="zh-Hans" className="ms-2 text-sm text-text-secondary" style={{ fontFamily: CJK_FONT }}>
                    {h.f.native}
                  </span>
                  {h.f.tags.includes("taoist") && <span className="ms-2 rounded-full bg-surface-section px-2 py-0.5 text-xs text-text-tertiary">{t.fTaoist}</span>}
                </span>
                <span lang="zh-Hans" className="text-xs text-text-tertiary" style={{ fontFamily: CJK_FONT }}>
                  {h.f.rule.kind === "term" ? t.solarTerm : `${monthLabel("zh", p.month, p.leap)}${dayLabel("zh", p.day)}`}
                </span>
              </li>
            );
          })}
        </ul>
      </section>
      <Note icon={<Info size={15} />}>{t.note}</Note>
    </div>
  );
}
