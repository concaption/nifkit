"use client";
// Choghadiya: the eight day and eight night periods between sunrise, sunset and the next sunrise, named by the
// weekday's sequence (Udveg, Char, Labh, Amrit, Kaal, Shubh, Rog), labelled good, neutral or inauspicious as
// tradition holds, with the current one highlighted.
import { useEffect, useMemo, useState } from "react";
import { Segmented, type ToolProps } from "./kit";
import { cn } from "@/lib/utils";
import { dateLabel, weekdayName } from "./_faith/format";
import { DAY, parseIsoDay, todayIn, ymdFromDay } from "./_faith/zone";
import { CHOGHADIYA_HI, CHOGHADIYA_KIND } from "./_hindu/names";
import { choghadiyas, riseSet, type Choghadiya } from "./_hindu/panchang";
import { MethodNote, MethodSettings, PlaceDate, Pill, Script, timeAt, useDateState, useHindu } from "./_hindu/ui";

export default function ChoghadiyaTool({ t }: ToolProps) {
  const h = useHindu("choghadiya");
  const { astro, place, spot, s, opts, lang } = h;
  const [date, setDate] = useDateState(place?.tz);
  const [part, setPart] = useState<"all" | "day" | "night">("all");
  const [now, setNow] = useState(0);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);
  const day = place && date ? (parseIsoDay(date) ?? todayIn(place.tz)) : null;

  const list = useMemo<Choghadiya[]>(() => {
    if (!astro || !spot || day === null) return [];
    const r = riseSet(astro, day, spot, opts.sunrise);
    const n = riseSet(astro, day + DAY, spot, opts.sunrise);
    return choghadiyas(r.rise, r.set, n.rise, ymdFromDay(day).wd);
  }, [astro, spot?.lat, spot?.lng, spot?.tz, day, opts.sunrise]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!astro || !place || !spot || day === null || !list.length) return <div className="panel h-96 skeleton" aria-busy="true" />;
  const tz = spot.tz;
  const tm = (ms: number) => timeAt(ms, tz, s.clock, lang, day);
  const kindLabel = { good: t.good, neutral: t.neutral, bad: t.bad };
  const tone = { good: "good", neutral: "muted", bad: "bad" } as const;
  const cur = list.find((c) => now >= c.start && now < c.end);
  const nextGood = list.find((c) => c.start > now && CHOGHADIYA_KIND[c.name] === "good");
  const shown = list.filter((c) => part === "all" || (part === "night") === c.night);

  const block = (night: boolean) => {
    const items = shown.filter((c) => c.night === night);
    if (!items.length) return null;
    return (
      <section className="panel space-y-2" aria-label={night ? t.night : t.day}>
        <h2 className="text-sm font-semibold text-text-primary">{night ? t.night : t.day}</h2>
        <ul className="divide-y divide-border">
          {items.map((c) => {
            const k = CHOGHADIYA_KIND[c.name];
            const active = c === cur;
            return (
              <li key={c.start} className={cn("flex items-center justify-between gap-3 px-2 py-2", active && "rounded-md bg-brand-primary/10")} aria-current={active ? "true" : undefined}>
                <span className="min-w-0">
                  <span className="font-medium text-text-primary">{t[`ch_${c.name}`]}</span>{" "}
                  <Script className="text-sm text-text-tertiary">{CHOGHADIYA_HI[c.name]}</Script>
                  {active && (
                    <span className="ms-2">
                      <Pill tone="brand">{t.now}</Pill>
                    </span>
                  )}
                </span>
                <span className="flex items-center gap-2 text-sm tabular-nums text-text-secondary">
                  {tm(c.start)} - {tm(c.end)}
                  <Pill tone={tone[k]}>{kindLabel[k]}</Pill>
                </span>
              </li>
            );
          })}
        </ul>
      </section>
    );
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start">
      <div className="min-w-0 space-y-4">
        <PlaceDate t={t} h={h} date={date} setDate={setDate} />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-text-secondary">
            {place.name} · {weekdayName(day, lang, "long")}, {dateLabel(day, lang, "long")}
          </p>
          <Segmented
            label={t.show}
            value={part}
            onChange={setPart}
            options={[
              { value: "all", label: t.all },
              { value: "day", label: t.day },
              { value: "night", label: t.night },
            ]}
          />
        </div>
        {(cur || nextGood) && (
          <p className="panel text-sm text-text-secondary" aria-live="polite">
            {cur && (
              <>
                {t.current}: <strong className="text-text-primary">{t[`ch_${cur.name}`]}</strong> ({kindLabel[CHOGHADIYA_KIND[cur.name]]}), {tm(cur.start)} - {tm(cur.end)}.{" "}
              </>
            )}
            {nextGood && (
              <>
                {t.nextGood}: <strong className="text-text-primary">{t[`ch_${nextGood.name}`]}</strong>, {tm(nextGood.start)} - {tm(nextGood.end)}.
              </>
            )}
          </p>
        )}
        <div className="grid gap-4 xl:grid-cols-2">
          {block(false)}
          {block(true)}
        </div>
        <MethodNote t={t} s={s} extra={t.chogNote} />
      </div>
      <MethodSettings t={t} s={s} set={h.set} reset={h.reset} changed={h.changed} months={false} ayanamsa={false} />
    </div>
  );
}
