"use client";
// One result grid for every SQL tool in the pack: row count, copy/download as CSV or JSON,
// renders the first rows and grows on demand so huge results do not freeze the tab.
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { toCsv } from "../csv";
import { CopyButton, DownloadButton, fmt, type Common } from "../kit";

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
    <div className="panel min-w-0 space-y-3 p-0">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4">
        <p className="text-sm font-medium text-text-primary">
          {title && <span className="me-2 font-mono text-text-secondary" dir="ltr">{title}</span>}
          {fmt(t.gridRows, { n: grid.rows.length.toLocaleString(), cols: grid.columns.length })}
        </p>
        <div className="flex flex-wrap gap-1.5">
          <CopyButton text={grid.rows.length ? gridToCsv(grid) : ""} c={c} />
          <DownloadButton data={gridToCsv(grid)} filename={`${name}.csv`} type="text/csv;charset=utf-8" c={c} label="CSV" />
          <DownloadButton data={gridToJson(grid)} filename={`${name}.json`} type="application/json" c={c} label="JSON" />
        </div>
      </div>
      <div className="max-h-[480px] overflow-auto border-t border-border">
        <table className="w-full border-collapse text-[13px]" dir="ltr">
          <thead className="sticky top-0 z-10 bg-surface-section">
            <tr>
              <th className="w-10 border-b border-border px-2 py-2 text-end font-normal text-text-muted">#</th>
              {grid.columns.map((col, i) => (
                <th key={i} className="whitespace-nowrap border-b border-border px-3 py-2 text-start font-semibold text-text-primary">
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="odd:bg-surface-card even:bg-surface-section/40 hover:bg-brand-primary-light/30">
                <td className="border-b border-border px-2 py-1.5 text-end font-mono text-text-muted">{i + 1}</td>
                {grid.columns.map((_, j) => {
                  const v = r[j];
                  const isNull = v === null || v === undefined;
                  const num = typeof v === "number" || typeof v === "bigint";
                  return (
                    <td key={j} className={`max-w-[360px] truncate border-b border-border px-3 py-1.5 font-mono ${num ? "text-end tabular-nums" : "text-start"} ${isNull ? "italic text-text-muted" : "text-text-primary"}`} title={isNull ? "NULL" : cellText(v)}>
                      {isNull ? "NULL" : cellText(v)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {!grid.rows.length && <p className="px-4 py-6 text-center text-sm text-text-tertiary">{t.gridEmpty}</p>}
      </div>
      {grid.rows.length > shown && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 pb-4">
          <p className="text-xs text-text-tertiary">{fmt(t.gridShowing, { n: shown.toLocaleString(), total: grid.rows.length.toLocaleString() })}</p>
          <Button size="sm" variant="secondary" onClick={() => setShown((s) => s + PAGE * 4)}>
            {t.gridMore}
          </Button>
        </div>
      )}
      {grid.rows.length <= shown && <div className="pb-1" />}
    </div>
  );
}
