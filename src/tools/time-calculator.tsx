"use client";
import { useState } from "react";
import { Plus, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { TimePicker } from "@/components/ui/DatePicker";
import { Check, Panel, Segmented, Stat, Stats, fmt, type ToolProps } from "./kit";
import { nf, parseNum } from "./_utilities/num";
import { Headline, Num } from "./_utilities/ui";

type Row = { id: number; sign: "+" | "-"; d: string; h: string; m: string; s: string };
let seq = 3;
const pad = (n: number) => String(n).padStart(2, "0");

export default function TimeCalculator({ t, c }: ToolProps) {
  const [rows, setRows] = useState<Row[]>([
    { id: 1, sign: "+", d: "", h: "2", m: "45", s: "0" },
    { id: 2, sign: "+", d: "", h: "1", m: "30", s: "30" },
  ]);
  const [useClock, setUseClock] = useState(false);
  const [clock, setClock] = useState("09:00");
  const set = (id: number, p: Partial<Row>) => setRows((l) => l.map((x) => (x.id === id ? { ...x, ...p } : x)));

  const total = rows.reduce((sum, r) => {
    const v = (parseNum(r.d) || 0) * 86400 + (parseNum(r.h) || 0) * 3600 + (parseNum(r.m) || 0) * 60 + (parseNum(r.s) || 0);
    return sum + (r.sign === "-" ? -v : v);
  }, 0);
  const neg = total < 0;
  const abs = Math.round(Math.abs(total) * 1000) / 1000;
  const D = Math.floor(abs / 86400),
    H = Math.floor((abs % 86400) / 3600),
    M = Math.floor((abs % 3600) / 60),
    S = abs % 60;
  const sStr = Number.isInteger(S) ? pad(S) : S.toFixed(3).padStart(6, "0");
  const hms = `${neg ? "-" : ""}${Math.floor(abs / 3600)}:${pad(M)}:${sStr}`;
  const human = `${neg ? "-" : ""}${D ? fmt(t.dhms, { d: D, h: H, m: M, s: Number.isInteger(S) ? S : S.toFixed(3) }) : fmt(t.hms, { h: H, m: M, s: Number.isInteger(S) ? S : S.toFixed(3) })}`;

  let end: string | null = null;
  if (useClock && /^\d{1,2}:\d{2}$/.test(clock)) {
    const [ch, cm] = clock.split(":").map(Number);
    const startSec = ch * 3600 + cm * 60;
    const e = startSec + total;
    const dayOff = Math.floor(e / 86400);
    const within = ((e % 86400) + 86400) % 86400;
    end = `${pad(Math.floor(within / 3600))}:${pad(Math.floor((within % 3600) / 60))}${within % 60 ? `:${pad(Math.round(within % 60))}` : ""}`;
    if (dayOff) end += ` (${dayOff > 0 ? "+" : ""}${fmt(t.dayOffset, { n: dayOff })})`;
  }

  return (
    <div className="space-y-4">
      <Panel className="space-y-3">
        {rows.map((r, i) => (
          <div key={r.id} className="flex flex-wrap items-end gap-3">
            <Segmented
              value={r.sign}
              onChange={(sign) => set(r.id, { sign })}
              label={fmt(t.rowSign, { n: i + 1 })}
              options={[
                { value: "+", label: "+" },
                { value: "-", label: "−" },
              ]}
            />
            <Num label={i === 0 ? t.days : undefined} ariaLabel={t.days} value={r.d} onChange={(d) => set(r.id, { d })} className="w-20" placeholder="0" />
            <Num label={i === 0 ? t.hours : undefined} ariaLabel={t.hours} value={r.h} onChange={(h) => set(r.id, { h })} className="w-20" placeholder="0" />
            <Num label={i === 0 ? t.minutes : undefined} ariaLabel={t.minutes} value={r.m} onChange={(m) => set(r.id, { m })} className="w-20" placeholder="0" />
            <Num label={i === 0 ? t.seconds : undefined} ariaLabel={t.seconds} value={r.s} onChange={(s) => set(r.id, { s })} className="w-24" placeholder="0" />
            <IconButton label={c.remove} variant="danger" disabled={rows.length < 2} onClick={() => setRows((l) => l.filter((x) => x.id !== r.id))}>
              <Trash2 size={15} aria-hidden="true" />
            </IconButton>
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => setRows((l) => [...l, { id: seq++, sign: "+", d: "", h: "", m: "", s: "" }])}>
            <Plus size={15} aria-hidden="true" />
            {t.addRow}
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setRows([{ id: seq++, sign: "+", d: "", h: "", m: "", s: "" }])}>
            {c.clear}
          </Button>
        </div>
      </Panel>
      <Panel className="flex flex-wrap items-end gap-4">
        <Check label={t.fromClock} v={useClock} set={setUseClock} />
        {useClock && (
          <TimePicker id="tc-clock" label={t.startTime} value={clock} onChange={setClock} className="w-36" />
        )}
      </Panel>
      <Headline label={t.total} value={hms} sub={human} copy={hms} c={c} />
      <Stats>
        {end && <Stat label={t.endTime} value={<span dir="ltr">{end}</span>} />}
        <Stat label={t.totalHours} value={nf(total / 3600, 4)} />
        <Stat label={t.totalMinutes} value={nf(total / 60, 3)} />
        <Stat label={t.totalSeconds} value={nf(total, 3)} />
        <Stat label={t.totalDays} value={nf(total / 86400, 5)} />
      </Stats>
    </div>
  );
}
