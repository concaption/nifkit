"use client";
import { useState } from "react";
import { DatePicker } from "@/components/ui/DatePicker";
import { Controls, Field, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { DAY, fromInput, toInput, today } from "./dates";
import { Disclaimer, FormulaNote, Headline, NumIn, Table } from "./_health/ui";

type Method = "lmp" | "conception" | "ivf" | "ultrasound";

const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const diffDays = (a: Date, b: Date) => Math.round((b.getTime() - a.getTime()) / DAY);
const long = (d: Date) => d.toLocaleDateString(undefined, { weekday: "short", year: "numeric", month: "long", day: "numeric" });
const short = (d: Date) => d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });

// Milestones in days of gestation (from LMP).
const MILES: [string, number, number?][] = [
  ["mHeartbeat", 42, 49],
  ["mFirstScan", 70, 97],
  ["mEndT1", 97],
  ["mAnatomy", 126, 154],
  ["mViability", 168],
  ["mGlucose", 168, 196],
  ["mT3", 196],
  ["mEarlyTerm", 259],
  ["mFullTerm", 273],
  ["mDue", 280],
  ["mLateTerm", 287],
  ["mPostTerm", 294],
];

export default function PregnancyDueDate({ t, c }: ToolProps) {
  const [method, setMethod] = useState<Method>("lmp");
  const [date, setDate] = useState(() => toInput(addDays(today(), -70)));
  const [cycle, setCycle] = useState<number | null>(28);
  const [embryo, setEmbryo] = useState<"3" | "5">("5");
  const [usWeeks, setUsWeeks] = useState<number | null>(12);
  const [usDays, setUsDays] = useState<number | null>(0);

  const d = fromInput(date);
  let lmp: Date | null = null;
  if (d) {
    if (method === "lmp") lmp = addDays(d, (Math.round(cycle ?? 28) || 28) - 28);
    else if (method === "conception") lmp = addDays(d, -14);
    else if (method === "ivf") lmp = addDays(d, -(14 + Number(embryo)));
    else lmp = addDays(d, -((usWeeks ?? 0) * 7 + (usDays ?? 0)));
  }
  const cyc = Math.round(cycle ?? 28);
  const ok = lmp !== null && (method !== "lmp" || (cyc >= 20 && cyc <= 45)) && (method !== "ultrasound" || ((usWeeks ?? 0) * 7 + (usDays ?? 0) > 0 && (usWeeks ?? 0) <= 42));
  const due = lmp ? addDays(lmp, 280) : null;
  const now = today();
  const ga = lmp ? diffDays(lmp, now) : 0;
  const wk = Math.floor(ga / 7),
    dd = ga % 7;
  const tri = ga < 98 ? 1 : ga < 196 ? 2 : 3;
  const left = due ? diffDays(now, due) : 0;
  const pct = Math.max(0, Math.min(100, (ga / 280) * 100));
  const inRange = ga >= 0 && ga <= 300;

  return (
    <div className="space-y-4">
      <Controls>
        <Field label={t.method} className="w-full sm:w-auto">
          <Segmented size="field"
            value={method}
            onChange={setMethod}
            label={t.method}
            options={[
              { value: "lmp", label: t.lmp },
              { value: "conception", label: t.conception },
              { value: "ivf", label: t.ivf },
              { value: "ultrasound", label: t.ultrasound },
            ]}
          />
        </Field>
        <DatePicker label={t[method + "Date"]} value={date} onChange={setDate} className="w-full sm:w-48" />
        {method === "lmp" && <NumIn label={t.cycle} value={cycle} onChange={setCycle} decimals={0} suffix={t.days} hint={t.cycleHint} className="w-[calc(50%-0.5rem)] sm:w-40" />}
        {method === "ivf" && (
          <Field label={t.embryo} className="w-full sm:w-auto">
            <Segmented size="field" value={embryo} onChange={setEmbryo} label={t.embryo} options={[{ value: "3", label: t.day3 }, { value: "5", label: t.day5 }]} />
          </Field>
        )}
        {method === "ultrasound" && (
          <>
            <NumIn label={t.usWeeks} value={usWeeks} onChange={setUsWeeks} decimals={0} suffix={t.weeks} className="w-[calc(50%-0.5rem)] sm:w-32" />
            <NumIn label={t.usDays} value={usDays} onChange={setUsDays} decimals={0} suffix={t.days} className="w-[calc(50%-0.5rem)] sm:w-32" />
          </>
        )}
      </Controls>
      {ok && due && lmp ? (
        <>
          <Headline label={t.dueDate} value={long(due)} sub={fmt(t.dueSub, { a: short(addDays(due, -14)), b: short(addDays(due, 14)) })} copy={toInput(due)} c={c} />
          {inRange ? (
            <>
              <Stats>
                <Stat label={t.howFar} value={fmt(t.wd, { w: wk, d: dd })} hint={fmt(t.month, { m: Math.min(9, Math.floor(ga / 30.4) + 1) })} />
                <Stat label={t.trimester} value={t["t" + tri]} />
                <Stat label={left >= 0 ? t.daysLeft : t.daysPast} value={Math.abs(left)} hint={fmt(t.weeksLeft, { w: (Math.abs(left) / 7).toFixed(1) })} />
                <Stat label={t.conceived} value={short(addDays(lmp, 14))} hint={t.conceivedHint} />
              </Stats>
              <Panel className="space-y-2">
                <div className="flex h-3 overflow-hidden rounded-full bg-surface-section" dir="ltr">
                  <div className="h-full bg-brand-primary transition-[width] duration-300" style={{ width: `${pct}%` }} />
                </div>
                <div className="grid grid-cols-3 text-xs text-text-tertiary">
                  <span>{t.t1}</span>
                  <span className="text-center">{t.t2}</span>
                  <span className="text-end">{t.t3}</span>
                </div>
              </Panel>
            </>
          ) : (
            <p className="text-sm text-text-tertiary">{ga < 0 ? t.future : t.past}</p>
          )}
          <Table
            caption={t.timeline}
            head={[t.milestone, t.weekCol, t.dateCol]}
            hl={MILES.findIndex(([, a, b]) => ga >= a && ga <= (b ?? a + 6))}
            rows={MILES.map(([k, a, b]) => [
              t[k],
              <span key="w" dir="ltr">{b ? `${Math.floor(a / 7)}-${Math.floor(b / 7)}` : `${Math.floor(a / 7)}+${a % 7}`}</span>,
              <span key="d" dir="ltr">{b ? `${short(addDays(lmp!, a))} - ${short(addDays(lmp!, b))}` : short(addDays(lmp!, a))}</span>,
            ])}
          />
          <FormulaNote title={t.formulasTitle} lines={[t.f1, t.f2, t.f3, t.f4]} />
          <Disclaimer t={t} />
        </>
      ) : (
        <p className="text-sm text-text-tertiary">{t.enterValues}</p>
      )}
    </div>
  );
}
