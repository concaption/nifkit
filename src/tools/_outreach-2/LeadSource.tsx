"use client";
// Lead list input shared by the outreach-2 CSV tools: a drop zone plus an always-visible paste box (so the home
// page's paste-anything panel can fill it), chunked parsing, a column picker and a capped preview table.
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Download } from "@/components/icons";
import { FileDrop, download, fmt, formatBytes, type Common } from "../kit";
import { ONE_COLUMN, parseCsvAsync, pickDelim, rowsToTable, tableToCsvAsync, type Table } from "./table";

export type Leads = {
  table: Table;
  fileName: string;
  delim: string;
  text: string;
  setText: (s: string) => void;
  loadFile: (f: File) => void;
  clear: () => void;
  busy: boolean;
  progress: number;
  error: string | null;
  size: number;
  /** Bumps each time a new table is parsed. */
  version: number;
};

const BIG = 2_000_000; // above this many characters the paste box shows a summary instead of the full text

export function useLeads(initial = "", fallbackHeader = "email"): Leads {
  const [text, setTextState] = useState(initial);
  const [fileText, setFileText] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  const [size, setSize] = useState(0);
  const [table, setTable] = useState<Table>({ headers: [], rows: [] });
  const [delim, setDelim] = useState(",");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const job = useRef(0);

  const source = fileText ?? text;
  useEffect(() => {
    const id = ++job.current;
    if (!source.trim()) {
      setTable({ headers: [], rows: [] });
      setBusy(false);
      return;
    }
    const wait = fileText != null ? 0 : source.length > 100_000 ? 400 : 150;
    const timer = setTimeout(async () => {
      setBusy(true);
      setProgress(0);
      setError(null);
      try {
        const d = pickDelim(source);
        const rows = await parseCsvAsync(source.replace(/^\uFEFF/, ""), d, (p) => id === job.current && setProgress(p));
        if (id !== job.current) return;
        setDelim(d === ONE_COLUMN ? "," : d);
        setTable(rowsToTable(rows, fallbackHeader));
        setVersion((v) => v + 1);
      } catch (e) {
        if (id === job.current) setError(e instanceof Error ? e.message : String(e));
      } finally {
        if (id === job.current) setBusy(false);
      }
    }, wait);
    return () => clearTimeout(timer);
  }, [source, fileText, fallbackHeader]);

  const setText = useCallback((s: string) => {
    setFileText(null);
    setFileName("");
    setSize(0);
    setTextState(s);
  }, []);
  const loadFile = useCallback((f: File) => {
    f.text().then((s) => {
      setFileName(f.name);
      setSize(f.size);
      if (s.length > BIG) {
        setTextState("");
        setFileText(s);
      } else {
        setFileText(null);
        setTextState(s);
      }
    });
  }, []);
  const clear = useCallback(() => {
    setFileText(null);
    setFileName("");
    setSize(0);
    setTextState("");
  }, []);
  return { table, fileName, delim, text, setText, loadFile, clear, busy, progress, error, size, version };
}

/**
 * Strings used (from the tool's `t`): lsPaste, lsPlaceholder, lsRows, lsReading, lsHint, lsBigFile.
 */
export function LeadSource({ leads, t, c, sample, sampleName = "sample-leads.csv", label }: { leads: Leads; t: Record<string, string>; c: Common; sample?: string; sampleName?: string; label?: string }) {
  const { table, busy, progress, fileName, size } = leads;
  const big = !leads.text && !!fileName && size > 0;
  return (
    <div className="space-y-3">
      <FileDrop
        accept=".csv,.tsv,.txt,text/csv,text/plain,text/tab-separated-values"
        onFiles={(f) => f[0] && leads.loadFile(f[0])}
        c={c}
        compact
        hint={t.lsHint}
        sample={sample ? () => [new File([sample], sampleName, { type: "text/csv" })] : undefined}
      />
      <div>
        <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
          <label className="text-sm font-medium text-text-primary" htmlFor="o2-paste">
            {label ?? t.lsPaste}
          </label>
          <Button type="button" size="sm" variant="ghost" disabled={!leads.text && !fileName} onClick={leads.clear}>
            {c.clear}
          </Button>
        </div>
        <textarea
          id="o2-paste"
          className="code-field min-h-32"
          rows={6}
          value={leads.text}
          onChange={(e) => leads.setText(e.target.value)}
          placeholder={big ? fmt(t.lsBigFile, { name: fileName, size: formatBytes(size) }) : t.lsPlaceholder}
          spellCheck={false}
          dir="auto"
        />
        <p className="mt-1 text-xs text-text-tertiary" aria-live="polite">
          {busy
            ? fmt(t.lsReading, { pct: Math.round(progress * 100) })
            : table.headers.length
              ? [fileName && `${fileName}${size ? ` (${formatBytes(size)})` : ""}`, fmt(t.lsRows, { rows: table.rows.length.toLocaleString(), cols: table.headers.length })].filter(Boolean).join(" - ")
              : ""}
        </p>
        {leads.error && <p className="mt-1 text-sm text-semantic-error">{leads.error}</p>}
      </div>
    </div>
  );
}

