"use client";
// Book of Mormon reading plan: spread the 239 chapters over a number of days or up to a date, skipping
// chosen weekdays, with a tick-off checklist kept on this device, print and one .ics reminder per day.
import { useEffect, useMemo, useState } from "react";
import { CalendarPlus, Check, Info, Print, RotateCcw } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { DatePicker } from "@/components/ui/DatePicker";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { Stat, Stats, download, fmt, type ToolProps } from "./kit";
import { useStoredSettings } from "./_pdf-3/settings";
import { Group, Note, SettingsPanel } from "./_pdf-3/ui";
import { dateLabel, num, pageLang, printTable, weekdayName } from "./_faith/format";
import { ICS_MIME } from "./_faith/events";
import { makePlan, planToIcs, type PlanDay } from "./_faith/reading-plan";
import { DAY, isoDay, parseIsoDay, todayIn } from "./_faith/zone";

const BOOKS: [string, number][] = [
  ["1 Nephi", 22], ["2 Nephi", 33], ["Jacob", 7], ["Enos", 1], ["Jarom", 1], ["Omni", 1], ["Words of Mormon", 1], ["Mosiah", 29],
  ["Alma", 63], ["Helaman", 16], ["3 Nephi", 30], ["4 Nephi", 1], ["Mormon", 9], ["Ether", 15], ["Moroni", 10],
];
const CHAPTERS = BOOKS.flatMap(([b, n]) => Array.from({ length: n }, (_, i) => (n === 1 ? b : `${b} ${i + 1}`)));
type S = { mode: "days" | "end"; days: number; skip: number[] };

