"use client";
// Rahu Kalam, Yamaganda and Gulika Kalam for a place: the day's eighth parts from local sunrise to sunset, picked
// by weekday (Rahu Sun 8, Mon 2, Tue 7, Wed 5, Thu 6, Fri 4, Sat 3). Today plus a 7-day table with CSV and print.
import { useMemo, useState } from "react";
import { Download, Print } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Stat, Stats, download, type ToolProps } from "./kit";
import { dateLabel, printTable, toCsv, weekdayName } from "./_faith/format";
import { DAY, isoDay, parseIsoDay, todayIn, ymdFromDay } from "./_faith/zone";
import { dayPanchang, riseSet, muhurtas, type Window } from "./_hindu/panchang";
import { MethodNote, MethodSettings, PlaceDate, Pill, timeAt, useDateState, useHindu, windowText } from "./_hindu/ui";

type Row = { day: number; rise: number; set: number; rahu: Window; yama: Window; gulika: Window };

export default function RahuKalam({ t }: ToolProps) {
  const h = useHindu("rahu-kalam");
  const { astro, place, spot, s, opts, lang } = h;
  const [date, setDate] = useDateState(place?.tz);
  const [days, setDays] = useState(7);
  const day = place && date ? (parseIsoDay(date) ?? todayIn(place.tz)) : null;

  const rows = useMemo<Row[]>(() => {
    if (!astro || !spot || day === null) return [];
    const out: Row[] = [];
    for (let k = 0; k < days; k++) {
      const d = day + k * DAY;
      const r = riseSet(astro, d, spot, opts.sunrise);
      const prev = riseSet(astro, d - DAY, spot, opts.sunrise);
      const next = riseSet(astro, d + DAY, spot, opts.sunrise);
      const m = muhurtas(r.rise, r.set, prev.set, next.rise, ymdFromDay(d).wd);
      out.push({ day: d, rise: r.rise, set: r.set, rahu: m.rahu, yama: m.yamaganda, gulika: m.gulika });
    }
    return out;
  }, [astro, spot?.lat, spot?.lng, spot?.tz, day, days, opts.sunrise]); // eslint-disable-line react-hooks/exhaustive-deps
  const p = useMemo(() => (astro && spot && day !== null ? dayPanchang(astro, day, spot, opts) : null), [astro, spot?.lat, spot?.lng, spot?.tz, day, opts.ayanamsa, opts.sunrise]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!astro || !place || !spot || day === null || !rows.length || !p) return <div className="panel h-96 skeleton" aria-busy="true" />;
  const tz = spot.tz;
  const now = Date.now();
  const w = (x: Window, base: number) => windowText(x, tz, s.clock, lang, base);
  const live = (x: Window) => now >= x[0] && now < x[1];
  const today = rows[0];
  const head = [t.colDate, t.sunrise, t.sunset, t.rahu, t.yamaganda, t.gulika];
  const body = rows.map((r) => [`${weekdayName(r.day, lang)} ${dateLabel(r.day, lang, "medium")}`, timeAt(r.rise, tz, s.clock, lang, r.day), timeAt(r.set, tz, s.clock, lang, r.day), w(r.rahu, r.day), w(r.yama, r.day), w(r.gulika, r.day)]);
  const fname = `rahu-kalam-${place.name.toLowerCase().replace(/\W+/g, "-")}-${isoDay(day)}`;
  const csv = () => {
    const c = (ms: number) => timeAt(ms, tz, "24", "en-GB");
    const out: (string | number)[][] = [["date", "weekday", "sunrise", "sunset", "rahu_start", "rahu_end", "yamaganda_start", "yamaganda_end", "gulika_start", "gulika_end", "time_zone"]];
    for (const r of rows) out.push([isoDay(r.day), weekdayName(r.day, "en", "long"), c(r.rise), c(r.set), c(r.rahu[0]), c(r.rahu[1]), c(r.yama[0]), c(r.yama[1]), c(r.gulika[0]), c(r.gulika[1]), tz]);
    download(toCsv(out), `${fname}.csv`, "text/csv;charset=utf-8");
  };

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start">
      <div className="min-w-0 space-y-4">
        <PlaceDate t={t} h={h} date={date} setDate={setDate} />
        <p className="text-sm text-text-secondary">
          {place.name} · {weekdayName(day, lang, "long")}, {dateLabel(day, lang, "long")}
        </p>
        <Stats className="lg:grid-cols-3">
          <Stat label={t.rahu} value={w(today.rahu, day)} hint={live(today.rahu) ? t.inProgress : t.rahuHint} live />
          <Stat label={t.yamaganda} value={w(today.yama, day)} hint={live(today.yama) ? t.inProgress : t.yamaHint} />
          <Stat label={t.gulika} value={w(today.gulika, day)} hint={live(today.gulika) ? t.inProgress : t.gulikaHint} />
        </Stats>
        <Stats className="lg:grid-cols-3">
          <Stat label={t.abhijit} value={p.weekday === 3 ? t.abhijitWed : w(p.muhurta.abhijit, day)} hint={t.abhijitHint} />
          <Stat label={t.durMuhurta} value={p.muhurta.durMuhurta.map((x) => w(x, day)).join(", ")} />
          <Stat label={t.dayLength} value={`${timeAt(today.rise, tz, s.clock, lang, day)} - ${timeAt(today.set, tz, s.clock, lang, day)}`} />
        </Stats>
        <section className="panel space-y-3" aria-label={t.tableTitle}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-text-primary">{t.tableTitle}</h2>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="secondary" onClick={() => setDays(days === 7 ? 30 : 7)}>
                {days === 7 ? t.show30 : t.show7}
              </Button>
              <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={csv}>
                <Download size={15} aria-hidden="true" />
                {t.csv}
              </Button>
              <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => printTable(`${t.tableTitle}: ${place.name}`, `${tz} · ${t.printNote}`, head, body)}>
                <Print size={15} aria-hidden="true" />
                {t.print}
              </Button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[36rem] text-sm">
              <thead>
                <tr className="text-start text-xs text-text-tertiary">
                  {head.map((x) => (
                    <th key={x} className="px-2 py-1.5 text-start font-medium">
                      {x}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border tabular-nums">
                {rows.map((r, k) => (
                  <tr key={r.day}>
                    {body[k].map((c, j) => (
                      <td key={j} className="px-2 py-1.5 text-text-primary">
                        {c}
                        {j === 3 && live(r.rahu) && (
                          <span className="ms-1.5">
                            <Pill tone="bad">{t.now}</Pill>
                          </span>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
        <MethodNote t={t} s={s} extra={t.rahuNote} />
      </div>
      <MethodSettings t={t} s={s} set={h.set} reset={h.reset} changed={h.changed} months={false} ayanamsa={false} />
    </div>
  );
}
