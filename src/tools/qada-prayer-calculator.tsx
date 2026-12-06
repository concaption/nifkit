"use client";
// Qada (missed prayer) calculator: count the missed obligatory prayers from a date range or a number of
// years, months and days (with witr for those who follow the Hanafi school), then track the make-up
// prayers one by one with a daily pace and an expected finish date. Progress stays in this browser.
import { useEffect, useState } from "react";
import { Info, Minus, Plus, RotateCcw, Scale } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { DatePicker } from "@/components/ui/DatePicker";
import { NumberField } from "@/components/ui/NumberField";
import { Tabs } from "@/components/ui/Tabs";
import { Stat, Stats, fmt, type ToolProps } from "./kit";
import { useStoredSettings } from "./_pdf-3/settings";
import { Group, Note, SettingsPanel, Toggle } from "./_pdf-3/ui";
import { dateLabel, num, pageLang } from "./_faith/format";
import { DAY, parseIsoDay } from "./_faith/zone";
import { todayDay } from "./_islamic/hijri";

const PRAYERS = ["fajr", "dhuhr", "asr", "maghrib", "isha", "witr"] as const;
type P = (typeof PRAYERS)[number];
type S = { how: "range" | "span"; from: string; to: string; years: number; months: number; days: number; excluded: number; witr: boolean; perDay: number };
const DEF: S = { how: "range", from: "", to: "", years: 0, months: 0, days: 0, excluded: 0, witr: false, perDay: 2 };
const KEY = "nifkit:qada:remaining";

