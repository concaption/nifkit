"use client";
// Control pieces shared by the mockup tools.
import { useId, useState } from "react";
import { Slider } from "@/components/ui/Slider";
import { cn } from "@/lib/utils";
import { Check } from "../kit";
import type { Backdrop } from "./canvas";

/** Preset pills (radio group) that wrap on small screens. */
export function Chips<T extends string>({ label, value, options, onChange, className }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; className?: string }) {
  return (
    <div className={cn("w-full min-w-0", className)}>
      <span className="label" aria-hidden="true">
        {label}
      </span>
      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={o.value === value}
            onClick={() => onChange(o.value)}
            className={cn(
              "min-h-8 rounded-lg border px-2.5 text-[13px] font-medium transition-colors focus-visible:shadow-focus focus-visible:outline-none",
              o.value === value ? "border-brand-primary bg-brand-primary-light text-text-primary" : "border-border bg-surface-card text-text-secondary hover:border-border-hover hover:text-text-primary",
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** Colour dots plus a custom picker. `css` can be a gradient for the dot. */
export function Swatches({ label, value, onChange, colors, custom = true }: { label: string; value: string; onChange: (v: string) => void; colors: { value: string; label: string; css?: string }[]; custom?: boolean }) {
  const id = useId();
  const isCustom = !colors.some((c) => c.value === value);
  const dot = "h-8 w-8 rounded-full border border-black/10 shadow-xs transition-transform hover:scale-105 focus-visible:shadow-focus focus-visible:outline-none";
  const ring = "ring-2 ring-brand-primary ring-offset-2 ring-offset-surface-card";
  return (
    <div className="w-full min-w-0">
      <span className="label" aria-hidden="true">
        {label}
      </span>
      <div role="radiogroup" aria-label={label} className="flex flex-wrap items-center gap-2">
        {colors.map((c) => (
          <button key={c.value} type="button" role="radio" aria-checked={value === c.value} aria-label={c.label} title={c.label} onClick={() => onChange(c.value)} className={cn(dot, value === c.value && ring)} style={{ background: c.css ?? c.value }} />
        ))}
        {custom && (
          <label htmlFor={id} className={cn(dot, "relative cursor-pointer overflow-hidden", isCustom && ring)} style={{ background: isCustom && value.startsWith("#") ? value : "conic-gradient(#f43f5e,#f59e0b,#84cc16,#06b6d4,#6366f1,#d946ef,#f43f5e)" }}>
            <span className="sr-only">{label}</span>
            <input id={id} type="color" className="absolute inset-0 cursor-pointer opacity-0" value={value.startsWith("#") ? value : "#888888"} onChange={(e) => onChange(e.target.value)} />
          </label>
        )}
      </div>
    </div>
  );
}

export function Range({ label, value, onChange, min, max, step = 1, unit = "" }: { label: string; value: number; onChange: (v: number) => void; min: number; max: number; step?: number; unit?: string }) {
  return (
    <div className="w-full">
      <Slider label={label} value={value} onChange={onChange} min={min} max={max} step={step} showValue formatValue={(v) => `${v}${unit}`} thumbLabel={label} />
    </div>
  );
}

const GRADS: [string, string][] = [
  ["#c7d2fe", "#fbcfe8"],
  ["#a5b4fc", "#5eead4"],
  ["#fde68a", "#fca5a5"],
  ["#60a5fa", "#1e3a8a"],
  ["#1f2937", "#111827"],
];
const SOLIDS = ["#ffffff", "#eef1f5", "#111827"];

export type Stage = Backdrop & { pad: number; shadow: boolean };

/** Backdrop + padding + shadow state and controls. */
export function useStage(t: Record<string, string>, init: Partial<Stage> = {}, opts: { pad?: boolean; shadow?: boolean } = {}) {
  const [b, setB] = useState<Stage>({ mode: "gradient", c1: "#c7d2fe", c2: "#fbcfe8", pad: 10, shadow: true, ...init });
  const key = b.mode === "none" ? "none" : b.mode === "solid" ? b.c1 : `${b.c1},${b.c2}`;
  const colors = [
    { value: "none", label: t.bgNone, css: "repeating-conic-gradient(#d4d4d8 0 25%, #ffffff 0 50%) 0 0 / 10px 10px" },
    ...SOLIDS.map((s) => ({ value: s, label: s })),
    ...GRADS.map(([a, z]) => ({ value: `${a},${z}`, label: `${a} ${z}`, css: `linear-gradient(135deg, ${a}, ${z})` })),
  ];
  const pick = (v: string) => setB((cur) => (v === "none" ? { ...cur, mode: "none" } : v.includes(",") ? { ...cur, mode: "gradient", c1: v.split(",")[0], c2: v.split(",")[1] } : { ...cur, mode: "solid", c1: v }));
  const controls = (
    <>
      <Swatches label={t.backdrop} value={key} onChange={pick} colors={colors} />
      {opts.pad !== false && <Range label={t.padding} value={b.pad} onChange={(pad) => setB((cur) => ({ ...cur, pad }))} min={0} max={30} unit="%" />}
      {opts.shadow !== false && <Check label={t.shadow} v={b.shadow} set={(shadow) => setB((cur) => ({ ...cur, shadow }))} />}
    </>
  );
  return [b, controls] as const;
}
