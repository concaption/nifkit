"use client";
// Nanakshahi calendar: a month grid in either the original 2003 Nanakshahi calendar (fixed solar months
// from 14 March) or the SGPC calendar (months from sangrand), with the Gregorian date under each day and
// gurpurab dots. For any day it shows the date in both systems, the lunar date (tithi at sunrise in
// Amritsar) and the observances of each calendar. Also converts a Nanakshahi date back to Gregorian.
import { useEffect, useMemo, useState } from "react";
import { Info } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { DatePicker } from "@/components/ui/DatePicker";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Segmented, fmt, type ToolProps } from "./kit";
import { Note } from "./_pdf-3/ui";
import { useAstro } from "./_faith/useAstro";
import { CalendarGrid, type GridDay } from "./_faith/CalendarGrid";
import { weekStart } from "./_faith/calendar-system";
import { DAY, isoDay, parseIsoDay, todayIn, ymdFromDay } from "./_faith/zone";
import { dateLabel, dtf, num, pageLang } from "./_faith/format";
import { IST, NS_EPOCH, NS_MONTHS, dayFromNs, nsFromDay, nsMonthLength, nsMonthStart, observances, sangrands, yearDays, type Observance } from "./_sikh/calendar";
import { GURMUKHI_FONT, useGurmukhiFont } from "./_sikh/font";

type Sys = "ns2003" | "sgpc";
const MIN_Y = 1901;
const MAX_Y = 2198;
const GUR_DIGITS = "੦੧੨੩੪੫੬੭੮੯";
const gurNum = (n: number) => String(n).replace(/\d/g, (d) => GUR_DIGITS[+d]);

