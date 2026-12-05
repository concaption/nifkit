"use client";
// CSV input shared by the data-4 pack: a file drop, a paste box, delimiter and header controls.
import { useMemo, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { Check, FileDrop, PaneHeader, fmt, formatBytes, type Common } from "../kit";
import { guessDelim, parseCsv } from "../csv";

export type CsvState = {
  text: string;
  fileName: string;
  rows: string[][];
  header: boolean;
  delim: string;
  /** Column names: the header row, or Column 1, Column 2... */
  cols: string[];
  /** Data rows (without the header row). */
  body: string[][];
};

/** Strings every data-4 CSV tool carries in its `t`. */
export const CSV_KEYS = ["pasteCsv", "delimiter", "auto", "comma", "semicolon", "tab", "pipe", "hasHeader", "column", "rowsCols", "loadSample"] as const;

export function useCsv(initial = "", initialHeader = true) {
  const [text, setText] = useState(initial);
  const [fileName, setFileName] = useState("");
  const [delimSel, setDelimSel] = useState("auto");
  const [header, setHeader] = useState(initialHeader);
  const state = useMemo(() => {
    const delim = delimSel === "auto" ? guessDelim(text) : delimSel;
    const rows = text.trim() ? parseCsv(text.replace(/^\uFEFF/, ""), delim) : [];
    const width = rows.reduce((m, r) => Math.max(m, r.length), 0);
    const head = header && rows.length ? rows[0] : [];
    const cols = Array.from({ length: width }, (_, i) => (head[i] ?? "").trim() || `__col${i + 1}`);
    return { text, fileName, rows, header, delim, cols, body: header ? rows.slice(1) : rows };
  }, [text, fileName, delimSel, header]);
  return { state, setText, setFileName, delimSel, setDelimSel, setHeader };
}

/** Replace the "__colN" placeholder with a translated "Column N". */
export const colLabel = (name: string, t: Record<string, string>) => (/^__col(\d+)$/.test(name) ? fmt(t.column, { n: name.slice(5) }) : name);

export function CsvInput({ csv, t, c, sample, extra, className, noHeader }: { csv: ReturnType<typeof useCsv>; t: Record<string, string>; c: Common; sample?: string; extra?: ReactNode; className?: string; noHeader?: boolean }) {
  const { state, setText, setFileName, delimSel, setDelimSel, setHeader } = csv;
  const width = state.cols.length;
  return (
    <div className={cn("panel min-w-0 space-y-3", className)}>
      <FileDrop
        compact
        accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain"
        c={c}
        onFiles={async ([f]) => {
          setText(await f.text());
          setFileName(f.name);
        }}
      />
      <div>
        <PaneHeader label={t.pasteCsv} htmlFor="csv-in">
          {sample && (
            <Button type="button" size="sm" variant="ghost" onClick={() => (setText(sample), setFileName(""))}>
              {t.loadSample}
            </Button>
          )}
          <Button type="button" size="sm" variant="ghost" disabled={!state.text} onClick={() => (setText(""), setFileName(""))}>
            {c.clear}
          </Button>
        </PaneHeader>
        <textarea id="csv-in" className="code-field min-h-40" value={state.text} onChange={(e) => (setText(e.target.value), setFileName(""))} spellCheck={false} dir="auto" placeholder={"name,email,city\nAda,ada@example.com,London"} />
      </div>
      <div className="flex flex-wrap items-end gap-4">
        <div className="w-full sm:w-44">
          <Select
            label={t.delimiter}
            size="sm"
            value={delimSel}
            onChange={setDelimSel}
            options={[
              { value: "auto", label: t.auto },
              { value: ",", label: t.comma },
              { value: ";", label: t.semicolon },
              { value: "\t", label: t.tab },
              { value: "|", label: t.pipe },
            ]}
          />
        </div>
        {!noHeader && <Check label={t.hasHeader} v={state.header} set={setHeader} />}
        {extra}
      </div>
      {state.rows.length > 0 && (
        <p className="text-xs text-text-tertiary" aria-live="polite">
          {state.fileName ? `${state.fileName} · ${formatBytes(new Blob([state.text]).size)} · ` : ""}
          {fmt(t.rowsCols, { rows: state.body.length, cols: width })}
        </p>
      )}
    </div>
  );
}

/** Small, scrollable preview table. */
export function MiniTable({ head, rows, max = 50, className }: { head?: string[]; rows: (string | number)[][]; max?: number; className?: string }) {
  return (
    <div className={cn("max-h-96 overflow-auto rounded-xl border border-border", className)}>
      <table className="w-full border-collapse text-[13px]">
        {head && (
          <thead className="sticky top-0 bg-surface-section">
            <tr>
              {head.map((h, i) => (
                <th key={i} className="whitespace-nowrap border-b border-border px-3 py-2 text-start font-semibold text-text-primary" dir="auto">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
        )}
        <tbody>
          {rows.slice(0, max).map((r, i) => (
            <tr key={i} className="border-b border-border last:border-0">
              {r.map((v, j) => (
                <td key={j} className="max-w-72 truncate px-3 py-1.5 text-text-secondary" dir="auto" title={String(v)}>
                  {v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

