"use client";
// UI pieces shared by the utilities pack: live number inputs, a headline result, a growth chart
// and a scrollable table. Built on FoxReach tokens and the tool kit.
import { useId, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Select } from "@/components/ui/Select";
import { CopyButton, DownloadButton, Segmented, type Common } from "../kit";

/** Mode or category switch: segmented tabs from 640 px up, a full-width select on phones where tabs would clip. */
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

/** A text input for numbers that updates on every keystroke (NumberField only commits on blur). */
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
}) {
  const id = useId();
  return (
    <div className={cn("min-w-0", className)}>
      {label != null && (
        <label className="label" htmlFor={id}>
          {label}
        </label>
      )}
      <div className="flex items-center gap-2 rounded-xl border border-border bg-surface-card px-4 shadow-xs transition-[border-color,box-shadow] duration-150 focus-within:border-brand-primary focus-within:shadow-focus hover:border-border-hover">
        {prefix != null && <span className="shrink-0 text-sm text-text-tertiary">{prefix}</span>}
        <input
          id={id}
          type="text"
          inputMode="decimal"
          dir="ltr"
          autoComplete="off"
          spellCheck={false}
          aria-label={ariaLabel}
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

/** The headline answer of a calculator: label, big value, optional sub line and copy. */
export function Headline({ label, value, sub, copy, c }: { label: ReactNode; value: ReactNode; sub?: ReactNode; copy?: string; c?: Common }) {
  return (
    <div className="panel flex flex-wrap items-start justify-between gap-3 border-brand-primary/30 bg-brand-primary-light/30">
      <div className="min-w-0">
        <div className="text-sm text-text-secondary">{label}</div>
        <div className="mt-1 break-words text-[30px] font-semibold leading-9 tracking-tight text-text-primary tabular-nums" dir="ltr">
          {value}
        </div>
        {sub != null && <div className="mt-1 text-sm text-text-secondary">{sub}</div>}
      </div>
      {copy != null && c && <CopyButton text={copy} c={c} />}
    </div>
  );
}

/** Stacked bar chart (two series) for growth over periods. Colors follow the theme. */
export function StackedBars({ data, aLabel, bLabel, xLabel }: { data: { x: string; a: number; b: number }[]; aLabel: string; bLabel: string; xLabel?: string }) {
  if (!data.length) return null;
  const max = Math.max(...data.map((d) => d.a + d.b), 1);
  const W = 1000,
    H = 200,
    gap = data.length > 40 ? 1 : (W / data.length) * 0.2;
  const bw = W / data.length - gap;
  const step = Math.ceil(data.length / 10);
  return (
    <div className="panel">
      <div className="mb-3 flex flex-wrap items-center gap-4 text-xs text-text-secondary">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-brand-primary-light" aria-hidden="true" />
          {aLabel}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-brand-primary" aria-hidden="true" />
          {bLabel}
        </span>
        {xLabel && <span className="ms-auto text-text-tertiary">{xLabel}</span>}
      </div>
      <div dir="ltr">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-44 w-full sm:h-56" role="img" aria-label={`${aLabel} / ${bLabel}`}>
          {data.map((d, i) => {
            const x = i * (bw + gap);
            const ha = (d.a / max) * H,
              hb = (d.b / max) * H;
            return (
              <g key={i}>
                <rect x={x} y={H - ha} width={Math.max(bw, 1)} height={Math.max(ha, 0)} className="fill-brand-primary-light" />
                <rect x={x} y={H - ha - hb} width={Math.max(bw, 1)} height={Math.max(hb, 0)} className="fill-brand-primary" />
                <title>{`${d.x}: ${aLabel} ${d.a.toLocaleString(undefined, { maximumFractionDigits: 2 })}, ${bLabel} ${d.b.toLocaleString(undefined, { maximumFractionDigits: 2 })}`}</title>
              </g>
            );
          })}
        </svg>
        <div className="relative mt-1 h-4 text-[11px] tabular-nums text-text-tertiary" aria-hidden="true">
          {data.map((d, i) =>
            i % step === 0 ? (
              <span key={i} className="absolute -translate-x-1/2" style={{ left: `${((i + 0.5) / data.length) * 100}%` }}>
                {d.x}
              </span>
            ) : null,
          )}
        </div>
      </div>
    </div>
  );
}

/** Scrollable data table with optional CSV download. Numeric cells are right-aligned (end). */
export function DataTable({ head, rows, csv, filename, c, title }: { head: string[]; rows: (string | number)[][]; csv?: string; filename?: string; c: Common; title?: ReactNode }) {
  return (
    <div className="panel p-0">
      {(title || csv) && (
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
          <div className="text-sm font-medium text-text-primary">{title}</div>
          {csv && filename && <DownloadButton data={csv} filename={filename} type="text/csv;charset=utf-8" c={c} label="CSV" />}
        </div>
      )}
      <div className="max-h-96 overflow-auto">
        <table className="w-full text-sm tabular-nums">
          <thead className="sticky top-0 bg-surface-section text-text-secondary">
            <tr>
              {head.map((h, i) => (
                <th key={i} scope="col" className={cn("whitespace-nowrap px-4 py-2 font-medium", i === 0 ? "text-start" : "text-end")}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="border-t border-border">
                {r.map((v, j) => (
                  <td key={j} className={cn("whitespace-nowrap px-4 py-1.5 text-text-primary", j === 0 ? "text-start" : "text-end")} dir={j === 0 ? undefined : "ltr"}>
                    {v}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Small "x of y" proportion bar (e.g. principal vs interest). */
export function SplitBar({ a, b, aLabel, bLabel }: { a: number; b: number; aLabel: string; bLabel: string }) {
  const tot = a + b;
  if (!(tot > 0)) return null;
  const pa = (a / tot) * 100;
  return (
    <div className="panel space-y-2">
      <div className="flex h-3 overflow-hidden rounded-full bg-surface-section" dir="ltr">
        <div className="bg-brand-primary-light" style={{ width: `${pa}%` }} />
        <div className="bg-brand-primary" style={{ width: `${100 - pa}%` }} />
      </div>
      <div className="flex flex-wrap justify-between gap-2 text-xs text-text-secondary">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-brand-primary-light" aria-hidden="true" />
          {aLabel} {pa.toFixed(1)}%
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-brand-primary" aria-hidden="true" />
          {bLabel} {(100 - pa).toFixed(1)}%
        </span>
      </div>
    </div>
  );
}

/** A Stats grid cell that spans both columns on phones, for long numbers that would wrap mid-number. */
export function Wide({ children }: { children: ReactNode }) {
  return <div className="col-span-2 min-w-0 sm:col-span-1 [&>*]:h-full">{children}</div>;
}
