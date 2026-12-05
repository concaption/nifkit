"use client";
import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Controls, Segmented, Stat, Stats, type ToolProps } from "./kit";
import { DataTable, num } from "./_design/c-ui";

type Unit = "in" | "cm" | "mm";
const PER_IN: Record<Unit, number> = { in: 1, cm: 2.54, mm: 25.4 };
// Print sizes in inches (w x h, portrait).
const SIZES: { id: string; w: number; h: number }[] = [
  { id: "4x6 in", w: 4, h: 6 },
  { id: "5x7 in", w: 5, h: 7 },
  { id: "8x10 in", w: 8, h: 10 },
  { id: "11x14 in", w: 11, h: 14 },
  { id: "16x20 in", w: 16, h: 20 },
  { id: "24x36 in", w: 24, h: 36 },
  { id: "Letter", w: 8.5, h: 11 },
  { id: "Legal", w: 8.5, h: 14 },
  { id: "Tabloid", w: 11, h: 17 },
  { id: "A6", w: 105 / 25.4, h: 148 / 25.4 },
  { id: "A5", w: 148 / 25.4, h: 210 / 25.4 },
  { id: "A4", w: 210 / 25.4, h: 297 / 25.4 },
  { id: "A3", w: 297 / 25.4, h: 420 / 25.4 },
  { id: "A2", w: 420 / 25.4, h: 594 / 25.4 },
  { id: "A1", w: 594 / 25.4, h: 841 / 25.4 },
  { id: "Business card", w: 3.5, h: 2 },
];
const DPIS = [72, 96, 150, 200, 300, 600];

export default function DpiCalculator({ t }: ToolProps) {
  const [mode, setMode] = useState<"size" | "pixels" | "dpi">("size");
  const [unit, setUnit] = useState<Unit>("in");
  const [pw, setPw] = useState<number | null>(3000);
  const [ph, setPh] = useState<number | null>(2000);
  const [dpi, setDpi] = useState<number | null>(300);
  const [sw, setSw] = useState<number | null>(8);
  const [sh, setSh] = useState<number | null>(10);
  const [preset, setPreset] = useState("custom");
  const d = dpi || 1;
  const f = PER_IN[unit];
  const toIn = (v: number | null) => (v ?? 0) / f;
  const fmtLen = (inches: number) => `${num(inches * f, 2)} ${unit}`;
  const quality = (x: number) => (x >= 300 ? <Badge variant="success">{t.excellent}</Badge> : x >= 200 ? <Badge variant="info">{t.good}</Badge> : x >= 150 ? <Badge variant="warning">{t.fair}</Badge> : <Badge variant="error">{t.low}</Badge>);

  const changeUnit = (u: Unit) => {
    const k = PER_IN[u] / f;
    if (sw !== null) setSw(+(sw * k).toFixed(3));
    if (sh !== null) setSh(+(sh * k).toFixed(3));
    setUnit(u);
  };
  const pickPreset = (id: string) => {
    setPreset(id);
    const s = SIZES.find((x) => x.id === id);
    if (s) (setSw(+(s.w * f).toFixed(3)), setSh(+(s.h * f).toFixed(3)));
  };

  const effDpi = Math.min((pw ?? 0) / (toIn(sw) || 1), (ph ?? 0) / (toIn(sh) || 1));

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented
          label={t.mode}
          value={mode}
          onChange={setMode}
          options={[
            { value: "size", label: t.modeSize },
            { value: "pixels", label: t.modePixels },
            { value: "dpi", label: t.modeDpi },
          ]}
        />
        <Segmented label={t.unit} value={unit} onChange={changeUnit} options={[{ value: "in", label: "in" }, { value: "cm", label: "cm" }, { value: "mm", label: "mm" }]} />
      </Controls>
      <Controls>
        {mode !== "pixels" && (
          <>
            <NumberField label={t.pxW} value={pw} allowEmpty onChange={setPw} min={1} suffix="px" className="w-40" />
            <NumberField label={t.pxH} value={ph} allowEmpty onChange={setPh} min={1} suffix="px" className="w-40" />
          </>
        )}
        {mode !== "dpi" && <NumberField label={t.dpi} value={dpi} allowEmpty onChange={setDpi} min={1} max={4800} className="w-36" />}
        {mode !== "size" && (
          <>
            <Select label={t.preset} value={preset} onChange={pickPreset} containerClassName="w-48" options={[{ value: "custom", label: t.custom }, ...SIZES.map((s) => ({ value: s.id, label: s.id }))]} />
            <NumberField label={t.printW} value={sw} allowEmpty onChange={(v) => (setSw(v), setPreset("custom"))} min={0} step={0.1} suffix={unit} className="w-40" />
            <NumberField label={t.printH} value={sh} allowEmpty onChange={(v) => (setSh(v), setPreset("custom"))} min={0} step={0.1} suffix={unit} className="w-40" />
          </>
        )}
      </Controls>
      <Stats>
        {mode === "size" && (
          <>
            <Stat label={t.printW} value={fmtLen((pw ?? 0) / d)} />
            <Stat label={t.printH} value={fmtLen((ph ?? 0) / d)} />
            <Stat label={t.megapixels} value={`${num(((pw ?? 0) * (ph ?? 0)) / 1e6, 2)} MP`} />
            <Stat label={t.quality} value={quality(d)} />
          </>
        )}
        {mode === "pixels" && (
          <>
            <Stat label={t.pxW} value={`${Math.ceil(toIn(sw) * d)} px`} />
            <Stat label={t.pxH} value={`${Math.ceil(toIn(sh) * d)} px`} />
            <Stat label={t.megapixels} value={`${num((Math.ceil(toIn(sw) * d) * Math.ceil(toIn(sh) * d)) / 1e6, 2)} MP`} />
            <Stat label={t.quality} value={quality(d)} />
          </>
        )}
        {mode === "dpi" && (
          <>
            <Stat label={t.effective} value={`${num(effDpi, 1)} DPI`} hint={t.effectiveHint} />
            <Stat label={t.dpiW} value={num((pw ?? 0) / (toIn(sw) || 1), 1)} />
            <Stat label={t.dpiH} value={num((ph ?? 0) / (toIn(sh) || 1), 1)} />
            <Stat label={t.quality} value={quality(effDpi)} />
          </>
        )}
      </Stats>
      {mode !== "pixels" ? (
        <DataTable
          head={[t.dpi, t.printW, t.printH, t.quality]}
          rows={DPIS.map((x) => [String(x), fmtLen((pw ?? 0) / x), fmtLen((ph ?? 0) / x), quality(x)])}
        />
      ) : (
        <DataTable
          head={[t.size, `${t.dimensions} (${unit})`, ...[150, 300].map((x) => `${x} DPI`)]}
          rows={SIZES.map((s) => [s.id, `${num(s.w * f, 2)} × ${num(s.h * f, 2)}`, ...[150, 300].map((x) => `${Math.ceil(s.w * x)} × ${Math.ceil(s.h * x)} px`)])}
        />
      )}
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
