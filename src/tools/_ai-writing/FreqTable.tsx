"use client";
// Ranked term table with share bars and a "show more" step. Used by the frequency and keyword tools.
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import { DataTable, EmptyState, type DataColumn } from "../kit";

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
  if (!rows.length) return <EmptyState compact bare icon={null} title={labels.empty} />;
  const max = rows[0].count;
  const cols: DataColumn<Row & { rank: number }>[] = [
    { key: "rank", header: labels.rank, numeric: true, align: "start", width: "2.5rem", className: "text-text-tertiary", render: (r) => r.rank },
    { key: "term", header: labels.term, wrap: true, className: "font-medium", render: (r) => <span dir="auto">{r.term}</span> },
    { key: "count", header: labels.count, numeric: true, render: (r) => r.count.toLocaleString() },
    { key: "share", header: labels.share, numeric: true, className: "text-text-secondary", render: (r) => `${total ? ((r.count / total) * 100).toFixed(2) : "0.00"}%` },
    ...(extraHead ? [{ key: "extra", header: extraHead, render: (r: Row) => r.extra }] : []),
    {
      key: "bar",
      header: "",
      width: "25%",
      className: "hidden sm:table-cell",
      render: (r) => (
        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-surface-section" aria-hidden="true">
          <div className="h-full rounded-full bg-brand-primary/70" style={{ width: `${Math.max(2, (r.count / max) * 100)}%` }} />
        </div>
      ),
    },
  ];
  return (
    <div className={cn("min-w-0", className)}>
      <DataTable framed={false} dense maxHeight="70vh" rowKey={(r) => r.term} columns={cols} rows={rows.slice(0, shown).map((r, i) => ({ ...r, rank: i + 1 }))} />
      {rows.length > shown && (
        <Button type="button" size="sm" variant="ghost" className="mt-2" onClick={() => setShown((s) => s + step * 5)}>
          {labels.more.replace("{n}", (rows.length - shown).toLocaleString())}
        </Button>
      )}
    </div>
  );
}
