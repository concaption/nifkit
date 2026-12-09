"use client";
// Editable data table for diagrams: type in cells, paste a block from a spreadsheet (it grows the table), import a
// CSV/TSV file, edit everything as text, add or delete rows and columns, transpose. Strings come from the tool's `t`
// with the `grid*` keys (see GRID_KEYS); English fallbacks keep it usable while a tool is being built.
import { useEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import { ArrowLeftRight, FileSpreadsheet, Plus, Table, Trash2, Type, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { cn } from "@/lib/utils";
import { fmt } from "../kit";
import { colName, MAX_COLS, MAX_ROWS, normalize, parseTable, pasteAt, tableToCsv, transpose, type Table as TableData } from "./table";

/** String keys DataGrid reads from `t`. */
export const GRID_KEYS = ["gridAddRow", "gridAddCol", "gridDelRow", "gridDelCol", "gridAsText", "gridAsTable", "gridImport", "gridTranspose", "gridHint", "gridCell", "gridColName", "gridMore", "gridTextLabel"] as const;

const FALLBACK: Record<(typeof GRID_KEYS)[number], string> = {
  gridAddRow: "Add row",
  gridAddCol: "Add column",
  gridDelRow: "Delete row {n}",
  gridDelCol: "Delete column {name}",
  gridAsText: "Edit as text",
  gridAsTable: "Edit as table",
  gridImport: "Import CSV",
  gridTranspose: "Swap rows and columns",
  gridHint: "Paste cells from a spreadsheet into any cell. Enter moves down.",
  gridCell: "Row {r}, {col}",
  gridColName: "Name of column {n}",
  gridMore: "{n} more rows. Edit as text to see them all.",
  gridTextLabel: "Data as CSV",
};

const SHOWN = 300;

export function DataGrid({
  table,
  onChange,
  t,
  colColors,
  minCols = 1,
  maxCols = MAX_COLS,
  className,
  allowTranspose = true,
  colTypes,
}: {
  table: TableData;
  /** `merge` groups keystrokes in one cell into one undo step. */
  onChange: (next: TableData, merge?: string) => void;
  t: Record<string, string>;
  /** Optional colour dot per column (series colour). */
  colColors?: (string | null | undefined)[];
  minCols?: number;
  maxCols?: number;
  className?: string;
  allowTranspose?: boolean;
  /** Optional per-column note under the header (e.g. "number", "date"). */
  colTypes?: (string | null | undefined)[];
}) {
  const s = (k: (typeof GRID_KEYS)[number]) => t[k] ?? FALLBACK[k];
  const [mode, setMode] = useState<"grid" | "text">("grid");
  const [text, setText] = useState("");
  const [textErr, setTextErr] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const focusNext = useRef<[number, number] | null>(null);

  useEffect(() => {
    if (mode === "text") setText(tableToCsv(table));
    // Only when switching to text mode; typing in the box updates the table, not the other way round.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  useEffect(() => {
    const f = focusNext.current;
    if (!f) return;
    focusNext.current = null;
    wrap.current?.querySelector<HTMLInputElement>(`[data-cell="${f[0]}:${f[1]}"]`)?.focus();
  });

  const setCell = (r: number, c: number, v: string) => {
    if (r < 0) {
      const cols = [...table.cols];
      cols[c] = v;
      onChange({ ...table, cols }, `h${c}`);
    } else {
      const rows = table.rows.map((row, i) => (i === r ? row.map((x, j) => (j === c ? v : x)) : row));
      onChange({ ...table, rows }, `c${r}:${c}`);
    }
  };
  const addRow = (at = table.rows.length) => {
    if (table.rows.length >= MAX_ROWS) return;
    const rows = [...table.rows];
    rows.splice(at, 0, Array(table.cols.length).fill(""));
    onChange({ ...table, rows });
  };
  const delRow = (i: number) => onChange({ ...table, rows: table.rows.filter((_, j) => j !== i) });
  const addCol = () => {
    if (table.cols.length >= maxCols) return;
    onChange(normalize({ cols: [...table.cols, colName(table.cols.length)], rows: table.rows }));
  };
  const delCol = (c: number) => {
    if (table.cols.length <= minCols) return;
    onChange({ cols: table.cols.filter((_, j) => j !== c), rows: table.rows.map((r) => r.filter((_, j) => j !== c)) });
  };

  const onPaste = (e: ClipboardEvent<HTMLInputElement>, r: number, c: number) => {
    const txt = e.clipboardData.getData("text/plain");
    if (!/[\t\n]/.test(txt.replace(/\r?\n$/, ""))) return;
    e.preventDefault();
    onChange(pasteAt(table, r, c, txt));
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>, r: number, c: number) => {
    if (e.key === "Enter" || e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const up = e.key === "ArrowUp" || (e.key === "Enter" && e.shiftKey);
      const nr = up ? Math.max(-1, r - 1) : r + 1;
      if (nr >= table.rows.length) {
        if (e.key !== "Enter") return;
        addRow();
      }
      focusNext.current = [nr, c];
      if (nr < table.rows.length) wrap.current?.querySelector<HTMLInputElement>(`[data-cell="${nr}:${c}"]`)?.focus();
    }
  };

  const applyText = (v: string) => {
    setText(v);
    const parsed = parseTable(v);
    setTextErr(!parsed);
    if (parsed) onChange(parsed, "text");
  };

  const importFile = async (f: File | undefined) => {
    if (!f) return;
    const parsed = parseTable(await f.text());
    if (parsed) {
      onChange(parsed);
      if (mode === "text") setText(tableToCsv(parsed));
    }
  };

  const cellCls = "h-9 w-full min-w-[6.5rem] bg-transparent px-2.5 text-[13px] text-text-primary outline-none placeholder:text-text-muted focus:bg-brand-primary-light/40 focus:shadow-[inset_0_0_0_2px_rgb(var(--fx-brand-primary))] touch:h-11";
  const shown = table.rows.slice(0, SHOWN);

  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex flex-wrap items-center gap-1.5">
        <Button variant="secondary" size="sm" className="gap-1.5" onClick={() => setMode(mode === "grid" ? "text" : "grid")}>
          {mode === "grid" ? <Type size={15} aria-hidden="true" /> : <Table size={15} aria-hidden="true" />}
          {mode === "grid" ? s("gridAsText") : s("gridAsTable")}
        </Button>
        <Button variant="secondary" size="sm" className="gap-1.5" onClick={() => file.current?.click()}>
          <FileSpreadsheet size={15} aria-hidden="true" />
          {s("gridImport")}
        </Button>
        {allowTranspose && (
          <Button variant="ghost" size="sm" className="gap-1.5" onClick={() => onChange(transpose(table))}>
            <ArrowLeftRight size={15} aria-hidden="true" />
            {s("gridTranspose")}
          </Button>
        )}
        <input
          ref={file}
          type="file"
          accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain"
          hidden
          onChange={(e) => {
            importFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>

      {mode === "text" ? (
        <div>
          <label className="sr-only" htmlFor="kd-grid-text">
            {s("gridTextLabel")}
          </label>
          <textarea
            id="kd-grid-text"
            dir="ltr"
            spellCheck={false}
            rows={Math.min(16, Math.max(6, text.split("\n").length + 1))}
            className={cn("code-field w-full", textErr && "border-semantic-error")}
            value={text}
            onChange={(e) => applyText(e.target.value)}
          />
        </div>
      ) : (
        <>
          <div ref={wrap} className="max-h-[26rem] overflow-auto rounded-xl border border-border bg-surface-card">
            <table className="w-full border-collapse text-start">
              <thead className="sticky top-0 z-10 bg-surface-section">
                <tr>
                  <th className="w-10 border-b border-border" aria-hidden="true" />
                  {table.cols.map((name, c) => (
                    <th key={c} className="border-b border-s border-border p-0 align-top font-normal">
                      <div className="flex items-center">
                        {colColors?.[c] && <span aria-hidden="true" className="ms-2 h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: colColors[c]! }} />}
                        <input
                          dir="auto"
                          data-cell={`-1:${c}`}
                          aria-label={fmt(s("gridColName"), { n: c + 1 })}
                          value={name}
                          onChange={(e) => setCell(-1, c, e.target.value)}
                          onKeyDown={(e) => onKey(e, -1, c)}
                          onPaste={(e) => onPaste(e, -1, c)}
                          className={cn(cellCls, "font-semibold")}
                        />
                        {table.cols.length > minCols && (
                          <IconButton label={fmt(s("gridDelCol"), { name: name || colName(c) })} size="sm" className="me-0.5 shrink-0 opacity-50 hover:opacity-100 focus-visible:opacity-100" onClick={() => delCol(c)}>
                            <X size={13} aria-hidden="true" />
                          </IconButton>
                        )}
                      </div>
                      {colTypes?.[c] && <div className="px-2.5 pb-1 text-[11px] text-text-muted">{colTypes[c]}</div>}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((row, r) => (
                  <tr key={r} className="group">
                    <td className="w-10 border-t border-border p-0 text-center align-middle">
                      <span className="text-[11px] tabular-nums text-text-muted group-focus-within:hidden group-hover:hidden">{r + 1}</span>
                      <IconButton label={fmt(s("gridDelRow"), { n: r + 1 })} size="sm" className="hidden group-focus-within:inline-flex group-hover:inline-flex" onClick={() => delRow(r)}>
                        <Trash2 size={13} aria-hidden="true" />
                      </IconButton>
                    </td>
                    {row.map((v, c) => (
                      <td key={c} className="border-s border-t border-border p-0">
                        <input
                          dir="auto"
                          data-cell={`${r}:${c}`}
                          aria-label={fmt(s("gridCell"), { r: r + 1, col: table.cols[c] || colName(c) })}
                          value={v}
                          onChange={(e) => setCell(r, c, e.target.value)}
                          onKeyDown={(e) => onKey(e, r, c)}
                          onPaste={(e) => onPaste(e, r, c)}
                          className={cellCls}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {table.rows.length > SHOWN && <p className="text-xs text-text-tertiary">{fmt(s("gridMore"), { n: table.rows.length - SHOWN })}</p>}
          <div className="flex flex-wrap items-center gap-1.5">
            <Button variant="secondary" size="sm" className="gap-1.5" onClick={() => addRow()} disabled={table.rows.length >= MAX_ROWS}>
              <Plus size={15} aria-hidden="true" />
              {s("gridAddRow")}
            </Button>
            <Button variant="secondary" size="sm" className="gap-1.5" onClick={addCol} disabled={table.cols.length >= maxCols}>
              <Plus size={15} aria-hidden="true" />
              {s("gridAddCol")}
            </Button>
            <span className="text-xs text-text-tertiary">{s("gridHint")}</span>
          </div>
        </>
      )}
    </div>
  );
}
