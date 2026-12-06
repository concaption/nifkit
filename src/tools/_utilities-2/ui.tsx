"use client";
import type { ReactNode } from "react";
import { DatePicker, DateTimePicker, TimePicker } from "@/components/ui/DatePicker";
import { cn } from "@/lib/utils";
import { KeyValue, ResultHero } from "../kit";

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

/** Large result readout. Kit ResultHero; `mono` sets the value in monospace. */
export function Readout({ label, value, sub, className, mono = true }: { label?: ReactNode; value: ReactNode; sub?: ReactNode; className?: string; mono?: boolean }) {
  return <ResultHero label={label} value={mono ? <span className="font-mono">{value}</span> : value} sub={sub} className={className} />;
}

/** Two-column key/value list with optional copy per row. Kit KeyValue (grid layout, monospace values). */
export function KV({ rows, action }: { rows: [ReactNode, string][]; action?: (v: string) => ReactNode }) {
  return <KeyValue framed layout="grid" mono items={rows.map(([k, v]) => ({ label: k, value: v, action: action?.(v) }))} />;
}
