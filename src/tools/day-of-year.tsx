"use client";
import { DatePicker } from "@/components/ui/DatePicker";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { ErrorText, Field, Stat, Stats, fmt, type ToolProps } from "./kit";
import { toInput } from "./dates";
import { Headline, Num } from "./_converters-2/ui";
import { intlLocale } from "@/lib/i18n";

const DAY = 86400000;
const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const utc = (y: number, m: number, d: number) => {
  const dt = new Date(Date.UTC(2000, m, d));
  dt.setUTCFullYear(y); // keeps years 0-99 literal
  return dt;
};
function parseDate(s: string) {
  const m = /^(-?\d{1,6})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const d = utc(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.getUTCMonth() === Number(m[2]) - 1 ? d : null;
}
function isoWeek(d: Date) {
  const t = new Date(d.getTime());
  const day = (t.getUTCDay() + 6) % 7; // Mon = 0
  t.setUTCDate(t.getUTCDate() - day + 3); // Thursday of this week
  const wy = t.getUTCFullYear();
  const week = 1 + Math.floor(Math.round((t.getTime() - utc(wy, 0, 1).getTime()) / DAY) / 7);
  return { year: wy, week };
}
function weeksInYear(y: number) {
  return isoWeek(utc(y, 11, 28)).week;
}

export default function DayOfYear({ t }: ToolProps) {
  const [date, setDate] = useState(() => toInput(new Date()));
  const [year, setYear] = useState(() => String(new Date().getFullYear()));
  const [num, setNum] = useState("100");
  const d = parseDate(date);
  const lang = typeof document !== "undefined" ? intlLocale(document.documentElement.lang) || undefined : undefined;
  const long = (x: Date) => x.toLocaleDateString(lang, { weekday: "long", year: "numeric", month: "long", day: "numeric", timeZone: "UTC" });

  let info: null | { doy: number; len: number; left: number; wk: { year: number; week: number }; q: number; leap: boolean; pct: number } = null;
  if (d) {
    const y = d.getUTCFullYear();
    const doy = Math.round((d.getTime() - utc(y, 0, 1).getTime()) / DAY) + 1;
    const len = isLeap(y) ? 366 : 365;
    info = {
      doy,
      len,
      left: len - doy,
      wk: isoWeek(d),
      q: Math.floor(d.getUTCMonth() / 3) + 1,
      leap: isLeap(y),
      pct: (doy / len) * 100,
    };
  }

  const Y = Number(year),
    N = Number(num);
  const yOk = Number.isInteger(Y) && Y >= 1 && Y <= 275000;
  const nOk = yOk && Number.isInteger(N) && N >= 1 && N <= (isLeap(Y) ? 366 : 365);
  const rev = nOk ? new Date(utc(Y, 0, 1).getTime() + (N - 1) * DAY) : null;
  const revWk = rev ? isoWeek(rev) : null;

  return (
    <div className="space-y-4">
      <div className="panel flex flex-wrap items-end gap-3">
        <Field label={t.date} htmlFor="doy-date" className="w-56">
          <DatePicker id="doy-date" value={date} onChange={setDate} />
        </Field>
        <Button variant="secondary" onClick={() => setDate(toInput(new Date()))}>
          {t.today}
        </Button>
      </div>
      <ErrorText msg={date && !d ? t.badDate : null} />
      {d && info && (
        <>
          <Headline label={long(d)} value={fmt(t.dayN, { n: info.doy, len: info.len })} sub={fmt(t.daysLeft, { n: info.left })} />
          <div className="panel space-y-2">
            <div className="flex justify-between text-xs text-text-secondary">
              <span>{fmt(t.progress, { p: info.pct.toFixed(1) })}</span>
              <span dir="ltr">{d.getUTCFullYear()}</span>
            </div>
            <div className="h-3 overflow-hidden rounded-full bg-surface-section" dir="ltr" role="progressbar" aria-valuenow={Math.round(info.pct)} aria-valuemin={0} aria-valuemax={100} aria-label={t.yearProgress}>
              <div className="h-full rounded-full bg-brand-primary" style={{ width: `${info.pct}%` }} />
            </div>
          </div>
          <Stats>
            <Stat label={t.dayOfYear} value={info.doy} />
            <Stat label={t.daysRemaining} value={info.left} />
            <Stat label={t.isoWeek} value={<span dir="ltr">{`${info.wk.year}-W${String(info.wk.week).padStart(2, "0")}`}</span>} hint={fmt(t.weeksInYear, { n: weeksInYear(info.wk.year) })} />
            <Stat label={t.quarter} value={`Q${info.q}`} />
            <Stat label={t.leapYear} value={info.leap ? t.yes : t.no} hint={fmt(t.daysInYear, { n: info.len })} />
            <Stat label={t.weekday} value={d.toLocaleDateString(lang, { weekday: "long", timeZone: "UTC" })} hint={fmt(t.isoDay, { n: ((d.getUTCDay() + 6) % 7) + 1 })} />
            <Stat label={t.dayOfMonth} value={`${d.getUTCDate()} / ${new Date(Date.UTC(2001, d.getUTCMonth() + 1, 0)).getUTCDate() + (d.getUTCMonth() === 1 && info.leap ? 1 : 0)}`} />
            <Stat label={t.ordinal} value={<span dir="ltr">{`${d.getUTCFullYear()}-${String(info.doy).padStart(3, "0")}`}</span>} hint={t.ordinalHint} />
          </Stats>
        </>
      )}
      <div className="panel space-y-4">
        <h2 className="text-sm font-medium text-text-primary">{t.reverse}</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <Num label={t.year} value={year} onChange={setYear} />
          <Num label={t.dayNumber} value={num} onChange={setNum} hint={yOk ? fmt(t.range, { n: isLeap(Y) ? 366 : 365 }) : undefined} />
        </div>
        <ErrorText msg={!yOk ? t.badYear : !nOk ? t.badDay : null} />
        {rev && revWk && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[20px] font-semibold text-text-primary">{long(rev)}</div>
              <div className="text-sm text-text-secondary" dir="ltr">
                {`${String(rev.getUTCFullYear()).padStart(4, "0")}-${String(rev.getUTCMonth() + 1).padStart(2, "0")}-${String(rev.getUTCDate()).padStart(2, "0")}`} · {`${revWk.year}-W${String(revWk.week).padStart(2, "0")}`}
              </div>
            </div>
            <Button
              variant="secondary"
              onClick={() => setDate(`${String(rev.getUTCFullYear()).padStart(4, "0")}-${String(rev.getUTCMonth() + 1).padStart(2, "0")}-${String(rev.getUTCDate()).padStart(2, "0")}`)}
            >
              {t.useDate}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
