"use client";
// Small UI pieces shared by the security pack's generators.
import type { ReactNode } from "react";
import { RefreshCw } from "@/components/icons";
import { IconButton } from "@/components/ui/IconButton";
import { cn } from "@/lib/utils";
import { CopyButton, DownloadButton, PaneHeader, type Common } from "../kit";

export type StrengthLabels = { weak: string; fair: string; strong: string; veryStrong: string; bits: string };

/** Entropy bar: <50 bits weak, <72 fair, <100 strong, else very strong. Four segments, so the level reads at a glance. */
export function Strength({ bits, l }: { bits: number; l: StrengthLabels }) {
  const b = Math.round(bits);
  const level = b >= 100 ? 4 : b >= 72 ? 3 : b >= 50 ? 2 : 1;
  const label = [l.weak, l.fair, l.strong, l.veryStrong][level - 1];
  const color = level >= 3 ? "bg-semantic-success" : level === 2 ? "bg-semantic-warning" : "bg-semantic-error";
  return (
    <div className="flex items-center gap-3">
      <div className="grid flex-1 grid-cols-4 gap-1" role="meter" aria-valuemin={0} aria-valuemax={128} aria-valuenow={b} aria-label={label}>
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className={cn("h-1.5 rounded-full transition-colors duration-200", i <= level ? color : "bg-surface-section")} />
        ))}
      </div>
      <p className="shrink-0 text-xs text-text-secondary">
        <span className="font-medium text-text-primary">{label}</span> · <span dir="ltr">{b}</span> {l.bits}
      </p>
    </div>
  );
}

/** Colours digits and symbols differently from letters, so a password is easy to read back or type. */
export function Highlighted({ value }: { value: string }) {
  return (
    <>
      {Array.from(value).map((ch, i) => (
        <span key={i} className={/[0-9]/.test(ch) ? "text-brand-primary" : /[A-Za-z]/.test(ch) ? undefined : "text-semantic-warning"}>
          {ch}
        </span>
      ))}
    </>
  );
}

/**
 * The generated value, big, with "generate another" and a primary Copy. Everything a generator page is for,
 * in one card; `children` (a strength meter, a hint) sits under it.
 */
export function Readout({ value, display, c, regenerate, regenerateLabel, empty, size = "lg", children }: { value: string; display?: ReactNode; c: Common; regenerate: () => void; regenerateLabel: string; empty?: string; size?: "lg" | "xl"; children?: ReactNode }) {
  return (
    <div className="panel space-y-3">
      <div className="flex items-center gap-2">
        <output
          className={cn("min-w-0 flex-1 break-all font-mono text-text-primary", size === "xl" ? "text-3xl tracking-[0.25em] sm:text-4xl" : "text-xl leading-8 sm:text-2xl sm:leading-9")}
          dir="ltr"
          aria-live="polite"
        >
          {value ? display ?? value : <span className="font-sans text-sm text-text-tertiary">{empty}</span>}
        </output>
        <IconButton label={regenerateLabel} variant="secondary" onClick={regenerate}>
          <RefreshCw size={16} aria-hidden="true" />
        </IconButton>
        <CopyButton text={value} c={c} variant="primary" size="md" />
      </div>
      {children}
    </div>
  );
}

/** Preset pills. `multi` turns them into independent toggles (aria-pressed) instead of a radio group. */
export function Chips<T extends string | number>({ label, value, options, onChange, showLabel = true, className }: { label: string; value: T; options: { value: T; label: string; title?: string }[]; onChange: (v: T) => void; showLabel?: boolean; className?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      {showLabel && (
        <span className="label" aria-hidden="true">
          {label}
        </span>
      )}
      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
        {options.map((o) => (
          <Pill key={String(o.value)} role="radio" on={o.value === value} title={o.title} onClick={() => onChange(o.value)}>
            {o.label}
          </Pill>
        ))}
      </div>
    </div>
  );
}

/** One pill button: a radio (role="radio") or a toggle (aria-pressed). */
export function Pill({ on, onClick, children, role, title, mono }: { on: boolean; onClick: () => void; children: ReactNode; role?: "radio"; title?: string; mono?: boolean }) {
  return (
    <button
      type="button"
      role={role}
      aria-checked={role ? on : undefined}
      aria-pressed={role ? undefined : on}
      title={title}
      onClick={onClick}
      className={cn(
        "min-h-8 min-w-10 rounded-lg border px-2.5 text-[13px] font-medium transition-colors focus-visible:shadow-focus focus-visible:outline-none touch:min-h-10",
        mono && "font-mono",
        on ? "border-brand-primary bg-brand-primary-light text-text-primary" : "border-border bg-surface-card text-text-secondary hover:border-border-hover hover:text-text-primary",
      )}
    >
      {children}
    </button>
  );
}

/** A list of generated values: one per row with its own copy button, plus copy all / download. */
export function ValueList({ values, c, label, filename, mono = true }: { values: string[]; c: Common; label: string; filename: string; mono?: boolean }) {
  const all = values.join("\n");
  return (
    <div className="panel">
      <PaneHeader label={label}>
        <DownloadButton data={all} filename={filename} c={c} />
        <CopyButton text={all} c={c} />
      </PaneHeader>
      <ul className="max-h-[28rem] divide-y divide-border overflow-auto rounded-xl border border-border">
        {values.map((v, i) => (
          <li key={i} className="flex items-center gap-2 bg-surface-card px-3 py-1.5">
            <span className={cn("min-w-0 flex-1 break-all text-sm text-text-primary", mono && "font-mono")} dir="ltr">
              {v}
            </span>
            <CopyButton text={v} c={c} variant="ghost" />
          </li>
        ))}
      </ul>
    </div>
  );
}
