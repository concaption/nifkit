"use client";
import { DatePicker } from "@/components/ui/DatePicker";
import { useState } from "react";
import { ErrorText, Field, Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
import { DAY, fromInput, toInput, today, ymd } from "./dates";

const weekday = (d: Date) => d.toLocaleDateString(undefined, { weekday: "long" });

export default function AgeCalculator({ t }: ToolProps) {
  const [dob, setDob] = useState("1995-06-15");
  const [at, setAt] = useState(toInput(today()));
  const a = fromInput(dob),
    b = fromInput(at);
  const ok = !!a && !!b && a <= b;
  const r = ok ? ymd(a, b) : null;
  // Calendar days, immune to DST shifts.
  const days = ok ? Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / DAY) : 0;
  let next: Date | null = null;
  if (ok) {
    next = new Date(b.getFullYear(), a.getMonth(), a.getDate());
    // Feb 29 birthdays fall on Mar 1 in common years (Date rolls over).
    if (next < b) next = new Date(b.getFullYear() + 1, a.getMonth(), a.getDate());
  }
  const toNext = next && b ? Math.round((Date.UTC(next.getFullYear(), next.getMonth(), next.getDate()) - Date.UTC(b.getFullYear(), b.getMonth(), b.getDate())) / DAY) : 0;
  const turning = next && a ? next.getFullYear() - a.getFullYear() : 0;
  return (
    <div className="space-y-4">
      <Panel className="grid gap-4 sm:grid-cols-2">
        <Field label={t.birthDate} htmlFor="age-dob">
          <DatePicker id="age-dob" value={dob} onChange={setDob} />
        </Field>
        <Field label={t.ageAt} htmlFor="age-at">
          <DatePicker id="age-at" value={at} onChange={setAt} />
        </Field>
      </Panel>
      <ErrorText msg={a && b && a > b ? t.afterError : null} />
      {r && a && next && (
        <>
          <Panel className="border-brand-primary/30 bg-brand-primary-light/30">
            <div className="text-[26px] font-semibold leading-9 tracking-tight text-text-primary">{fmt(t.result, { y: r.y, m: r.m, d: r.d })}</div>
            <div className="mt-1 text-sm text-text-secondary">{fmt(t.bornOn, { day: weekday(a) })}</div>
            <div className="mt-3 text-sm text-text-primary">
              <span className="font-medium">
                {t.nextBirthday}: {toNext === 0 ? t.today : fmt(t.inDays, { n: toNext.toLocaleString() })}
              </span>
              <span className="text-text-secondary"> · {fmt(t.turning, { n: turning, day: weekday(next) })}</span>
            </div>
          </Panel>
          <Stats>
            <Stat label={t.totalMonths} value={(r.y * 12 + r.m).toLocaleString()} />
            <Stat label={t.totalWeeks} value={Math.floor(days / 7).toLocaleString()} />
            <Stat label={t.totalDays} value={days.toLocaleString()} />
            <Stat label={t.totalHours} value={(days * 24).toLocaleString()} />
          </Stats>
        </>
      )}
    </div>
  );
}
