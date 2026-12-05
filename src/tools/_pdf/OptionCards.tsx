"use client";
// Card-style single choice (title + one-line hint) for the pdf pack. Arrow keys move the selection.
import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { RadioDot } from "@/components/ui/Radio";
import { cn } from "@/lib/utils";

export function OptionCards<T extends string>({ value, onChange, options, label, className }: { value: T; onChange: (v: T) => void; options: { value: T; label: ReactNode; hint?: ReactNode }[]; label: string; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const key = (e: KeyboardEvent<HTMLButtonElement>, cur: T) => {
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    const fwd = e.key === "ArrowDown" || e.key === (rtl ? "ArrowLeft" : "ArrowRight");
    const back = e.key === "ArrowUp" || e.key === (rtl ? "ArrowRight" : "ArrowLeft");
    if (!fwd && !back) return;
    e.preventDefault();
    const i = options.findIndex((o) => o.value === cur);
    const next = options[(i + (fwd ? 1 : -1) + options.length) % options.length];
    onChange(next.value);
    ref.current?.querySelector<HTMLButtonElement>(`[data-value="${CSS.escape(next.value)}"]`)?.focus();
  };
  return (
    <div ref={ref} role="radiogroup" aria-label={label} className={cn("grid gap-2 sm:grid-cols-2 lg:grid-cols-4", className)}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            data-value={o.value}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => key(e, o.value)}
            className={cn(
              "group flex items-start gap-2.5 rounded-xl border p-3 text-start transition-[background-color,border-color,box-shadow] duration-150 focus-visible:shadow-focus focus-visible:outline-none",
              on ? "border-brand-primary bg-brand-primary-light/50" : "border-border bg-surface-card hover:border-border-hover",
            )}
          >
            <RadioDot checked={on} className="mt-0.5" />
            <span className="min-w-0">
              <span className="block text-sm font-medium text-text-primary">{o.label}</span>
              {o.hint && <span className="mt-0.5 block text-xs text-text-tertiary">{o.hint}</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}
