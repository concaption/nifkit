"use client";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { CopyButton, DataTable as KitTable, type Common } from "../kit";

/** A labelled monospace textarea (LTR) that the home page's paste feature can fill. */
export function CodeArea({
  id,
  label,
  value,
  onChange,
  rows = 6,
  placeholder,
  mono = true,
  actions,
  className,
}: {
  id: string;
  label: ReactNode;
  value: string;
  onChange: (v: string) => void;
  rows?: number;
  placeholder?: string;
  mono?: boolean;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={id} className="text-sm font-medium text-text-primary">
          {label}
        </label>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      <textarea
        id={id}
        dir="ltr"
        rows={rows}
        value={value}
        spellCheck={false}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={cn(
          "w-full resize-y rounded-xl border border-border bg-surface-card px-4 py-3 text-sm text-text-primary placeholder:text-text-muted hover:border-border-hover focus:border-brand-primary focus:shadow-focus focus:outline-none",
          mono && "font-mono",
        )}
      />
    </div>
  );
}

/** Simple data table with a horizontal scroll at narrow widths. Kit DataTable; `ltrCols` are monospace, left-to-right. */
export function DataTable({ head, rows, caption, ltrCols = [] }: { head: ReactNode[]; rows: ReactNode[][]; caption?: string; ltrCols?: number[] }) {
  return <KitTable caption={caption} maxHeight={null} columns={head.map((h, i) => (ltrCols.includes(i) ? { header: h, mono: true, wrap: true } : { header: h, wrap: true }))} rows={rows} />;
}

/** Label / value rows, each value with its own copy button. */
export function Outputs({ rows, c }: { rows: [ReactNode, string][]; c: Common }) {
  return (
    <div className="panel divide-y divide-border p-0">
      {rows.map(([k, v], i) => (
        <div key={i} className="flex flex-col gap-1.5 px-4 py-3 sm:flex-row sm:items-start sm:gap-4">
          <span className="text-sm text-text-secondary sm:w-44 sm:shrink-0 sm:pt-1">{k}</span>
          <pre className="min-w-0 flex-1 whitespace-pre-wrap rounded-lg bg-surface-section px-2.5 py-1.5 text-start font-mono text-[13px] text-text-primary [overflow-wrap:anywhere]" dir="ltr">
            {v}
          </pre>
          <CopyButton text={v} c={c} />
        </div>
      ))}
    </div>
  );
}
