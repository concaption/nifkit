"use client";
import { useMemo, useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { DatePicker } from "@/components/ui/DatePicker";
import { Check, Controls, DownloadButton, MoreOptions, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { toCsv } from "./csv";
import { ics, ymd } from "./_outreach/records";
import { Table } from "./_outreach/ui";

type Row = { day: number; date: Date; phase: "warm" | "ramp" | "full"; warm: number; cold: number };

const today = () => ymd(new Date());

function ease(p: number, curve: string) {
  const x = Math.min(1, Math.max(0, p));
  return curve === "slow" ? x * x : curve === "fast" ? Math.sqrt(x) : x;
}

export default function WarmupScheduleGenerator({ t, c }: ToolProps) {
  const [mailboxes, setMailboxes] = useState<number | null>(10);
  const [start, setStart] = useState(today);
  const [warmDays, setWarmDays] = useState<number | null>(14);
  const [warmStart, setWarmStart] = useState<number | null>(5);
  const [warmPeak, setWarmPeak] = useState<number | null>(30);
  const [warmKeep, setWarmKeep] = useState<number | null>(15);
  const [coldStart, setColdStart] = useState<number | null>(5);
  const [coldTarget, setColdTarget] = useState<number | null>(30);
  const [rampDays, setRampDays] = useState<number | null>(14);
  const [fullDays, setFullDays] = useState<number | null>(7);
  const [skipWeekends, setSkipWeekends] = useState(true);
  const [curve, setCurve] = useState<"linear" | "slow" | "fast">("linear");

  const rows = useMemo(() => {
    const out: Row[] = [];
    const [y, m, d] = start.split("-").map(Number);
    const date = new Date(y || 2026, (m || 1) - 1, d || 1);
    const W = Math.max(1, warmDays ?? 1);
    const R = Math.max(1, rampDays ?? 1);
    const F = Math.max(0, fullDays ?? 0);
    const total = Math.min(365, W + R + F);
    let day = 0;
    let guard = 0;
    while (day < total && guard++ < 800) {
      const dow = date.getDay();
      if (!(skipWeekends && (dow === 0 || dow === 6))) {
        day++;
        let row: Row;
        if (day <= W) {
          const p = W === 1 ? 1 : (day - 1) / (W - 1);
          row = { day, date: new Date(date), phase: "warm", warm: Math.round((warmStart ?? 0) + ((warmPeak ?? 0) - (warmStart ?? 0)) * ease(p, curve)), cold: 0 };
        } else if (day <= W + R) {
          const i = day - W;
          const p = R === 1 ? 1 : (i - 1) / (R - 1);
          row = { day, date: new Date(date), phase: "ramp", warm: warmKeep ?? 0, cold: Math.round((coldStart ?? 0) + ((coldTarget ?? 0) - (coldStart ?? 0)) * ease(p, curve)) };
        } else row = { day, date: new Date(date), phase: "full", warm: warmKeep ?? 0, cold: coldTarget ?? 0 };
        out.push(row);
      }
      date.setDate(date.getDate() + 1);
    }
    return out;
  }, [start, warmDays, warmStart, warmPeak, warmKeep, coldStart, coldTarget, rampDays, fullDays, skipWeekends, curve]);

  const mb = Math.max(1, mailboxes ?? 1);
  const dateFmt = useMemo(() => new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" }), []);
  const max = Math.max(1, ...rows.map((r) => r.warm + r.cold));
  const totalCold = rows.reduce((a, r) => a + r.cold * mb, 0);
  const firstCold = rows.find((r) => r.cold > 0);
  const fullFrom = rows.find((r) => r.phase === "full") ?? rows.at(-1);
  const phaseLabel = (p: Row["phase"]) => (p === "warm" ? t.phaseWarm : p === "ramp" ? t.phaseRamp : t.phaseFull);

  const csv = toCsv([
    [t.day, t.date, t.phase, t.warmPer, t.coldPer, t.totalPer, t.coldAll, t.totalAll],
    ...rows.map((r) => [r.day, ymd(r.date), phaseLabel(r.phase), r.warm, r.cold, r.warm + r.cold, r.cold * mb, (r.warm + r.cold) * mb]),
  ]);
  const cal = ics(
    t.calName,
    rows.map((r) => ({
      date: r.date,
      summary: fmt(t.eventSummary, { day: r.day, warm: r.warm, cold: r.cold }),
      description: fmt(t.eventDesc, { phase: phaseLabel(r.phase), mb, coldAll: r.cold * mb, all: (r.warm + r.cold) * mb }),
    })),
  );

  return (
    <div className="space-y-4">
      <Controls>
        <NumberField className="w-full sm:w-36" label={t.mailboxes} value={mailboxes} onChange={setMailboxes} min={1} max={10000} />
        <DatePicker label={t.start} value={start} onChange={setStart} className="w-full sm:w-44" />
        <NumberField className="w-full sm:w-40" label={t.warmDays} value={warmDays} onChange={setWarmDays} min={1} max={90} suffix={t.daysUnit} />
        <NumberField className="w-full sm:w-40" label={t.coldTarget} value={coldTarget} onChange={setColdTarget} min={1} max={200} hint={t.perMailboxDay} />
        <NumberField className="w-full sm:w-40" label={t.rampDays} value={rampDays} onChange={setRampDays} min={1} max={90} suffix={t.daysUnit} />
        <Check v={skipWeekends} set={setSkipWeekends} label={t.skipWeekends} />
        <MoreOptions c={c} className="w-full">
          <NumberField className="w-full sm:w-40" label={t.warmStart} value={warmStart} onChange={setWarmStart} min={0} max={200} />
          <NumberField className="w-full sm:w-40" label={t.warmPeak} value={warmPeak} onChange={setWarmPeak} min={0} max={200} />
          <NumberField className="w-full sm:w-40" label={t.warmKeep} value={warmKeep} onChange={setWarmKeep} min={0} max={200} />
          <NumberField className="w-full sm:w-40" label={t.coldStart} value={coldStart} onChange={setColdStart} min={0} max={200} />
          <NumberField className="w-full sm:w-40" label={t.fullDays} value={fullDays} onChange={setFullDays} min={0} max={180} suffix={t.daysUnit} />
          <Segmented
            label={t.curve}
            showLabel
            value={curve}
            onChange={setCurve}
            options={[
              { value: "slow", label: t.slow },
              { value: "linear", label: t.linear },
              { value: "fast", label: t.fast },
            ]}
          />
        </MoreOptions>
      </Controls>

      <Stats>
        <Stat label={t.firstCold} value={firstCold ? dateFmt.format(firstCold.date) : "-"} hint={firstCold ? fmt(t.dayN, { n: firstCold.day }) : undefined} />
        <Stat label={t.fullVolume} value={fullFrom ? dateFmt.format(fullFrom.date) : "-"} hint={fmt(t.perDayAll, { n: ((coldTarget ?? 0) * mb).toLocaleString() })} />
        <Stat label={t.coldTotal} value={totalCold.toLocaleString()} />
        <Stat label={t.length} value={fmt(t.dayCount, { n: rows.length })} />
      </Stats>

      <Panel className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-text-primary">{t.schedule}</h3>
          <div className="flex flex-wrap gap-2">
            <DownloadButton data={csv} filename={`warmup-schedule-${start}.csv`} type="text/csv" c={c} label="CSV" />
            <DownloadButton data={cal} filename={`warmup-schedule-${start}.ics`} type="text/calendar" c={c} label={t.ics} />
          </div>
        </div>
        <div className="flex h-24 items-end gap-px" aria-hidden="true">
          {rows.map((r) => (
            <div key={r.day} className="flex min-w-0 flex-1 flex-col justify-end" title={`${r.day}: ${r.warm} + ${r.cold}`}>
              <div className="bg-brand-primary" style={{ height: `${(r.cold / max) * 96}px` }} />
              <div className="bg-brand-primary-light" style={{ height: `${(r.warm / max) * 96}px` }} />
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-4 text-xs text-text-secondary">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-brand-primary-light" />
            {t.warmPer}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-brand-primary" />
            {t.coldPer}
          </span>
        </div>
        <Table
          className="max-h-[28rem]"
          head={[t.day, t.date, t.phase, t.warmPer, t.coldPer, t.totalPer, t.coldAll]}
          rows={rows.map((r) => [r.day, dateFmt.format(r.date), phaseLabel(r.phase), r.warm, r.cold, r.warm + r.cold, (r.cold * mb).toLocaleString()])}
        />
      </Panel>
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
