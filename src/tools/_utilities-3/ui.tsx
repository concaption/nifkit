"use client";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { CopyButton, type Common } from "../kit";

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

/** Simple striped data table with a horizontal scroll at narrow widths. */
export function DataTable({ head, rows, caption, ltrCols = [] }: { head: ReactNode[]; rows: ReactNode[][]; caption?: string; ltrCols?: number[] }) {
  return (
    <div className="panel overflow-x-auto p-0">
      <table className="w-full text-sm">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr className="border-b border-border text-text-secondary">
            {head.map((h, i) => (
              <th key={i} className="whitespace-nowrap px-3 py-2 text-start font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-border align-top last:border-0">
              {r.map((cell, j) => (
                <td key={j} className={cn("px-3 py-2", ltrCols.includes(j) && "font-mono text-xs")} dir={ltrCols.includes(j) ? "ltr" : undefined}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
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
