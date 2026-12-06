"use client";
// Tithi Today: the lunar day in force right now for a place, how far through it the moon is, when it ends and
// which tithi comes next, the tithi at today's sunrise (the one the day is named after), and the next Purnima,
// Amavasya and Ekadashi. Updates every 30 seconds.
import { useEffect, useMemo, useState } from "react";
import { Stat, Stats, fmt, type ToolProps } from "./kit";
import { MoonGlyph } from "./_faith/MoonGlyph";
import { dateLabel, duration, num, weekdayName } from "./_faith/format";
import { DAY, dayOf } from "./_faith/zone";
import { hinduDayOf, masaAt, riseSet, spanAt, spansIn, type Span } from "./_hindu/panchang";
import { MethodNote, MethodSettings, Pill, masaLabel, tithiLabel, timeAt, useHindu } from "./_hindu/ui";
import { PlacePicker, placeTx } from "./_faith/place";

export default function TithiToday({ t }: ToolProps) {
  const h = useHindu("tithi-today");
  const { astro, place, spot, s, opts, lang } = h;
  const [now, setNow] = useState(0);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);
  const minute = Math.floor(now / 60000);

  const data = useMemo(() => {
    if (!astro || !spot || !now) return null;
    const cur = spanAt(astro, "tithi", now, opts.ayanamsa);
    const nexts = spansIn(astro, "tithi", cur.end + 1000, cur.end + 2 * DAY, opts.ayanamsa).slice(0, 2);
    const hday = hinduDayOf(astro, now, spot, opts.sunrise);
    const rise = riseSet(astro, hday, spot, opts.sunrise).rise;
    const atRise = spanAt(astro, "tithi", rise, opts.ayanamsa);
    const masa = masaAt(astro, rise, opts.ayanamsa);
    // Next Purnima, Amavasya and Ekadashis within 32 days.
    const ahead = spansIn(astro, "tithi", now, now + 32 * DAY, opts.ayanamsa);
    const find = (pred: (s: Span) => boolean) => ahead.find((x) => pred(x) && x.end > now);
    return { cur, nexts, hday, atRise, masa, purnima: find((x) => x.index === 14), amavasya: find((x) => x.index === 29), ekadashi: find((x) => x.index === 10 || x.index === 25) };
  }, [astro, spot?.lat, spot?.lng, spot?.tz, minute, opts.ayanamsa, opts.sunrise]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!astro || !place || !spot || !data) return <div className="panel h-96 skeleton" aria-busy="true" />;
  const hi = lang === "hi";
  const { cur } = data;
  const tz = spot.tz;
  const base = dayOf(now, tz);
  const tm = (ms: number) => timeAt(ms, tz, s.clock, lang, base);
  const pct = Math.min(100, Math.max(0, ((now - cur.start) / (cur.end - cur.start)) * 100));
  const elong = cur.index * 12 + (pct / 100) * 12;
  const when = (x?: Span) => (x ? `${weekdayName(dayOf(x.start, tz), lang)} ${tm(x.start)}` : "-");

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start">
      <div className="min-w-0 space-y-4">
        <div className="panel">
          <PlacePicker place={place} setCity={h.setCity} setPoint={h.setPoint} tx={placeTx(t)} locale={lang} />
        </div>
        <section className="panel space-y-4" aria-live="polite" aria-label={t.nowTitle}>
          <div className="flex items-center gap-4">
            <MoonGlyph angle={elong} size={72} south={spot.lat < 0} label={tithiLabel(cur.index, t, hi)} />
            <div className="min-w-0">
              <p className="text-sm text-text-tertiary">{fmt(t.nowAt, { place: place.name, time: tm(now) })}</p>
              <p className="text-3xl font-semibold text-text-primary">{tithiLabel(cur.index, t, hi)}</p>
              <p className="text-sm text-text-secondary">
                {cur.index < 15 ? t.shuklaPaksha : t.krishnaPaksha} · {fmt(t.dayOfPaksha, { n: num((cur.index % 15) + 1, lang, 0) })}
              </p>
            </div>
          </div>
          <div>
            <div className="h-2.5 overflow-hidden rounded-full bg-surface-section" role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={t.progress}>
              <div className="h-full rounded-full bg-brand-primary" style={{ width: `${pct}%` }} />
            </div>
            <div className="mt-1 flex justify-between gap-2 text-xs text-text-tertiary tabular-nums">
              <span>{fmt(t.began, { time: tm(cur.start) })}</span>
              <span>{fmt(t.ends, { time: tm(cur.end) })}</span>
            </div>
          </div>
        </section>
        <Stats className="lg:grid-cols-3">
          <Stat label={t.timeLeft} value={duration(cur.end - now, t.hm, lang)} live />
          <Stat label={t.nextTithi} value={tithiLabel(data.nexts[0]?.index ?? (cur.index + 1) % 30, t, hi)} hint={data.nexts[0] ? fmt(t.untilTime, { time: tm(data.nexts[0].end) }) : undefined} />
          <Stat label={t.sunriseTithi} value={tithiLabel(data.atRise.index, t, hi)} hint={fmt(t.sunriseTithiHint, { date: dateLabel(data.hday, lang, "medium") })} />
        </Stats>
        <section className="panel space-y-2" aria-label={t.upcoming}>
          <h2 className="text-sm font-semibold text-text-primary">{t.upcoming}</h2>
          <ul className="divide-y divide-border text-sm">
            {[
              [t.nextPurnima, data.purnima],
              [t.nextAmavasya, data.amavasya],
              [t.nextEkadashi, data.ekadashi],
            ].map(([label, x]) => (
              <li key={label as string} className="flex items-center justify-between gap-3 py-2">
                <span className="text-text-secondary">{label as string}</span>
                <span className="text-end tabular-nums text-text-primary">
                  {x ? (
                    <>
                      {(x as Span).start <= now ? <Pill tone="brand">{t.now}</Pill> : when(x as Span)}
                      <span className="block text-xs text-text-tertiary">{fmt(t.untilTime, { time: tm((x as Span).end) })}</span>
                    </>
                  ) : (
                    "-"
                  )}
                </span>
              </li>
            ))}
          </ul>
        </section>
        <p className="text-sm text-text-secondary">
          {fmt(t.monthLine, { month: masaLabel(data.masa, s.months, t, hi) })} {data.cur.index !== data.atRise.index ? t.changedSinceSunrise : ""}
        </p>
        <MethodNote t={t} s={s} extra={t.tithiNote} />
      </div>
      <MethodSettings t={t} s={s} set={h.set} reset={h.reset} changed={h.changed} />
    </div>
  );
}
