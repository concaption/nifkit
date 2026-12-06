"use client";
// Daf Yomi: the page of the Babylonian Talmud learned on any day (cycle arithmetic from the 14th cycle,
// 5 January 2020), progress through the tractate and the cycle, the coming week, every tractate's start and
// finish (siyum) dates in the cycle, and a tracker of pages learned remembered on this device.
import { useEffect, useMemo, useState } from "react";
import { BookOpen, CalendarPlus, Check, ChevronLeft, ChevronRight } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { Stat, Stats, download, fmt, type ToolProps } from "./kit";
import { DateInput } from "./_utilities-2/ui";
import { ICS_MIME, toIcs } from "./_faith/events";
import { DAY, isoDay, parseIsoDay, todayIn } from "./_faith/zone";
import { dateLabel, num, pageLang, weekdayName } from "./_faith/format";
import { hebrewNumeral } from "./_faith/translit";
import { CYCLE_DAYS, MODERN_START, TRACTATES, cycleStart, dafOn, tractateStart, type Daf } from "./_jewish/daf";
import { hebrewDateEn, toHebrew } from "./_jewish/hdate";
import { He, RabbiNote } from "./_jewish/ui";

/** Pages marked as learned in one cycle, remembered on this device. */
function useLearned(cycle: number) {
  const key = `nifkit:daf-yomi:${cycle}`;
  const [set, setSet] = useState<Set<number>>(new Set());
  useEffect(() => {
    try {
      setSet(new Set(JSON.parse(localStorage.getItem(key) ?? "[]")));
    } catch {
      setSet(new Set());
    }
  }, [key]);
  const save = (next: Set<number>) => {
    setSet(next);
    try {
      localStorage.setItem(key, JSON.stringify([...next]));
    } catch {
      /* storage blocked */
    }
  };
  const toggle = (i: number) => {
    const n = new Set(set);
    if (n.has(i)) n.delete(i);
    else n.add(i);
    save(n);
  };
  /** Mark every page from the start of the cycle to `upTo` (inclusive). */
  const fill = (upTo: number) => save(new Set([...set, ...Array.from({ length: upTo + 1 }, (_, i) => i)]));
  return { learned: set, toggle, fill, clear: () => save(new Set()) };
}

const pages = (i: number) => TRACTATES[i][2] - 1;

