"use client";
import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { NumberField } from "@/components/ui/NumberField";
import { Controls, Segmented, Stat, Stats, type ToolProps } from "./kit";
import { CodeOut } from "./_design/ui";
import { DataTable, num } from "./_design/c-ui";

type Mode = "nearest" | "up" | "down";

export default function GridCalculator({ t, c }: ToolProps) {
  const [unit, setUnit] = useState(8);
  const [mode, setMode] = useState<Mode>("nearest");
  const [list, setList] = useState("5, 13, 18, 22, 30, 45, 61, 100, 250");
  const [cw, setCw] = useState(1200);
  const [cols, setCols] = useState(12);
  const [gutter, setGutter] = useState(24);
  const [margin, setMargin] = useState(32);
  const u = unit || 8;
  const snap = (v: number) => (mode === "up" ? Math.ceil(v / u) : mode === "down" ? Math.floor(v / u) : Math.round(v / u)) * u;
  const values = list.split(/[\s,;]+/).map(parseFloat).filter((v) => Number.isFinite(v));
  const inner = cw - margin * 2;
  const colW = (inner - gutter * (cols - 1)) / cols;
  const onGrid = (v: number) => Math.abs(v / u - Math.round(v / u)) < 1e-6;
  const css = `.container {\n  max-width: ${cw}px;\n  padding-inline: ${margin}px;\n  margin-inline: auto;\n}\n\n.grid {\n  display: grid;\n  grid-template-columns: repeat(${cols}, minmax(0, 1fr));\n  column-gap: ${gutter}px;\n}\n\n/* Column ${num(colW, 2)}px. Span n columns = n * ${num(colW, 2)} + (n - 1) * ${gutter}px */`;

  return (
    <div className="space-y-4">
      <Controls>
        <NumberField label={t.unit} value={unit} onChange={(v) => setUnit(v ?? 8)} min={1} max={64} suffix="px" className="w-36" />
        <div>
          <span className="label">{t.rounding}</span>
          <Segmented label={t.rounding} value={mode} onChange={setMode} options={[{ value: "nearest", label: t.nearest }, { value: "up", label: t.up }, { value: "down", label: t.down }]} />
        </div>
      </Controls>
      <div className="panel space-y-3">
        <label className="label" htmlFor="gc-list">{t.values}</label>
        <textarea id="gc-list" className="code-field min-h-20" dir="ltr" value={list} onChange={(e) => setList(e.target.value)} />
        <p className="text-xs text-text-tertiary">{t.valuesHint}</p>
      </div>
      <DataTable
        head={[t.input, t.snapped, t.lower, t.upper, t.multiple]}
        rows={values.map((v) => [
          <span key="v" className="font-mono">{v}px</span>,
          <span key="s" className="font-mono font-semibold">{snap(v)}px</span>,
          `${Math.floor(v / u) * u}px`,
          `${Math.ceil(v / u) * u}px`,
          onGrid(v) ? <Badge key="b" variant="success">{t.onGrid}</Badge> : `${num(snap(v) / u, 2)}×`,
        ])}
      />
      <div className="panel space-y-3">
        <h2 className="text-sm font-medium text-text-primary">{t.layout}</h2>
        <div className="flex flex-wrap items-end gap-4">
          <NumberField label={t.container} value={cw} onChange={(v) => setCw(v ?? 1200)} min={100} max={5000} suffix="px" className="w-40" />
          <NumberField label={t.columns} value={cols} onChange={(v) => setCols(v ?? 12)} min={1} max={24} className="w-32" />
          <NumberField label={t.gutter} value={gutter} onChange={(v) => setGutter(v ?? 0)} min={0} max={200} suffix="px" className="w-36" />
          <NumberField label={t.margin} value={margin} onChange={(v) => setMargin(v ?? 0)} min={0} max={400} suffix="px" className="w-36" />
        </div>
        <Stats>
          <Stat label={t.columnWidth} value={`${num(colW, 2)}px`} hint={onGrid(colW) ? t.onGrid : t.offGrid} />
          <Stat label={t.content} value={`${inner}px`} />
          <Stat label={t.gutterGrid} value={onGrid(gutter) ? t.onGrid : `${snap(gutter)}px`} />
          <Stat label={t.marginGrid} value={onGrid(margin) ? t.onGrid : `${snap(margin)}px`} />
        </Stats>
        <div className="overflow-hidden rounded-xl border border-border bg-surface-section p-2">
          <div className="flex h-16" style={{ gap: `${(gutter / cw) * 100}%`, paddingInline: `${(margin / cw) * 100}%` }}>
            {Array.from({ length: cols }, (_, i) => (
              <div key={i} className="min-w-0 flex-1 rounded-sm bg-brand-primary/25" />
            ))}
          </div>
        </div>
        <DataTable head={[t.span, t.width]} rows={Array.from({ length: cols }, (_, i) => [String(i + 1), `${num((i + 1) * colW + i * gutter, 2)}px`])} />
      </div>
      <CodeOut code={css} c={c} filename="grid.css" />
    </div>
  );
}
