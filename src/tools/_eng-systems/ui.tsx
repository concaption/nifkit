"use client";
// Shared UI for the eng-systems pack (copied from eng-electrical): a quantity input with a unit select, headline result,
// a "Working" block for formulas, and an estimate disclaimer.
import { type ReactNode, useId } from "react";
import { Select } from "@/components/ui/Select";
import { Info } from "@/components/icons";
import { cn } from "@/lib/utils";
import { CopyButton, type Common } from "../kit";
import { parseNum } from "./num";

export type Unit = { id: string; label: string; f: number };
const u = (id: string, label: string, f: number): Unit => ({ id, label, f });

export const U = {
  ohm: [u("m", "mΩ", 1e-3), u("1", "Ω", 1), u("k", "kΩ", 1e3), u("M", "MΩ", 1e6)],
  farad: [u("p", "pF", 1e-12), u("n", "nF", 1e-9), u("u", "µF", 1e-6), u("m", "mF", 1e-3), u("1", "F", 1)],
  henry: [u("n", "nH", 1e-9), u("u", "µH", 1e-6), u("m", "mH", 1e-3), u("1", "H", 1)],
  volt: [u("u", "µV", 1e-6), u("m", "mV", 1e-3), u("1", "V", 1), u("k", "kV", 1e3)],
  amp: [u("u", "µA", 1e-6), u("m", "mA", 1e-3), u("1", "A", 1), u("k", "kA", 1e3)],
  watt: [u("u", "µW", 1e-6), u("m", "mW", 1e-3), u("1", "W", 1), u("k", "kW", 1e3), u("M", "MW", 1e6)],
  hz: [u("1", "Hz", 1), u("k", "kHz", 1e3), u("M", "MHz", 1e6), u("G", "GHz", 1e9)],
  sec: [u("n", "ns", 1e-9), u("u", "µs", 1e-6), u("m", "ms", 1e-3), u("1", "s", 1)],
  meter: [u("m", "m", 1), u("km", "km", 1e3), u("ft", "ft", 0.3048)],
  kw: [u("W", "W", 1e-3), u("kW", "kW", 1), u("MW", "MW", 1e3), u("hp", "hp", 0.745699872)],
};

/** Numeric value of a text + unit pair. */
export function qv(text: string, units: Unit[] | undefined, unit: string | undefined): number {
  const n = parseNum(text);
  if (!units || !unit) return n;
  return n * (units.find((x) => x.id === unit)?.f ?? 1);
}

/** Text input for a quantity (accepts SI prefixes like 4k7, 100n) with an optional unit select. */
export function Qty({
  label,
  value,
  onChange,
  units,
  unit,
  onUnit,
  suffix,
  hint,
  className,
  invalid,
}: {
  label: ReactNode;
  value: string;
  onChange: (s: string) => void;
  units?: Unit[];
  unit?: string;
  onUnit?: (s: string) => void;
  suffix?: ReactNode;
  hint?: ReactNode;
  className?: string;
  invalid?: boolean;
}) {
  const id = useId();
  const bad = invalid ?? (value.trim() !== "" && !Number.isFinite(parseNum(value)));
  return (
    <div className={cn("min-w-0", className)}>
      <label className="label" htmlFor={id}>
        {label}
      </label>
      <div className="flex items-stretch gap-2">
        <div
          className={cn(
            "flex min-w-0 flex-1 items-center gap-2 rounded-xl border bg-surface-card px-3 shadow-xs transition-[border-color,box-shadow] duration-150 focus-within:border-brand-primary focus-within:shadow-focus hover:border-border-hover",
            bad ? "border-semantic-error" : "border-border",
          )}
        >
          <input
            id={id}
            type="text"
            inputMode="decimal"
            dir="ltr"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={bad || undefined}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="h-10 min-w-0 flex-1 bg-transparent text-sm tabular-nums text-text-primary placeholder:text-text-muted focus:outline-none touch:min-h-11 touch:text-base"
          />
          {suffix != null && <span className="shrink-0 text-sm text-text-tertiary">{suffix}</span>}
        </div>
        {units && unit && onUnit && (
          <Select
            aria-label={typeof label === "string" ? `${label} unit` : "unit"}
            value={unit}
            onChange={onUnit}
            options={units.map((x) => ({ value: x.id, label: x.label }))}
            containerClassName="w-[5.5rem] shrink-0"
            className="min-w-0"
          />
        )}
      </div>
      {hint != null && <p className="mt-1 text-xs text-text-tertiary">{hint}</p>}
    </div>
  );
}

/** The main answer, large. */
export function Headline({ label, value, sub, copy, c }: { label: ReactNode; value: ReactNode; sub?: ReactNode; copy?: string; c?: Common }) {
  return (
    <div className="panel flex flex-wrap items-start justify-between gap-3 border-brand-primary/30 bg-brand-primary-light/30">
      <div className="min-w-0">
        <div className="text-sm text-text-secondary">{label}</div>
        <div className="mt-1 break-words text-[28px] font-semibold leading-9 tracking-tight text-text-primary tabular-nums" dir="ltr">
          {value}
        </div>
        {sub != null && <div className="mt-1 text-sm text-text-secondary">{sub}</div>}
      </div>
      {copy != null && c && <CopyButton text={copy} c={c} />}
    </div>
  );
}

/** Formula lines with substituted values, for learning. */
export function Working({ title, lines }: { title: string; lines: (string | false | null | undefined)[] }) {
  const ls = lines.filter(Boolean) as string[];
  if (!ls.length) return null;
  return (
    <div className="panel min-w-0">
      <div className="mb-2 text-sm font-medium text-text-primary">{title}</div>
      <pre dir="ltr" className="overflow-x-auto whitespace-pre-wrap break-words font-mono text-[13px] leading-6 text-text-secondary">
        {ls.join("\n")}
      </pre>
    </div>
  );
}

/** Small info note (assumptions, "verify with code"). */
export function Note({ children, tone = "info" }: { children: ReactNode; tone?: "info" | "warn" }) {
  return (
    <p className={cn("flex items-start gap-2 rounded-xl border px-3 py-2 text-sm", tone === "warn" ? "border-semantic-warning/40 text-text-primary" : "border-border text-text-secondary")}>
      <Info size={16} aria-hidden="true" className={cn("mt-0.5 shrink-0", tone === "warn" ? "text-semantic-warning" : "text-text-tertiary")} />
      <span>{children}</span>
    </p>
  );
}

/** Simple responsive table. */
export function Table({ head, rows, className }: { head: ReactNode[]; rows: ReactNode[][]; className?: string }) {
  return (
    <div className={cn("overflow-x-auto rounded-xl border border-border", className)}>
      <table className="w-full text-sm tabular-nums">
        <thead className="bg-surface-section text-text-secondary">
          <tr>
            {head.map((h, i) => (
              <th key={i} className="px-3 py-2 text-start font-medium whitespace-nowrap">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-border">
              {r.map((cell, j) => (
                <td key={j} className="px-3 py-1.5 text-text-primary whitespace-nowrap" dir={j > 0 ? "ltr" : undefined}>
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

export const statFit = "max-sm:[&_.tabular-nums]:text-xl max-sm:[&_.tabular-nums]:leading-7";
