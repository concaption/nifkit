"use client";
// Result block for CSV tools: preview table + copy/download in the input's delimiter.
// Reads t.result, t.rowsShown and the csv set keys via DataTable.
import { useMemo, type ReactNode } from "react";
import { CopyButton, DownloadButton, PaneHeader, type Common } from "../kit";
import { delimExt, tableToCsv, type Table } from "./csv";
import { DataTable, outFile } from "./ui";

export function CsvResult({ table, t, c, delim, fileBase, suffix, label, extra, max = 200 }: { table: Table; t: Record<string, string>; c: Common; delim: string; fileBase: string | null; suffix: string; label?: ReactNode; extra?: ReactNode; max?: number }) {
  const text = useMemo(() => tableToCsv(table, delim), [table, delim]);
  return (
    <div className="min-w-0 space-y-2">
      <PaneHeader label={label ?? t.result}>
        {extra}
        <DownloadButton data={text} filename={outFile(fileBase, suffix, delimExt(delim))} type="text/csv;charset=utf-8" c={c} variant="primary" />
        <CopyButton text={text} c={c} />
      </PaneHeader>
      <DataTable headers={table.headers} rows={table.rows} t={t} max={max} />
    </div>
  );
}
