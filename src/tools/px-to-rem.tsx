"use client";
import { useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Field, MoreOptions, Panel, type ToolProps } from "./kit";
import { Chips } from "./_design/w2";
import { CodeOut } from "./_design/ui";

const COMMON = [1, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 48, 56, 64, 72, 80, 96, 128];
const r = (n: number) => +n.toFixed(4);

export default function PxToRem({ t, c }: ToolProps) {
  const [base, setBase] = useState(16);
  const [parent, setParent] = useState(16);
  const [px, setPx] = useState("24");
  const [rem, setRem] = useState("1.5");
  const [em, setEm] = useState("1.5");
  const [bulkMode, setBulkMode] = useState<"toRem" | "toPx">("toRem");
  const [bulk, setBulk] = useState("margin: 16px 24px;\nfont-size: 18px;\nborder-radius: 12px;\nbox-shadow: 0 4px 8px rgba(0,0,0,.1);");
  const fromPx = (v: string, b = base, p = parent) => {
    setPx(v);
    const n = parseFloat(v);
    setRem(Number.isFinite(n) ? String(r(n / b)) : "");
    setEm(Number.isFinite(n) ? String(r(n / p)) : "");
  };
  const converted =
    bulkMode === "toRem"
      ? bulk.replace(/(-?\d*\.?\d+)px\b/g, (_, n) => (+n === 0 ? "0" : `${r(+n / base)}rem`))
      : bulk.replace(/(-?\d*\.?\d+)rem\b/g, (_, n) => `${r(+n * base)}px`);
  const field = (label: string, v: string, on: (s: string) => void) => (
    <Field label={label} className="min-w-32 flex-1">
      <input className="field h-12 text-lg tabular-nums" dir="ltr" inputMode="decimal" value={v} onChange={(e) => on(e.target.value)} aria-label={label} />
    </Field>
  );
  return (
    <div className="space-y-4">
      <Panel className="space-y-4">
        <div className="flex flex-wrap items-end gap-4">
          {field("px", px, fromPx)}
          {field("rem", rem, (v) => {
            setRem(v);
            const n = parseFloat(v);
            if (Number.isFinite(n)) (setPx(String(r(n * base))), setEm(String(r((n * base) / parent))));
          })}
          {field("em", em, (v) => {
            setEm(v);
            const n = parseFloat(v);
            if (Number.isFinite(n)) (setPx(String(r(n * parent))), setRem(String(r((n * parent) / base))));
          })}
        </div>
        <div className="flex flex-wrap items-end gap-4 border-t border-border pt-4">
          <NumberField label={t.base} value={base} onChange={(v) => (setBase(v || 16), fromPx(px, v || 16))} min={1} max={100} suffix="px" className="w-52" />
          <MoreOptions c={c} className="pb-1">
            <NumberField label={t.parent} value={parent} onChange={(v) => (setParent(v || 16), fromPx(px, base, v || 16))} min={1} max={200} suffix="px" className="w-52" />
          </MoreOptions>
        </div>
      </Panel>
      <div>
        <span className="label">{t.common}</span>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-8">
          {COMMON.map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={+px === p}
              onClick={() => fromPx(String(p))}
              className={`rounded-xl border px-3 py-2 text-start transition-colors focus-visible:shadow-focus focus-visible:outline-none ${+px === p ? "border-brand-primary bg-brand-primary-light" : "border-border bg-surface-card hover:border-border-hover"}`}
            >
              <span className="block font-mono text-sm font-medium text-text-primary" dir="ltr">{p}px</span>
              <span className="block font-mono text-xs text-text-tertiary" dir="ltr">{r(p / base)}rem</span>
            </button>
          ))}
        </div>
      </div>
      <div>
        <Panel className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-medium text-text-primary">{t.bulk}</h2>
            <Chips
              size="sm"
              value={bulkMode}
              onChange={setBulkMode}
              options={[
                { value: "toRem", label: <span dir="ltr">px → rem</span> },
                { value: "toPx", label: <span dir="ltr">rem → px</span> },
              ]}
            />
          </div>
          <div className="grid gap-3 lg:grid-cols-2">
            <Field label={c.input} hint={t.bulkHint}>
              <textarea className="code-field" rows={4} dir="ltr" value={bulk} onChange={(e) => setBulk(e.target.value)} spellCheck={false} />
            </Field>
            <CodeOut code={converted} c={c} filename="converted.css" />
          </div>
        </Panel>
      </div>
    </div>
  );
}
