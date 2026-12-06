"use client";
// Salah tracker: tick the five daily prayers (on time, in congregation, late or missed) on a weekly grid,
// with a current streak of full days, weekly and 30-day completion and a CSV export. All data stays in
// this browser's storage; nothing is uploaded.
import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Download, Info } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import { Stat, Stats, download, fmt, type ToolProps } from "./kit";
import { dateLabel, num, pageLang, toCsv, weekdayName } from "./_faith/format";
import { DAY, isoDay } from "./_faith/zone";
import { todayDay } from "./_islamic/hijri";

const PRAYERS = ["fajr", "dhuhr", "asr", "maghrib", "isha"] as const;
/** 0 not marked, 1 prayed on time, 2 in congregation, 3 prayed late (qada), 4 missed. */
type Mark = 0 | 1 | 2 | 3 | 4;
type Log = Record<string, Mark[]>;
const KEY = "nifkit:salah-tracker:log";
const NEXT: Record<Mark, Mark> = { 0: 1, 1: 2, 2: 3, 3: 4, 4: 0 };
const STYLE: Record<Mark, string> = {
  0: "border-border bg-surface-card text-text-tertiary",
  1: "border-semantic-success bg-semantic-success/15 text-semantic-success",
  2: "border-semantic-success bg-semantic-success text-semantic-success-foreground",
  3: "border-semantic-warning bg-semantic-warning/15 text-semantic-warning",
  4: "border-semantic-error bg-semantic-error/10 text-semantic-error",
};
const SYMBOL: Record<Mark, string> = { 0: "", 1: "✓", 2: "✓✓", 3: "Q", 4: "✕" };

