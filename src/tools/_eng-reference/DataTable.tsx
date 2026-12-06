"use client";
// Reference table for the eng-reference pack: search, click-to-sort headers, copy as CSV or TSV,
// download CSV and print. Rows are plain records; `render` lets a column show rich content while
// sorting, searching and copying use the raw value.
import { type ReactNode, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Check, ChevronsUpDown, Copy, Print } from "@/components/icons";
import { IconButton } from "@/components/ui/IconButton";
import { Button } from "@/components/ui/Button";
import { SearchInput } from "@/components/ui/SearchInput";
import { cn } from "@/lib/utils";
import { CopyButton, DownloadButton, copyText, fmt, type Common } from "../kit";

export type Cell = string | number | null | undefined;
export type Row = Record<string, Cell>;
export type Col = {
  key: string;
  label: string;
  /** Numeric column: sorted numerically, aligned to the end, shown left-to-right. */
  num?: boolean;
  /** Left-to-right content (symbols, formulas). */
  ltr?: boolean;
  render?: (row: Row) => ReactNode;
  /** Text used for copy/CSV when the raw value is not what you want. */
  text?: (row: Row) => string;
  className?: string;
};

export function cellText(col: Col, row: Row) {
  if (col.text) return col.text(row);
  const v = row[col.key];
  return v === null || v === undefined ? "" : String(v);
}

function toDelimited(cols: Col[], rows: Row[], d: "," | "\t") {
  const esc = (s: string) => (d === "," && /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s.replace(/[\t\n]/g, " "));
  return [cols.map((c) => esc(c.label)).join(d), ...rows.map((r) => cols.map((c) => esc(cellText(c, r))).join(d))].join("\n");
}

export type TableStrings = { search: string; copyCsv: string; copyTsv: string; downloadCsv: string; print: string; rows: string; noRows: string };

export function DataTable({
  cols,
  rows,
  c,
  s,
  filename,
  caption,
  onRowClick,
  selected,
  toolbar,
  initialSort,
  maxHeight = "70vh",
  searchable = true,
}: {
  cols: Col[];
  rows: Row[];
  c: Common;
  s: TableStrings;
  filename: string;
  caption: string;
  onRowClick?: (row: Row, index: number) => void;
  selected?: (row: Row) => boolean;
  toolbar?: ReactNode;
  initialSort?: { key: string; dir: 1 | -1 };
  maxHeight?: string;
  searchable?: boolean;
}) {
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(initialSort ?? null);

  const view = useMemo(() => {
    const needle = q.trim().toLowerCase();
    let out = needle ? rows.filter((r) => cols.some((col) => cellText(col, r).toLowerCase().includes(needle))) : rows.slice();
    if (sort) {
      const col = cols.find((x) => x.key === sort.key);
      if (col) {
        out = out.slice().sort((a, b) => {
          const va = a[col.key], vb = b[col.key];
          const ea = va === null || va === undefined || va === "", eb = vb === null || vb === undefined || vb === "";
          if (ea || eb) return ea && eb ? 0 : ea ? 1 : -1; // blanks last either way
          if (col.num) return (Number(va) - Number(vb)) * sort.dir;
          return String(va).localeCompare(String(vb), undefined, { numeric: true }) * sort.dir;
        });
      }
    }
    return out;
  }, [rows, cols, q, sort]);

  const csv = useMemo(() => toDelimited(cols, view, ","), [cols, view]);
  const tsv = useMemo(() => toDelimited(cols, view, "\t"), [cols, view]);

  const clickSort = (key: string) =>
    setSort((cur) => (!cur || cur.key !== key ? { key, dir: 1 } : cur.dir === 1 ? { key, dir: -1 } : null));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        {searchable && (
          <div className="w-full sm:w-64">
            <SearchInput value={q} onChange={setQ} placeholder={s.search} ariaLabel={s.search} size="sm" debounceMs={120} />
          </div>
        )}
        {toolbar}
        <div className="flex flex-wrap items-center gap-2 sm:ms-auto">
          <CopyButton text={csv} c={{ ...c, copy: s.copyCsv }} />
          <CopyButton text={tsv} c={{ ...c, copy: s.copyTsv }} />
          <DownloadButton data={csv} filename={`${filename}.csv`} type="text/csv;charset=utf-8" c={c} label={s.downloadCsv} />
          <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => window.print()}>
            <Print size={15} aria-hidden="true" />
            {s.print}
          </Button>
        </div>
      </div>
      <div className="panel overflow-auto p-0 print:max-h-none print:overflow-visible" style={{ maxHeight }}>
        <table className="w-full border-collapse text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead className="sticky top-0 z-[1] bg-surface-card print:static">
            <tr className="border-b border-border text-text-secondary">
              {cols.map((col) => {
                const active = sort?.key === col.key;
                return (
                  <th
                    key={col.key}
                    scope="col"
                    aria-sort={active ? (sort!.dir === 1 ? "ascending" : "descending") : "none"}
                    className={cn("whitespace-nowrap px-3 py-2 font-medium", col.num ? "text-end" : "text-start")}
                  >
                    <button type="button" onClick={() => clickSort(col.key)} className="inline-flex items-center gap-1 rounded-sm hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none">
                      {col.label}
                      {active ? sort!.dir === 1 ? <ArrowUp size={12} aria-hidden="true" /> : <ArrowDown size={12} aria-hidden="true" /> : <ChevronsUpDown size={12} className="opacity-40 print:hidden" aria-hidden="true" />}
                    </button>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {view.map((r, i) => (
              <tr
                key={i}
                onClick={onRowClick ? () => onRowClick(r, i) : undefined}
                className={cn(
                  "border-b border-border last:border-0",
                  onRowClick && "cursor-pointer hover:bg-surface-section",
                  selected?.(r) && "bg-brand-primary-light/50",
                )}
              >
                {cols.map((col) => (
                  <td
                    key={col.key}
                    dir={col.num || col.ltr ? "ltr" : undefined}
                    className={cn("whitespace-nowrap px-3 py-1.5", col.num ? "text-end tabular-nums" : "text-start", col.className)}
                  >
                    {col.render ? col.render(r) : cellText(col, r) || <span className="text-text-muted">-</span>}
                  </td>
                ))}
              </tr>
            ))}
            {!view.length && (
              <tr>
                <td colSpan={cols.length} className="px-3 py-6 text-center text-text-tertiary">
                  {s.noRows}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-text-tertiary print:hidden">{fmt(s.rows, { n: view.length, total: rows.length })}</p>
    </div>
  );
}

/** Pick the shared table strings out of a tool's `t`. */
export function tableStrings(t: Record<string, string>): TableStrings {
  return { search: t.search, copyCsv: t.copyCsv, copyTsv: t.copyTsv, downloadCsv: t.downloadCsv, print: t.print, rows: t.rows, noRows: t.noRows };
}


/** Icon-only copy button for one cell value. */
export function CopyIcon({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return (
    <IconButton
      label={label}
      size="sm"
      variant="ghost"
      onClick={async (e) => {
        e.stopPropagation();
        await copyText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1200);
      }}
    >
      {done ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
    </IconButton>
  );
}
