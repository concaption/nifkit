"use client";
// Small UI pieces shared by the files-2 pack.
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export const th = "sticky top-0 z-[1] bg-surface-section px-3 py-2 text-start text-xs font-medium text-text-secondary whitespace-nowrap";
export const td = "px-3 py-1.5 align-top text-text-primary";

/** Scrollable table wrapper with a sticky header row. */
export function TableBox({ children, className, maxH = "max-h-[520px]" }: { children: ReactNode; className?: string; maxH?: string }) {
  return (
    <div className={cn("overflow-auto rounded-xl border border-border bg-surface-card", maxH, className)}>
      <table className="w-full border-collapse text-sm [&_tbody_tr]:border-t [&_tbody_tr]:border-border [&_tbody_tr:hover]:bg-surface-section/60">{children}</table>
    </div>
  );
}

/** Thin progress bar with a label. */
export function Progress({ value, label }: { value: number; label?: string }) {
  return (
    <div className="space-y-1" aria-live="polite">
      {label && <p className="truncate text-xs text-text-secondary">{label}</p>}
      <div className="h-2 overflow-hidden rounded-full bg-surface-section" role="progressbar" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full rounded-full bg-brand-primary transition-[width] duration-200" style={{ width: `${Math.max(2, Math.min(100, value))}%` }} />
      </div>
    </div>
  );
}

/** "name · size" line for the open file. */
export function FileLine({ name, size, extra }: { name: string; size: string; extra?: ReactNode }) {
  return (
    <p className="flex flex-wrap items-center gap-x-2 text-sm text-text-secondary">
      <span className="truncate font-medium text-text-primary" dir="auto">
        {name}
      </span>
      <span dir="ltr">{size}</span>
      {extra}
    </p>
  );
}

/** Key/value list. */
export function KV({ rows }: { rows: [ReactNode, ReactNode][] }) {
  return (
    <dl className="divide-y divide-border rounded-xl border border-border text-sm">
      {rows.map(([k, v], i) => (
        <div key={i} className="flex gap-3 px-3 py-2">
          <dt className="w-40 shrink-0 text-text-tertiary">{k}</dt>
          <dd className="min-w-0 flex-1 break-words text-text-primary">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Rows -> CSV text. */
export function toCsv(headers: string[], rows: unknown[][]) {
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v, jsonReplacer) : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [headers.map(esc).join(","), ...rows.map((r) => r.map(esc).join(","))].join("\n");
}

/** JSON.stringify replacer that handles BigInt, typed arrays and dates. */
export function jsonReplacer(_k: string, v: unknown) {
  if (typeof v === "bigint") return Number.isSafeInteger(Number(v)) ? Number(v) : v.toString();
  if (v instanceof Uint8Array) return Array.from(v);
  return v;
}

/** Short display of any cell value. */
export function cell(v: unknown, max = 200): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "bigint") return v.toString();
  if (v instanceof Date) return isNaN(v.getTime()) ? "" : v.toISOString();
  if (v instanceof Uint8Array) return `<${v.length} bytes>`;
  const s = typeof v === "object" ? JSON.stringify(v, jsonReplacer) : String(v);
  return s.length > max ? s.slice(0, max) + "…" : s;
}
