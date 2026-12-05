"use client";
// Small presentational helpers shared by the developer-3 tools.
import { useState, type ReactNode } from "react";
import { Check as CheckIcon, Copy, SlidersHorizontal } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { copyText, type Common } from "../kit";
import { cn } from "@/lib/utils";

/** Icon-only copy button for dense rows. */
export function CopyIconButton({ text, c }: { text: string; c: Common }) {
  const [done, setDone] = useState(false);
  return (
    <IconButton
      label={done ? c.copied : c.copy}
      size="sm"
      disabled={!text}
      onClick={async () => {
        await copyText(text);
        setDone(true);
        setTimeout(() => setDone(false), 1200);
      }}
    >
      {done ? <CheckIcon size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
    </IconButton>
  );
}

export type KVRow = { label: ReactNode; value: string; display?: ReactNode; highlight?: boolean };

/** Label / value list with a copy button per row. Values are LTR monospace. */
export function KVList({ rows, c, className, compact }: { rows: KVRow[]; c: Common; className?: string; compact?: boolean }) {
  // Class sets are written out in full so Tailwind sees them. compact: short labels, stacks only below 18rem.
  const k = compact
    ? { row: "@max-2xs:flex-wrap px-3 py-2", label: "@max-2xs:w-[calc(100%-3rem)] @max-2xs:text-xs @2xs:w-24", value: "@max-2xs:order-3 @max-2xs:basis-full", copy: "@max-2xs:order-2 @max-2xs:ms-auto" }
    : { row: "@max-md:flex-wrap px-4 py-2.5", label: "@max-md:w-[calc(100%-3rem)] @max-md:text-xs @md:w-40", value: "@max-md:order-3 @max-md:basis-full", copy: "@max-md:order-2 @max-md:ms-auto" };
  return (
    <div className={cn("@container divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface-card shadow-card", className)}>
      {rows.map((r, i) => (
        <div key={i} className={cn("flex min-w-0 items-center gap-x-3 gap-y-0.5", k.row, r.highlight && "bg-brand-primary-light/40")}>
          {/* Narrow box (phones, sidebars): label on its own line with the copy button, value below at full width. */}
          <div className={cn("shrink-0 text-sm text-text-secondary", k.label)}>{r.label}</div>
          <div dir="ltr" className={cn("min-w-0 flex-1 text-start font-mono text-[13px] text-text-primary [overflow-wrap:anywhere]", k.value)}>
            {r.display ?? (r.value || <span className="text-text-muted">-</span>)}
          </div>
          <div className={cn("shrink-0", k.copy)}>
            <CopyIconButton text={r.value} c={c} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Simple responsive data table (wraps in a horizontal scroller). */
export function DataTable({ head, rows, className }: { head: ReactNode[]; rows: ReactNode[][]; className?: string }) {
  return (
    <div className={cn("overflow-auto rounded-2xl border border-border bg-surface-card shadow-card", className)}>
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-surface-section">
          <tr>
            {head.map((h, i) => (
              <th key={i} className="whitespace-nowrap px-3 py-2 text-start text-xs font-medium text-text-secondary">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((cell, j) => (
                <td key={j} dir="ltr" className="whitespace-nowrap px-3 py-1.5 text-start font-mono text-[13px] text-text-primary">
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

/** Ghost toggle for tucking rarely used settings away (same pattern as the pdf-2 pack). */
export function MoreToggle({ open, set, more, fewer, className, icon }: { open: boolean; set: (v: boolean) => void; more: string; fewer: string; className?: string; icon?: ReactNode }) {
  return (
    <Button type="button" variant="ghost" size="sm" className={cn("gap-1.5", className)} aria-expanded={open} onClick={() => set(!open)}>
      {icon ?? <SlidersHorizontal size={15} aria-hidden="true" />}
      {open ? fewer : more}
    </Button>
  );
}
