"use client";
// Shared UI for the data-2 and data-3 packs (format converters).
// Components read a few fixed keys from the tool's `t`: openFile, example, rowsShown ("Showing {shown} of {total} rows").
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AlertTriangle, Sparkles, Upload } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import { Controls, CopyButton, DownloadButton, ErrorText, JsonFixButton, PaneHeader, fmt, formatBytes, type Common } from "../kit";

type T = Record<string, string>;

/** Result of a transform: plain text, or text plus notes (warnings shown under the output). */
export type Result = string | { text: string; notes?: string[] };

/** Button that opens a text file and hands back its contents. */
export function OpenFileButton({ label, accept, onText }: { label: string; accept?: string; onText: (text: string, file: File) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={() => ref.current?.click()}>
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
export function useDeferredText(s: string, limit = 150_000, ms = 250) {
  const [d, setD] = useState(s);
  useEffect(() => {
    if (s.length < limit) return setD(s);
    const id = setTimeout(() => setD(s), ms);
    return () => clearTimeout(id);
  }, [s, limit, ms]);
  return d;
}

/** Code text area that also accepts a dropped text file. */
export function CodeArea({ value, onChange, label, className, placeholder, onFile, readOnly, dir = "ltr" }: { value: string; onChange?: (s: string) => void; label: string; className?: string; placeholder?: string; onFile?: (text: string, f: File) => void; readOnly?: boolean; dir?: "auto" | "ltr" }) {
  const [over, setOver] = useState(false);
  return (
    <textarea
      className={cn("code-field min-h-56 lg:min-h-80", over && "border-brand-primary", readOnly && "bg-surface-section", className)}
      value={value}
      readOnly={readOnly}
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

/** "Clear" while there is input; "Try an example" once it is empty. */
export function ClearOrExample({ empty, sample, t, c, onClear, onSample }: { empty: boolean; sample?: string; t: T; c: Common; onClear: () => void; onSample: () => void }) {
  if (empty && sample)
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

export function Notes({ notes }: { notes?: string[] }) {
  if (!notes?.length) return null;
  return (
    <ul className="mt-2 space-y-1 rounded-xl border border-border bg-surface-section px-3 py-2 text-[13px] text-text-secondary" aria-live="polite">
      {notes.slice(0, 50).map((n, i) => (
        <li key={i} className="flex gap-2">
          <AlertTriangle size={14} aria-hidden="true" className="mt-0.5 shrink-0 text-semantic-warning" />
          <span className="min-w-0 [overflow-wrap:anywhere]" dir="auto">
            {n}
          </span>
        </li>
      ))}
      {notes.length > 50 && <li className="ps-6 text-text-tertiary">+{notes.length - 50}</li>}
    </ul>
  );
}

/**
 * Two-pane converter: text in (type, paste, open or drop a file) -> text out (copy, download).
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
  value,
  onValue,
  jsonFix,
}: {
  t: T;
  c: Common;
  transform: (s: string) => Result;
  initial?: string;
  inputLabel?: string;
  outputLabel?: string;
  controls?: ReactNode;
  outName?: string | ((fileBase: string | null) => string);
  accept?: string;
  placeholder?: string;
  footer?: (input: string, output: string) => ReactNode;
  value?: string;
  onValue?: (s: string) => void;
  /** The input is JSON: offer "Fix it for me" (kit JsonFixButton) under a parse error. */
  jsonFix?: boolean;
}) {
  const [own, setOwn] = useState(initial);
  const input = value ?? own;
  const setInput = onValue ?? setOwn;
  const [file, setFile] = useState<string | null>(null);
  const deferred = useDeferredText(input);
  const { output, notes, error } = useMemo(() => {
    if (!deferred.trim()) return { output: "", notes: undefined, error: null };
    try {
      const r = transform(deferred);
      return typeof r === "string" ? { output: r, notes: undefined, error: null } : { output: r.text, notes: r.notes, error: null };
    } catch (e) {
      return { output: "", notes: undefined, error: e instanceof Error ? e.message : String(e) };
    }
  }, [deferred, transform]);
  const name = typeof outName === "function" ? outName(file) : outName;
  const load = (s: string, f: File) => {
    setInput(s);
    setFile(f.name.replace(/\.[^.]+$/, ""));
  };
  return (
    <div className="space-y-4">
      {controls && <Controls>{controls}</Controls>}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <PaneHeader label={inputLabel ?? c.input}>
            <OpenFileButton label={t.openFile} accept={accept} onText={load} />
            <ClearOrExample empty={!input} sample={initial} t={t} c={c} onClear={() => (setInput(""), setFile(null))} onSample={() => (setInput(initial), setFile(null))} />
          </PaneHeader>
          <CodeArea value={input} onChange={setInput} label={inputLabel ?? c.input} placeholder={placeholder} onFile={load} />
          {input && (
            <p className="mt-1 text-xs text-text-tertiary" dir="ltr">
              {formatBytes(new Blob([input]).size)}
            </p>
          )}
        </div>
        <div className="min-w-0">
          <PaneHeader label={outputLabel ?? c.output}>
            <DownloadButton data={output} filename={name} c={c} />
            <CopyButton text={output} c={c} variant="primary" />
          </PaneHeader>
          <CodeArea value={output} readOnly label={outputLabel ?? c.output} />
          <ErrorText msg={error} />
          {error && jsonFix && <JsonFixButton input={deferred} onFix={setInput} c={c} />}
          <Notes notes={notes} />
        </div>
      </div>
      {footer && !error && output && footer(deferred, output)}
    </div>
  );
}

/** Read-only preview table. Renders at most `max` rows. */
export function DataTable({ headers, rows, t, max = 100 }: { headers: string[]; rows: unknown[][]; t: T; max?: number }) {
  const shown = rows.slice(0, max);
  const show = (v: unknown) => (v === null || v === undefined ? "" : v instanceof Date ? v.toLocaleString() : typeof v === "object" ? JSON.stringify(v) : String(v));
  return (
    <div className="min-w-0">
      <div className="max-h-[28rem] overflow-auto rounded-xl border border-border bg-surface-card">
        <table className="w-full border-collapse text-sm" dir="auto">
          <thead className="sticky top-0 z-[1] bg-surface-section">
            <tr>
              <th className="border-b border-border px-2 py-2 text-end text-xs font-medium text-text-muted">#</th>
              {headers.map((h, i) => (
                <th key={i} scope="col" className="whitespace-nowrap border-b border-border px-3 py-2 text-start font-medium text-text-primary">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((r, ri) => (
              <tr key={ri} className="border-b border-border last:border-0">
                <td className="px-2 py-1.5 text-end text-xs tabular-nums text-text-muted">{ri + 1}</td>
                {headers.map((_, ci) => (
                  <td key={ci} className="max-w-[20rem] truncate whitespace-nowrap px-3 py-1.5 text-text-secondary" title={show(r[ci])}>
                    {show(r[ci])}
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
