"use client";
// Shared UI for the dev-validate pack. Components read fixed keys from the tool's `t` (all tools get them):
//   openFile, sample, valid, invalid, errorsN, warningsN, infosN, lineCol, line, noIssues, copyReport, filterAll,
//   filterErrors, filterWarnings, empty, total, validCount, invalidCount, filterValid, filterInvalid, statusValid,
//   statusInvalid, colInput, colStatus, details, exportCsv, entryPlaceholder
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AlertCircle, CheckCircle, Info, Sparkles, Upload, Warning } from "@/components/icons";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import { CopyButton, DownloadButton, PaneHeader, Panel, Segmented, Stat, Stats, fmt, type Common } from "../kit";

type T = Record<string, string>;

export type Severity = "error" | "warning" | "info";
export type Issue = {
  severity: Severity;
  /** Key into `t` for the message; filled with `vars`. Falls back to `message`. */
  code?: string;
  vars?: Record<string, string | number>;
  /** Literal message (from a library). */
  message?: string;
  line?: number;
  col?: number;
  /** Rule id or short tag shown in monospace. */
  rule?: string;
  /** Data path (JSON pointer, YAML path). */
  path?: string;
};

export function issueText(i: Issue, t: T) {
  if (i.code && t[i.code]) return fmt(t[i.code], i.vars ?? {});
  return i.message ?? i.code ?? "";
}

/** Debounce big strings so typing stays smooth. */
export function useDeferred<V>(v: V, ms = 200): V {
  const [d, setD] = useState(v);
  useEffect(() => {
    const id = setTimeout(() => setD(v), ms);
    return () => clearTimeout(id);
  }, [v, ms]);
  return d;
}

/** Select line:col inside the textarea with this id and scroll it into view. */
export function jumpTo(id: string, line: number, col = 1) {
  const ta = document.getElementById(id) as HTMLTextAreaElement | null;
  if (!ta) return;
  const lines = ta.value.split("\n");
  let pos = 0;
  for (let i = 0; i < line - 1 && i < lines.length; i++) pos += lines[i].length + 1;
  const len = lines[line - 1]?.length ?? 0;
  pos += Math.max(0, Math.min(col - 1, len));
  ta.focus();
  ta.setSelectionRange(pos, Math.min(ta.value.length, pos + Math.max(1, len - col + 1)));
  const lh = parseFloat(getComputedStyle(ta).lineHeight) || 20;
  ta.scrollTop = Math.max(0, (line - 4) * lh);
}

/** 1-based line and column for a string offset. */
export function lineColAt(text: string, offset: number) {
  let line = 1;
  let last = -1;
  for (let i = 0; i < offset && i < text.length; i++) {
    if (text.charCodeAt(i) === 10) {
      line++;
      last = i;
    }
  }
  return { line, col: offset - last };
}

