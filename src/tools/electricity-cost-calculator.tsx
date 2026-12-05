"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Plus, Trash2 } from "@/components/icons";
import { Controls, CopyButton, Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
import { nfx, num } from "./_utilities-2/num";

type Device = { name: string; watts: number | null; hours: number | null; qty: number | null };
const PRESETS: [string, number, number][] = [
  ["fridge", 150, 24],
  ["ac", 1500, 8],
  ["heater", 2000, 4],
  ["tv", 100, 5],
  ["pc", 300, 6],
  ["laptop", 60, 8],
  ["led", 10, 6],
  ["washer", 500, 1],
  ["kettle", 2200, 0.3],
  ["router", 12, 24],
  ["fan", 70, 8],
  ["ev", 7200, 3],
];

export default function ElectricityCostCalculator({ t, c }: ToolProps) {
  const [price, setPrice] = useState("0.20");
  const [days, setDays] = useState<number | null>(30);
  const [list, setList] = useState<Device[]>([{ name: t.fridge, watts: 150, hours: 24, qty: 1 }]);
  const [preset, setPreset] = useState("");
  const p = num(price);
  const rows = list.map((d) => {
    const kwhDay = ((d.watts ?? 0) * (d.hours ?? 0) * (d.qty ?? 1)) / 1000;
    return { ...d, kwhDay, day: kwhDay * p };
  });
  const kwh = rows.reduce((s, r) => s + r.kwhDay, 0);
  const day = kwh * p;
  const m = days ?? 30;
  const set = (i: number, patch: Partial<Device>) => setList((l) => l.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  const line = (name: string, d: number) => fmt(t.summaryLine, { name, d: nfx(d), m: nfx(d * m), y: nfx(d * 365) });
  const summary = [...rows.map((r) => line(r.name, r.day)), line(t.total, day)].join("\n");

  return (
    <div className="space-y-4">
      <Controls>
        <div className="w-[calc(50%-0.5rem)] sm:w-40">
          <Input label={t.price} value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" dir="ltr" />
        </div>
        <div className="w-[calc(50%-0.5rem)] sm:w-36">
          <NumberField label={t.daysMonth} value={days} onChange={setDays} min={1} max={31} />
        </div>
        <Select
          label={t.addPreset}
          value={preset}
          placeholder={t.choose}
          onChange={(v) => {
            const pr = PRESETS.find((x) => x[0] === v);
            if (pr) setList((l) => [...l, { name: t[pr[0]], watts: pr[1], hours: pr[2], qty: 1 }]);
            setPreset("");
          }}
          containerClassName="w-full sm:w-56"
          options={PRESETS.map(([k, w]) => ({ value: k, label: t[k], description: `${w} W` }))}
        />
      </Controls>
      <Stats>
        <Stat label={t.perDay} value={nfx(day)} hint={`${nfx(kwh, 2)} kWh`} />
        <Stat label={t.perMonth} value={nfx(day * m)} hint={`${nfx(kwh * m, 1)} kWh`} />
        <Stat label={t.perYear} value={nfx(day * 365)} hint={`${nfx(kwh * 365, 0)} kWh`} />
        <Stat label={t.perHour} value={nfx(rows.reduce((s, r) => s + ((r.watts ?? 0) * (r.qty ?? 1)) / 1000, 0) * p, 3)} hint={t.allOn} />
      </Stats>
      <Panel className="space-y-3">
        {rows.map((d, i) => (
          <div key={i} className="flex flex-wrap items-end gap-3 border-b border-border pb-3 last:border-0">
            <div className="min-w-40 flex-1">
              <Input label={t.device} value={d.name} onChange={(e) => set(i, { name: e.target.value })} dir="auto" />
            </div>
            <div className="w-[calc(50%-0.375rem)] sm:w-32">
              <NumberField label={t.watts} value={d.watts} onChange={(v) => set(i, { watts: v })} min={0} max={100000} suffix="W" />
            </div>
            <div className="w-[calc(50%-0.375rem)] sm:w-32">
              <NumberField label={t.hours} value={d.hours} onChange={(v) => set(i, { hours: v })} min={0} max={24} step={0.1} />
            </div>
            <div className="w-24">
              <NumberField label={t.qty} value={d.qty} onChange={(v) => set(i, { qty: v })} min={1} max={1000} />
            </div>
            <div className="ms-auto min-w-28 pb-2 text-end sm:ms-0">
              <p className="font-mono text-sm font-semibold text-text-primary" dir="ltr">
                {nfx(d.day * m)}
              </p>
              <p className="text-xs text-text-tertiary">{t.perMonth}</p>
            </div>
            <IconButton label={c.remove} onClick={() => setList((l) => l.filter((_, j) => j !== i))} className="mb-1">
              <Trash2 size={16} />
            </IconButton>
          </div>
        ))}
        <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => setList((l) => [...l, { name: "", watts: 100, hours: 1, qty: 1 }])}>
          <Plus size={15} aria-hidden="true" />
          {t.addDevice}
        </Button>
      </Panel>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-text-tertiary">{t.note}</p>
        <CopyButton text={summary} c={c} />
      </div>
    </div>
  );
}
