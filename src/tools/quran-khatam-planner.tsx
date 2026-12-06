"use client";
// Quran khatam planner: spread a complete reading of the Quran (by Madani page, juz, hizb or ruku) over
// a number of days or up to a date, with a Ramadan preset, a tick-off checklist kept on this device and
// an .ics file with one all-day reminder per reading day. Section boundaries come from Tanzil metadata.
import { useEffect, useMemo, useState } from "react";
import { CalendarPlus, Check, Info, Moon, Print, RotateCcw } from "@/components/icons";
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
import { DAY, isoDay, parseIsoDay } from "./_faith/zone";
import { monthDays, toHijri, todayDay } from "./_islamic/hijri";
import { QURAN_META } from "./_islamic-2/quran-meta";

type Unit = "page" | "juz" | "hizb" | "ruku";
type S = { unit: Unit; mode: "days" | "end"; days: number; khatams: number; skip: number[] };
const DEF: S = { unit: "page", mode: "days", days: 30, khatams: 1, skip: [] };

/** Start [sura, aya] of each unit, plus the end sentinel [115, 1]. */
function starts(unit: Unit): [number, number][] {
  const m = QURAN_META;
  if (unit === "page") return m.page as [number, number][];
  if (unit === "juz") return m.juz as [number, number][];
  if (unit === "hizb") return (m.hizbQuarter as [number, number][]).filter((_, i) => i % 4 === 0);
  return [...(m.ruku as [number, number][]), [115, 1]];
}
const COUNTS: Record<Unit, number> = { page: 604, juz: 30, hizb: 60, ruku: 556 };

