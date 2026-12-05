"use client";
// Ranked term table with share bars and a "show more" step. Used by the frequency and keyword tools.
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";

export type Row = { term: string; count: number; extra?: ReactNode };

export function FreqTable({
  rows,
  total,
  labels,
  step = 100,
  extraHead,
  className,
}: {
  rows: Row[];
  /** Denominator for the share column. */
  total: number;
  labels: { rank: string; term: string; count: string; share: string; more: string; empty: string };
  step?: number;
  extraHead?: string;
  className?: string;
}) {
  const [shown, setShown] = useState(step);
  if (!rows.length) return <p className="py-6 text-center text-sm text-text-tertiary">{labels.empty}</p>;
  const max = rows[0].count;
  return (
    <div className={cn("min-w-0", className)}>
      <div className="max-h-[70vh] overflow-auto">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-surface-card">
            <tr className="border-b border-border text-xs text-text-secondary">
              <th className="w-10 py-2 pe-2 text-start font-medium">{labels.rank}</th>
              <th className="py-2 pe-3 text-start font-medium">{labels.term}</th>
              <th className="py-2 pe-3 text-end font-medium">{labels.count}</th>
              <th className="py-2 pe-3 text-end font-medium">{labels.share}</th>
              {extraHead && <th className="py-2 pe-3 text-start font-medium">{extraHead}</th>}
              <th className="hidden w-1/4 py-2 sm:table-cell" aria-hidden="true" />
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, shown).map((r, i) => (
              <tr key={r.term} className="border-b border-border last:border-0">
                <td className="py-1.5 pe-2 tabular-nums text-text-tertiary">{i + 1}</td>
                <td className="break-all py-1.5 pe-3 font-medium text-text-primary" dir="auto">
                  {r.term}
                </td>
                <td className="py-1.5 pe-3 text-end tabular-nums text-text-primary">{r.count.toLocaleString()}</td>
                <td className="py-1.5 pe-3 text-end tabular-nums text-text-secondary" dir="ltr">
                  {total ? ((r.count / total) * 100).toFixed(2) : "0.00"}%
                </td>
                {extraHead && <td className="py-1.5 pe-3">{r.extra}</td>}
                <td className="hidden py-1.5 sm:table-cell">
                  <div className="h-2 overflow-hidden rounded-full bg-surface-section">
                    <div className="h-full rounded-full bg-brand-primary/70" style={{ width: `${Math.max(2, (r.count / max) * 100)}%` }} />
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > shown && (
        <Button type="button" size="sm" variant="ghost" className="mt-2" onClick={() => setShown((s) => s + step * 5)}>
          {labels.more.replace("{n}", (rows.length - shown).toLocaleString())}
        </Button>
      )}
    </div>
  );
}