export default function NanakshahiCalendar({ t }: ToolProps) {
  useGurmukhiFont();
  const lang = pageLang();
  const { astro, error } = useAstro();
  const [sys, setSys] = useState<Sys>("ns2003");
  const [sel, setSel] = useState(0);
  const [today, setToday] = useState(0);
  const [cy, setCy] = useState(558);
  const [cm, setCm] = useState("0");
  const [cd, setCd] = useState(1);
  useEffect(() => {
    const d = todayIn(IST);
    setToday(d);
    setSel(d);
    const n = nsFromDay(d);
    setCy(n.year);
    setCm(String(n.month));
    setCd(n.day);
  }, []);

  const gy = sel ? ymdFromDay(sel).y : 2026;
  const inRange = gy >= MIN_Y && gy <= MAX_Y;
  // Sangrands around the selected day (SGPC months) and observances for the years the grid can touch.
  const sang = useMemo(() => (astro && inRange ? [gy - 1, gy, gy + 1].flatMap((y) => sangrands(astro, y)) : []), [astro, gy, inRange]);
  const obs = useMemo(() => {
    const m = new Map<number, Observance[]>();
    if (!astro || !inRange) return m;
    for (const y of [gy - 1, gy, gy + 1])
      for (const s of ["ns2003", "sgpc"] as const)
        for (const o of observances(astro, y, s)) {
          const l = m.get(o.day) ?? [];
          l.push(o);
          m.set(o.day, l);
        }
    return m;
  }, [astro, gy, inRange]);
  if (error) return <p className="panel text-sm text-semantic-error">{t.loadError}</p>;
  if (!astro || !sel) return <div className="panel h-96 skeleton" aria-busy="true" />;

  const monthName = (i: number) => t[`m_${NS_MONTHS[i].key}`];
  // SGPC solar month of a day: the last sangrand on or before it.
  const sgpcOf = (day: number) => {
    const i = sang.findLastIndex((s) => s.day <= day);
    if (i < 0 || !sang[i + 1]) return null;
    const s = sang[i];
    const chet = sang.findLast((x) => x.month === 0 && x.day <= day);
    return { month: s.month, day: Math.round((day - s.day) / DAY) + 1, start: s.day, end: sang[i + 1].day, year: chet ? ymdFromDay(chet.day).y - NS_EPOCH : 0 };
  };

  const ns = nsFromDay(sel);
  const sg = inRange ? sgpcOf(sel) : null;
  let start: number, end: number, title: string;
  if (sys === "ns2003" || !sg) {
    start = nsMonthStart(ns.year, ns.month);
    end = start + nsMonthLength(ns.year, ns.month) * DAY;
    title = `${monthName(ns.month)} ${num(ns.year, lang)}`;
  } else {
    start = sg.start;
    end = sg.end;
    title = `${monthName(sg.month)} ${num(sg.year, lang)}`;
  }
  const sub = `${dateLabel(start, lang, "medium")} - ${dateLabel(end - DAY, lang, "medium")}`;
  const days: GridDay[] = [];
  for (let d = start; d < end; d += DAY) {
    const list = (obs.get(d) ?? []).filter((o) => o.system === sys);
    days.push({
      day: d,
      label: num(Math.round((d - start) / DAY) + 1, lang),
      sub: dtf(lang, { timeZone: "UTC", month: "short", day: "numeric" }).format(d),
      dots: list.length ? [list.some((o) => o.kind === "shaheedi") ? "error" : "brand"] : [],
      title: list.map((o) => t[`o_${o.key}`]).join(", "),
    });
  }
  const step = (dir: 1 | -1) => setSel(dir > 0 ? end : start - DAY);
  const ld = inRange ? yearDays(astro, gy).find((x) => x.day === sel) : undefined;
  const lunarText = ld
    ? (() => {
        const tt = ld.tithi;
        const pm = tt < 15 ? ld.month.index : ld.month.adhika ? ld.month.index : (ld.month.index + 1) % 12;
        const paksha = tt === 14 ? t.puranmashi : tt === 29 ? t.masya : tt < 15 ? fmt(t.sudi, { n: num(tt + 1, lang) }) : fmt(t.vadi, { n: num(tt - 14, lang) });
        return `${ld.month.adhika ? t.adhik + " " : ""}${monthName(pm)} ${paksha}`;
      })()
    : "";
  const dayObs = obs.get(sel) ?? [];
  const conv = (() => {
    const m = Number(cm);
    if (cy < 1 || cy > MAX_Y - NS_EPOCH) return null;
    const len = nsMonthLength(cy, m);
    if (cd < 1 || cd > len) return { bad: fmt(t.badDay, { n: len }) };
    return { day: dayFromNs(cy, m, cd) };
  })();

  return (
    <div className="space-y-4">
      <section className="panel flex flex-wrap items-end gap-3" aria-label={t.input}>
        <Segmented
          label={t.calendar}
          showLabel
          value={sys}
          onChange={setSys}
          options={[
            { value: "ns2003", label: t.sysNs2003 },
            { value: "sgpc", label: t.sysSgpc },
          ]}
        />
        <div className="w-48">
          <DatePicker label={t.gregorianDate} value={isoDay(sel)} onChange={(v: string) => {
            const d = parseIsoDay(v);
            if (d !== null) setSel(d);
          }} />
        </div>
      </section>
      {!inRange && <p className="panel text-sm text-semantic-warning">{fmt(t.range, { min: MIN_Y, max: MAX_Y })}</p>}
      <CalendarGrid
        title={
          <span>
            {title}{" "}
            <span lang="pa" className="text-text-secondary" style={{ fontFamily: GURMUKHI_FONT }}>
              {NS_MONTHS[sys === "ns2003" || !sg ? ns.month : sg.month].pa}
            </span>
          </span>
        }
        subtitle={sub}
        lang={lang}
        weekStart={weekStart(lang)}
        days={days}
        today={today}
        selected={sel}
        onSelect={setSel}
        onPrev={() => step(-1)}
        onNext={() => step(1)}
        onToday={() => setSel(today)}
        labels={{ prev: t.prevMonth, next: t.nextMonth, today: t.today }}
      >
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-xs text-text-tertiary">{t.gregorian}</dt>
            <dd className="text-text-primary">{dateLabel(sel, lang, "full")}</dd>
          </div>
          <div>
            <dt className="text-xs text-text-tertiary">{t.sysNs2003}</dt>
            <dd className="text-text-primary">
              {fmt(t.nsDate, { day: num(ns.day, lang), month: monthName(ns.month), year: num(ns.year, lang) })}{" "}
              <span lang="pa" className="text-text-secondary" style={{ fontFamily: GURMUKHI_FONT }}>
                {gurNum(ns.day)} {NS_MONTHS[ns.month].pa} {gurNum(ns.year)}
              </span>
            </dd>
          </div>
          {sg && (
            <div>
              <dt className="text-xs text-text-tertiary">{t.sysSgpc}</dt>
              <dd className="text-text-primary">
                {fmt(t.nsDate, { day: num(sg.day, lang), month: monthName(sg.month), year: num(sg.year, lang) })}{" "}
                <span lang="pa" className="text-text-secondary" style={{ fontFamily: GURMUKHI_FONT }}>
                  {gurNum(sg.day)} {NS_MONTHS[sg.month].pa}
                </span>
              </dd>
            </div>
          )}
          {lunarText && (
            <div>
              <dt className="text-xs text-text-tertiary">{t.lunarDate}</dt>
              <dd className="text-text-primary">{lunarText}</dd>
            </div>
          )}
          <div className="sm:col-span-2">
            <dt className="text-xs text-text-tertiary">{t.observances}</dt>
            <dd className="text-text-primary">
              {dayObs.length ? (
                <ul className="space-y-0.5">
                  {dayObs.map((o) => (
                    <li key={o.system + o.key}>
                      {t[`o_${o.key}`]} <span className="text-xs text-text-tertiary">({o.system === "ns2003" ? t.sysNs2003 : t.sysSgpc})</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <span className="text-text-tertiary">{t.none}</span>
              )}
            </dd>
          </div>
        </dl>
      </CalendarGrid>
      <section className="panel space-y-3" aria-label={t.convertTitle}>
        <h2 className="text-sm font-semibold text-text-primary">{t.convertTitle}</h2>
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-28">
            <NumberField label={t.nsYear} value={cy} min={1} max={MAX_Y - NS_EPOCH} onChange={(v) => v !== null && setCy(Math.round(v))} />
          </div>
          <div className="w-44">
            <Select label={t.month} value={cm} onChange={setCm} options={NS_MONTHS.map((m, i) => ({ value: String(i), label: monthName(i), description: m.pa }))} />
          </div>
          <div className="w-24">
            <NumberField label={t.day} value={cd} min={1} max={31} onChange={(v) => v !== null && setCd(Math.round(v))} />
          </div>
          {conv && "day" in conv && conv.day !== undefined && (
            <Button type="button" size="sm" variant="secondary" onClick={() => setSel(conv.day!)}>
              {t.showInGrid}
            </Button>
          )}
        </div>
        <p className="text-sm text-text-primary" aria-live="polite">
          {conv && "day" in conv && conv.day !== undefined ? fmt(t.convResult, { date: dateLabel(conv.day, lang, "full") }) : conv && "bad" in conv ? <span className="text-semantic-error">{conv.bad}</span> : null}
        </p>
      </section>
      <Note icon={<Info size={15} />}>{t.note}</Note>
    </div>
  );
}
