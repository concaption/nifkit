"use client";
import { useEffect, useState } from "react";
import { TimePicker } from "@/components/ui/DatePicker";
import { cn } from "@/lib/utils";
import { Controls, Field, Segmented, fmt, type ToolProps } from "./kit";
import { Disclaimer, FormulaNote, NumIn, Table } from "./_health/ui";

type Mode = "wake" | "bed" | "now";
const AGES: [string, string][] = [
  ["newborn", "14-17"],
  ["infant", "12-15"],
  ["toddler", "11-14"],
  ["preschool", "10-13"],
  ["school", "9-11"],
  ["teen", "8-10"],
  ["adult", "7-9"],
  ["older", "7-8"],
];

const fmtTime = (d: Date) => d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

export default function SleepCalculator({ t }: ToolProps) {
  const [mode, setMode] = useState<Mode>("wake");
  const [time, setTime] = useState("07:00");
  const [latency, setLatency] = useState<number | null>(15);
  const [cycleLen, setCycleLen] = useState<number | null>(90);
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(id);
  }, []);

  const lat = Math.max(0, Math.round(latency ?? 15));
  const cl = Math.round(cycleLen ?? 90);
  const ok = cl >= 60 && cl <= 120 && (mode === "now" ? !!now : /^\d{2}:\d{2}$/.test(time));
  const [h, m] = time.split(":").map(Number);
  const base = new Date(2000, 0, 2, h || 0, m || 0);
  const ref = mode === "now" && now ? now : base;
  const counts = [6, 5, 4, 3];
  const results = counts.map((n) => {
    const ms = (n * cl + lat) * 60000;
    const at = mode === "wake" ? new Date(ref.getTime() - ms) : new Date(ref.getTime() + ms);
    return { n, at, hours: (n * cl) / 60 };
  });

  return (
    <div className="space-y-4">
      <Controls>
        <Field label={t.mode} className="w-full sm:w-auto">
          <Segmented size="field"
            value={mode}
            onChange={setMode}
            label={t.mode}
            options={[
              { value: "wake", label: t.wakeAt },
              { value: "bed", label: t.bedAt },
              { value: "now", label: t.sleepNow },
            ]}
          />
        </Field>
        {mode !== "now" && (
          <TimePicker label={mode === "wake" ? t.wakeTime : t.bedTime} value={time} onChange={setTime} className="w-[calc(50%-0.5rem)] sm:w-40" />
        )}
        <NumIn label={t.latency} value={latency} onChange={setLatency} decimals={0} suffix={t.min} hint={t.latencyHint} className="w-[calc(50%-0.5rem)] sm:w-40" />
        <NumIn label={t.cycle} value={cycleLen} onChange={setCycleLen} decimals={0} suffix={t.min} hint={t.cycleHint} className="w-[calc(50%-0.5rem)] sm:w-40" />
      </Controls>
      {ok ? (
        <>
          <p className="text-sm text-text-secondary" aria-live="polite">
            {mode === "wake" ? fmt(t.wakeIntro, { t: fmtTime(base) }) : mode === "bed" ? fmt(t.bedIntro, { t: fmtTime(base) }) : fmt(t.nowIntro, { t: fmtTime(ref) })}
          </p>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {results.map((r) => {
              const best = r.n >= 5;
              return (
                <div key={r.n} className={cn("panel text-center", best && "border-brand-primary/40 bg-brand-primary-light/40")}>
                  <p className="font-mono text-2xl font-semibold tabular-nums text-text-primary sm:text-3xl" dir="ltr">
                    {fmtTime(r.at)}
                  </p>
                  <p className="mt-1 text-sm text-text-secondary">{fmt(t.cyclesN, { n: r.n, h: r.hours.toLocaleString(undefined, { maximumFractionDigits: 1 }) })}</p>
                  {best && <p className="mt-1 text-xs font-medium text-brand-primary">{r.n === 6 ? t.ideal : t.good}</p>}
                </div>
              );
            })}
          </div>
          <Table caption={t.byAge} head={[t.ageGroup, t.hours]} hl={6} rows={AGES.map(([k, v]) => [t[k], <span key="v" dir="ltr">{`${v} h`}</span>])} />
          <FormulaNote title={t.formulasTitle} lines={[t.f1, t.f2]} />
          <Disclaimer t={t} />
        </>
      ) : (
        <p className="text-sm text-text-tertiary">{t.enterValues}</p>
      )}
    </div>
  );
}