export default function QadaPrayerCalculator({ t }: ToolProps) {
  const lang = pageLang();
  const [s, set, reset, changed] = useStoredSettings("qada-prayer-calculator", DEF);
  const [left, setLeft] = useState<Record<P, number> | null>(null);
  const [today, setToday] = useState(0);
  useEffect(() => {
    setToday(todayDay());
    try {
      const v = localStorage.getItem(KEY);
      if (v) setLeft(JSON.parse(v));
    } catch {
      /* storage blocked */
    }
  }, []);
  const save = (v: Record<P, number> | null) => {
    setLeft(v);
    try {
      if (v) localStorage.setItem(KEY, JSON.stringify(v));
      else localStorage.removeItem(KEY);
    } catch {
      /* storage blocked */
    }
  };
  const a = parseIsoDay(s.from);
  const b = parseIsoDay(s.to);
  const rangeDays = a !== null && b !== null && b >= a ? Math.round((b - a) / DAY) + 1 : 0;
  const spanDays = Math.round(s.years * 365.2425 + s.months * 30.436875 + s.days);
  const days = Math.max(0, (s.how === "range" ? rangeDays : spanDays) - s.excluded);
  const prayers: readonly P[] = s.witr ? PRAYERS : PRAYERS.slice(0, 5);
  const total = days * prayers.length;
  const remaining = left ? prayers.reduce((x, p) => x + (left[p] ?? 0), 0) : 0;
  const start = left ? prayers.reduce((x, p) => x + ((left as Record<string, number>)[`_${p}`] ?? 0), 0) : 0;
  const finish = left && s.perDay > 0 && today ? today + Math.ceil(remaining / s.perDay) * DAY : null;
  const nf = (n: number) => num(n, lang);

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start">
      <div className="min-w-0 space-y-4">
        <section className="panel space-y-3" aria-label={t.count}>
          <h2 className="text-sm font-semibold text-text-primary">{t.count}</h2>
          <Tabs
            tabs={[
              { id: "range", label: t.byRange },
              { id: "span", label: t.bySpan },
            ]}
            activeTab={s.how}
            onChange={(id) => set({ how: id as S["how"] })}
          />
          {s.how === "range" ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <DatePicker label={t.from} value={s.from} onChange={(v) => set({ from: v })} />
              <DatePicker label={t.to} value={s.to} min={s.from || undefined} onChange={(v) => set({ to: v })} />
              <p className="text-xs text-text-tertiary sm:col-span-2">{t.fromHint}</p>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-3">
              <NumberField label={t.years} value={s.years} min={0} max={100} onChange={(v) => set({ years: Math.max(0, v ?? 0) })} />
              <NumberField label={t.months} value={s.months} min={0} max={1200} onChange={(v) => set({ months: Math.max(0, v ?? 0) })} />
              <NumberField label={t.daysLabel} value={s.days} min={0} max={40000} onChange={(v) => set({ days: Math.max(0, Math.round(v ?? 0)) })} />
            </div>
          )}
          <NumberField label={t.excluded} hint={t.excludedHint} value={s.excluded} min={0} max={40000} onChange={(v) => set({ excluded: Math.max(0, Math.round(v ?? 0)) })} />
          <Stats>
            <Stat label={t.dayCount} value={nf(days)} />
            <Stat label={t.prayerCount} value={nf(total)} hint={fmt(t.perDayHint, { n: nf(prayers.length) })} />
          </Stats>
          <Button type="button" variant="primary" disabled={!total} onClick={() => save(Object.fromEntries(PRAYERS.flatMap((p) => [[p, prayers.includes(p) ? days : 0], [`_${p}`, prayers.includes(p) ? days : 0]])) as Record<P, number>)}>
            {left ? t.restart : t.startTracking}
          </Button>
        </section>

        {left && (
          <section className="panel space-y-3" aria-label={t.tracker}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-text-primary">{t.tracker}</h2>
              <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={() => save(null)}>
                <RotateCcw size={15} aria-hidden="true" />
                {t.clear}
              </Button>
            </div>
            <Stats>
              <Stat label={t.remaining} value={nf(remaining)} hint={start ? fmt(t.donePct, { p: nf(Math.round(((start - remaining) / start) * 100)) }) : undefined} />
              <Stat label={t.finish} value={finish ? dateLabel(finish, lang, "medium") : "-"} hint={fmt(t.atPace, { n: nf(s.perDay) })} />
            </Stats>
            <div className="h-2 overflow-hidden rounded-full bg-surface-section" aria-hidden="true">
              <div className="h-full bg-brand-primary transition-[width]" style={{ width: `${start ? ((start - remaining) / start) * 100 : 0}%` }} />
            </div>
            <ul className="divide-y divide-border">
              {prayers.map((p) => (
                <li key={p} className="flex items-center justify-between gap-2 py-2">
                  <span className="text-sm font-medium text-text-primary">{t[p]}</span>
                  <span className="flex items-center gap-2">
                    <Button type="button" size="sm" variant="ghost" aria-label={fmt(t.undoOne, { p: t[p] })} onClick={() => save({ ...left, [p]: (left[p] ?? 0) + 1 })}>
                      <Plus size={15} aria-hidden="true" />
                    </Button>
                    <span className="min-w-16 text-center tabular-nums text-text-primary" aria-live="polite">
                      {nf(left[p] ?? 0)}
                    </span>
                    <Button type="button" size="sm" variant="primary" className="gap-1" disabled={!left[p]} onClick={() => save({ ...left, [p]: Math.max(0, (left[p] ?? 0) - 1) })}>
                      <Minus size={15} aria-hidden="true" />
                      {t.prayedOne}
                    </Button>
                  </span>
                </li>
              ))}
            </ul>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => save(Object.fromEntries(Object.entries(left).map(([k, v]) => [k, k.startsWith("_") || !prayers.includes(k as P) ? v : Math.max(0, v - 1)])) as Record<P, number>)}
            >
              {t.prayedDay}
            </Button>
          </section>
        )}
        <Note icon={<Info size={15} />}>{t.note}</Note>
        <Note icon={<Scale size={15} />}>{t.scholarNote}</Note>
      </div>
      <SettingsPanel title={t.settings} reset={t.reset} changed={changed} onReset={reset} footer={t.privacy}>
        <Group title={t.prayersGroup}>
          <Toggle label={t.witrToggle} hint={t.witrHint} v={s.witr} set={(v) => set({ witr: v })} />
        </Group>
        <Group title={t.pace}>
          <NumberField label={t.perDayLabel} hint={t.perDayLabelHint} value={s.perDay} min={1} max={50} onChange={(v) => set({ perDay: Math.max(1, Math.round(v ?? 1)) })} />
        </Group>
      </SettingsPanel>
    </div>
  );
}
