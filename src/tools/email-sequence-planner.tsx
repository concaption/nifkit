"use client";
import { DatePicker, TimePicker } from "@/components/ui/DatePicker";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "@/components/icons";
import { Check, Controls, CopyButton, DownloadButton, Field, Panel, PaneHeader, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { toCsv } from "./csv";

type Channel = "email" | "linkedin" | "call" | "task";
type Step = { id: number; name: string; delay: number; channel: Channel };

const DAY = 86_400_000;
const parse = (s: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : NaN;
};
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

let nextId = 100;
const PRESETS: Record<string, [string, number, Channel][]> = {
  classic: [["intro", 0, "email"], ["bump", 3, "email"], ["value", 4, "email"], ["breakup", 7, "email"]],
  short: [["intro", 0, "email"], ["bump", 2, "email"], ["breakup", 5, "email"]],
  multi: [["view", 0, "linkedin"], ["intro", 1, "email"], ["connect", 2, "linkedin"], ["bump", 3, "email"], ["call", 2, "call"], ["value", 4, "email"], ["breakup", 7, "email"]],
  long: [["intro", 0, "email"], ["bump", 3, "email"], ["case", 5, "email"], ["value", 7, "email"], ["question", 7, "email"], ["breakup", 10, "email"]],
};

export default function EmailSequencePlanner({ t, c }: ToolProps) {
  const mk = (preset: string): Step[] => PRESETS[preset].map(([k, delay, channel]) => ({ id: nextId++, name: t[`s_${k}`] ?? k, delay, channel }));
  const [steps, setSteps] = useState<Step[]>(() => mk("classic"));
  const [start, setStart] = useState(todayIso);
  const [time, setTime] = useState("09:30");
  const [business, setBusiness] = useState(true);
  const [weekend, setWeekend] = useState<"satsun" | "frisat">("satsun");
  const [holidays, setHolidays] = useState("");
  const [preset, setPreset] = useState("classic");

  const off = useMemo(() => new Set(holidays.split(/[\s,;]+/).map((x) => x.trim()).filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x))), [holidays]);
  const isOff = (ms: number) => {
    const d = new Date(ms).getUTCDay();
    const we = weekend === "satsun" ? d === 0 || d === 6 : d === 5 || d === 6;
    return (business && we) || off.has(iso(ms));
  };

  const plan = useMemo(() => {
    let cur = parse(start);
    if (Number.isNaN(cur)) return [];
    const out: { step: Step; ms: number; day: number }[] = [];
    const t0 = cur;
    steps.forEach((s, i) => {
      const n = Math.max(0, Math.round(s.delay));
      // The first step's delay counts calendar days from the start date; later delays count working days when asked.
      if (i === 0) cur += n * DAY;
      else if (business) {
        let left = n;
        while (left > 0) {
          cur += DAY;
          if (!isOff(cur)) left--;
        }
      } else cur += n * DAY;
      let guard = 0;
      while (isOff(cur) && guard++ < 30) cur += DAY;
      out.push({ step: s, ms: cur, day: Math.round((cur - t0) / DAY) + 1 });
    });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [steps, start, business, weekend, off]);

  const fmtDate = (ms: number) => new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(ms);
  const last = plan[plan.length - 1];
  let busDays = 0;
  if (plan.length) for (let d = plan[0].ms; d <= last.ms; d += DAY) if (!isOff(d) || !business) busDays++;
  const chLabel = (ch: Channel) => t[`ch_${ch}`];

  const set = (id: number, patch: Partial<Step>) => setSteps((ss) => ss.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  const move = (i: number, d: number) =>
    setSteps((ss) => {
      const n = [...ss];
      const [x] = n.splice(i, 1);
      n.splice(i + d, 0, x);
      return n;
    });

  const csv = toCsv([["step", "name", "channel", "day", "date", "time"], ...plan.map((p, i) => [i + 1, p.step.name, p.step.channel, p.day, iso(p.ms), time])]);
  const text = plan.map((p, i) => `${i + 1}. ${fmtDate(p.ms)} - ${p.step.name} (${chLabel(p.step.channel)})`).join("\n");
  const ics = useMemo(() => {
    const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
    const [hh, mm] = (time || "09:00").split(":");
    const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Nifkit//Sequence Planner//EN", "CALSCALE:GREGORIAN"];
    plan.forEach((p, i) => {
      const d = iso(p.ms).replace(/-/g, "");
      lines.push("BEGIN:VEVENT", `UID:seq-${d}-${i}@nifkit`, `DTSTAMP:${stamp}`, time ? `DTSTART:${d}T${hh}${mm}00` : `DTSTART;VALUE=DATE:${d}`, time ? `DURATION:PT15M` : `DURATION:P1D`, `SUMMARY:${`${i + 1}. ${p.step.name} (${chLabel(p.step.channel)})`.replace(/[,;\\]/g, (m) => `\\${m}`)}`, "END:VEVENT");
    });
    lines.push("END:VCALENDAR");
    return lines.join("\r\n");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan, time, t]);

  return (
    <div className="space-y-4">
      <Controls>
        <div className="w-full sm:w-44">
          <DatePicker label={t.start} value={start} onChange={setStart} />
        </div>
        <div className="w-full sm:w-32">
          <TimePicker label={t.time} value={time} onChange={setTime} />
        </div>
        <Check label={t.business} v={business} set={setBusiness} />
        {business && (
          <Segmented
            label={t.weekend}
            showLabel
            value={weekend}
            onChange={setWeekend}
            options={[
              { value: "satsun", label: t.satSun },
              { value: "frisat", label: t.friSat },
            ]}
          />
        )}
        <Select
          label={t.preset}
          options={Object.keys(PRESETS).map((k) => ({ value: k, label: t[`p_${k}`] }))}
          value={preset}
          onChange={(v) => {
            setPreset(v);
            setSteps(mk(v));
          }}
          containerClassName="w-full sm:w-56"
        />
        <Field label={t.holidays} hint={t.holidaysHint} className="basis-full">
          <textarea className="field min-h-16" rows={2} value={holidays} onChange={(e) => setHolidays(e.target.value)} placeholder="2026-12-25, 2027-01-01" dir="ltr" aria-label={t.holidays} />
        </Field>
      </Controls>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel className="space-y-3">
          <PaneHeader label={t.steps}>
            <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => setSteps((s) => [...s, { id: nextId++, name: fmt(t.newStep, { n: s.length + 1 }), delay: 3, channel: "email" }])}>
              <Plus size={15} aria-hidden="true" />
              {t.add}
            </Button>
          </PaneHeader>
          <ol className="space-y-2">
            {steps.map((s, i) => (
              <li key={s.id} className="rounded-xl border border-border p-3">
                <div className="flex flex-wrap items-end gap-2">
                  <span className="mb-2.5 w-5 text-sm font-semibold tabular-nums text-text-tertiary">{i + 1}</span>
                  <div className="min-w-40 flex-1">
                    <Input label={t.name} value={s.name} onChange={(e) => set(s.id, { name: e.target.value })} dir="auto" />
                  </div>
                  <NumberField label={i === 0 ? t.delayFirst : business ? t.delayBiz : t.delay} value={s.delay} onChange={(v) => set(s.id, { delay: v ?? 0 })} min={0} max={365} className="w-28" />
                  <Select label={t.channel} options={(["email", "linkedin", "call", "task"] as Channel[]).map((ch) => ({ value: ch, label: chLabel(ch) }))} value={s.channel} onChange={(v) => set(s.id, { channel: v as Channel })} containerClassName="w-32" />
                  <div className="flex">
                    <IconButton label={c.moveUp} onClick={() => move(i, -1)} disabled={i === 0}>
                      <ArrowUp size={16} aria-hidden="true" />
                    </IconButton>
                    <IconButton label={c.moveDown} onClick={() => move(i, 1)} disabled={i === steps.length - 1}>
                      <ArrowDown size={16} aria-hidden="true" />
                    </IconButton>
                    <IconButton label={c.remove} variant="danger" onClick={() => setSteps((ss) => ss.filter((x) => x.id !== s.id))} disabled={steps.length === 1}>
                      <Trash2 size={16} aria-hidden="true" />
                    </IconButton>
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </Panel>
        <div className="min-w-0 space-y-4">
          <Stats className="lg:grid-cols-3">
            <Stat label={t.totalSteps} value={plan.length} />
            <Stat label={t.duration} value={last ? fmt(t.days, { n: last.day }) : "-"} />
            <Stat label={t.workingDays} value={busDays} />
          </Stats>
          <Panel className="space-y-3">
            <PaneHeader label={t.timeline}>
              <CopyButton text={text} c={c} />
              <DownloadButton data={csv} filename="sequence-plan.csv" type="text/csv;charset=utf-8" c={c} />
              <DownloadButton data={plan.length ? ics : null} filename="sequence-plan.ics" type="text/calendar;charset=utf-8" c={c} label={t.ics} variant="primary" />
            </PaneHeader>
            <ol className="relative space-y-3 border-s-2 border-border ps-5">
              {plan.map((p, i) => (
                <li key={p.step.id} className="relative">
                  <span className="absolute -start-[1.72rem] top-1 grid h-5 w-5 place-items-center rounded-full bg-brand-primary text-[11px] font-semibold text-brand-on-primary">{i + 1}</span>
                  <p className="text-sm font-medium text-text-primary" dir="auto">
                    {p.step.name}
                    <span className="ms-2 text-xs font-normal text-text-tertiary">{chLabel(p.step.channel)}</span>
                  </p>
                  <p className="text-[13px] text-text-secondary">
                    {fmtDate(p.ms)}
                    {time && <span dir="ltr"> {time}</span>}
                    <span className="ms-2 text-text-tertiary">{fmt(t.dayN, { n: p.day })}</span>
                  </p>
                </li>
              ))}
            </ol>
            <p className="text-xs text-text-tertiary">{t.note}</p>
          </Panel>
        </div>
      </div>
    </div>
  );
}
