"use client";
// Panchang (Hindu almanac) for a place and date: tithi, nakshatra, yoga, karana with end times, vara, paksha,
// the lunar month (purnimanta or amanta), Vikram Samvat and Shaka years, sunrise, sunset, moonrise, moonset,
// sun and moon signs, and the day's muhurtas (Brahma, Abhijit, Rahu kalam, Yamaganda, Gulika, Dur muhurtam).
// A month grid shows the tithi at each sunrise. Computed on the device with astronomy-engine.
import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Download } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Segmented, download, fmt, type ToolProps } from "./kit";
import { CalendarGrid, type GridDay } from "./_faith/CalendarGrid";
import { weekStart } from "./_faith/calendar-system";
import { dateLabel, num, toCsv, weekdayName } from "./_faith/format";
import { DAY, dayFromYmd, isoDay, parseIsoDay, todayIn, ymdFromDay } from "./_faith/zone";
import { NAKSHATRA_EN, YOGA_EN, karanaName } from "./_hindu/names";
import { dayBrief, dayPanchang } from "./_hindu/panchang";
import { MethodNote, MethodSettings, PanchangCard, PlaceDate, masaLabel, tithiLabel, timeAt, useDateState, useHindu } from "./_hindu/ui";

export default function Panchang({ t }: ToolProps) {
  const h = useHindu("panchang");
  const { astro, place, spot, s, opts, lang } = h;
  const [date, setDate] = useDateState(place?.tz);
  const [view, setView] = useState<"day" | "month">("day");

  const day = place && date ? (parseIsoDay(date) ?? todayIn(place.tz)) : null;
  const p = useMemo(() => (astro && spot && day !== null ? dayPanchang(astro, day, spot, opts) : null), [astro, spot?.lat, spot?.lng, spot?.tz, day, opts.ayanamsa, opts.sunrise]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!astro || !place || !spot || day === null || !p) return <div className="panel h-96 skeleton" aria-busy="true" />;
  const hi = lang === "hi";
  const step = (n: number) => setDate(isoDay(day + n * DAY));

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start">
      <div className="min-w-0 space-y-4">
        <PlaceDate t={t} h={h} date={date} setDate={setDate} />
        <Segmented
          label={t.view}
          value={view}
          onChange={setView}
          options={[
            { value: "day", label: t.viewDay },
            { value: "month", label: t.viewMonth },
          ]}
        />
        {view === "day" ? (
          <>
            <section className="panel flex items-center gap-3" aria-label={t.summary}>
              <IconButton label={t.prevDay} onClick={() => step(-1)}>
                <ChevronLeft size={18} className="rtl:rotate-180" />
              </IconButton>
              <div className="min-w-0 flex-1 text-center">
                <p className="text-sm text-text-secondary">
                  {place.name} · {weekdayName(day, lang, "long")}, {dateLabel(day, lang, "long")}
                </p>
                <p className="text-2xl font-semibold text-text-primary">{tithiLabel(p.tithis[0].index, t, hi)}</p>
                <p className="text-sm text-text-secondary">
                  {masaLabel(p.masa, s.months, t, hi)} · {fmt(t.vsShort, { y: num(p.years.vs, lang, 0) })} · {fmt(t.untilTime, { time: timeAt(p.tithis[0].end, spot.tz, s.clock, lang, day) })}
                </p>
              </div>
              <IconButton label={t.nextDay} onClick={() => step(1)}>
                <ChevronRight size={18} className="rtl:rotate-180" />
              </IconButton>
            </section>
            <PanchangCard p={p} t={t} lang={lang} mode={s.clock} sys={s.months} tz={spot.tz} />
            <MethodNote t={t} s={s} extra={t.dayNote} />
          </>
        ) : (
          <MonthView t={t} h={h} day={day} onPick={(d) => (setDate(isoDay(d)), setView("day"))} />
        )}
      </div>
      <MethodSettings t={t} s={s} set={h.set} reset={h.reset} changed={h.changed} />
    </div>
  );
}

