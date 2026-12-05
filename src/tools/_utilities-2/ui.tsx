"use client";
import type { ReactNode } from "react";
import { DatePicker, DateTimePicker, TimePicker } from "@/components/ui/DatePicker";
import { cn } from "@/lib/utils";

/** Date, time or date-and-time field (themed pickers) with a label above. */
export function DateInput({ label, value, onChange, type = "date", className, step }: { label: ReactNode; value: string; onChange: (v: string) => void; type?: "date" | "time" | "datetime-local"; className?: string; step?: number }) {
  // Themed pickers (src/components/ui/DatePicker.tsx); step < 60 seconds means the value carries seconds.
  const seconds = step !== undefined && step < 60;
  return (
    <div className={cn("block min-w-0", className)}>
      <span className="label">{label}</span>
      {type === "time" ? (
        <TimePicker value={value} onChange={onChange} seconds={seconds} aria-label={typeof label === "string" ? label : undefined} />
      ) : type === "datetime-local" ? (
        <DateTimePicker value={value} onChange={onChange} seconds={seconds} aria-label={typeof label === "string" ? label : undefined} />
      ) : (
        <DatePicker value={value} onChange={onChange} aria-label={typeof label === "string" ? label : undefined} />
      )}
    </div>
  );
}

/** Large result readout on a card. */
export function Readout({ label, value, sub, className, mono = true }: { label?: ReactNode; value: ReactNode; sub?: ReactNode; className?: string; mono?: boolean }) {
  return (
    <div className={cn("panel text-center", className)}>
      {label && <p className="text-sm text-text-secondary">{label}</p>}
      <p className={cn("mt-1 break-words text-3xl font-semibold text-text-primary sm:text-4xl", mono && "font-mono tabular-nums")} dir="ltr">
        {value}
      </p>
      {sub && <p className="mt-2 text-sm text-text-tertiary">{sub}</p>}
    </div>
  );
}

/** Two-column key/value table with optional copy per row. */
export function KV({ rows, action }: { rows: [ReactNode, string][]; action?: (v: string) => ReactNode }) {
  return (
    <div className="panel divide-y divide-border p-0">
      {rows.map(([k, v], i) => (
        <div key={i} className="flex flex-col gap-1 px-4 py-2.5 sm:flex-row sm:items-center sm:gap-4">
          <span className="text-sm text-text-secondary sm:w-44 sm:shrink-0">{k}</span>
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span className="min-w-0 flex-1 font-mono text-[13px] text-text-primary [overflow-wrap:anywhere]" dir="ltr">
              {v}
            </span>
            {action?.(v)}
          </div>
        </div>
      ))}
    </div>
  );
}
