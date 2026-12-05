"use client";
// Small shared UI pieces for the outreach pack.
import type { ReactNode } from "react";
import { AlertTriangle, CheckCircle2, Globe, Info, XCircle } from "@/components/icons";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/lib/utils";
import { CopyButton, type Common } from "../kit";

export type Level = "ok" | "warn" | "bad" | "info" | "none";

const VARIANT: Record<Level, "success" | "warning" | "error" | "info" | "default"> = { ok: "success", warn: "warning", bad: "error", info: "info", none: "default" };

export function LevelBadge({ level, children }: { level: Level; children: ReactNode }) {
  return <Badge variant={VARIANT[level]}>{children}</Badge>;
}

export function LevelIcon({ level, size = 18 }: { level: Level; size?: number }) {
  if (level === "ok") return <CheckCircle2 size={size} aria-hidden="true" className="shrink-0 text-semantic-success" />;
  if (level === "bad") return <XCircle size={size} aria-hidden="true" className="shrink-0 text-semantic-error" />;
  if (level === "warn") return <AlertTriangle size={size} aria-hidden="true" className="shrink-0 text-semantic-warning" />;
  return <Info size={size} aria-hidden="true" className="shrink-0 text-text-tertiary" />;
}

/** A line saying which outside service the tool contacts. */
export function NetNote({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-start gap-1.5 text-xs text-text-tertiary">
      <Globe size={14} aria-hidden="true" className="mt-px shrink-0" />
      <span>{children}</span>
    </p>
  );
}

/** Host + value of a DNS record, each copyable. */
export function RecordBox({ c, type, host, value, hostLabel, valueLabel, note }: { c: Common; type: string; host: string; value: string; hostLabel: string; valueLabel: string; note?: ReactNode }) {
  return (
    <div className="panel min-w-0 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="brand">{type}</Badge>
        {note && <span className="text-xs text-text-tertiary">{note}</span>}
      </div>
      <div className="min-w-0">
        <div className="mb-1 flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-text-secondary">{hostLabel}</span>
          <CopyButton text={host} c={c} variant="ghost" />
        </div>
        <code dir="ltr" className="block overflow-auto rounded-lg bg-surface-section px-3 py-2 font-mono text-[13px] text-text-primary [overflow-wrap:anywhere]">
          {host}
        </code>
      </div>
      <div className="min-w-0">
        <div className="mb-1 flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-text-secondary">{valueLabel}</span>
          <CopyButton text={value} c={c} variant="ghost" />
        </div>
        <code dir="ltr" className="block max-h-60 overflow-auto whitespace-pre-wrap rounded-lg bg-surface-section px-3 py-2 font-mono text-[13px] text-text-primary [overflow-wrap:anywhere]">
          {value}
        </code>
      </div>
    </div>
  );
}

/** List of check results with an icon each. */
export function CheckList({ items, className }: { items: { level: Level; text: ReactNode; key?: string }[]; className?: string }) {
  if (!items.length) return null;
  return (
    <ul className={cn("space-y-2", className)}>
      {items.map((x, i) => (
        <li key={x.key ?? i} className="flex items-start gap-2 text-sm text-text-primary">
          <LevelIcon level={x.level} size={16} />
          <span className="min-w-0">{x.text}</span>
        </li>
      ))}
    </ul>
  );
}

/** Simple responsive table wrapper. */
export function Table({ head, rows, className }: { head: ReactNode[]; rows: ReactNode[][]; className?: string }) {
  return (
    <div className={cn("overflow-auto rounded-xl border border-border", className)}>
      <table className="w-full min-w-max text-sm">
        <thead className="bg-surface-section text-xs text-text-secondary">
          <tr>
            {head.map((h, i) => (
              <th key={i} className="px-3 py-2 text-start font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-border">
              {r.map((cell, j) => (
                <td key={j} className="px-3 py-2 align-top text-text-primary">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