/** Column picker. value -1 = none (only when `noneLabel` is given). */
export function ColPick({ label, headers, value, onChange, noneLabel }: { label: string; headers: string[]; value: number; onChange: (i: number) => void; noneLabel?: string }) {
  const options = [...(noneLabel ? [{ value: "-1", label: noneLabel }] : []), ...headers.map((h, i) => ({ value: String(i), label: h || `#${i + 1}` }))];
  return (
    <Select
      label={label}
      size="md"
      options={options}
      value={String(value < 0 && !noneLabel ? 0 : value)}
      onChange={(v) => onChange(Number(v))}
      containerClassName="min-w-40 max-w-full sm:w-56"
    />
  );
}

/** Keep a column choice valid and re-guess it whenever a new table is loaded. */
export function useCol(leads: Leads, guess: (headers: string[], rows: string[][]) => number): [number, (i: number) => void] {
  const [col, setCol] = useState(-1);
  const { version, table } = leads;
  useEffect(() => {
    setCol(guess(table.headers, table.rows));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);
  return [col, setCol];
}

/** Read-only preview of the first `max` rows. `mark(rowIndex)` can tint a row. Strings: pvShowing. */
export function Preview({ headers, rows, t, max = 100, tone }: { headers: string[]; rows: string[][]; t: Record<string, string>; max?: number; tone?: (r: string[], i: number) => "bad" | "warn" | "good" | undefined }) {
  const shown = rows.slice(0, max);
  return (
    <div className="min-w-0">
      <div className="max-h-[28rem] overflow-auto rounded-xl border border-border">
        <table className="w-full border-collapse text-[13px]">
          <thead className="sticky top-0 bg-surface-section">
            <tr>
              <th className="border-b border-border px-2 py-1.5 text-end font-medium text-text-tertiary">#</th>
              {headers.map((h, i) => (
                <th key={i} className="whitespace-nowrap border-b border-border px-2 py-1.5 text-start font-medium text-text-secondary" dir="auto">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((r, i) => {
              const tn = tone?.(r, i);
              return (
                <tr key={i} className={tn === "bad" ? "bg-semantic-error-muted/40" : tn === "warn" ? "bg-semantic-warning-muted/40" : tn === "good" ? "bg-semantic-success-muted/30" : "odd:bg-surface-card even:bg-surface-section/40"}>
                  <td className="border-b border-border px-2 py-1 text-end tabular-nums text-text-tertiary">{i + 1}</td>
                  {headers.map((_, j) => (
                    <td key={j} className="max-w-[18rem] truncate border-b border-border px-2 py-1 text-text-primary" dir="auto" title={r[j]}>
                      {r[j]}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-1 text-xs text-text-tertiary">{fmt(t.pvShowing, { shown: shown.length.toLocaleString(), total: rows.length.toLocaleString() })}</p>
    </div>
  );
}

/** Thin progress bar for chunked jobs. */
export function ProgressBar({ value, label }: { value: number; label: string }) {
  return (
    <div className="space-y-1" aria-live="polite">
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-section" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)} aria-label={label}>
        <div className="h-full rounded-full bg-brand-primary transition-[width] duration-150" style={{ width: `${Math.round(value * 100)}%` }} />
      </div>
      <p className="text-xs text-text-tertiary">{label}</p>
    </div>
  );
}

/** Run an async job keyed on inputs, cancel stale ones, expose busy/progress. */
export function useJob<T>(run: (progress: (p: number) => void, alive: () => boolean) => Promise<T>, deps: unknown[], initial: T): { value: T; busy: boolean; progress: number } {
  const [value, setValue] = useState<T>(initial);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const id = useRef(0);
  useEffect(() => {
    const me = ++id.current;
    const alive = () => me === id.current;
    setBusy(true);
    setProgress(0);
    const timer = setTimeout(() => {
      run((p) => alive() && setProgress(p), alive)
        .then((v) => alive() && setValue(v))
        .finally(() => alive() && setBusy(false));
    }, 60);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return { value, busy, progress };
}

/** Download button that builds the CSV only when clicked (big tables are not serialized on every render). */
export function CsvDownload({ table, delim = ",", filename, c, label, variant = "secondary" }: { table: Table; delim?: string; filename: string; c: Common; label?: string; variant?: "primary" | "secondary" }) {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      type="button"
      size="sm"
      variant={variant}
      className="gap-1.5"
      isLoading={busy}
      disabled={!table.rows.length}
      onClick={async () => {
        setBusy(true);
        try {
          download(await tableToCsvAsync(table, delim), filename, "text/csv;charset=utf-8");
        } finally {
          setBusy(false);
        }
      }}
    >
      {!busy && <Download size={15} aria-hidden="true" />}
      {label ?? c.download}
    </Button>
  );
}
