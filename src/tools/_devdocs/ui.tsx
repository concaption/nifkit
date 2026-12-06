"use client";
// Small presentational pieces shared by the devdocs tools.
import type { ReactNode } from "react";
import { Check } from "@/components/icons";
import { Segmented as FxSegmented } from "@/components/ui/Segmented";
import { cn } from "@/lib/utils";
import { Chip, ChipGroup } from "../kit";

/** Segmented control with its label shown above it; scrolls inside its own box on narrow phones. */
export function LabeledSeg<T extends string>({ label, value, options, onChange, className }: { label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; className?: string }) {
  return (
    <div className={cn("min-w-0 max-w-full overflow-x-auto [scrollbar-width:none]", className)}>
      <FxSegmented showLabel label={label} value={value} options={options} onChange={onChange} />
    </div>
  );
}

/** Form on one side, sticky result on the other (stacked below lg). */
/** `resultFirst` puts the result above the form on phones (short forms with a visual result). */
export function SplitLayout({ form, result, wideResult, resultFirst }: { form: ReactNode; result: ReactNode; wideResult?: boolean; resultFirst?: boolean }) {
  return (
    <div className={cn("grid gap-4 lg:items-start", wideResult ? "lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]" : "lg:grid-cols-2")}>
      <div className="min-w-0 space-y-4">{form}</div>
      <div className={cn("min-w-0 space-y-4 lg:sticky lg:top-20", resultFirst && "order-first lg:order-none")}>{result}</div>
    </div>
  );
}

/** Monospace read-only code box (ltr). */
export function CodeBox({ children, className, label }: { children: ReactNode; className?: string; label?: string }) {
  return (
    <pre dir="ltr" aria-label={label} className={cn("overflow-auto whitespace-pre rounded-xl border border-border bg-surface-section p-4 font-mono text-[13px] leading-5 text-text-primary", className)}>
      {children}
    </pre>
  );
}

/** Small card heading used inside panels. */
export function SectionTitle({ children, end }: { children: ReactNode; end?: ReactNode }) {
  return (
    <div className="mb-3 flex min-h-8 flex-wrap items-center justify-between gap-2">
      <h2 className="text-sm font-semibold text-text-primary">{children}</h2>
      {end && <div className="flex flex-wrap items-center gap-1.5">{end}</div>}
    </div>
  );
}

/** Move an item inside an array. */
export function move<T>(list: T[], from: number, to: number) {
  if (to < 0 || to >= list.length) return list;
  const next = list.slice();
  const [x] = next.splice(from, 1);
  next.splice(to, 0, x);
  return next;
}

export const uid = () => Math.random().toString(36).slice(2, 10);

/** Single-choice chips (presets, formats): kit ChipGroup. `ltr` isolates a label that is code or a number. */
export function Chips<T extends string>({ label, value, options, onChange, showLabel = true, className }: { label: string; value: T; options: { value: T; label: ReactNode; title?: string; ltr?: boolean }[]; onChange: (v: T) => void; showLabel?: boolean; className?: string }) {
  return (
    <ChipGroup
      label={label}
      showLabel={showLabel}
      className={className}
      value={value}
      onChange={onChange}
      options={options.map((o) => ({ value: o.value, title: o.title, label: o.ltr ? <span dir="ltr">{o.label}</span> : o.label }))}
    />
  );
}

/** On/off chip with an optional count; a tick shows when on. */
export function ToggleChip({ on, set, children, count }: { on: boolean; set: (v: boolean) => void; children: ReactNode; count?: number }) {
  return (
    <Chip active={on} onClick={() => set(!on)} icon={on ? <Check size={14} aria-hidden="true" /> : undefined}>
      {children}
      {count != null && <span className={cn("tabular-nums", on ? "opacity-80" : "text-text-tertiary")}>{count}</span>}
    </Chip>
  );
}

/** Round progress readout: big "a/b" with a ring. */
export function ScoreRing({ value, total, label, tone = "brand" }: { value: number; total: number; label: string; tone?: "brand" | "success" | "warning" }) {
  const r = 26;
  const len = 2 * Math.PI * r;
  const pct = total ? value / total : 0;
  const color = tone === "success" ? "text-semantic-success" : tone === "warning" ? "text-semantic-warning" : "text-brand-primary";
  return (
    <div className="flex items-center gap-3" aria-live="polite">
      <svg width="64" height="64" viewBox="0 0 64 64" aria-hidden="true" className="shrink-0 -rotate-90">
        <circle cx="32" cy="32" r={r} fill="none" strokeWidth="6" className="stroke-surface-section" />
        <circle cx="32" cy="32" r={r} fill="none" strokeWidth="6" strokeLinecap="round" stroke="currentColor" className={cn(color, "transition-[stroke-dashoffset] duration-300")} strokeDasharray={len} strokeDashoffset={len * (1 - pct)} />
      </svg>
      <div className="min-w-0">
        <p className="text-2xl font-semibold leading-none tabular-nums text-text-primary" dir="ltr">
          {value}
          <span className="text-base font-normal text-text-tertiary">/{total}</span>
        </p>
        <p className="mt-1 text-xs text-text-secondary">{label}</p>
      </div>
    </div>
  );
}

/** Thin bar for a count against a limit; turns red when over. */
export function Meter({ n, max, min = 0 }: { n: number; max: number; min?: number }) {
  const over = n > max;
  const under = n < min;
  return (
    <span className="mt-1 block h-1 w-full overflow-hidden rounded-full bg-surface-section" aria-hidden="true">
      <span className={cn("block h-full rounded-full transition-[width] duration-200", over ? "bg-semantic-error" : under ? "bg-semantic-warning" : "bg-semantic-success")} style={{ width: `${Math.min(100, max ? (n / max) * 100 : 0)}%` }} />
    </span>
  );
}

/** Compact inline summary chips ("3 features", "2 fixes"). */
export function SummaryLine({ items }: { items: { label: ReactNode; value: ReactNode; tone?: "error" | "warning" | "success" }[] }) {
  return (
    <ul className="flex flex-wrap gap-1.5" aria-live="polite">
      {items.map((it, i) => (
        <li key={i} className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface-card px-2.5 py-1 text-xs text-text-secondary">
          <span className={cn("font-semibold tabular-nums", it.tone === "error" ? "text-semantic-error" : it.tone === "warning" ? "text-semantic-warning" : it.tone === "success" ? "text-semantic-success" : "text-text-primary")} dir="ltr">
            {it.value}
          </span>
          {it.label}
        </li>
      ))}
    </ul>
  );
}
