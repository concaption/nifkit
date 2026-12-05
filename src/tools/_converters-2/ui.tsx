"use client";
// UI pieces shared by the converters-2 and math-2 packs: live number input, mode switch, headline,
// precision select, step list and a value tile grid. Built on FoxReach tokens and the tool kit.
import { useId, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Select } from "@/components/ui/Select";
import { CopyButton, Segmented, type Common } from "../kit";
import { PRECISION_VALUES } from "./num";

/** Segmented tabs from 640 px up, a full-width select on phones where tabs would clip. */
export function ModeSwitch<T extends string>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; label: string }) {
  return (
    <>
      <div className="hidden sm:block">
        <Segmented value={value} onChange={onChange} label={label} options={options} />
      </div>
      <Select className="py-2.5 text-sm" containerClassName="sm:hidden" aria-label={label} value={value} onChange={(v) => onChange(v as T)} options={options} />
    </>
  );
}

/** Text input for numbers that updates on every keystroke. */
export function Num({
  label,
  value,
  onChange,
  prefix,
  suffix,
  hint,
  className,
  placeholder,
  ariaLabel,
  invalid,
}: {
  label?: ReactNode;
  value: string;
  onChange: (s: string) => void;
  prefix?: ReactNode;
  suffix?: ReactNode;
  hint?: ReactNode;
  className?: string;
  placeholder?: string;
  ariaLabel?: string;
  invalid?: boolean;
}) {
  const id = useId();
  return (
    <div className={cn("min-w-0", className)}>
      {label != null && (
        <label className="label" htmlFor={id}>
          {label}
        </label>
      )}
      <div
        className={cn(
          "flex items-center gap-2 rounded-xl border bg-surface-card px-4 shadow-xs transition-[border-color,box-shadow] duration-150 focus-within:border-brand-primary focus-within:shadow-focus hover:border-border-hover",
          invalid ? "border-semantic-error" : "border-border",
        )}
      >
        {prefix != null && <span className="shrink-0 text-sm text-text-tertiary">{prefix}</span>}
        <input
          id={id}
          type="text"
          inputMode="decimal"
          dir="ltr"
          autoComplete="off"
          spellCheck={false}
          aria-label={ariaLabel}
          aria-invalid={invalid || undefined}
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-10 min-w-0 flex-1 bg-transparent text-sm tabular-nums text-text-primary placeholder:text-text-muted focus:outline-none touch:min-h-11 touch:text-base"
        />
        {suffix != null && <span className="shrink-0 text-sm text-text-tertiary">{suffix}</span>}
      </div>
      {hint != null && <p className="mt-1 text-xs text-text-tertiary">{hint}</p>}
    </div>
  );
}

/** The headline answer: label, big value, optional sub line and copy. */
export function Headline({ label, value, sub, copy, c }: { label: ReactNode; value: ReactNode; sub?: ReactNode; copy?: string; c?: Common }) {
  return (
    <div className="panel flex flex-wrap items-start justify-between gap-3 border-brand-primary/30 bg-brand-primary-light/30" aria-live="polite">
      <div className="min-w-0">
        <div className="text-sm text-text-secondary">{label}</div>
        <div className="mt-1 break-words text-[28px] font-semibold leading-9 tracking-tight text-text-primary tabular-nums [overflow-wrap:anywhere]" dir="ltr">
          {value}
        </div>
        {sub != null && <div className="mt-1 text-sm text-text-secondary">{sub}</div>}
      </div>
      {copy != null && c && <CopyButton text={copy} c={c} />}
    </div>
  );
}

/** Precision select used by every converter. t needs: precision, pAuto, pSci, pDecimals ("{n} decimals"). */
export function PrecisionSelect({ value, onChange, t, className }: { value: string; onChange: (v: string) => void; t: Record<string, string>; className?: string }) {
  const opts = PRECISION_VALUES.map((v) => ({
    value: v,
    label: v === "auto" ? t.pAuto : v === "sci" ? t.pSci : (t.pDecimals ?? "{n}").replace("{n}", v),
  }));
  return <Select className="py-2.5 text-sm" containerClassName={className} label={t.precision} value={value} onChange={onChange} options={opts} />;
}

/** Numbered working steps. Each step is a short label and a formula line (LTR). */
export function Steps({ title, steps }: { title: ReactNode; steps: { label?: ReactNode; math: ReactNode }[] }) {
  if (!steps.length) return null;
  return (
    <div className="panel">
      <h2 className="mb-3 text-sm font-medium text-text-primary">{title}</h2>
      <ol className="space-y-2.5">
        {steps.map((s, i) => (
          <li key={i} className="flex gap-3">
            <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-brand-primary-light text-xs font-semibold text-brand-primary">{i + 1}</span>
            <div className="min-w-0">
              {s.label != null && <div className="text-sm text-text-secondary">{s.label}</div>}
              <div className="overflow-x-auto font-mono text-[13.5px] leading-6 text-text-primary" dir="ltr">
                {s.math}
              </div>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Grid of labelled values, each copyable by click. */
export function ValueGrid({ items, c }: { items: { label: ReactNode; value: string; copy?: string; active?: boolean; onClick?: () => void }[]; c: Common }) {
  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((it, i) => (
        <div key={i} className={cn("flex min-w-0 items-center gap-2 rounded-xl border bg-surface-card p-3 shadow-xs", it.active ? "border-brand-primary" : "border-border")}>
          <div className="min-w-0 flex-1">
            <div className="truncate text-xs text-text-secondary">{it.label}</div>
            <div className="break-all font-mono text-[15px] tabular-nums text-text-primary" dir="ltr">
              {it.value}
            </div>
          </div>
          <CopyButton text={it.copy ?? it.value} c={c} variant="ghost" />
        </div>
      ))}
    </div>
  );
}

/** Small key/value table (results). */
export function KV({ rows, className }: { rows: [ReactNode, ReactNode][]; className?: string }) {
  return (
    <div className={cn("panel p-0", className)}>
      <table className="w-full text-sm">
        <tbody>
          {rows.map(([k, v], i) => (
            <tr key={i} className={cn(i > 0 && "border-t border-border")}>
              <th scope="row" className="px-4 py-2 text-start font-normal text-text-secondary">
                {k}
              </th>
              <td className="px-4 py-2 text-end font-mono tabular-nums text-text-primary" dir="ltr">
                {v}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
