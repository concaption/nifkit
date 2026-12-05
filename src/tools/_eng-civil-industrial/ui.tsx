"use client";
// Shared UI bits for the eng-civil-industrial pack (copied and extended from the eng-structures helpers so the
// packs stay independent): a free-typing engineering number input, a "Working" block, a code note, a result
// table, and an editable row table for tabular inputs (sieve data, traverse legs, activities, samples).
import { type ReactNode, useEffect, useId, useState } from "react";
import { Info, Plus, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { cn } from "@/lib/utils";
import { fmtEng } from "../eng-plot";

/** Parse a user-typed number: "1,5" -> 1.5, "2x10^3" -> 2000, blanks -> null. */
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

/** A titled list of formula lines (monospace, LTR). Lines starting with "#" are sub-headings. */
export function Working({ title, lines }: { title: ReactNode; lines: string[] }) {
  if (!lines.length) return null;
  return (
    <div className="panel space-y-2">
      <h3 className="text-sm font-semibold text-text-primary">{title}</h3>
      <div className="overflow-x-auto rounded-xl bg-surface-section p-3" dir="ltr">
        <ul className="space-y-1.5 font-mono text-[12.5px] leading-5 text-text-primary">
          {lines.map((l, i) => (
            <li key={i} className={cn("whitespace-pre", l.startsWith("#") && "pt-1 font-sans font-semibold text-text-secondary")}>
              {l.startsWith("#") ? l.slice(1).trim() : l}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** Note that results depend on a design code or standard, or are typical values. */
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

/** Fixed decimals, trimming "-0". */
export const fx = (v: number, d = 3) => {
  if (!Number.isFinite(v)) return "-";
  const s = v.toFixed(d);
  return /^-0\.?0*$/.test(s) ? s.slice(1) : s;
};

/** Small table used for result listings. `highlight` marks rows (e.g. critical activities, violations). */
export function ResultTable({ head, rows, className, highlight }: { head: ReactNode[]; rows: ReactNode[][]; className?: string; highlight?: boolean[] }) {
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
            <tr key={i} className={cn("border-t border-border", highlight?.[i] && "bg-brand-primary-light")}>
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

export type Col = { key: string; label: ReactNode; text?: boolean; width?: string; placeholder?: string };
export type Row = Record<string, string> & { _id: string };

let rid = 1;
/** Build editable rows from plain value arrays (strings or numbers). */
export function mkRows(cols: Col[], data: (string | number)[][]): Row[] {
  return data.map((d) => {
    const r: Row = { _id: "r" + rid++ } as Row;
    cols.forEach((c, i) => (r[c.key] = d[i] === undefined ? "" : String(d[i])));
    return r;
  });
}
export const newRow = (cols: Col[]): Row => mkRows(cols, [[]])[0];
/** Read a numeric cell (NaN when blank or invalid). */
export const num = (r: Row, k: string) => {
  const v = parseNum(r[k] ?? "");
  return v === null ? NaN : v;
};

/**
 * Editable table of rows. Cells are free text (numbers parsed by the caller with `num`), so users can paste
 * values and type partial numbers. Horizontal scroll inside its own box on phones.
 */
export function RowsEditor({
  cols,
  rows,
  onChange,
  addLabel,
  removeLabel,
  rowLabel,
  minRows = 1,
  extraHead,
  extraCell,
}: {
  cols: Col[];
  rows: Row[];
  onChange: (rows: Row[]) => void;
  addLabel: string;
  removeLabel: string;
  /** Accessible label prefix for a row, e.g. "Row". */
  rowLabel: string;
  minRows?: number;
  extraHead?: ReactNode;
  extraCell?: (r: Row, i: number) => ReactNode;
}) {
  const set = (id: string, k: string, v: string) => onChange(rows.map((r) => (r._id === id ? { ...r, [k]: v } : r)));
  return (
    <div className="space-y-2">
      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="w-full text-sm">
          <thead className="bg-surface-section text-xs text-text-secondary">
            <tr>
              <th className="w-8 px-2 py-2 text-start font-medium">#</th>
              {cols.map((c) => (
                <th key={c.key} className="px-1.5 py-2 text-start font-medium whitespace-nowrap">
                  {c.label}
                </th>
              ))}
              {extraHead !== undefined && <th className="px-2 py-2 text-start font-medium whitespace-nowrap">{extraHead}</th>}
              <th className="w-10" />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r._id} className="border-t border-border">
                <td className="px-2 text-xs text-text-tertiary tabular-nums">{i + 1}</td>
                {cols.map((c) => (
                  <td key={c.key} className="px-1 py-1">
                    <input
                      type="text"
                      inputMode={c.text ? "text" : "decimal"}
                      dir={c.text ? "auto" : "ltr"}
                      autoComplete="off"
                      spellCheck={false}
                      aria-label={`${rowLabel} ${i + 1}: ${typeof c.label === "string" ? c.label : c.key}`}
                      placeholder={c.placeholder}
                      className={cn("field px-2 py-1.5 tabular-nums", c.width ?? "min-w-20")}
                      value={r[c.key] ?? ""}
                      onChange={(e) => set(r._id, c.key, e.target.value)}
                    />
                  </td>
                ))}
                {extraCell && <td className="px-2 text-xs whitespace-nowrap text-text-secondary tabular-nums" dir="ltr">{extraCell(r, i)}</td>}
                <td className="px-1">
                  <IconButton label={`${removeLabel} ${i + 1}`} disabled={rows.length <= minRows} onClick={() => onChange(rows.filter((x) => x._id !== r._id))}>
                    <Trash2 size={15} />
                  </IconButton>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Button size="sm" variant="secondary" onClick={() => onChange([...rows, newRow(cols)])}>
        <Plus size={14} aria-hidden="true" />
        {addLabel}
      </Button>
    </div>
  );
}

/** Parse a list of numbers typed or pasted (comma, space, tab or newline separated). */
export function parseList(s: string): number[] {
  return s
    .split(/[\s,;\t]+/)
    .map((x) => parseNum(x))
    .filter((x): x is number => x !== null);
}
