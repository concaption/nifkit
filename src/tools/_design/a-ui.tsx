"use client";
// Group A helpers (CSS generators) for the design pack.
import type { ReactNode } from "react";
import { IconButton } from "@/components/ui/IconButton";
import { Slider } from "@/components/ui/Slider";
import { Plus, Trash2 } from "@/components/icons";
import { cn } from "@/lib/utils";

/** Labelled slider with a value readout. */
export function Sl({ label, v, set, min, max, step = 1, unit = "", className }: { label: string; v: number; set: (n: number) => void; min: number; max: number; step?: number; unit?: string; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <Slider label={label} value={v} onChange={set} min={min} max={max} step={step} showValue formatValue={(n) => `${+n.toFixed(2)}${unit}`} thumbLabel={label} />
    </div>
  );
}

/** Row of preset chips. With `thumb`, each chip shows a small visual sample before its name. */
export function Presets<T>({ label, items, onPick, thumb }: { label: string; items: { name: string; v: T }[]; onPick: (v: T) => void; thumb?: (v: T) => ReactNode }) {
  return (
    <div className="min-w-0">
      <span className="label">{label}</span>
      <div className="flex flex-wrap gap-1.5">
        {items.map((p) => (
          <button
            key={p.name}
            type="button"
            onClick={() => onPick(p.v)}
            className="inline-flex h-9 items-center gap-2 rounded-full border border-border bg-surface-card px-3.5 text-sm font-medium text-text-secondary transition-colors hover:border-border-hover hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none"
          >
            {thumb && <span aria-hidden="true" className="-ms-1.5 grid h-6 w-6 shrink-0 place-items-center">{thumb(p.v)}</span>}
            {p.name}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Tabs to pick a layer, add one, or remove the current one. */
export function LayerBar({ count, active, setActive, onAdd, onRemove, layerLabel, addLabel, removeLabel, max = 8, children }: { count: number; active: number; setActive: (i: number) => void; onAdd: () => void; onRemove: () => void; layerLabel: string; addLabel: string; removeLabel: string; max?: number; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {Array.from({ length: count }, (_, i) => (
        <button
          key={i}
          type="button"
          aria-pressed={i === active}
          onClick={() => setActive(i)}
          className={cn(
            "inline-flex h-8 items-center rounded-full border px-3 text-[13px] font-medium transition-colors focus-visible:shadow-focus focus-visible:outline-none",
            i === active ? "border-brand-primary bg-brand-primary-light text-brand-primary-ink" : "border-border bg-surface-card text-text-secondary hover:border-border-hover hover:text-text-primary",
          )}
        >
          {layerLabel} {i + 1}
        </button>
      ))}
      <IconButton label={addLabel} variant="secondary" size="sm" disabled={count >= max} onClick={onAdd}>
        <Plus size={15} aria-hidden="true" />
      </IconButton>
      <IconButton label={removeLabel} variant="secondary" size="sm" disabled={count <= 1} onClick={onRemove}>
        <Trash2 size={15} aria-hidden="true" />
      </IconButton>
      {children}
    </div>
  );
}

/** Tailwind arbitrary value: spaces become underscores. */
export const tw = (prop: string, v: string) => `${prop}-[${v.replace(/\s*,\s*/g, ",").replace(/\s+/g, "_")}]`;
/** Tailwind arbitrary property: [prop:value]. */
export const arb = (prop: string, v: string) => `[${prop}:${v.replace(/\s*,\s*/g, ",").replace(/\s+/g, "_")}]`;
