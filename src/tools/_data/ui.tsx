"use client";
// Shared UI for the data pack. Components read a few fixed keys from the tool's `t`:
//   openFile, delimiter, auto, tab, hasHeader, rowsShown ("Showing {shown} of {total} rows"), example
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ChevronDown, Sparkles, Upload } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { Check, Controls, CopyButton, Segmented, DownloadButton, ErrorText, PaneHeader, fmt, formatBytes, type Common } from "../kit";
import { guessDelim, parseCsv, toTable, type Table } from "./csv";

type T = Record<string, string>;

/** Button that opens a text file and hands back its contents. */
export function OpenFileButton({ label, accept, onText, size = "sm" }: { label: string; accept?: string; onText: (text: string, file: File) => void; size?: "sm" | "md" }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button type="button" size={size} variant="ghost" className="gap-1.5" onClick={() => ref.current?.click()}>
        <Upload size={15} aria-hidden="true" />
        {label}
      </Button>
      <input
        ref={ref}
        type="file"
        hidden
        accept={accept}
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) onText(await f.text(), f);
        }}
      />
    </>
  );
}

/** Debounce big strings so typing in a large document stays smooth. */
export function useDeferredText(s: string, limit = 200_000, ms = 250) {
  const [d, setD] = useState(s);
  useEffect(() => {
    if (s.length < limit) return setD(s);
    const id = setTimeout(() => setD(s), ms);
    return () => clearTimeout(id);
  }, [s, limit, ms]);
  return d;
}

