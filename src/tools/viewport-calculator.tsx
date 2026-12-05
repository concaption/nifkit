"use client";
import { useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Controls, Segmented, Stat, Stats, type ToolProps } from "./kit";
import { DataTable, num } from "./_design/c-ui";

const DEVICES: { id: string; w: number; h: number }[] = [
  { id: "iPhone SE", w: 375, h: 667 },
  { id: "iPhone 15", w: 393, h: 852 },
  { id: "iPhone 15 Pro Max", w: 430, h: 932 },
  { id: "Pixel 8", w: 412, h: 915 },
  { id: "Galaxy S24", w: 360, h: 780 },
  { id: "iPad mini", w: 744, h: 1133 },
  { id: "iPad Pro 12.9", w: 1024, h: 1366 },
  { id: "Laptop 1280", w: 1280, h: 800 },
  { id: "Laptop 1440", w: 1440, h: 900 },
  { id: "Desktop 1920", w: 1920, h: 1080 },
  { id: "Desktop 2560", w: 2560, h: 1440 },
];
type U = "vw" | "vh" | "vmin" | "vmax";
const per = (u: U, w: number, h: number) => (u === "vw" ? w : u === "vh" ? h : u === "vmin" ? Math.min(w, h) : Math.max(w, h)) / 100;

export default function ViewportCalculator({ t }: ToolProps) {
  const [w, setW] = useState(1440);
  const [h, setH] = useState(900);
  const [mode, setMode] = useState<"toPx" | "fromPx">("toPx");
  const [val, setVal] = useState<number | null>(10);
  const [unit, setUnit] = useState<U>("vw");
  const [px, setPx] = useState<number | null>(24);
  const units: U[] = ["vw", "vh", "vmin", "vmax"];
  const device = DEVICES.find((d) => d.w === w && d.h === h)?.id ?? "custom";

  return (
    <div className="space-y-4">
      <Controls>
        <Select
          label={t.device}
          value={device}
          onChange={(v) => {
            const d = DEVICES.find((x) => x.id === v);
            if (d) (setW(d.w), setH(d.h));
          }}
          containerClassName="w-full sm:w-72"
          options={[{ value: "custom", label: t.custom }, ...DEVICES.map((d) => ({ value: d.id, label: `${d.id} (${d.w}×${d.h})` }))]}
        />
        <NumberField label={t.width} value={w} onChange={(v) => setW(v ?? 1)} min={1} max={10000} suffix="px" className="w-40" />
        <NumberField label={t.height} value={h} onChange={(v) => setH(v ?? 1)} min={1} max={10000} suffix="px" className="w-40" />
        <div>
          <span className="label">{t.direction}</span>
          <Segmented label={t.direction} value={mode} onChange={setMode} options={[{ value: "toPx", label: t.toPx }, { value: "fromPx", label: t.fromPx }]} />
        </div>
      </Controls>
      <Controls>
        {mode === "toPx" ? (
          <>
            <NumberField label={t.value} value={val} allowEmpty onChange={setVal} step={0.5} className="w-36" />
            <div>
              <span className="label">{t.unit}</span>
              <Segmented label={t.unit} value={unit} onChange={setUnit} options={units.map((u) => ({ value: u, label: u }))} />
            </div>
          </>
        ) : (
          <NumberField label={t.pixels} value={px} allowEmpty onChange={setPx} step={1} suffix="px" className="w-40" />
        )}
      </Controls>
      <Stats>
        {mode === "toPx"
          ? [<Stat key="r" label={`${num(val ?? 0, 3)}${unit}`} value={`${num((val ?? 0) * per(unit, w, h), 2)}px`} />, ...units.filter((u) => u !== unit).map((u) => <Stat key={u} label={`${t.sameIn} ${u}`} value={`${num(((val ?? 0) * per(unit, w, h)) / per(u, w, h), 3)}${u}`} />)]
          : units.map((u) => <Stat key={u} label={u} value={`${num((px ?? 0) / per(u, w, h), 3)}${u}`} />)}
      </Stats>
      <DataTable
        head={[t.device, t.size, ...(mode === "toPx" ? [`${num(val ?? 0, 3)}${unit}`] : units)]}
        rows={DEVICES.map((d) => [
          d.id,
          <span key="s" dir="ltr">{d.w}×{d.h}</span>,
          ...(mode === "toPx" ? [`${num((val ?? 0) * per(unit, d.w, d.h), 2)}px`] : units.map((u) => num((px ?? 0) / per(u, d.w, d.h), 3) + u)),
        ])}
      />
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