function MonthView({ t, h, day, onPick }: { t: Record<string, string>; h: ReturnType<typeof useHindu>; day: number; onPick: (d: number) => void }) {
  const { astro, spot, opts, s, lang, place } = h;
  const [ym, setYm] = useState(() => ({ y: ymdFromDay(day).y, m: ymdFromDay(day).m }));
  const [busy, setBusy] = useState(false);
  const days = useMemo(() => {
    const out: number[] = [];
    for (let d = dayFromYmd(ym.y, ym.m, 1); ymdFromDay(d).m === ym.m; d += DAY) out.push(d);
    return out;
  }, [ym]);
  const brief = useMemo(() => (astro && spot ? days.map((d) => dayBrief(astro, d, spot, opts)) : []), [astro, days, spot?.lat, spot?.lng, spot?.tz, opts.ayanamsa, opts.sunrise]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!astro || !spot || !place) return null;
  const hi = lang === "hi";
  const short = (i: number) => (i === 14 ? t.purnimaShort : i === 29 ? t.amavasyaShort : `${i < 15 ? t.shuklaShort : t.krishnaShort}${num((i % 15) + 1, lang, 0)}`);
  const cells: GridDay[] = days.map((d, k) => {
    const b = brief[k];
    const i = b.tithi.index;
    return {
      day: d,
      label: num(ymdFromDay(d).d, lang, 0),
      sub: short(i),
      title: `${tithiLabel(i, t, hi)}${b.skipped >= 0 ? `, ${fmt(t.skippedTithi, { tithi: tithiLabel(b.skipped, t, hi) })}` : ""} · ${masaLabel(b.masa, s.months, t, hi)}`,
      dots: i === 10 || i === 25 ? ["success"] : i === 14 ? ["warning"] : i === 29 ? ["muted"] : [],
      accent: i === 14,
    };
  });
  const first = brief[0];
  const last = brief[brief.length - 1];
  const sub = first && last ? [masaLabel(first.masa, s.months, t, hi), masaLabel(last.masa, s.months, t, hi)].filter((v, i, a) => a.indexOf(v) === i).join(" - ") : "";
  const title = new Intl.DateTimeFormat(lang, { timeZone: "UTC", month: "long", year: "numeric" }).format(days[0]);
  const step = (n: number) => setYm(({ y, m }) => ({ y: m + n > 12 ? y + 1 : m + n < 1 ? y - 1 : y, m: ((m + n + 11) % 12) + 1 }));
  const today = todayIn(spot.tz);

  const exportCsv = () => {
    setBusy(true);
    setTimeout(() => {
      const rows: (string | number)[][] = [["date", "weekday", "sunrise", "sunset", "tithi", "tithi_ends", "nakshatra", "nakshatra_ends", "yoga", "karana", "month_" + s.months, "vikram_samvat", "shaka", "time_zone"]];
      const c24 = (ms: number) => timeAt(ms, spot.tz, "24", "en-GB", undefined);
      for (const d of days) {
        const p = dayPanchang(astro, d, spot, opts);
        rows.push([isoDay(d), weekdayName(d, "en", "long"), c24(p.rise), c24(p.set), tithiLabel(p.tithis[0].index, t), isoDay(d) + " " + c24(p.tithis[0].end), NAKSHATRA_EN[p.nakshatras[0].index], c24(p.nakshatras[0].end), YOGA_EN[p.yogas[0].index], karanaName(p.karanas[0].index), masaLabel(p.masa, s.months, t), p.years.vs, p.years.shaka, spot.tz]);
      }
      download(toCsv(rows), `panchang-${place.name.toLowerCase().replace(/\W+/g, "-")}-${ym.y}-${String(ym.m).padStart(2, "0")}.csv`, "text/csv;charset=utf-8");
      setBusy(false);
    }, 10);
  };

  return (
    <div className="space-y-3">
      <CalendarGrid
        title={title}
        subtitle={sub}
        days={cells}
        lang={lang}
        weekStart={weekStart(lang)}
        today={today}
        selected={day}
        onSelect={onPick}
        onPrev={() => step(-1)}
        onNext={() => step(1)}
        onToday={() => setYm({ y: ymdFromDay(today).y, m: ymdFromDay(today).m })}
        labels={{ prev: t.prevMonth, next: t.nextMonth, today: t.today }}
      >
        <p className="text-xs text-text-secondary">{t.gridHint}</p>
      </CalendarGrid>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="secondary" className="gap-1.5" isLoading={busy} onClick={exportCsv}>
          <Download size={15} aria-hidden="true" />
          {t.downloadMonth}
        </Button>
        <span className="text-xs text-text-tertiary">{t.legend}</span>
      </div>
    </div>
  );
}