/** Text area with drag-and-drop of a text file. */
export function DropTextarea({ value, onChange, label, className, placeholder, rows, onFile, readOnly, dir = "auto" }: { value: string; onChange?: (s: string) => void; label: string; className?: string; placeholder?: string; rows?: number; onFile?: (text: string, f: File) => void; readOnly?: boolean; dir?: "auto" | "ltr" }) {
  const [over, setOver] = useState(false);
  return (
    <textarea
      className={cn("code-field min-h-64", over && "border-brand-primary", readOnly && "bg-surface-section", className)}
      value={value}
      readOnly={readOnly}
      rows={rows}
      onChange={(e) => onChange?.(e.target.value)}
      spellCheck={false}
      dir={dir}
      placeholder={placeholder}
      aria-label={label}
      onDragOver={(e) => {
        if (!onFile) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={async (e) => {
        if (!onFile) return;
        const f = e.dataTransfer.files?.[0];
        if (!f) return;
        e.preventDefault();
        setOver(false);
        onFile(await f.text(), f);
      }}
    />
  );
}

/**
 * Two-pane text transform with file open, drag-and-drop, copy and download.
 * `transform` may throw; the message is shown under the output.
 */
export function TextIO({
  t,
  c,
  transform,
  initial = "",
  inputLabel,
  outputLabel,
  controls,
  outName = "output.txt",
  accept,
  placeholder,
  footer,
  outDir = "auto",
  errorAction,
  value,
  onValue,
}: {
  t: T;
  c: Common;
  transform: (s: string) => string;
  initial?: string;
  inputLabel?: string;
  outputLabel?: string;
  controls?: ReactNode;
  outName?: string | ((fileBase: string | null) => string);
  accept?: string;
  placeholder?: string;
  footer?: (input: string, output: string) => ReactNode;
  outDir?: "auto" | "ltr";
  /** Rendered under the error message, e.g. a "Fix it" button. */
  errorAction?: (input: string, setInput: (s: string) => void) => ReactNode;
  /** Optional controlled input. */
  value?: string;
  onValue?: (s: string) => void;
}) {
  const [own, setOwn] = useState(initial);
  const input = value ?? own;
  const setInput = onValue ?? setOwn;
  const [file, setFile] = useState<string | null>(null);
  const deferred = useDeferredText(input);
  let output = "";
  let error: string | null = null;
  try {
    output = deferred ? transform(deferred) : "";
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }
  const name = typeof outName === "function" ? outName(file) : outName;
  return (
    <div className="space-y-4">
      {controls && <Controls>{controls}</Controls>}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <PaneHeader label={inputLabel ?? c.input}>
            <OpenFileButton
              label={t.openFile}
              accept={accept}
              onText={(s, f) => {
                setInput(s);
                setFile(f.name.replace(/\.[^.]+$/, ""));
              }}
            />
            <ClearOrExample empty={!input} sample={initial} t={t} c={c} onClear={() => (setInput(""), setFile(null))} onSample={() => (setInput(initial), setFile(null))} />
          </PaneHeader>
          <DropTextarea className="min-h-48 lg:min-h-72" value={input} onChange={setInput} label={inputLabel ?? c.input} placeholder={placeholder} onFile={(s, f) => (setInput(s), setFile(f.name.replace(/\.[^.]+$/, "")))} />
        </div>
        <div className="min-w-0">
          <PaneHeader label={outputLabel ?? c.output}>
            <DownloadButton data={output} filename={name} c={c} />
            <CopyButton text={output} c={c} variant="primary" />
          </PaneHeader>
          <DropTextarea className="min-h-48 lg:min-h-72" value={output} readOnly label={outputLabel ?? c.output} dir={outDir} />
          <ErrorText msg={error} />
          {error && errorAction?.(deferred, setInput)}
        </div>
      </div>
      {footer && !error && footer(deferred, output)}
    </div>
  );
}

/** "Clear" while there is input; "Try an example" once the input is empty (only if a sample exists). */
export function ClearOrExample({ empty, sample, t, c, onClear, onSample }: { empty: boolean; sample?: string; t: T; c: Common; onClear: () => void; onSample: () => void }) {
  if (empty && sample && t.example)
    return (
      <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={onSample}>
        <Sparkles size={15} aria-hidden="true" />
        {t.example}
      </Button>
    );
  return (
    <Button type="button" size="sm" variant="ghost" disabled={empty} onClick={onClear}>
      {c.clear}
    </Button>
  );
}

/**
 * Toggle that reveals rarely used options. Inside a `Controls` row the options wrap onto their own line.
 * Reads t.moreOptions and t.fewerOptions.
 */
export function MoreOptions({ t, children }: { t: T; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" size="sm" variant="ghost" className="gap-1" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {open ? t.fewerOptions : t.moreOptions}
        <ChevronDown size={15} aria-hidden="true" className={cn("transition-transform", open && "rotate-180")} />
      </Button>
      {open && <div className="flex w-full flex-wrap items-end gap-4">{children}</div>}
    </>
  );
}

export const delimOptions = (t: T, withAuto = true) => [
  ...(withAuto ? [{ value: "auto", label: t.auto }] : []),
  { value: ",", label: ", (comma)" },
  { value: ";", label: "; (semicolon)" },
  { value: "\t", label: t.tab },
  { value: "|", label: "| (pipe)" },
];

export type CsvState = ReturnType<typeof useCsv>;

/** CSV input state: text, delimiter (auto by default), header flag and the parsed table. */
export function useCsv(initial = "", initialHeader = true) {
  const [text, setText] = useState(initial);
  const [delim, setDelim] = useState("auto");
  const [header, setHeader] = useState(initialHeader);
  const [fileName, setFileName] = useState<string | null>(null);
  const deferred = useDeferredText(text);
  const eff = delim === "auto" ? guessDelim(deferred) : delim;
  const raw = useMemo(() => parseCsv(deferred, eff), [deferred, eff]);
  const table: Table = useMemo(() => toTable(raw, header), [raw, header]);
  return { text, setText, delim, setDelim, eff, header, setHeader, fileName, setFileName, raw, table, size: deferred.length, sample: initial };
}

/** CSV paste/drop/open input with delimiter and header controls. */
export function CsvInput({ csv, t, c, label, rows = 10, extra, compact }: { csv: CsvState; t: T; c: Common; label?: string; rows?: number; extra?: ReactNode; compact?: boolean }) {
  const load = (s: string, f: File) => {
    csv.setText(s);
    csv.setFileName(f.name.replace(/\.[^.]+$/, ""));
  };
  return (
    <div className="min-w-0 space-y-3">
      <PaneHeader label={label ?? c.input}>
        <OpenFileButton label={t.openFile} accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain" onText={load} />
        <ClearOrExample empty={!csv.text} sample={csv.sample} t={t} c={c} onClear={() => (csv.setText(""), csv.setFileName(null))} onSample={() => (csv.setText(csv.sample), csv.setFileName(null))} />
      </PaneHeader>
      <DropTextarea className={compact ? "min-h-40" : "min-h-56"} rows={rows} value={csv.text} onChange={csv.setText} label={label ?? c.input} onFile={load} />
      <div className="flex flex-wrap items-end gap-4">
        <Select label={t.delimiter} size="sm" containerClassName="w-44" value={csv.delim} onChange={csv.setDelim} options={delimOptions(t)} />
        <Check label={t.hasHeader} v={csv.header} set={csv.setHeader} />
        {extra}
        {csv.text && (
          <span className="ms-auto self-center text-xs text-text-tertiary" dir="ltr">
            {csv.table.rows.length} × {csv.table.headers.length} · {formatBytes(csv.size)}
          </span>
        )}
      </div>
    </div>
  );
}

/** Read-only preview table. Renders at most `max` rows. */
export function DataTable({ headers, rows, t, max = 200, highlight, className, rowNumbers = true, onHeaderClick, headerExtra }: { headers: string[]; rows: string[][]; t: T; max?: number; highlight?: (r: number, c: number) => string | undefined; className?: string; rowNumbers?: boolean; onHeaderClick?: (i: number) => void; headerExtra?: (i: number) => ReactNode }) {
  const shown = rows.slice(0, max);
  return (
    <div className={cn("min-w-0", className)}>
      <div className="max-h-[32rem] overflow-auto rounded-xl border border-border bg-surface-card">
        <table className="w-full border-collapse text-sm" dir="auto">
          <thead className="sticky top-0 z-[1] bg-surface-section">
            <tr>
              {rowNumbers && <th className="border-b border-border px-2 py-2 text-end text-xs font-medium text-text-muted">#</th>}
              {headers.map((h, i) => (
                <th key={i} scope="col" className="whitespace-nowrap border-b border-border px-3 py-2 text-start font-medium text-text-primary">
                  {onHeaderClick ? (
                    <button type="button" className="inline-flex items-center gap-1 hover:text-brand-primary" onClick={() => onHeaderClick(i)}>
                      {h}
                      {headerExtra?.(i)}
                    </button>
                  ) : (
                    <>
                      {h}
                      {headerExtra?.(i)}
                    </>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((r, ri) => (
              <tr key={ri} className="border-b border-border last:border-0">
                {rowNumbers && <td className="px-2 py-1.5 text-end text-xs tabular-nums text-text-muted">{ri + 1}</td>}
                {headers.map((_, ci) => (
                  <td key={ci} className={cn("max-w-[24rem] truncate whitespace-nowrap px-3 py-1.5 text-text-secondary", highlight?.(ri, ci))} title={r[ci]}>
                    {r[ci]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > max && <p className="mt-1.5 text-xs text-text-tertiary">{fmt(t.rowsShown, { shown: max, total: rows.length })}</p>}
    </div>
  );
}

/** Small horizontal bar used in column summaries. */
export function Bar({ value, max, className }: { value: number; max: number; className?: string }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <div className={cn("h-2 w-full overflow-hidden rounded-full bg-surface-section", className)}>
      <div className="h-full rounded-full bg-brand-primary" style={{ width: `${pct}%` }} />
    </div>
  );
}

export function outFile(base: string | null, suffix: string, ext: string) {
  return `${base ?? "data"}${suffix}.${ext}`;
}

/** Table preview of CSV text (first 50 rows). Reads t.preview and t.rowsShown. */
export function CsvPreview({ text, delim, header = true, t }: { text: string; delim: string; header?: boolean; t: T }) {
  const table = useMemo(() => (text ? toTable(parseCsv(text, delim), header) : null), [text, delim, header]);
  if (!table || !table.headers.length) return null;
  return (
    <div className="min-w-0 space-y-2">
      <p className="text-sm font-medium text-text-primary">{t.preview}</p>
      <DataTable headers={table.headers} rows={table.rows} t={t} max={50} />
    </div>
  );
}

/** Segmented control with a visible label above it (the kit one only sets aria-label). */
export function Seg<V extends string>({ label, value, options, onChange }: { label: string; value: V; options: { value: V; label: string }[]; onChange: (v: V) => void }) {
  return (
    <div className="min-w-0">
      <p className="label">{label}</p>
      <Segmented label={label} value={value} options={options} onChange={onChange} />
    </div>
  );
}
