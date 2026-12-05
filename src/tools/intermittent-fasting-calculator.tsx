"use client";
import { useEffect, useMemo, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { TimePicker } from "@/components/ui/DatePicker";
import { cn } from "@/lib/utils";
import { Check, Controls, CopyButton, Stat, Stats, fmt, type ToolProps } from "./kit";

type Proto = "14:10" | "16:8" | "18:6" | "20:4" | "omad" | "5:2" | "custom";
const EAT: Record<Exclude<Proto, "custom" | "5:2">, number> = { "14:10": 10, "16:8": 8, "18:6": 6, "20:4": 4, omad: 1 };
const DAYS = [1, 2, 3, 4, 5, 6, 0]; // Monday first

const toMin = (hhmm: string) => {
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm);
  return m ? (Number(m[1]) % 24) * 60 + Number(m[2]) : 12 * 60;
};

export default function IntermittentFastingCalculator({ t, c }: ToolProps) {
  const [proto, setProto] = useState<Proto>("16:8");
  const [first, setFirst] = useState("12:00");
  const [custom, setCustom] = useState(8);
  const [fastDays, setFastDays] = useState<number[]>([1, 4]);
  const [kcal, setKcal] = useState("500");
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const id = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(id);
  }, []);

  const eatH = proto === "custom" ? custom : proto === "5:2" ? 24 : EAT[proto];
  const start = toMin(first);
  const end = (start + eatH * 60) % 1440;
  const time = (min: number) => new Date(2000, 0, 1, Math.floor(min / 60) % 24, min % 60).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const dayName = (d: number) => new Date(2024, 0, 7 + d).toLocaleDateString(undefined, { weekday: "long" });

  const status = useMemo(() => {
    if (!now || proto === "5:2") return null;
    const m = now.getHours() * 60 + now.getMinutes();
    const inWin = end > start ? m >= start && m < end : m >= start || m < end;
    const next = inWin ? end : start;
    const left = (next - m + 1440) % 1440 || 1440;
    return { inWin, left };
  }, [now, start, end, proto]);
  const hm = (min: number) => fmt(t.hm, { h: Math.floor(min / 60), m: min % 60 });

  const toggleDay = (d: number) => setFastDays((xs) => (xs.includes(d) ? xs.filter((x) => x !== d) : xs.length >= 2 ? [xs[1], d] : [...xs, d]));
  const summary =
    proto === "5:2"
      ? fmt(t.summary52, { d: fastDays.map(dayName).join(", ") || "-", k: kcal })
      : DAYS.map((d) => `${dayName(d)}: ${t.eat} ${time(start)} - ${time(end)}`).join("\n");

  return (
    <div className="space-y-4">
      <Controls>
        <Select
          label={t.protocol}
          value={proto}
          onChange={(v) => setProto(v as Proto)}
          containerClassName="w-full sm:w-64"
          options={(["14:10", "16:8", "18:6", "20:4", "omad", "5:2", "custom"] as Proto[]).map((p) => ({ value: p, label: t[`p${p.replace(":", "")}`] }))}
        />
        {proto !== "5:2" && <TimePicker label={t.firstMeal} value={first} onChange={setFirst} step={15} className="w-full sm:w-44" />}
        {proto === "custom" && (
          <div className="w-full sm:w-64">
            <Slider label={t.eatHours} min={1} max={14} step={1} value={custom} onChange={setCustom} formatValue={(v) => `${v} h`} />
          </div>
        )}
        {proto === "5:2" && (
          <>
            <div className="basis-full">
              <span className="label">{t.fastDays}</span>
              <div className="flex flex-wrap gap-x-4">
                {DAYS.map((d) => (
                  <Check key={d} label={dayName(d)} v={fastDays.includes(d)} set={() => toggleDay(d)} />
                ))}
              </div>
            </div>
            <Select label={t.kcal} value={kcal} onChange={setKcal} containerClassName="w-full sm:w-56" options={[{ value: "500", label: t.kcal500 }, { value: "600", label: t.kcal600 }]} />
          </>
        )}
        <p className="basis-full text-xs text-text-tertiary">{t[`h${proto.replace(":", "")}`]}</p>
      </Controls>

      {proto !== "5:2" ? (
        <Stats>
          <Stat label={t.window} value={`${time(start)} - ${time(end)}`} hint={fmt(t.windowHint, { h: eatH })} live />
          <Stat label={t.fastFrom} value={time(end)} hint={fmt(t.fastHint, { h: 24 - eatH, t: time(start) })} />
          {status && <Stat label={status.inWin ? t.nowEating : t.nowFasting} value={hm(status.left)} hint={status.inWin ? t.untilFast : t.untilEat} live />}
        </Stats>
      ) : (
        <Stats>
          <Stat label={t.fastDaysStat} value={fastDays.length ? fastDays.map((d) => dayName(d)).join(", ") : "-"} hint={fastDays.length < 2 ? t.pickTwo : t.notInRow} />
          <Stat label={t.kcalStat} value={`${kcal} kcal`} hint={t.kcalHint} />
          <Stat label={t.normalDays} value="5" hint={t.normalHint} />
        </Stats>
      )}

      <div className="panel" aria-label={t.week} role="group">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-sm font-medium text-text-primary">{t.week}</span>
          <div className="flex items-center gap-3 text-xs text-text-secondary">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-brand-primary" aria-hidden="true" />
              {t.eat}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-surface-section ring-1 ring-border" aria-hidden="true" />
              {t.fast}
            </span>
            <CopyButton text={summary} c={c} />
          </div>
        </div>
        <div className="space-y-2" dir="ltr">
          {DAYS.map((d) => {
            const fastDay = proto === "5:2" && fastDays.includes(d);
            const segs: [number, number][] = proto === "5:2" ? (fastDay ? [] : [[0, 1440]]) : end > start ? [[start, end]] : [[start, 1440], [0, end]];
            return (
              <div key={d} className="grid grid-cols-[5.5rem_1fr] items-center gap-2 text-xs sm:grid-cols-[7rem_1fr]">
                <span className="truncate text-text-secondary">{dayName(d)}</span>
                <div className={cn("relative h-5 overflow-hidden rounded-md bg-surface-section ring-1 ring-border", fastDay && "bg-semantic-warning/15")}>
                  {segs.map(([a, b], i) => (
                    <div key={i} className="absolute inset-y-0 bg-brand-primary" style={{ insetInlineStart: `${(a / 1440) * 100}%`, width: `${((b - a) / 1440) * 100}%` }} />
                  ))}
                  {fastDay && <span className="absolute inset-0 flex items-center justify-center text-[11px] text-text-secondary">{fmt(t.fastDayBar, { k: kcal })}</span>}
                </div>
              </div>
            );
          })}
          <div className="grid grid-cols-[5.5rem_1fr] gap-2 text-[11px] text-text-tertiary sm:grid-cols-[7rem_1fr]">
            <span />
            <div className="flex justify-between">
              {[0, 6, 12, 18, 24].map((h) => (
                <span key={h}>{h}:00</span>
              ))}
            </div>
          </div>
        </div>
      </div>
      <p className="text-sm text-text-tertiary">{t.note}</p>
    </div>
  );
}
