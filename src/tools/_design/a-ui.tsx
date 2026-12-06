"use client";
// Group A helpers (CSS generators) for the design pack.
import type { ReactNode } from "react";
import { IconButton } from "@/components/ui/IconButton";
import { Slider } from "@/components/ui/Slider";
import { Plus, Trash2 } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Chip } from "../kit";

/** Labelled slider with a value readout. */
export function Sl({ label, v, set, min, max, step = 1, unit = "", className }: { label: string; v: number; set: (n: number) => void; min: number; max: number; step?: number; unit?: string; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <Slider label={label} value={v} onChange={set} min={min} max={max} step={step} showValue formatValue={(n) => `${+n.toFixed(2)}${unit}`} thumbLabel={label} />
    </div>
  );
}

/** Row of preset chips (kit Chip). With `thumb`, each chip shows a small visual sample before its name. */
export function Presets<T>({ label, items, onPick, thumb }: { label: string; items: { name: string; v: T }[]; onPick: (v: T) => void; thumb?: (v: T) => ReactNode }) {
  return (
    <div className="min-w-0">
      <span className="label" aria-hidden="true">
        {label}
      </span>
      <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
        {items.map((p) => (
          <Chip key={p.name} onClick={() => onPick(p.v)} icon={thumb && <span aria-hidden="true" className="-ms-1 grid h-5 w-5 shrink-0 place-items-center">{thumb(p.v)}</span>}>
            {p.name}
          </Chip>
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
        <Chip key={i} active={i === active} onClick={() => setActive(i)}>
          {layerLabel} {i + 1}
        </Chip>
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
