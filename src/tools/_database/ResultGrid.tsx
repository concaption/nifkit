"use client";
// One result grid for every SQL tool in the pack: row count, copy/download as CSV or JSON,
// renders the first rows and grows on demand so huge results do not freeze the tab.
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { toCsv } from "../csv";
import { cn } from "@/lib/utils";
import { CopyButton, DataTable, DownloadButton, fmt, type Common } from "../kit";

export type GridData = { columns: string[]; rows: unknown[][] };

const PAGE = 500;

export function cellText(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "bigint") return v.toString();
  if (v instanceof Uint8Array) return `BLOB (${v.length} B)`;
  if (v instanceof Date) return v.toISOString();
  if (typeof v === "object") return JSON.stringify(v, (_, x) => (typeof x === "bigint" ? x.toString() : x));
  return String(v);
}

export function gridToCsv(g: GridData) {
  return toCsv([g.columns, ...g.rows.map((r) => r.map(cellText))]);
}

export function gridToJson(g: GridData) {
  return JSON.stringify(
    g.rows.map((r) => Object.fromEntries(g.columns.map((c, i) => [c, typeof r[i] === "bigint" ? Number(r[i]) : r[i] instanceof Uint8Array ? cellText(r[i]) : r[i]]))),
    null,
    2,
  );
}

export function ResultGrid({ grid, t, c, name = "result", title }: { grid: GridData; t: Record<string, string>; c: Common; name?: string; title?: string }) {
  const [shown, setShown] = useState(PAGE);
  const rows = grid.rows.slice(0, shown);
  return (
    <div className="min-w-0 space-y-2">
      <DataTable
        dense
        striped
        maxHeight="30rem"
        title={
          <>
            {title && (
              <span className="me-2 font-mono text-text-secondary" dir="ltr">
                {title}
              </span>
            )}
            {fmt(t.gridRows, { n: grid.rows.length.toLocaleString(), cols: grid.columns.length })}
          </>
        }
        actions={
          <>
            <CopyButton text={grid.rows.length ? gridToCsv(grid) : ""} c={c} />
            <DownloadButton data={gridToCsv(grid)} filename={`${name}.csv`} type="text/csv;charset=utf-8" c={c} label="CSV" />
            <DownloadButton data={gridToJson(grid)} filename={`${name}.json`} type="application/json" c={c} label="JSON" />
          </>
        }
        empty={t.gridEmpty}
        rows={rows.map((r) => ({ r }))}
        rowClassName={() => "hover:bg-brand-primary-light/30"}
        columns={[
          { key: "#", header: "#", numeric: true, className: "w-px text-text-muted", render: (_, i) => i + 1 },
          ...grid.columns.map((col, j) => ({
            key: String(j),
            header: <span dir="ltr">{col}</span>,
            render: ({ r }: { r: unknown[] }) => {
              const v = r[j];
              const isNull = v === null || v === undefined;
              const num = typeof v === "number" || typeof v === "bigint";
              const text = isNull ? "NULL" : cellText(v);
              return (
                <span dir="ltr" title={text} className={cn("block max-w-[360px] truncate font-mono text-[13px]", num && "text-end tabular-nums", isNull ? "italic text-text-muted" : "text-text-primary")}>
                  {text}
                </span>
              );
            },
          })),
        ]}
      />
      {grid.rows.length > shown && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-text-tertiary">{fmt(t.gridShowing, { n: shown.toLocaleString(), total: grid.rows.length.toLocaleString() })}</p>
          <Button size="sm" variant="secondary" onClick={() => setShown((s) => s + PAGE * 4)}>
            {t.gridMore}
          </Button>
        </div>
      )}
    </div>
  );
}