export default function QuranKhatamPlanner({ t }: ToolProps) {
  const lang = pageLang();
  const [s, set, reset, changed] = useStoredSettings("quran-khatam-planner", DEF);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [ticks, setTicks] = useState<Set<number>>(new Set());
  useEffect(() => {
    const d = todayDay();
    setStart(isoDay(d));
    setEnd(isoDay(d + 29 * DAY));
  }, []);

  const bounds = useMemo(() => starts(s.unit), [s.unit]);
  const sura = (n: number) => QURAN_META.sura[n - 1][2] as string;
  const unitName = (i: number) => fmt(t[`u_${s.unit}`], { n: num(i + 1, lang) });
  const labels = useMemo(() => {
    const one = Array.from({ length: COUNTS[s.unit] }, (_, i) => String(i));
    return Array.from({ length: s.khatams }, () => one).flat();
  }, [s.unit, s.khatams]);
  const startDay = parseIsoDay(start);
  const endDay = parseIsoDay(end);
  const plan = useMemo(() => {
    if (startDay === null) return null;
    if (s.mode === "end" && (endDay === null || endDay < startDay)) return null;
    return makePlan({ units: labels, start: startDay, ...(s.mode === "end" ? { end: endDay! } : { days: s.days }), skipWeekdays: s.skip });
  }, [labels, startDay, endDay, s.mode, s.days, s.skip]);
  const key = plan ? `nifkit:khatam:${s.unit}:${s.khatams}:${start}:${plan.days.length}:${plan.days.at(-1)?.day ?? 0}` : "";
  useEffect(() => {
    if (!key) return;
    try {
      setTicks(new Set(JSON.parse(localStorage.getItem(key) ?? "[]") as number[]));
    } catch {
      setTicks(new Set());
    }
  }, [key]);
  const saveTicks = (x: Set<number>) => {
    setTicks(new Set(x));
    try {
      localStorage.setItem(key, JSON.stringify([...x]));
    } catch {
      /* storage blocked */
    }
  };

  if (!start) return <div className="panel h-96 skeleton" aria-busy="true" />;

  const ramadan = () => {
    const d = todayDay();
    const h = toHijri(d, "islamic-umalqura");
    let days = monthDays(h.m > 9 ? h.y + 1 : h.y, 9, "islamic-umalqura");
    if (days.length && days[days.length - 1] < d) days = monthDays(h.y + 1, 9, "islamic-umalqura");
    if (!days.length) return;
    const from = Math.max(days[0], d);
    setStart(isoDay(from));
    setEnd(isoDay(days[days.length - 1]));
    set({ mode: "end", skip: [] });
  };
  const span = (d: PlanDay) => {
    const a = +d.labels[0];
    const b = +d.labels[d.labels.length - 1];
    const [s1, a1] = bounds[a];
    const [s2, a2] = bounds[b + 1];
    const endRef = a2 > 1 ? `${sura(s2)} ${a2 - 1}` : `${sura(s2 - 1)} ${QURAN_META.sura[s2 - 2][0]}`;
    const units = a === b ? unitName(a) : b > a ? `${unitName(a)} - ${num(b + 1, lang)}` : `${unitName(a)} - ${unitName(b)}`;
    return { units, range: `${sura(s1)} ${a1} - ${endRef}` };
  };
  const today = todayDay();
  const done = plan ? plan.days.filter((d) => ticks.has(d.day)).length : 0;
  const dueBy = plan ? plan.days.filter((d) => d.day < today).length : 0;
  const per = plan && plan.readingDays ? plan.units / plan.readingDays : 0;
  const title = fmt(t.planTitle, { n: num(s.khatams, lang) });
  const rows = plan?.days.map((d, i) => {
    const x = span(d);
    return [num(i + 1, lang), `${weekdayName(d.day, lang)} ${dateLabel(d.day, lang, "medium")}`, x.units, x.range];
  });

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
            {s.mode === "days" ? (
              <NumberField label={t.days} value={s.days} min={1} max={3650} onChange={(v) => set({ days: Math.max(1, Math.round(v ?? 30)) })} />
            ) : (
              <DatePicker label={t.end} value={end} min={start} onChange={setEnd} />
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={ramadan}>
              <Moon size={15} aria-hidden="true" />
              {t.ramadanPreset}
            </Button>
            {[7, 30, 60, 365].map((n) => (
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
              <Stat label={t.perDay} value={fmt(t[`per_${s.unit}`], { n: per >= 10 ? num(Math.round(per), lang) : num(Math.round(per * 10) / 10, lang) })} />
              <Stat label={t.readingDays} value={num(plan.readingDays, lang)} />
              <Stat label={t.finishes} value={dateLabel(plan.days[plan.days.length - 1].day, lang, "medium")} />
              <Stat label={t.progress} value={`${num(done, lang)} / ${num(plan.days.length, lang)}`} hint={done < dueBy ? fmt(t.behind, { n: num(dueBy - done, lang) }) : t.onTrack} />
            </Stats>
            <section className="panel space-y-2" aria-label={title}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-text-primary">{title}</h2>
                <div className="flex flex-wrap gap-2">
                  <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => download(planToIcs(plan, (d) => `${t.icsRead}: ${span(d).units} (${span(d).range})`, title), "quran-khatam.ics", ICS_MIME)}>
                    <CalendarPlus size={15} aria-hidden="true" />
                    {t.addToCalendar}
                  </Button>
                  <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => printTable(title, "", [t.dayCol, t.dateCol, t.readCol, t.rangeCol], rows ?? [], lang === "ar" || lang === "ur" || lang === "fa" ? "rtl" : "ltr")}>
                    <Print size={15} aria-hidden="true" />
                    {t.print}
                  </Button>
                  <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={() => saveTicks(new Set())}>
                    <RotateCcw size={15} aria-hidden="true" />
                    {t.clearTicks}
                  </Button>
                </div>
              </div>
              <ol className="divide-y divide-border">
                {plan.days.map((d, i) => {
                  const x = span(d);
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
                          saveTicks(n);
                        }}
                        className={cn("grid h-7 w-7 shrink-0 place-items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary", on ? "border-semantic-success bg-semantic-success text-semantic-success-foreground" : "border-border text-transparent hover:border-border-hover")}
                      >
                        <Check size={14} aria-hidden="true" />
                      </button>
                      <div className={cn("min-w-0 flex-1", on && "opacity-60")}>
                        <p className="text-sm font-medium text-text-primary">
                          {x.units}
                          <span className="ms-2 text-xs font-normal text-text-tertiary">{x.range}</span>
                        </p>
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
        <Group title={t.plan}>
          <Select
            label={t.unit}
            value={s.unit}
            onChange={(v) => set({ unit: v as Unit })}
            options={(["page", "juz", "hizb", "ruku"] as Unit[]).map((u) => ({ value: u, label: t[`unit_${u}`], description: t[`unit_${u}Hint`] }))}
            searchable={false}
          />
          <NumberField label={t.khatams} hint={t.khatamsHint} value={s.khatams} min={1} max={10} onChange={(v) => set({ khatams: Math.min(10, Math.max(1, Math.round(v ?? 1))) })} />
        </Group>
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
