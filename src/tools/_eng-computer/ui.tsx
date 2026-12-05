"use client";
// Small presentational helpers shared by the eng-computer tools.
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Fixed hues for groups / processes inside diagrams (user content, readable on light and dark). */
export const HUES = ["#3b82f6", "#ef4444", "#22c55e", "#a855f7", "#f59e0b", "#14b8a6", "#ec4899", "#6366f1", "#84cc16", "#f97316", "#06b6d4", "#64748b"];

export function DataTable({ head, rows, className, ltr = true, caption, highlight }: { head: ReactNode[]; rows: ReactNode[][]; className?: string; ltr?: boolean; caption?: ReactNode; highlight?: (i: number) => string | undefined }) {
  return (
    <div className={cn("max-w-full overflow-auto rounded-xl border border-border", className)} dir={ltr ? "ltr" : undefined}>
      <table className="w-full border-collapse text-sm tabular-nums">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={i} scope="col" className="whitespace-nowrap border-b border-border bg-surface-section px-3 py-2 text-start text-xs font-medium text-text-secondary">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className={cn("border-b border-border last:border-0", highlight?.(i))}>
              {r.map((c, j) => (
                <td key={j} className="whitespace-nowrap px-3 py-1.5 text-text-primary">
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Section heading inside a result panel. */
export function H({ children, end }: { children: ReactNode; end?: ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <h2 className="text-sm font-semibold text-text-primary">{children}</h2>
      {end && <div className="flex flex-wrap items-center gap-2">{end}</div>}
    </div>
  );
}

/** Monospace value line (expressions, bit strings). */
export function Mono({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <code dir="ltr" className={cn("break-all font-mono text-[13px] text-text-primary", className)}>
      {children}
    </code>
  );
}

/** Parse a whitespace / comma separated list of numbers (decimal, 0x hex, 0b binary). Returns null on garbage. */
export function parseNums(s: string, opts: { int?: boolean; min?: number } = {}): number[] | null {
  const parts = s.split(/[\s,;]+/).filter(Boolean);
  const out: number[] = [];
  for (const p of parts) {
    let v: number;
    if (/^0x[0-9a-f]+$/i.test(p)) v = parseInt(p.slice(2), 16);
    else if (/^0b[01]+$/i.test(p)) v = parseInt(p.slice(2), 2);
    else v = Number(p);
    if (!Number.isFinite(v)) return null;
    if (opts.int && !Number.isInteger(v)) return null;
    if (opts.min !== undefined && v < opts.min) return null;
    out.push(v);
  }
  return out;
}
