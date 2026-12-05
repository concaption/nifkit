"use client";
// Shared UI bits for the eng-structures pack: a free-typing engineering number input (accepts 200e9, 1.5e-3),
// a "Working" block for formulas with substituted values, and a code-dependence note.
import { type ReactNode, useEffect, useId, useState } from "react";
import { Info } from "@/components/icons";
import { cn } from "@/lib/utils";
import { fmtEng } from "../eng-plot";

/** Parse a user-typed number: allows spaces, commas as thousands separators is NOT assumed; "1,5" -> 1.5. */
export function parseNum(s: string): number | null {
  const t = s.trim().replace(/\s+/g, "").replace(/,/g, ".").replace(/[×x]10\^?/i, "e");
  if (t === "" || t === "-" || t === "." || t === "-.") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** Number input that keeps what the user types and reports valid numbers. Optional unit suffix and bounds. */
export function NumIn({
  label,
  value,
  onChange,
  unit,
  min,
  max,
  hint,
  className,
  ariaLabel,
  compact = false,
}: {
  label?: ReactNode;
  value: number;
  onChange: (v: number) => void;
  unit?: ReactNode;
  min?: number;
  max?: number;
  hint?: ReactNode;
  className?: string;
  ariaLabel?: string;
  compact?: boolean;
}) {
  const id = useId();
  const [text, setText] = useState(String(value));
  useEffect(() => {
    setText((t) => (parseNum(t) === value ? t : String(+value.toPrecision(10))));
  }, [value]);
  const n = parseNum(text);
  const bad = n === null || (min !== undefined && n < min) || (max !== undefined && n > max);
  return (
    <div className={cn("min-w-0", className)}>
      {label && (
        <label className="label" htmlFor={id}>
          {label}
        </label>
      )}
      <div className="relative">
        <input
          id={id}
          type="text"
          inputMode="decimal"
          dir="ltr"
          autoComplete="off"
          spellCheck={false}
          aria-label={ariaLabel ?? (typeof label === "string" ? label : undefined)}
          aria-invalid={bad || undefined}
          className={cn("field tabular-nums", compact && "px-2.5 py-1.5", unit ? "pe-14" : "", bad && "border-semantic-error focus:border-semantic-error")}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            const v = parseNum(e.target.value);
            if (v !== null && (min === undefined || v >= min) && (max === undefined || v <= max)) onChange(v);
          }}
          onBlur={() => {
            if (bad) setText(String(value));
          }}
        />
        {unit && <span className="pointer-events-none absolute inset-y-0 end-3 flex items-center text-xs text-text-tertiary">{unit}</span>}
      </div>
      {hint && <p className="mt-1 text-xs text-text-tertiary">{hint}</p>}
    </div>
  );
}

/** A titled list of formula lines (monospace, LTR), for the learning "Working" section. */
export function Working({ title, lines }: { title: ReactNode; lines: (string | [string, string])[] }) {
  if (!lines.length) return null;
  return (
    <div className="panel space-y-2">
      <h3 className="text-sm font-semibold text-text-primary">{title}</h3>
      <div className="overflow-x-auto rounded-xl bg-surface-section p-3" dir="ltr">
        <ul className="space-y-1.5 font-mono text-[12.5px] leading-5 text-text-primary">
          {lines.map((l, i) =>
            typeof l === "string" ? (
              <li key={i} className={cn("whitespace-pre", l.startsWith("#") && "pt-1 font-sans font-semibold text-text-secondary")}>
                {l.startsWith("#") ? l.slice(1).trim() : l}
              </li>
            ) : (
              <li key={i} className="whitespace-pre">
                <span className="text-text-secondary">{l[0]}</span> {l[1]}
              </li>
            ),
          )}
        </ul>
      </div>
    </div>
  );
}

/** Note that results depend on a design code or standard. */
export function CodeNote({ children }: { children: ReactNode }) {
  return (
    <p className="flex items-start gap-2 rounded-xl border border-border bg-surface-section p-3 text-xs text-text-secondary">
      <Info size={14} aria-hidden="true" className="mt-0.5 shrink-0" />
      <span>{children}</span>
    </p>
  );
}

/** fmtEng with a unit. */
export const fu = (v: number, unit: string, d = 4) => `${fmtEng(v, d)} ${unit}`.trim();

/** Small table used for result listings. */
export function ResultTable({ head, rows, className }: { head: ReactNode[]; rows: ReactNode[][]; className?: string }) {
  return (
    <div className={cn("overflow-x-auto rounded-xl border border-border", className)}>
      <table className="w-full text-sm tabular-nums">
        <thead className="bg-surface-section text-xs text-text-secondary">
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
                <td key={j} className="px-3 py-1.5 text-start whitespace-nowrap text-text-primary" dir={j > 0 ? "ltr" : "auto"}>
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