/** Code textarea with open-file, sample and clear buttons; accepts a dropped text file. */
export function CodeInput({
  id,
  value,
  onChange,
  label,
  accept,
  sample,
  t,
  c,
  placeholder,
  className,
  actions,
  onFileName,
}: {
  id: string;
  value: string;
  onChange: (s: string) => void;
  label: ReactNode;
  accept?: string;
  sample?: string;
  t: T;
  c: Common;
  placeholder?: string;
  className?: string;
  actions?: ReactNode;
  onFileName?: (name: string) => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const take = async (f: File | undefined) => {
    if (!f) return;
    onChange(await f.text());
    onFileName?.(f.name);
  };
  return (
    <div className="min-w-0">
      <PaneHeader label={label} htmlFor={id}>
        {actions}
        <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={() => ref.current?.click()}>
          <Upload size={15} aria-hidden="true" />
          {t.openFile}
        </Button>
        {sample !== undefined && (
          <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={() => onChange(sample)}>
            <Sparkles size={15} aria-hidden="true" />
            {t.sample}
          </Button>
        )}
        <Button type="button" size="sm" variant="ghost" disabled={!value} onClick={() => onChange("")}>
          {c.clear}
        </Button>
        <input
          ref={ref}
          type="file"
          hidden
          accept={accept}
          onChange={(e) => {
            take(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </PaneHeader>
      <textarea
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        dir="ltr"
        placeholder={placeholder}
        className={cn("code-field min-h-80 whitespace-pre", over && "border-brand-primary", className)}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          const f = e.dataTransfer.files?.[0];
          if (!f) return;
          e.preventDefault();
          setOver(false);
          take(f);
        }}
      />
    </div>
  );
}

const SEV_ICON = { error: AlertCircle, warning: Warning, info: Info } as const;
const SEV_BADGE = { error: "error", warning: "warning", info: "info" } as const;

/** Summary + filterable issue list. Click a line to select it in the textarea `targetId`. */
export function IssuesPanel({
  issues,
  t,
  c,
  targetId,
  extra,
  reportName = "report.txt",
  okText,
}: {
  issues: Issue[] | null;
  t: T;
  c: Common;
  targetId?: string;
  extra?: ReactNode;
  reportName?: string;
  okText?: string;
}) {
  const [filter, setFilter] = useState<"all" | Severity>("all");
  const counts = useMemo(() => {
    const n = { error: 0, warning: 0, info: 0 };
    for (const i of issues ?? []) n[i.severity]++;
    return n;
  }, [issues]);
  const report = useMemo(
    () =>
      (issues ?? [])
        .map((i) => `${i.severity.toUpperCase()}${i.line ? ` ${i.line}:${i.col ?? 1}` : ""}${i.rule ? ` [${i.rule}]` : ""}${i.path ? ` ${i.path}` : ""} ${issueText(i, t)}`)
        .join("\n"),
    [issues, t],
  );
  if (!issues) return <Panel className="text-sm text-text-tertiary">{t.empty}</Panel>;
  const shown = filter === "all" ? issues : issues.filter((i) => i.severity === filter);
  const ok = counts.error === 0;
  return (
    <div className="min-w-0 space-y-3" aria-live="polite">
      <Panel className={cn("flex flex-wrap items-center gap-3", ok ? "border-semantic-success/40" : "border-semantic-error/40")}>
        {ok ? <CheckCircle size={20} aria-hidden="true" className="text-semantic-success" /> : <AlertCircle size={20} aria-hidden="true" className="text-semantic-error" />}
        <p className={cn("font-semibold", ok ? "text-semantic-success" : "text-semantic-error")}>{ok ? okText ?? t.valid : t.invalid}</p>
        <div className="flex flex-wrap gap-1.5">
          <Badge variant={counts.error ? "error" : "default"}>{fmt(t.errorsN, { n: counts.error })}</Badge>
          <Badge variant={counts.warning ? "warning" : "default"}>{fmt(t.warningsN, { n: counts.warning })}</Badge>
          {counts.info > 0 && <Badge variant="info">{fmt(t.infosN, { n: counts.info })}</Badge>}
        </div>
        {issues.length > 0 && (
          <div className="ms-auto flex gap-1.5">
            <CopyButton text={report} c={c} />
            <DownloadButton data={report} filename={reportName} c={c} />
          </div>
        )}
      </Panel>
      {extra}
      {issues.length > 0 && (
        <>
          {counts.warning + counts.info > 0 && counts.error > 0 && (
            <Segmented
              value={filter}
              onChange={setFilter}
              label={t.filterAll}
              options={[
                { value: "all", label: `${t.filterAll} (${issues.length})` },
                { value: "error", label: `${t.filterErrors} (${counts.error})` },
                { value: "warning", label: `${t.filterWarnings} (${counts.warning + counts.info})` },
              ]}
            />
          )}
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface-card">
            {shown.slice(0, 500).map((i, k) => {
              const Icon = SEV_ICON[i.severity];
              return (
                <li key={k} className="flex items-start gap-2.5 px-3 py-2.5 text-sm">
                  <Icon
                    size={16}
                    aria-label={i.severity}
                    className={cn("mt-0.5 shrink-0", i.severity === "error" ? "text-semantic-error" : i.severity === "warning" ? "text-semantic-warning" : "text-text-tertiary")}
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-text-primary [overflow-wrap:anywhere]" dir="auto">
                      {issueText(i, t)}
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-text-tertiary">
                      {i.line != null &&
                        (targetId ? (
                          <button type="button" className="font-medium text-brand-primary hover:underline" onClick={() => jumpTo(targetId, i.line!, i.col)}>
                            {fmt(t.lineCol, { line: i.line, col: i.col ?? 1 })}
                          </button>
                        ) : (
                          <span>{fmt(t.lineCol, { line: i.line, col: i.col ?? 1 })}</span>
                        ))}
                      {i.rule && (
                        <Badge variant={SEV_BADGE[i.severity]} className="font-mono" dir="ltr">
                          {i.rule}
                        </Badge>
                      )}
                      {i.path && (
                        <code dir="ltr" className="rounded bg-surface-section px-1.5 py-0.5 font-mono text-[12px] text-text-secondary [overflow-wrap:anywhere]">
                          {i.path}
                        </code>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {issues.length === 0 && <p className="text-sm text-text-tertiary">{t.noIssues}</p>}
    </div>
  );
}

/** Key/value rows. */
export function KV({ rows }: { rows: [ReactNode, ReactNode][] }) {
  return (
    <dl className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface-card text-sm">
      {rows.map(([k, v], i) => (
        <div key={i} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3 px-3 py-2">
          <dt className="text-text-secondary">{k}</dt>
          <dd className="font-mono text-[13px] text-text-primary [overflow-wrap:anywhere]" dir="ltr">
            {v === "" || v == null ? <span className="text-text-muted">-</span> : v}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export type ListRow = { input: string; ok: boolean; warn?: boolean; reason?: string; cells: string[]; details?: [string, string][] };

const LINES = /\r?\n/;

function csvCell(s: string) {
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * One-entry-per-line validator: textarea in, table of results out, with counts, filter, CSV export and a details
 * card for the selected row. `validate` runs per non-empty line; `post` can adjust rows that depend on each other.
 */
export function ListValidator({
  t,
  c,
  id,
  sample,
  validate,
  headers,
  post,
  controls,
  filename,
  split = LINES,
  placeholder,
  inputLabel,
}: {
  t: T;
  c: Common;
  id: string;
  sample: string;
  validate: (entry: string) => ListRow;
  headers: string[];
  post?: (rows: ListRow[]) => ListRow[];
  controls?: ReactNode;
  filename: string;
  split?: RegExp;
  placeholder?: string;
  inputLabel?: string;
}) {
  const [text, setText] = useState(sample);
  const [filter, setFilter] = useState<"all" | "ok" | "bad">("all");
  const [sel, setSel] = useState(0);
  const d = useDeferred(text, 150);
  const rows = useMemo(() => {
    const entries = d
      .split(split)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 20000);
    const r = entries.map(validate);
    return post ? post(r) : r;
  }, [d, validate, post, split]);
  const okN = rows.filter((r) => r.ok).length;
  const shown = rows.map((r, i) => [r, i] as const).filter(([r]) => filter === "all" || (filter === "ok" ? r.ok : !r.ok));
  const current = rows[sel] ?? rows[0];
  const csv = useMemo(
    () => [[t.colInput, t.colStatus, ...headers, t.details].map(csvCell).join(","), ...rows.map((r) => [r.input, r.ok ? t.statusValid : t.statusInvalid, ...r.cells, r.reason ?? ""].map(csvCell).join(","))].join("\n"),
    [rows, headers, t],
  );
  return (
    <div className="space-y-4">
      {controls}
      <CodeInput id={id} value={text} onChange={setText} label={inputLabel ?? c.input} sample={sample} t={t} c={c} accept=".txt,.csv,text/plain" placeholder={placeholder ?? t.entryPlaceholder} className="min-h-40" />
      {rows.length === 0 ? (
        <Panel className="text-sm text-text-tertiary">{t.empty}</Panel>
      ) : (
        <>
          <Stats>
            <Stat label={t.total} value={rows.length.toLocaleString()} />
            <Stat label={t.validCount} value={okN.toLocaleString()} />
            <Stat label={t.invalidCount} value={(rows.length - okN).toLocaleString()} />
          </Stats>
          {current?.details && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-semibold text-text-primary">{t.details}</h3>
                <code dir="ltr" className="max-w-full truncate font-mono text-xs text-text-secondary">
                  {current.input}
                </code>
                <Badge variant={current.ok ? (current.warn ? "warning" : "success") : "error"}>{current.ok ? t.statusValid : t.statusInvalid}</Badge>
              </div>
              {current.reason && (
                <p className={cn("text-sm", current.ok ? "text-semantic-warning" : "text-semantic-error")} dir="auto">
                  {current.reason}
                </p>
              )}
              <KV rows={current.details} />
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Segmented
              value={filter}
              onChange={setFilter}
              label={t.filterAll}
              options={[
                { value: "all", label: `${t.filterAll} (${rows.length})` },
                { value: "ok", label: `${t.filterValid} (${okN})` },
                { value: "bad", label: `${t.filterInvalid} (${rows.length - okN})` },
              ]}
            />
            <div className="flex gap-1.5">
              <CopyButton text={shown.map(([r]) => r.input).join("\n")} c={c} />
              <DownloadButton data={csv} filename={`${filename}.csv`} type="text/csv;charset=utf-8" c={c} label={t.exportCsv} />
            </div>
          </div>
          <div className="overflow-auto rounded-xl border border-border bg-surface-card">
            <table className="w-full text-sm">
              <thead className="bg-surface-section text-xs text-text-secondary">
                <tr>
                  {[t.colInput, t.colStatus, ...headers].map((h, i) => (
                    <th key={i} className="whitespace-nowrap px-3 py-2 text-start font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {shown.slice(0, 1000).map(([r, i]) => (
                  <tr
                    key={i}
                    onClick={() => setSel(i)}
                    className={cn("cursor-pointer align-top hover:bg-surface-section", i === sel && current?.details && "bg-brand-primary-light/40")}
                  >
                    <td className="max-w-[18rem] px-3 py-2 font-mono text-[13px] text-text-primary [overflow-wrap:anywhere]" dir="ltr">
                      {r.input}
                    </td>
                    <td className="px-3 py-2">
                      <Badge variant={r.ok ? (r.warn ? "warning" : "success") : "error"}>{r.ok ? t.statusValid : t.statusInvalid}</Badge>
                      {r.reason && (
                        <p className="mt-1 max-w-[16rem] text-xs text-text-tertiary" dir="auto">
                          {r.reason}
                        </p>
                      )}
                    </td>
                    {r.cells.map((cell, j) => (
                      <td key={j} className="px-3 py-2 font-mono text-[13px] text-text-secondary [overflow-wrap:anywhere]" dir="ltr">
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
