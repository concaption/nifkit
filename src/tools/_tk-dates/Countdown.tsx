"use client";
// Shared "days until" countdown for holiday pages (New Year, Halloween, Thanksgiving, Easter, Valentine's Day),
// modelled on christmas-countdown: a live d/h/m/s timer to local midnight, "sleeps", the weekday, holiday-specific
// stats, the next few years and calendar links. Day numbers are UTC-midnight ms (see _faith/zone).
import { useEffect, useState, type ReactNode } from "react";
import { DataTable, Segmented, Stat, Stats, fmt, useUrlState, type ToolProps } from "../kit";
import { dateLabel, num, pageLang, weekdayName } from "../_faith/format";
import { DAY, localMidnight, localZone, todayIn, ymdFromDay } from "../_faith/zone";
import { CalendarButtons, Note } from "../_christian/ui";

export type Holiday = {
  id: string;
  kinds?: string[];
  /** Day number of the holiday in calendar year y. */
  date: (y: number, kind: string) => number;
  /** Extra stats for this occurrence. */
  extras?: (day: number, y: number, kind: string, lang: string, t: ToolProps["t"]) => { label: string; value: ReactNode; hint?: string }[];
  icon: ReactNode;
};

/** The next occurrence on or after today. */
export function nextOf(h: Holiday, today: number, kind: string) {
  const y = ymdFromDay(today).y;
  for (const yy of [y - 1, y, y + 1, y + 2]) {
    const d = h.date(yy, kind);
    if (d >= today) return { day: d, y: yy };
  }
  return { day: h.date(y + 1, kind), y: y + 1 };
}

export default function Countdown({ t, h }: ToolProps & { h: Holiday }) {
  const lang = pageLang();
  const tz = localZone();
  const first = h.kinds?.[0] ?? "";
  const [kind, setKind] = useState(first);
  useUrlState({ k: { value: kind, set: (v: string) => h.kinds?.includes(v) && setKind(v), default: first, maxLen: 12 } });
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  if (now === null) return <div className="panel h-48" aria-hidden="true" />;

  const today = todayIn(tz);
  const { day, y } = nextOf(h, today, kind);
  const isToday = day === today;
  const left = Math.max(0, localMidnight(day, tz) - now);
  const d = Math.floor(left / 86400000);
  const hh = Math.floor((left % 86400000) / 3600000);
  const m = Math.floor((left % 3600000) / 60000);
  const s = Math.floor((left % 60000) / 1000);
  const sleeps = Math.round((day - today) / DAY);
  const weeks = Math.floor(sleeps / 7);
  const name = h.kinds ? t[`k_${kind}`] : t.holiday;
  const years = Array.from({ length: 6 }, (_, i) => y + i).map((yy) => ({ yy, day: h.date(yy, kind) }));

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {h.kinds && (
        <div className="panel">
          <Segmented label={t.which} showLabel value={kind} onChange={setKind} options={h.kinds.map((k) => ({ value: k, label: t[`k_${k}`] }))} />
        </div>
      )}
      <section className="panel space-y-4 text-center" aria-live="off">
        <p className="text-sm text-text-secondary">{fmt(t.until, { date: dateLabel(day, lang, "full") })}</p>
        {isToday ? (
          <p className="flex items-center justify-center gap-2 text-3xl font-semibold text-text-primary">
            {h.icon}
            {t.itsToday}
          </p>
        ) : (
          <div className="grid grid-cols-4 gap-2" role="timer" aria-label={fmt(t.aria, { d, h: hh, m })}>
            {[
              [d, t.days],
              [hh, t.hours],
              [m, t.minutes],
              [s, t.seconds],
            ].map(([v, l]) => (
              <div key={String(l)} className="rounded-xl bg-surface-section py-3">
                <p className="text-3xl font-semibold tabular-nums text-text-primary sm:text-5xl">{num(Number(v), lang)}</p>
                <p className="text-xs text-text-tertiary">{l}</p>
              </div>
            ))}
          </div>
        )}
        {!isToday && <p className="text-sm text-text-secondary">{sleeps === 1 ? t.sleepsOne : fmt(t.sleeps, { n: num(sleeps, lang), w: num(weeks, lang), r: num(sleeps % 7, lang) })}</p>}
      </section>
      <Stats>
        <Stat label={t.weekday} value={weekdayName(day, lang, "long")} />
        {(h.extras?.(day, y, kind, lang, t) ?? []).map((x) => (
          <Stat key={x.label} label={x.label} value={x.value} hint={x.hint} />
        ))}
      </Stats>
      <DataTable
        title={t.upcoming}
        dense
        rows={years}
        rowKey={(r) => r.yy}
        columns={[
          { header: t.year, mono: true, render: (r) => r.yy },
          { header: t.date, render: (r) => dateLabel(r.day, lang, "long") },
          { header: t.weekdayCol, render: (r) => weekdayName(r.day, lang, "long") },
          { header: t.daysAway, mono: true, align: "end", render: (r) => num(Math.round((r.day - today) / DAY), lang) },
        ]}
      />
      <CalendarButtons events={[{ title: name, start: day }]} filename={`${h.id}-${y}.ics`} calName={name} icsLabel={t.ics} googleLabel={t.google} />
      <Note>{t.note}</Note>
    </div>
  );
}