export default function DafYomi({ t }: ToolProps) {
  const lang = pageLang();
  const [today, setToday] = useState(0);
  const [pick, setPick] = useState("");
  const [icsDays, setIcsDays] = useState("30");
  useEffect(() => {
    const d = todayIn();
    setToday(d);
    setPick(isoDay(d));
  }, []);
  const day = parseIsoDay(pick) ?? today;
  const d = today ? dafOn(day) : null;
  const { learned, toggle, fill, clear } = useLearned(d?.cycle ?? 0);
  const week = useMemo(() => (d ? Array.from({ length: 7 }, (_, k) => ({ day: day + k * DAY, daf: dafOn(day + k * DAY)! })) : []), [day, d?.index]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!today) return <div className="panel h-96 skeleton" aria-busy="true" />;
  const label = (x: Daf) => `${x.name} ${x.daf}`;
  const labelHe = (x: Daf) => `${x.nameHe} ${hebrewNumeral(x.daf)}`;
  const exportIcs = () => {
    const n = +icsDays;
    download(
      toIcs(
        Array.from({ length: n }, (_, k) => day + k * DAY).map((dd) => {
          const x = dafOn(dd)!;
          return { title: `Daf Yomi: ${label(x)}`, start: dd, description: labelHe(x), uid: `daf-${isoDay(dd)}@nifkit.com` };
        }),
        "Daf Yomi",
      ),
      `daf-yomi-${isoDay(day)}.ics`,
      ICS_MIME,
    );
  };

  if (!d)
    return (
      <div className="space-y-4">
        <div className="panel">
          <DateInput label={t.date} value={pick} onChange={(v) => v && setPick(v)} className="w-48" />
        </div>
        <p className="text-sm text-text-secondary">{fmt(t.before, { date: dateLabel(MODERN_START, lang, "long") })}</p>
      </div>
    );

  const tStart = tractateStart(day, d.tractate);
  const tPos = Math.round((day - tStart) / DAY) + 1;
  const cStart = cycleStart(d.cycle);
  const siyumHaShas = cycleStart(d.cycle + 1) - DAY;
  const learnedCount = learned.size;
  const todayIdx = dafOn(today)?.cycle === d.cycle ? dafOn(today)!.index : -1;

  return (
    <div className="space-y-4">
      <section className="panel space-y-4" aria-live="polite" aria-label={t.todayTitle}>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="flex items-center gap-2">
            <IconButton label={t.prevDay} onClick={() => setPick(isoDay(day - DAY))}>
              <ChevronLeft size={18} className="rtl:rotate-180" />
            </IconButton>
            <DateInput label={t.date} value={pick} onChange={(v) => v && setPick(v)} className="w-44" />
            <IconButton label={t.nextDay} onClick={() => setPick(isoDay(day + DAY))}>
              <ChevronRight size={18} className="rtl:rotate-180" />
            </IconButton>
          </div>
          {day !== today && (
            <Button type="button" size="sm" variant="ghost" onClick={() => setPick(isoDay(today))}>
              {t.today}
            </Button>
          )}
        </div>
        <div>
          <p className="text-sm text-text-secondary">
            {weekdayName(day, lang, "long")}, {dateLabel(day, lang, "long")} · {hebrewDateEn(toHebrew(day), lang)}
          </p>
          <p className="mt-1 flex items-center gap-2 text-3xl font-semibold text-text-primary sm:text-4xl">
            <BookOpen size={26} className="text-brand-primary" aria-hidden="true" />
            {label(d)}
          </p>
          <He as="p" className="text-2xl text-text-secondary">
            {`${d.nameHe} דף ${hebrewNumeral(d.daf)}`}
          </He>
        </div>
        <Button type="button" size="sm" variant={learned.has(d.index) ? "secondary" : "primary"} className="gap-1.5" onClick={() => toggle(d.index)}>
          <Check size={15} aria-hidden="true" />
          {learned.has(d.index) ? t.learned : t.markLearned}
        </Button>
      </section>

      <Stats className="lg:grid-cols-4">
        <Stat label={t.cycle} value={num(d.cycle, lang)} hint={fmt(t.cycleSince, { date: dateLabel(cStart, lang, "medium") })} />
        <Stat label={t.cycleProgress} value={`${num(Math.round(((d.index + 1) / CYCLE_DAYS) * 1000) / 10, lang)}%`} hint={fmt(t.pageOf, { n: num(d.index + 1, lang), total: num(CYCLE_DAYS, lang) })} />
        <Stat label={t.tractateProgress} value={fmt(t.pageOf, { n: num(tPos, lang), total: num(pages(d.tractate), lang) })} hint={fmt(t.siyumOn, { date: dateLabel(tStart + (pages(d.tractate) - 1) * DAY, lang, "medium") })} />
        <Stat label={t.siyumHaShas} value={dateLabel(siyumHaShas, lang, "medium")} hint={fmt(t.daysLeft, { n: num(Math.round((siyumHaShas - day) / DAY), lang) })} />
      </Stats>

      <section className="panel space-y-3" aria-label={t.week}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-text-primary">{t.week}</h2>
          <div className="flex flex-wrap items-end gap-2">
            <Select label={t.icsLength} value={icsDays} onChange={setIcsDays} options={["7", "30", "90", "365"].map((n) => ({ value: n, label: fmt(t.daysN, { n }) }))} searchable={false} />
            <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={exportIcs}>
              <CalendarPlus size={15} aria-hidden="true" />
              {t.addCalendar}
            </Button>
          </div>
        </div>
        <ul className="divide-y divide-border">
          {week.map((w) => (
            <li key={w.day} className="flex items-center justify-between gap-3 py-1.5 text-sm">
              <span className="text-text-secondary">
                {weekdayName(w.day, lang, "short")}, {dateLabel(w.day, lang, "medium")}
              </span>
              <span className="flex items-center gap-3">
                <span className="text-text-primary">{label(w.daf)}</span>
                <He className="hidden text-text-tertiary sm:inline">{labelHe(w.daf)}</He>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="panel space-y-3" aria-label={t.schedule}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-text-primary">{fmt(t.scheduleTitle, { n: String(d.cycle) })}</h2>
          <div className="flex flex-wrap gap-2">
            {todayIdx > 0 && (
              <Button type="button" size="sm" variant="secondary" onClick={() => fill(todayIdx)}>
                {t.markToToday}
              </Button>
            )}
            {learnedCount > 0 && (
              <Button type="button" size="sm" variant="ghost" onClick={() => window.confirm(t.clearConfirm) && clear()}>
                {t.clear}
              </Button>
            )}
          </div>
        </div>
        <p className="text-sm text-text-secondary">{fmt(t.learnedCount, { n: num(learnedCount, lang), total: num(CYCLE_DAYS, lang) })}</p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[30rem] text-sm">
            <thead>
              <tr className="border-b border-border text-xs text-text-tertiary">
                <th scope="col" className="px-2 py-1.5 text-start font-medium">{t.colTractate}</th>
                <th scope="col" className="px-2 py-1.5 text-start font-medium">{t.colStart}</th>
                <th scope="col" className="px-2 py-1.5 text-start font-medium">{t.colSiyum}</th>
                <th scope="col" className="px-2 py-1.5 text-end font-medium">{t.colLearned}</th>
              </tr>
            </thead>
            <tbody>
              {TRACTATES.map(([name, he, last], i) => {
                const st = tractateStart(day, i);
                const off = Math.round((st - cStart) / DAY);
                let done = 0;
                for (let k = 0; k < last - 1; k++) if (learned.has(off + k)) done++;
                return (
                  <tr key={name} className={cn("border-b border-border last:border-0", i === d.tractate && "bg-surface-section")}>
                    <td className="px-2 py-1.5">
                      <button type="button" className="text-start text-text-primary hover:underline" onClick={() => setPick(isoDay(st))}>
                        {name === "Meilah" ? t.meilahGroup : name}
                      </button>
                      <He className="ms-2 text-xs text-text-tertiary">{he}</He>
                    </td>
                    <td className="px-2 py-1.5 tabular-nums text-text-secondary">{dateLabel(st, lang, "medium")}</td>
                    <td className="px-2 py-1.5 tabular-nums text-text-secondary">{dateLabel(st + (last - 2) * DAY, lang, "medium")}</td>
                    <td className={cn("px-2 py-1.5 text-end tabular-nums", done === last - 1 ? "font-semibold text-brand-primary" : "text-text-secondary")}>
                      {num(done, lang)}/{num(last - 1, lang)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-text-tertiary">{t.trackerHint}</p>
      </section>
      <RabbiNote>{t.note}</RabbiNote>
    </div>
  );
}
