"use client";
// Shared UI for the eng-math pack: step tables, matrix display and editor, expression fields, decimals control.
import { type ReactNode, useMemo } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { cn } from "@/lib/utils";
import { fmt } from "../kit";
import { compile, exprErrorParts, parse, type Node } from "./expr";

/** Scrollable monospace table for iterations and steps. Numbers stay left-to-right. */
export function DataTable({ head, rows, highlight, maxHeight = 420, caption }: { head: ReactNode[]; rows: ReactNode[][]; highlight?: (i: number) => boolean; maxHeight?: number; caption?: string }) {
  return (
    <div className="overflow-auto rounded-xl border border-border" style={{ maxHeight }} dir="ltr">
      <table className="w-full border-collapse text-[13px] tabular-nums">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead className="sticky top-0 z-[1] bg-surface-section">
          <tr>
            {head.map((h, i) => (
              <th key={i} scope="col" className="whitespace-nowrap border-b border-border px-3 py-2 text-start font-medium text-text-secondary">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="font-mono">
          {rows.map((r, i) => (
            <tr key={i} className={cn("border-b border-border last:border-b-0", highlight?.(i) && "bg-brand-primary-light")}>
              {r.map((c, j) => (
                <td key={j} className="whitespace-nowrap px-3 py-1.5 text-text-primary">
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Bracketed matrix. `aug` = number of columns before the augmentation bar. */
export function MatrixView({ m, aug, highlightRows }: { m: string[][]; aug?: number; highlightRows?: number[] }) {
  if (!m.length) return null;
  const cols = m[0].length;
  return (
    <div className="max-w-full overflow-x-auto" dir="ltr">
      <div className="relative inline-block px-2 py-1">
        <span aria-hidden="true" className="absolute inset-y-0 start-0 w-1.5 rounded-s-sm border-y-2 border-s-2 border-text-secondary" />
        <span aria-hidden="true" className="absolute inset-y-0 end-0 w-1.5 rounded-e-sm border-y-2 border-e-2 border-text-secondary" />
        <table className="border-collapse font-mono text-[13px] tabular-nums">
          <tbody>
            {m.map((r, i) => (
              <tr key={i} className={cn(highlightRows?.includes(i) && "bg-brand-primary-light")}>
                {r.map((v, j) => (
                  <td key={j} className={cn("whitespace-nowrap px-2 py-0.5 text-end text-text-primary", aug !== undefined && j === aug && "border-s border-text-tertiary")}>
                    {v}
                  </td>
                ))}
                {cols === 0 && <td />}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Editable matrix grid. Paste a block (rows on lines, values split by spaces, commas or tabs) into any cell to fill it. */
export function MatrixEditor({
  value,
  onChange,
  label,
  rowsLabel,
  colsLabel,
  maxSize = 8,
  square = false,
  augmented = false,
}: {
  value: string[][];
  onChange: (m: string[][]) => void;
  label: string;
  rowsLabel: string;
  colsLabel: string;
  maxSize?: number;
  square?: boolean;
  augmented?: boolean;
}) {
  const rows = value.length;
  const cols = value[0]?.length ?? 0;
  const resize = (r: number, c: number) => {
    onChange(Array.from({ length: r }, (_, i) => Array.from({ length: c }, (_, j) => value[i]?.[j] ?? "0")));
  };
  const onPaste = (e: React.ClipboardEvent<HTMLInputElement>, i0: number, j0: number) => {
    const text = e.clipboardData.getData("text");
    if (!/[\s,;]/.test(text.trim())) return;
    e.preventDefault();
    const block = text
      .trim()
      .split(/\r?\n|;/)
      .map((l) => l.trim().replace(/^\[|\]$/g, "").split(/[\s,\t]+/).filter(Boolean))
      .filter((r) => r.length);
    if (!block.length) return;
    const r = Math.min(maxSize, Math.max(rows, i0 + block.length));
    const c = Math.min(maxSize + (augmented ? 1 : 0), Math.max(cols, j0 + Math.max(...block.map((b) => b.length))));
    const next = Array.from({ length: square ? Math.max(r, c) : r }, (_, i) => Array.from({ length: square ? Math.max(r, c) : c }, (_, j) => value[i]?.[j] ?? "0"));
    block.forEach((br, i) => br.forEach((v, j) => next[i0 + i] && next[i0 + i][j0 + j] !== undefined && (next[i0 + i][j0 + j] = v)));
    onChange(next);
  };
  return (
    <div className="min-w-0 space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <span className="me-auto text-sm font-medium text-text-primary">{label}</span>
        <div className="w-32">
          <NumberField label={rowsLabel} value={rows} min={1} max={maxSize} onChange={(v) => v && resize(v, square ? v : cols)} />
        </div>
        {!square && (
          <div className="w-32">
            <NumberField label={colsLabel} value={augmented ? cols - 1 : cols} min={1} max={maxSize} onChange={(v) => v && resize(rows, augmented ? v + 1 : v)} />
          </div>
        )}
      </div>
      <div className="max-w-full overflow-x-auto pb-1" dir="ltr">
        <div className="inline-grid gap-1.5" style={{ gridTemplateColumns: `repeat(${cols}, minmax(3.5rem, 4.5rem))` }}>
          {value.map((r, i) =>
            r.map((v, j) => (
              <input
                key={`${i}-${j}`}
                value={v}
                inputMode="text"
                spellCheck={false}
                aria-label={`${label} ${i + 1},${j + 1}`}
                onPaste={(e) => onPaste(e, i, j)}
                onFocus={(e) => e.currentTarget.select()}
                onChange={(e) => {
                  const next = value.map((row) => row.slice());
                  next[i][j] = e.target.value;
                  onChange(next);
                }}
                className={cn("field h-9 px-1.5 text-center font-mono text-sm", augmented && j === cols - 1 && "bg-surface-section")}
              />
            )),
          )}
        </div>
      </div>
    </div>
  );
}

export function DecimalsField({ value, onChange, label }: { value: number; onChange: (v: number) => void; label: string }) {
  return (
    <div className="w-36">
      <NumberField label={label} value={value} min={0} max={12} onChange={(v) => onChange(v ?? 6)} />
    </div>
  );
}

/** Text field for a formula: monospace, left-to-right, with an inline error. */
export function ExprField({ label, value, onChange, error, placeholder, className, prefix }: { label: ReactNode; value: string; onChange: (s: string) => void; error?: string | null; placeholder?: string; className?: string; prefix?: string }) {
  return (
    <div className={cn("min-w-0", className)}>
      <label className="label">
        {label}
        <div className="relative mt-1.5 flex items-center" dir="ltr">
          {prefix && <span className="pointer-events-none absolute start-3 font-mono text-sm text-text-tertiary">{prefix}</span>}
          <input value={value} onChange={(e) => onChange(e.target.value)} spellCheck={false} autoCapitalize="off" autoComplete="off" placeholder={placeholder} className={cn("field font-mono", error && "border-semantic-error")} style={prefix ? { paddingInlineStart: `${prefix.length * 0.62 + 1}rem` } : undefined} />
        </div>
      </label>
      {error && (
        <p role="alert" className="mt-1 text-xs text-semantic-error">
          {error}
        </p>
      )}
    </div>
  );
}

/** Translated text for a parser error using the tool's e_* strings. */
export function exprMessage(t: Record<string, string>, e: unknown): string {
  const { key, detail } = exprErrorParts(e);
  const k = `ex_${key}`;
  return fmt(t[k] ?? t.ex_generic ?? key, { d: detail });
}

/** Parse + compile a formula, memoized. */
export function useExpr(src: string, vars: string[], t: Record<string, string>) {
  const key = vars.join(",");
  return useMemo(() => {
    try {
      const node = parse(src, vars);
      return { node: node as Node | null, fn: compile(node, vars), error: null as string | null };
    } catch (e) {
      return { node: null, fn: null, error: exprMessage(t, e) };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, key, t]);
}

/** Evaluate a constant expression ("pi/2", "1e-6", "sqrt(2)"); null if invalid. */
export function evalConst(s: string): number | null {
  try {
    const v = compile(parse(s, []), [])();
    return Number.isFinite(v) ? v : null;
  } catch {
    return null;
  }
}

/** Parse "x, y" pairs, one per line (also tabs, spaces or semicolons). */
export function parsePairs(text: string): { xs: number[]; ys: number[]; bad: number[] } {
  const xs: number[] = [], ys: number[] = [], bad: number[] = [];
  text.split(/\r?\n/).forEach((line, i) => {
    const l = line.trim();
    if (!l || l.startsWith("#")) return;
    const parts = l.split(/[\s,;\t]+/).filter(Boolean);
    const a = parts.length >= 2 ? evalConst(parts[0]) : null;
    const b = parts.length >= 2 ? evalConst(parts[1]) : null;
    if (a === null || b === null) {
      if (i === 0 && /[a-z]/i.test(l)) return; // header row
      bad.push(i + 1);
    } else {
      xs.push(a);
      ys.push(b);
    }
  });
  return { xs, ys, bad };
}

/** Small heading + content block used for step-by-step sections. */
export function StepBlock({ title, children, note }: { title: ReactNode; children?: ReactNode; note?: ReactNode }) {
  return (
    <div className="min-w-0 space-y-2 border-b border-border pb-4 last:border-b-0 last:pb-0">
      <p className="font-mono text-sm font-medium text-text-primary" dir="ltr">
        {title}
      </p>
      {note && <p className="text-sm text-text-secondary">{note}</p>}
      {children}
    </div>
  );
}

/** Inline formula text. */
export function M({ children }: { children: ReactNode }) {
  return (
    <span dir="ltr" className="font-mono text-[13px]">
      {children}
    </span>
  );
}
