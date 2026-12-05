"use client";
// Small UI pieces shared by the image-2 pack: colour field, colour swatches, preset chips.
import { useId } from "react";
import { cn } from "@/lib/utils";
import { Field } from "../kit";

/** Every format the pack's tools can open. The kit drop zone turns this into format chips. */
export const IMG_ACCEPT = "image/jpeg,image/png,image/webp,image/avif,image/gif,image/bmp,image/svg+xml";

/** Labelled native colour picker styled with the `color-input` utility. */
export function ColorField({ label, value, onChange, disabled }: { label: string; value: string; onChange: (v: string) => void; disabled?: boolean }) {
  const id = useId();
  return (
    <Field label={label} htmlFor={id}>
      <input id={id} type="color" className="color-input w-16" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}

/** A slider wrapper with a sensible min width inside Controls rows. */
export function Grow({ children, w = "min-w-48" }: { children: React.ReactNode; w?: string }) {
  return <div className={`${w} flex-1`}>{children}</div>;
}

/** Preset pills (a radio group). Wraps instead of scrolling, so every choice is visible on a phone. */
export function Chips<T extends string>({ label, value, options, onChange, className }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <span className="label" aria-hidden="true">
        {label}
      </span>
      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
        {options.map((o) => {
          const on = o.value === value;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => onChange(o.value)}
              className={cn(
                "min-h-8 rounded-lg border px-2.5 text-[13px] font-medium transition-colors focus-visible:shadow-focus focus-visible:outline-none touch:min-h-10",
                on ? "border-brand-primary bg-brand-primary-light text-text-primary" : "border-border bg-surface-card text-text-secondary hover:border-border-hover hover:text-text-primary",
              )}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Colour swatches with a custom picker at the end. `colors` are CSS backgrounds (a hex colour or a gradient);
 * `value` is whatever was picked. The last dot opens the native colour input for any other colour.
 */
export function Swatches({ label, value, onChange, colors, custom = true }: { label: string; value: string; onChange: (v: string) => void; colors: { value: string; label: string; css?: string }[]; custom?: boolean }) {
  const id = useId();
  const isCustom = !colors.some((c) => c.value === value);
  const dot = "h-8 w-8 rounded-full border border-black/10 shadow-xs transition-transform focus-visible:shadow-focus focus-visible:outline-none touch:h-10 touch:w-10";
  const ring = "ring-2 ring-brand-primary ring-offset-2 ring-offset-surface-card";
  return (
    <div className="min-w-0">
      <span className="label" aria-hidden="true">
        {label}
      </span>
      <div role="radiogroup" aria-label={label} className="flex flex-wrap items-center gap-2">
        {colors.map((c) => (
          <button
            key={c.value}
            type="button"
            role="radio"
            aria-checked={value === c.value}
            aria-label={c.label}
            title={c.label}
            onClick={() => onChange(c.value)}
            className={cn(dot, "hover:scale-105", value === c.value && ring)}
            style={{ background: c.css ?? c.value }}
          />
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

/** Common colours for text, rings, bars and backgrounds. Labels are hex codes (nothing to translate). */
export const BASIC = ["#ffffff", "#111111", "#ef4444", "#f59e0b", "#22c55e", "#3b82f6", "#a855f7"].map((v) => ({ value: v, label: v }));
