"use client";
import { DatePicker } from "@/components/ui/DatePicker";
import { useState } from "react";
import { IconButton } from "@/components/ui/IconButton";
import { ChevronLeft, ChevronRight } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Controls, Field, Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
import { DAY, fromInput, toInput, today } from "./dates";
import { Disclaimer, FormulaNote, NumIn, Table } from "./_health/ui";

const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const key = (d: Date) => toInput(d);
const short = (d: Date) => d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
const COL = { period: "#f87171", fertile: "#6ee7b7", ovulation: "#10b981" } as const;
type Kind = keyof typeof COL;

export default function OvulationCalculator({ t }: ToolProps) {
  const [lmp, setLmp] = useState(() => toInput(addDays(today(), -10)));
  const [cycle, setCycle] = useState<number | null>(28);
  const [period, setPeriod] = useState<number | null>(5);
  const [luteal, setLuteal] = useState<number | null>(14);
  const [view, setView] = useState(() => {
    const n = today();
    return new Date(n.getFullYear(), n.getMonth(), 1);
  });

  const start = fromInput(lmp);
  const cyc = Math.round(cycle ?? 0),
    per = Math.round(period ?? 0),
    lut = Math.round(luteal ?? 0);
  const ok = !!start && cyc >= 20 && cyc <= 45 && per >= 1 && per <= 10 && lut >= 9 && lut <= 18 && lut < cyc;

  const cycles = ok
    ? Array.from({ length: 13 }, (_, i) => {
        const s = addDays(start!, i * cyc);
        const next = addDays(s, cyc);
        const ov = addDays(next, -lut);
        return { s, pEnd: addDays(s, per - 1), fStart: addDays(ov, -5), fEnd: addDays(ov, 1), ov, next, test: addDays(next, 0) };
      })
    : [];
  const marks = new Map<string, Kind>();
  for (const c of cycles) {
    for (let d = 0; d < per; d++) marks.set(key(addDays(c.s, d)), "period");
    for (let d = -5; d <= 1; d++) if (d !== 0) marks.set(key(addDays(c.ov, d)), "fertile");
    marks.set(key(c.ov), "ovulation");
  }
  const now = today();
  const upcoming = cycles.find((c) => c.fEnd >= now) ?? cycles[0];
  const cur = cycles.find((c) => c.s <= now && now < c.next);
  const cycleDay = cur ? Math.round((now.getTime() - cur.s.getTime()) / DAY) + 1 : null;

  // Calendar grid for the visible month (weeks start on Monday).
  const first = view;
  const lead = (first.getDay() + 6) % 7;
  const daysIn = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const cells = Array.from({ length: Math.ceil((lead + daysIn) / 7) * 7 }, (_, i) => (i < lead || i >= lead + daysIn ? null : new Date(first.getFullYear(), first.getMonth(), i - lead + 1)));
  const wd = Array.from({ length: 7 }, (_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(undefined, { weekday: "short" }));

  return (
    <div className="space-y-4">
      <Controls>
        <Field label={t.lmp} className="w-full sm:w-48">
          <DatePicker value={lmp} onChange={setLmp} aria-label={t.lmp} />
        </Field>
        <NumIn label={t.cycle} value={cycle} onChange={setCycle} decimals={0} suffix={t.days} hint={t.cycleHint} className="w-[calc(50%-0.5rem)] sm:w-36" />
        <NumIn label={t.period} value={period} onChange={setPeriod} decimals={0} suffix={t.days} className="w-[calc(50%-0.5rem)] sm:w-36" />
        <NumIn label={t.luteal} value={luteal} onChange={setLuteal} decimals={0} suffix={t.days} hint={t.lutealHint} className="w-[calc(50%-0.5rem)] sm:w-36" />
      </Controls>
      {ok && upcoming ? (
        <>
          <Stats>
            <Stat label={t.fertile} value={<span className="text-xl">{`${short(upcoming.fStart)} - ${short(upcoming.fEnd)}`}</span>} hint={t.fertileHint} live />
            <Stat label={t.ovulation} value={<span className="text-xl">{short(upcoming.ov)}</span>} hint={t.ovulationHint} />
            <Stat label={t.nextPeriod} value={<span className="text-xl">{short(upcoming.next)}</span>} hint={fmt(t.testHint, { d: short(upcoming.next) })} />
            <Stat label={t.cycleDay} value={cycleDay ?? "-"} hint={cycleDay ? fmt(t.ofDays, { n: cyc }) : t.notInRange} />
          </Stats>
          <Panel className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <IconButton label={t.prev} onClick={() => setView(new Date(view.getFullYear(), view.getMonth() - 1, 1))}>
                <ChevronLeft size={18} className="rtl:rotate-180" />
              </IconButton>
              <p className="font-medium text-text-primary">{view.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</p>
              <IconButton label={t.next} onClick={() => setView(new Date(view.getFullYear(), view.getMonth() + 1, 1))}>
                <ChevronRight size={18} className="rtl:rotate-180" />
              </IconButton>
            </div>
            <div className="grid grid-cols-7 gap-1 text-center text-xs">
              {wd.map((d) => (
                <div key={d} className="py-1 text-text-tertiary">
                  {d}
                </div>
              ))}
              {cells.map((d, i) => {
                if (!d) return <div key={i} />;
                const k = marks.get(key(d));
                const isToday = key(d) === key(now);
                return (
                  <div
                    key={i}
                    title={k ? t["k_" + k] : undefined}
                    className={cn("grid aspect-square place-items-center rounded-lg text-sm tabular-nums", k ? "font-medium text-black" : "text-text-primary", isToday && "ring-2 ring-brand-primary")}
                    style={k ? { background: COL[k] } : undefined}
                  >
                    {d.getDate()}
                  </div>
                );
              })}
            </div>
            <div className="flex flex-wrap gap-4 text-xs text-text-secondary">
              {(Object.keys(COL) as Kind[]).map((k) => (
                <span key={k} className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm" style={{ background: COL[k] }} aria-hidden="true" />
                  {t["k_" + k]}
                </span>
              ))}
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm ring-2 ring-brand-primary" aria-hidden="true" />
                {t.today}
              </span>
            </div>
          </Panel>
          <Table
            caption={t.upcoming}
            head={[t.periodStart, t.fertile, t.ovulation, t.nextPeriod]}
            hl={cycles.indexOf(upcoming)}
            rows={cycles.map((c) => [<span key="a" dir="ltr">{short(c.s)}</span>, <span key="b" dir="ltr">{`${short(c.fStart)} - ${short(c.fEnd)}`}</span>, <span key="c" dir="ltr">{short(c.ov)}</span>, <span key="d" dir="ltr">{short(c.next)}</span>])}
          />
          <FormulaNote title={t.formulasTitle} lines={[t.f1, t.f2, t.f3]} />
          <Disclaimer t={t} />
        </>
      ) : (
        <p className="text-sm text-text-tertiary">{t.enterValues}</p>
      )}
    </div>
  );
}
