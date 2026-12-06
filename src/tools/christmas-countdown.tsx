"use client";
// Christmas Countdown: a live countdown to Christmas on 25 December, or to the Orthodox Christmas kept on
// 7 January by churches on the Julian calendar, with the four Sundays of Advent (or the Nativity Fast),
// the weekday Christmas falls on, and calendar links. Counts to midnight in your own time zone.
import { useEffect, useState } from "react";
import { Snowflake } from "@/components/icons";
import { Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { dayFromJdn, julianToJdn } from "./_faith/computus";
import { dateLabel, num, pageLang, weekdayName } from "./_faith/format";
import { DAY, dayFromYmd, localMidnight, localZone, todayIn, ymdFromDay } from "./_faith/zone";
import { advent1 } from "./_christian/roman";
import { CalendarButtons, Note, useStored } from "./_christian/ui";

type Kind = "western" | "orthodox";

/** Christmas day (day number) for the Christmas season that has not finished yet. */
function nextChristmas(today: number, kind: Kind) {
  const y = ymdFromDay(today).y;
  const xmas = (yy: number) => (kind === "western" ? dayFromYmd(yy, 12, 25) : dayFromJdn(julianToJdn(yy, 12, 25)));
  // Orthodox Christmas of Julian year y-1 falls in January of civil year y.
  for (const yy of kind === "western" ? [y, y + 1] : [y - 1, y, y + 1]) if (xmas(yy) >= today) return { day: xmas(yy), y: yy };
  return { day: xmas(y + 1), y: y + 1 };
}

export default function ChristmasCountdown({ t }: ToolProps) {
  const lang = pageLang();
  const tz = localZone();
  const [kind, setKind] = useStored<Kind>("nifkit:christian:xmas-kind", "western");
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const today = todayIn(tz);
  const { day: xmas, y } = nextChristmas(today, kind);
  const isToday = xmas === today;
  const left = Math.max(0, localMidnight(xmas, tz) - now);
  const d = Math.floor(left / 86400000);
  const h = Math.floor((left % 86400000) / 3600000);
  const m = Math.floor((left % 3600000) / 60000);
  const s = Math.floor((left % 60000) / 1000);
  const sleeps = Math.round((xmas - today) / DAY);

  const a1 = kind === "western" ? advent1(y) : 0;
  const advent = kind === "western" ? [0, 1, 2, 3].map((i) => a1 + i * 7 * DAY) : [];
  const fastStart = kind === "orthodox" ? dayFromJdn(julianToJdn(y, 11, 15)) : 0;
  const eve = xmas - DAY;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="panel space-y-3">
        <Segmented label={t.which} showLabel value={kind} onChange={setKind} options={[{ value: "western", label: t.kind_western }, { value: "orthodox", label: t.kind_orthodox }]} />
      </div>

      <section className="panel space-y-4 text-center" aria-live="off">
        <p className="text-sm text-text-secondary">{fmt(t.until, { date: dateLabel(xmas, lang, "full") })}</p>
        {isToday ? (
          <p className="flex items-center justify-center gap-2 text-3xl font-semibold text-text-primary">
            <Snowflake size={28} aria-hidden="true" className="text-brand-primary" />
            {t.itsToday}
          </p>
        ) : (
          <div className="grid grid-cols-4 gap-2" role="timer" aria-label={fmt(t.aria, { d, h, m })}>
            {[
              [d, t.days],
              [h, t.hours],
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
        {!isToday && <p className="text-sm text-text-secondary">{sleeps === 1 ? t.sleepsOne : fmt(t.sleeps, { n: num(sleeps, lang) })}</p>}
      </section>

      <Stats>
        <Stat label={t.weekday} value={weekdayName(xmas, lang, "long")} />
        <Stat label={t.eve} value={dateLabel(eve, lang, "medium")} />
        {kind === "western" ? <Stat label={t.adventStarts} value={dateLabel(a1, lang, "medium")} /> : <Stat label={t.fastStarts} value={dateLabel(fastStart, lang, "medium")} hint={t.fastHint} />}
      </Stats>

      {kind === "western" && (
        <section className="panel space-y-2" aria-label={t.advent}>
          <h2 className="text-sm font-semibold text-text-primary">{fmt(t.advent, { y })}</h2>
          <ul className="divide-y divide-border text-sm">
            {advent.map((a, i) => (
              <li key={a} className={"flex items-baseline gap-3 py-1.5 " + (a <= today && today < a + 7 * DAY ? "font-medium" : "")}>
                <span className="w-40 shrink-0 text-text-primary">{t["advent" + (i + 1)]}</span>
                <span className="text-text-secondary">{dateLabel(a, lang, "long")}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <CalendarButtons events={[{ title: kind === "western" ? t.kind_western : t.kind_orthodox, start: xmas }]} filename={`christmas-${y}.ics`} calName={t.kind_western} icsLabel={t.ics} googleLabel={t.google} />
      <Note>{t.note}</Note>
    </div>
  );
}
