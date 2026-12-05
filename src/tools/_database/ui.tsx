"use client";
import { useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight, Database, Key, Table } from "@/components/icons";
import { cn } from "@/lib/utils";

/** Monospace SQL box: Ctrl/Cmd+Enter runs, Tab indents. Runs the selection when there is one. */
export function SqlEditor({
  value,
  onChange,
  onRun,
  label,
  rows = 10,
  placeholder,
  id,
}: {
  value: string;
  onChange: (v: string) => void;
  onRun?: (sql: string) => void;
  label: string;
  rows?: number;
  placeholder?: string;
  id?: string;
}) {
  return (
    <textarea
      id={id}
      className="code-field"
      rows={rows}
      value={value}
      placeholder={placeholder}
      spellCheck={false}
      dir="ltr"
      aria-label={label}
      onChange={(e) => onChange(e.target.value)}
      onKeyDown={(e) => {
        const el = e.currentTarget;
        if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && onRun) {
          e.preventDefault();
          const sel = el.value.slice(el.selectionStart, el.selectionEnd);
          onRun(sel.trim() ? sel : el.value);
        } else if (e.key === "Tab" && !e.shiftKey && el.selectionStart === el.selectionEnd) {
          e.preventDefault();
          const p = el.selectionStart;
          const v = el.value.slice(0, p) + "  " + el.value.slice(p);
          onChange(v);
          requestAnimationFrame(() => el.setSelectionRange(p + 2, p + 2));
        }
      }}
    />
  );
}

export type SchemaTable = { name: string; type?: string; rows?: number; columns: { name: string; type: string; pk?: boolean }[] };

/** Collapsible list of tables and columns. Clicking a name calls onPick (e.g. to insert it in the editor). */
export function SchemaList({ tables, onPick, title, empty, rowsLabel }: { tables: SchemaTable[]; onPick?: (s: string) => void; title: string; empty: string; rowsLabel: (n: number) => string }) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  return (
    <div className="panel min-w-0 p-3">
      <p className="mb-2 flex items-center gap-1.5 px-1 text-sm font-semibold text-text-primary">
        <Database size={15} aria-hidden="true" />
        {title}
      </p>
      {!tables.length && <p className="px-1 text-xs text-text-tertiary">{empty}</p>}
      <ul className="space-y-0.5" dir="ltr">
        {tables.map((tb) => {
          const isOpen = open[tb.name] ?? tables.length <= 4;
          return (
            <li key={tb.name}>
              <div className="flex items-center gap-1">
                <button type="button" aria-expanded={isOpen} aria-label={tb.name} onClick={() => setOpen((o) => ({ ...o, [tb.name]: !isOpen }))} className="grid h-6 w-6 place-items-center rounded text-text-tertiary hover:bg-surface-section">
                  {isOpen ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronRight size={14} aria-hidden="true" />}
                </button>
                <button type="button" onClick={() => onPick?.(tb.name)} className="flex min-w-0 flex-1 items-center gap-1.5 rounded px-1 py-0.5 text-start text-[13px] font-medium text-text-primary hover:bg-surface-section">
                  <Table size={13} aria-hidden="true" className="shrink-0 text-text-tertiary" />
                  <span className="truncate font-mono">{tb.name}</span>
                  {tb.rows !== undefined && <span className="ms-auto shrink-0 text-[11px] text-text-muted">{rowsLabel(tb.rows)}</span>}
                </button>
              </div>
              {isOpen && (
                <ul className="mb-1 ms-7 border-s border-border ps-2">
                  {tb.columns.map((col) => (
                    <li key={col.name}>
                      <button type="button" onClick={() => onPick?.(col.name)} className="flex w-full items-center gap-1.5 rounded px-1 py-0.5 text-start font-mono text-[12px] text-text-secondary hover:bg-surface-section">
                        {col.pk ? <Key size={11} aria-hidden="true" className="shrink-0 text-semantic-warning" /> : <span className="w-[11px] shrink-0" />}
                        <span className="truncate">{col.name}</span>
                        <span className="ms-auto shrink-0 text-[11px] uppercase text-text-muted">{col.type}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Small toggle chip for filters. */
export function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "rounded-lg border px-2.5 py-1 text-[13px] font-medium transition-colors focus-visible:shadow-focus focus-visible:outline-none",
        on ? "border-brand-primary bg-brand-primary-light text-brand-primary" : "border-border bg-surface-card text-text-secondary hover:border-border-hover hover:text-text-primary",
      )}
    >
      {children}
    </button>
  );
}

/** Insert text at the caret of the textarea with this id (falls back to appending). */
export function insertAtCaret(id: string, value: string, text: string, set: (v: string) => void) {
  const el = typeof document !== "undefined" ? (document.getElementById(id) as HTMLTextAreaElement | null) : null;
  if (!el) return set(value + text);
  const s = el.selectionStart ?? value.length;
  const e = el.selectionEnd ?? value.length;
  set(value.slice(0, s) + text + value.slice(e));
  requestAnimationFrame(() => {
    el.focus();
    el.setSelectionRange(s + text.length, s + text.length);
  });
}