export default function SalahTracker({ t }: ToolProps) {
  const lang = pageLang();
  const [log, setLog] = useState<Log>({});
  const [today, setToday] = useState(0);
  const [weekEnd, setWeekEnd] = useState(0);
  useEffect(() => {
    const d = todayDay();
    setToday(d);
    setWeekEnd(d);
    try {
      setLog(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Log);
    } catch {
      /* storage blocked */
    }
  }, []);
  const mark = (day: number, i: number) => {
    const k = isoDay(day);
    const row = [...(log[k] ?? [0, 0, 0, 0, 0])] as Mark[];
    row[i] = NEXT[row[i]];
    const next = { ...log, [k]: row };
    if (row.every((m) => m === 0)) delete next[k];
    setLog(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      /* storage blocked */
    }
  };
  const full = (d: number) => (log[isoDay(d)] ?? []).filter((m) => m === 1 || m === 2).length === 5;
  const stats = useMemo(() => {
    if (!today) return null;
    let streak = 0;
    for (let d = full(today) ? today : today - DAY; full(d); d -= DAY) streak++;
    let best = 0;
    let run = 0;
    const keys = Object.keys(log).sort();
    if (keys.length) {
      for (let d = Date.parse(keys[0]); d <= today; d += DAY) {
        run = full(d) ? run + 1 : 0;
        best = Math.max(best, run);
      }
    }
    const win = (n: number) => {
      let done = 0;
      let jam = 0;
      for (let d = today - (n - 1) * DAY; d <= today; d += DAY) for (const m of log[isoDay(d)] ?? []) {
          if (m === 1 || m === 2) done++;
          if (m === 2) jam++;
        }
      return { done, jam, of: n * 5 };
    };
    return { streak, best, w: win(7), m: win(30) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [log, today]);
  if (!today || !stats) return <div className="panel h-96 skeleton" aria-busy="true" />;

  const week = Array.from({ length: 7 }, (_, i) => weekEnd - (6 - i) * DAY);
  const pct = (a: number, b: number) => `${num(b ? Math.round((a / b) * 100) : 0, lang)}%`;
  const csv = () =>
    toCsv([
      ["date", ...PRAYERS],
      ...Object.keys(log)
        .sort()
        .map((k) => [k, ...log[k].map((m) => ["", "prayed", "congregation", "late", "missed"][m])]),
    ]);

  return (
    <div className="space-y-4">
      <Stats>
        <Stat label={t.streak} value={fmt(t.nDays, { n: num(stats.streak, lang) })} hint={fmt(t.best, { n: num(stats.best, lang) })} />
        <Stat label={t.last7} value={pct(stats.w.done, stats.w.of)} hint={fmt(t.ofPrayers, { n: num(stats.w.done, lang), total: num(stats.w.of, lang) })} />
        <Stat label={t.last30} value={pct(stats.m.done, stats.m.of)} hint={fmt(t.ofPrayers, { n: num(stats.m.done, lang), total: num(stats.m.of, lang) })} />
        <Stat label={t.congregation} value={num(stats.m.jam, lang)} hint={t.last30} />
      </Stats>
      <section className="panel space-y-3" aria-label={t.week}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-text-primary">
            {dateLabel(week[0], lang, "medium")} - {dateLabel(week[6], lang, "medium")}
          </h2>
          <div className="flex items-center gap-1">
            <Button type="button" size="sm" variant="ghost" aria-label={t.prevWeek} onClick={() => setWeekEnd(weekEnd - 7 * DAY)}>
              <ChevronLeft size={16} aria-hidden="true" className="rtl:rotate-180" />
            </Button>
            <Button type="button" size="sm" variant="ghost" disabled={weekEnd === today} onClick={() => setWeekEnd(today)}>
              {t.thisWeek}
            </Button>
            <Button type="button" size="sm" variant="ghost" aria-label={t.nextWeek} disabled={weekEnd >= today} onClick={() => setWeekEnd(Math.min(today, weekEnd + 7 * DAY))}>
              <ChevronRight size={16} aria-hidden="true" className="rtl:rotate-180" />
            </Button>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[30rem] table-fixed text-sm">
            <thead>
              <tr>
                <th scope="col" className="w-20 px-1 py-1 text-start text-xs font-medium text-text-tertiary">
                  <span className="sr-only">{t.prayer}</span>
                </th>
                {week.map((d) => (
                  <th key={d} scope="col" className={cn("px-1 py-1 text-center text-xs font-medium", d === today ? "text-brand-primary" : "text-text-tertiary")}>
                    {weekdayName(d, lang)}
                    <span className="block tabular-nums">{num(new Date(d).getUTCDate(), lang)}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {PRAYERS.map((p, i) => (
                <tr key={p}>
                  <th scope="row" className="px-1 py-1 text-start text-sm font-medium text-text-primary">
                    {t[p]}
                  </th>
                  {week.map((d) => {
                    const m = (log[isoDay(d)]?.[i] ?? 0) as Mark;
                    return (
                      <td key={d} className="p-1 text-center">
                        <button
                          type="button"
                          disabled={d > today}
                          onClick={() => mark(d, i)}
                          aria-label={`${t[p]}, ${dateLabel(d, lang, "medium")}: ${t[`m${m}`]}`}
                          className={cn("grid h-10 w-full place-items-center rounded-lg border text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary disabled:opacity-30", STYLE[m])}
                        >
                          {SYMBOL[m]}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ul className="flex flex-wrap gap-3 text-xs text-text-secondary">
          {([1, 2, 3, 4] as Mark[]).map((m) => (
            <li key={m} className="flex items-center gap-1.5">
              <span className={cn("grid h-5 min-w-5 place-items-center rounded-sm border px-0.5 text-[10px] font-semibold", STYLE[m])}>{SYMBOL[m]}</span>
              {t[`m${m}`]}
            </li>
          ))}
        </ul>
        <p className="text-xs text-text-tertiary">{t.tapHint}</p>
      </section>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-xs text-text-tertiary">
          <Info size={14} aria-hidden="true" />
          {t.privacy}
        </p>
        <Button type="button" size="sm" variant="secondary" className="gap-1.5" disabled={!Object.keys(log).length} onClick={() => download(csv(), "salah-log.csv", "text/csv;charset=utf-8")}>
          <Download size={15} aria-hidden="true" />
          CSV
        </Button>
      </div>
    </div>
  );
}
