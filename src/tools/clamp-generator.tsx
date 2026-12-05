"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { NumberField } from "@/components/ui/NumberField";
import { Slider } from "@/components/ui/Slider";
import { Plus, Trash2 } from "@/components/icons";
import { Controls, Segmented, type ToolProps } from "./kit";
import { CodeOut } from "./_design/ui";
import { fluid } from "./_design/c-clamp";
import { num } from "./_design/c-ui";

type Row = { prop: string; min: number; max: number };

export default function ClampGenerator({ t, c }: ToolProps) {
  const [vwMin, setVwMin] = useState(375);
  const [vwMax, setVwMax] = useState(1440);
  const [root, setRoot] = useState(16);
  const [inUnit, setInUnit] = useState<"px" | "rem">("px");
  const [outUnit, setOutUnit] = useState<"rem" | "px">("rem");
  const [vw, setVw] = useState(900);
  const [rows, setRows] = useState<Row[]>([
    { prop: "font-size", min: 16, max: 20 },
    { prop: "padding", min: 16, max: 48 },
    { prop: "gap", min: 12, max: 32 },
  ]);
  const toPx = (v: number) => (inUnit === "rem" ? v * root : v);
  const res = rows.map((r) => fluid(toPx(r.min), toPx(r.max), vwMin, vwMax, root, outUnit));
  const code = `.fluid {\n${rows.map((r, i) => `  ${r.prop || "property"}: ${res[i].css};`).join("\n")}\n}\n\n:root {\n${rows.map((r, i) => `  --fluid-${(r.prop || "value").replace(/[^a-z0-9-]/gi, "-")}: ${res[i].css};`).join("\n")}\n}`;
  const set = (i: number, p: Partial<Row>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...p } : r)));

  return (
    <div className="space-y-4">
      <Controls>
        <NumberField label={t.vwMin} value={vwMin} onChange={(v) => setVwMin(v ?? 375)} min={100} max={4000} suffix="px" className="w-40" />
        <NumberField label={t.vwMax} value={vwMax} onChange={(v) => setVwMax(v ?? 1440)} min={100} max={6000} suffix="px" className="w-40" />
        <NumberField label={t.root} value={root} onChange={(v) => setRoot(v ?? 16)} min={1} max={64} suffix="px" className="w-36" />
        <div>
          <span className="label">{t.inputUnit}</span>
          <Segmented label={t.inputUnit} value={inUnit} onChange={setInUnit} options={[{ value: "px", label: "px" }, { value: "rem", label: "rem" }]} />
        </div>
        <div>
          <span className="label">{t.outputUnit}</span>
          <Segmented label={t.outputUnit} value={outUnit} onChange={setOutUnit} options={[{ value: "rem", label: "rem" }, { value: "px", label: "px" }]} />
        </div>
      </Controls>
      {vwMin >= vwMax && <p role="alert" className="text-sm text-semantic-error">{t.vwError}</p>}
      <div className="panel space-y-3">
        {rows.map((r, i) => (
          <div key={i} className="grid grid-cols-[1fr_1fr_auto] items-end gap-3 border-b border-border pb-3 last:border-0 last:pb-0 sm:grid-cols-[1fr_170px_170px_auto]">
            <div className="col-span-3 sm:col-span-1">
              <label className="label" htmlFor={`cg-p-${i}`}>{t.property}</label>
              <input id={`cg-p-${i}`} className="field font-mono" dir="ltr" value={r.prop} onChange={(e) => set(i, { prop: e.target.value })} />
            </div>
            <NumberField label={t.minValue} value={r.min} onChange={(v) => set(i, { min: v ?? 0 })} step={inUnit === "rem" ? 0.125 : 1} suffix={inUnit} />
            <NumberField label={t.maxValue} value={r.max} onChange={(v) => set(i, { max: v ?? 0 })} step={inUnit === "rem" ? 0.125 : 1} suffix={inUnit} />
            <IconButton label={c.remove} variant="danger" disabled={rows.length < 2} onClick={() => setRows(rows.filter((_, j) => j !== i))}>
              <Trash2 size={16} />
            </IconButton>
            <code className="break-all font-mono text-[12px] text-text-secondary col-span-3 sm:col-span-4" dir="ltr">
              {r.prop}: {res[i].css};
            </code>
          </div>
        ))}
        <Button variant="secondary" className="gap-1.5" onClick={() => setRows([...rows, { prop: "margin-block", min: 24, max: 64 }])}>
          <Plus size={15} aria-hidden="true" />
          {t.addRow}
        </Button>
      </div>
      <div className="panel space-y-3">
        <Slider label={t.previewWidth} value={vw} onChange={setVw} min={320} max={1920} showValue formatValue={(v) => `${v}px`} thumbLabel={t.previewWidth} />
        <div className="grid gap-2 sm:grid-cols-3">
          {rows.map((r, i) => (
            <div key={i} className="rounded-xl border border-border bg-surface-section p-3">
              <div className="font-mono text-[12px] text-text-tertiary" dir="ltr">{r.prop}</div>
              <div className="text-lg font-semibold tabular-nums text-text-primary" dir="ltr">{num(res[i].at(vw), 2)}px</div>
            </div>
          ))}
        </div>
      </div>
      <CodeOut code={code} c={c} filename="fluid.css" />
    </div>
  );
}