export default function BookOfMormonReadingPlan({ t }: ToolProps) {
  const lang = pageLang();
  const [s, set, reset, changed] = useStoredSettings<S>("book-of-mormon-reading-plan", { mode: "days", days: 90, skip: [] });
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [ticks, setTicks] = useState<Set<number>>(new Set());
  useEffect(() => {
    const d = todayIn();
    setStart(isoDay(d));
    setEnd(isoDay(d + 89 * DAY));
  }, []);
  const a = parseIsoDay(start);
  const b = parseIsoDay(end);
  const plan = useMemo(() => {
    if (a === null) return null;
    if (s.mode === "end" && (b === null || b < a)) return null;
    return makePlan({ units: CHAPTERS, start: a, ...(s.mode === "end" ? { end: b! } : { days: s.days }), skipWeekdays: s.skip });
  }, [a, b, s.mode, s.days, s.skip]);
  const key = plan?.days.length ? `nifkit:bom-plan:${start}:${plan.days.length}:${plan.days[plan.days.length - 1].day}` : "";
  useEffect(() => {
    if (!key) return;
    try {
      setTicks(new Set(JSON.parse(localStorage.getItem(key) ?? "[]") as number[]));
    } catch {
      setTicks(new Set());
    }
  }, [key]);
  const save = (x: Set<number>) => {
    setTicks(new Set(x));
    try {
      localStorage.setItem(key, JSON.stringify([...x]));
    } catch {
      /* storage blocked */
    }
  };
  if (!start) return <div className="panel h-96 skeleton" aria-busy="true" />;

  const today = todayIn();
  const read = (d: PlanDay) => (d.labels.length === 1 ? d.labels[0] : `${d.labels[0]} - ${d.labels[d.labels.length - 1]}`);
  const done = plan ? plan.days.filter((d) => ticks.has(d.day)).length : 0;
  const due = plan ? plan.days.filter((d) => d.day < today).length : 0;
  const title = t.planTitle;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start">
      <div className="min-w-0 space-y-4">
        <div className="panel space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <DatePicker label={t.start} value={start} onChange={setStart} />
            <Select
              label={t.finish}
              value={s.mode}
              onChange={(v) => set({ mode: v as S["mode"] })}
              options={[
                { value: "days", label: t.inDays },
                { value: "end", label: t.byDate },
              ]}
              searchable={false}
            />
            {s.mode === "days" ? <NumberField label={t.days} value={s.days} min={1} max={2000} onChange={(v) => set({ days: Math.max(1, Math.round(v ?? 90)) })} /> : <DatePicker label={t.end} value={end} min={start} onChange={setEnd} />}
          </div>
          <div className="flex flex-wrap gap-2">
            {[30, 60, 90, 120, 239, 365].map((n) => (
              <Button key={n} type="button" size="sm" variant="ghost" onClick={() => set({ mode: "days", days: n })}>
                {fmt(t.nDays, { n: num(n, lang) })}
              </Button>
            ))}
          </div>
        </div>
        {!plan || !plan.days.length ? (
          <p className="panel text-sm text-semantic-warning">{t.badRange}</p>
        ) : (
          <>
            <Stats>
              <Stat label={t.perDay} value={fmt(t.chapters, { n: num(Math.round(plan.perDay * 10) / 10, lang) })} />
              <Stat label={t.readingDays} value={num(plan.readingDays, lang)} />
              <Stat label={t.finishes} value={dateLabel(plan.days[plan.days.length - 1].day, lang, "medium")} />
              <Stat label={t.progress} value={`${num(done, lang)} / ${num(plan.days.length, lang)}`} hint={done < due ? fmt(t.behind, { n: num(due - done, lang) }) : t.onTrack} />
            </Stats>
            <section className="panel space-y-2" aria-label={title}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-text-primary">{title}</h2>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => download(planToIcs(plan, (d) => `${t.icsRead}: ${read(d)}`, title), "book-of-mormon-plan.ics", ICS_MIME)}>
                    <CalendarPlus size={15} aria-hidden="true" />
                    {t.addToCalendar}
                  </Button>
                  <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => printTable(title, "", [t.dayCol, t.dateCol, t.readCol], plan.days.map((d, i) => [num(i + 1, lang), `${weekdayName(d.day, lang)} ${dateLabel(d.day, lang, "medium")}`, read(d)]), lang === "ar" || lang === "ur" ? "rtl" : "ltr")}>
                    <Print size={15} aria-hidden="true" />
                    {t.print}
                  </Button>
                  <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={() => save(new Set())}>
                    <RotateCcw size={15} aria-hidden="true" />
                    {t.clearTicks}
                  </Button>
                </div>
              </div>
              <ol className="divide-y divide-border">
                {plan.days.map((d, i) => {
                  const on = ticks.has(d.day);
                  return (
                    <li key={d.day} className={cn("flex items-center gap-3 py-2", d.day === today && "rounded-lg bg-brand-primary-light px-2")}>
                      <button
                        type="button"
                        aria-pressed={on}
                        aria-label={fmt(t.markRead, { n: num(i + 1, lang) })}
                        onClick={() => {
                          const n = new Set(ticks);
                          if (on) n.delete(d.day);
                          else n.add(d.day);
                          save(n);
                        }}
                        className={cn("grid h-7 w-7 shrink-0 place-items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary", on ? "border-semantic-success bg-semantic-success text-semantic-success-foreground" : "border-border text-transparent hover:border-border-hover")}
                      >
                        <Check size={14} aria-hidden="true" />
                      </button>
                      <div className={cn("min-w-0 flex-1", on && "opacity-60")}>
                        <p className="text-sm font-medium text-text-primary">{read(d)}</p>
                        <p className="text-xs text-text-tertiary">
                          {fmt(t.dayN, { n: num(i + 1, lang) })} · {weekdayName(d.day, lang)} {dateLabel(d.day, lang, "medium")}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </section>
          </>
        )}
        <Note icon={<Info size={15} />}>{t.note}</Note>
      </div>
      <SettingsPanel title={t.settings} reset={t.reset} changed={changed} onReset={reset} footer={t.privacy}>
        <Group title={t.restDays}>
          <div className="flex flex-wrap gap-1.5">
            {[0, 1, 2, 3, 4, 5, 6].map((wd) => {
              const on = s.skip.includes(wd);
              return (
                <Button key={wd} type="button" size="sm" variant={on ? "primary" : "secondary"} aria-pressed={on} onClick={() => set({ skip: on ? s.skip.filter((x) => x !== wd) : [...s.skip, wd] })}>
                  {weekdayName(Date.UTC(2023, 0, 1 + wd), lang, "short")}
                </Button>
              );
            })}
          </div>
          <p className="text-xs text-text-tertiary">{t.restDaysHint}</p>
        </Group>
      </SettingsPanel>
    </div>
  );
}
