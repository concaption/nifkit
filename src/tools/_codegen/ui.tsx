"use client";
// Two-pane code converter used by every codegen tool: source on the left (type, paste, drop a file or
// open one), generated code on the right with copy and download. The transform may be sync or async
// (lazy-loaded compilers) and may return notes (e.g. unmatched CSS) shown under the output.
// Reads these keys from the tool's `t`: openFile, example, notes.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Upload } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Spinner } from "@/components/ui/Spinner";
import { cn } from "@/lib/utils";
import { Controls, CopyButton, DownloadButton, ErrorText, JsonFixButton, PaneHeader, type Common, useRecordFiles } from "../kit";

export type Result = string | { code: string; notes?: string[] };

export function CodeIO({
  t,
  c,
  transform,
  sample,
  accept,
  inputLabel,
  outputLabel,
  controls,
  outName,
  placeholder,
  deps = [],
  below,
  loadingNote,
  jsonFix,
}: {
  t: Record<string, string>;
  c: Common;
  transform: (input: string) => Result | Promise<Result>;
  sample: string;
  /** File types for the open-file button (and the home page's paste/drop routing). */
  accept: string;
  inputLabel?: string;
  outputLabel?: string;
  controls?: ReactNode;
  /** Download filename; gets the opened file's base name when there is one. */
  outName: (base: string | null) => string;
  placeholder?: string;
  /** Option values: the output is regenerated when any changes. */
  deps?: unknown[];
  /** Extra content under the panes (preview, stats). Gets the latest output. */
  below?: (output: string, input: string) => ReactNode;
  /** Shown while an async transform runs (e.g. "Loading the compiler..."). */
  loadingNote?: string;
  /** The input is JSON: offer "Fix it for me" (kit JsonFixButton) under a parse error. */
  jsonFix?: boolean;
}) {
  const [input, setInput] = useState(sample);
  const [file, setFile] = useState<string | null>(null);
  const [out, setOut] = useState<{ code: string; notes: string[] }>({ code: "", notes: [] });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const run = useRef(0);
  const fn = useRef(transform);
  fn.current = transform;

  useEffect(() => {
    const id = ++run.current;
    if (!input.trim()) {
      setOut({ code: "", notes: [] });
      setError(null);
      return;
    }
    const go = async () => {
      try {
        const r = fn.current(input);
        let res: Result;
        if (r instanceof Promise) {
          setBusy(true);
          res = await r;
        } else res = r;
        if (id !== run.current) return;
        setOut(typeof res === "string" ? { code: res, notes: [] } : { code: res.code, notes: res.notes ?? [] });
        setError(null);
      } catch (e) {
        if (id !== run.current) return;
        setError(e instanceof Error ? e.message : String(e));
      } finally {
        if (id === run.current) setBusy(false);
      }
    };
    // Debounce typing; big inputs wait a little longer.
    const timer = setTimeout(go, input.length > 100_000 ? 300 : 120);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [input, ...deps]);

  const record = useRecordFiles({ accept, restore: (fs) => void openFile(fs[0]) });
  async function openFile(f: File) {
    setInput(await f.text());
    setFile(f.name.replace(/\.[^.]+$/, ""));
  }

  return (
    <div className="space-y-4">
      {controls && <Controls>{controls}</Controls>}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <PaneHeader label={inputLabel ?? c.input}>
            <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={() => fileRef.current?.click()}>
              <Upload size={15} aria-hidden="true" />
              {t.openFile}
            </Button>
            {input ? (
              <Button type="button" size="sm" variant="ghost" onClick={() => (setInput(""), setFile(null))}>
                {c.clear}
              </Button>
            ) : (
              <Button type="button" size="sm" variant="ghost" onClick={() => (setInput(sample), setFile(null))}>
                {t.example}
              </Button>
            )}
            <input
              ref={fileRef}
              type="file"
              hidden
              accept={accept}
              onChange={(e) => {
                const f = record(e.target.files)[0];
                e.target.value = "";
                if (f) openFile(f);
              }}
            />
          </PaneHeader>
          <textarea
            className={cn("code-field min-h-64 lg:min-h-96", over && "border-brand-primary")}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            spellCheck={false}
            dir="ltr"
            placeholder={placeholder}
            aria-label={inputLabel ?? c.input}
            onDragOver={(e) => {
              if (!e.dataTransfer.types.includes("Files")) return;
              e.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              const f = record(e.dataTransfer.files)[0];
              setOver(false);
              if (!f) return;
              e.preventDefault();
              openFile(f);
            }}
          />
        </div>
        <div className="min-w-0">
          <PaneHeader label={outputLabel ?? c.output}>
            {busy && <Spinner size="sm" label={c.processing} />}
            <DownloadButton data={out.code} filename={outName(file)} c={c} />
            <CopyButton text={out.code} c={c} />
          </PaneHeader>
          <textarea className={cn("code-field min-h-64 bg-surface-section lg:min-h-96", error && "opacity-60")} value={out.code} readOnly spellCheck={false} dir="ltr" aria-label={outputLabel ?? c.output} />
          {busy && loadingNote && <p className="mt-2 text-xs text-text-tertiary">{loadingNote}</p>}
          <ErrorText msg={error} />
          {error && jsonFix && <JsonFixButton input={input} onFix={setInput} c={c} />}
          {out.notes.length > 0 && !error && (
            <div className="subpanel mt-3">
              <p className="mb-1.5 text-sm font-medium text-text-primary">{t.notes}</p>
              <ul className="space-y-1 text-[13px] text-text-secondary">
                {out.notes.map((n, i) => (
                  <li key={i} dir="ltr" className="font-mono [overflow-wrap:anywhere]">
                    {n}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
      {below?.(out.code, input)}
    </div>
  );
}

/** Short text option (root name, package, namespace). Code identifiers stay left-to-right. */
export function TextOpt({ label, value, onChange, className = "w-44", placeholder }: { label: string; value: string; onChange: (v: string) => void; className?: string; placeholder?: string }) {
  return (
    <div className={className}>
      <Input label={label} value={value} onChange={(e) => onChange(e.target.value)} dir="ltr" spellCheck={false} placeholder={placeholder} />
    </div>
  );
}

/** Dropdown option. */
export function SelectOpt<T extends string>({ label, value, onChange, options, className = "w-48" }: { label: string; value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; className?: string }) {
  return <Select label={label} value={value} onChange={(v) => onChange(v as T)} options={options} size="sm" containerClassName={className} />;
}
