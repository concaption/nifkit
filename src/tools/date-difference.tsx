"use client";
import { DatePicker } from "@/components/ui/DatePicker";
import { useState } from "react";
import { Check, Field, Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
import { DAY, fromInput, toInput, today, ymd } from "./dates";

const utc = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());

/** Weekdays (Mon-Fri) in [s, e), computed in O(1). */
function weekdays(s: Date, e: Date) {
  const total = Math.round((utc(e) - utc(s)) / DAY);
  const full = Math.floor(total / 7);
  let n = full * 5;
  const start = s.getDay();
  for (let i = 0; i < total % 7; i++) {
    const w = (start + i) % 7;
    if (w !== 0 && w !== 6) n++;
  }
  return n;
}

export default function DateDifference({ t }: ToolProps) {
  const t0 = today();
  const [a, setA] = useState(toInput(t0));
  const [b, setB] = useState(toInput(new Date(t0.getFullYear(), 11, 31)));
  const [incl, setIncl] = useState(false);
  const A = fromInput(a),
    B = fromInput(b);
  const valid = !!A && !!B;
  const [s, e] = valid ? (A <= B ? [A, B] : [B, A]) : [t0, t0];
  const endX = new Date(e.getFullYear(), e.getMonth(), e.getDate() + (incl ? 1 : 0));
  const days = Math.round((utc(endX) - utc(s)) / DAY);
  const work = weekdays(s, endX);
  const r = ymd(s, endX);
  return (
    <div className="space-y-4">
      <Panel className="grid items-end gap-4 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
        <Field label={t.start} htmlFor="dd-start">
          <DatePicker id="dd-start" value={a} onChange={setA} />
        </Field>
        <Field label={t.end} htmlFor="dd-end">
          <DatePicker id="dd-end" value={b} onChange={setB} />
        </Field>
        <Check label={t.includeEnd} v={incl} set={setIncl} />
      </Panel>
      {valid && (
        <>
          <Panel className="border-brand-primary/30 bg-brand-primary-light/30">
            <div className="text-[26px] font-semibold leading-9 tracking-tight text-text-primary">{fmt(t.result, { y: r.y, m: r.m, d: r.d })}</div>
            {A > B && <div className="mt-1 text-sm text-text-secondary">{t.reversed}</div>}
          </Panel>
          <Stats>
            <Stat label={t.days} value={days.toLocaleString()} />
            <Stat label={t.weeks} value={`${Math.floor(days / 7).toLocaleString()} + ${days % 7}`} hint={t.weeksHint} />
            <Stat label={t.workdays} value={work.toLocaleString()} hint={t.workdaysHint} />
            <Stat label={t.weekendDays} value={(days - work).toLocaleString()} />
            <Stat label={t.hours} value={(days * 24).toLocaleString()} />
            <Stat label={t.minutes} value={(days * 1440).toLocaleString()} />
          </Stats>
        </>
      )}
    </div>
  );
}
