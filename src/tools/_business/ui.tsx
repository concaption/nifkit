"use client";
// UI pieces shared by the business pack (based on the utilities pack): live number inputs, a headline
// and a scrollable table. Built on FoxReach tokens and the tool kit.
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { CopyButton, DownloadButton, type Common } from "../kit";

/** A text input for numbers that updates on every keystroke (NumberField only commits on blur). */
export function Num({
  label,
  value,
  onChange,
  prefix,
  suffix,
  hint,
  className,
  placeholder,
  ariaLabel,
}: {
  label?: ReactNode;
  value: string;
  onChange: (s: string) => void;
  prefix?: ReactNode;
  suffix?: ReactNode;
  hint?: ReactNode;
  className?: string;
  placeholder?: string;
  ariaLabel?: string;
}) {
  const id = useId();
  return (
    <div className={cn("min-w-0", className)}>
      {label != null && (
        <label className="label" htmlFor={id}>
          {label}
        </label>
      )}
      <div className="flex items-center gap-2 rounded-xl border border-border bg-surface-card px-4 shadow-xs transition-[border-color,box-shadow] duration-150 focus-within:border-brand-primary focus-within:shadow-focus hover:border-border-hover">
        {prefix != null && <span className="shrink-0 text-sm text-text-tertiary">{prefix}</span>}
        <input
          id={id}
          type="text"
          inputMode="decimal"
          dir="ltr"
          autoComplete="off"
          spellCheck={false}
          aria-label={ariaLabel}
          placeholder={placeholder}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="h-10 min-w-0 flex-1 bg-transparent text-sm tabular-nums text-text-primary placeholder:text-text-muted focus:outline-none touch:min-h-11 touch:text-base"
        />
        {suffix != null && <span className="shrink-0 text-sm text-text-tertiary">{suffix}</span>}
      </div>
      {hint != null && <p className="mt-1 text-xs text-text-tertiary">{hint}</p>}
    </div>
  );
}

/** The headline answer of a calculator: label, big value, optional sub line and copy. */
export function Headline({ label, value, sub, copy, c }: { label: ReactNode; value: ReactNode; sub?: ReactNode; copy?: string; c?: Common }) {
  return (
    <div className="panel flex flex-wrap items-start justify-between gap-3 border-brand-primary/30 bg-brand-primary-light/30">
      <div className="min-w-0">
        <div className="text-sm text-text-secondary">{label}</div>
        <div className="mt-1 break-words text-[30px] font-semibold leading-9 tracking-tight text-text-primary tabular-nums" dir="ltr">
          {value}
        </div>
        {sub != null && <div className="mt-1 text-sm text-text-secondary">{sub}</div>}
      </div>
      {copy != null && c && <CopyButton text={copy} c={c} />}
    </div>
  );
}

/** Width of an element in CSS px, so charts draw at real size (text stays readable on phones and wide screens). */
function useWidth(fallback = 600) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(fallback);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => el.clientWidth > 0 && setW(Math.max(240, Math.round(el.clientWidth)));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/** Stacked bar chart (two series) for growth over periods. Colors follow the theme. */
export function StackedBars({ data, aLabel, bLabel, xLabel }: { data: { x: string; a: number; b: number }[]; aLabel: string; bLabel: string; xLabel?: string }) {
  const [box, W] = useWidth();
  if (!data.length) return null;
  const max = Math.max(...data.map((d) => d.a + d.b), 1);
  const H = 180,
    gap = W / data.length > 12 ? 3 : 1;
  const bw = W / data.length - gap;
  const step = Math.ceil(data.length / Math.max(3, Math.floor(W / 48)));
  return (
    <div className="panel" ref={box}>
      <div className="mb-3 flex flex-wrap items-center gap-4 text-xs text-text-secondary">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-brand-primary-light" aria-hidden="true" />
          {aLabel}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-brand-primary" aria-hidden="true" />
          {bLabel}
        </span>
        {xLabel && <span className="ms-auto text-text-tertiary">{xLabel}</span>}
      </div>
      <svg viewBox={`0 0 ${W} ${H + 18}`} className="h-auto w-full" role="img" aria-label={`${aLabel} / ${bLabel}`} direction="ltr">
        {data.map((d, i) => {
          const x = i * (bw + gap);
          const ha = (d.a / max) * H,
            hb = (d.b / max) * H;
          return (
            <g key={i}>
              <rect x={x} y={H - ha} width={Math.max(bw, 1)} height={Math.max(ha, 0)} className="fill-brand-primary-light" rx={1} />
              <rect x={x} y={H - ha - hb} width={Math.max(bw, 1)} height={Math.max(hb, 0)} className="fill-brand-primary" rx={1} />
              {i % step === 0 && (
                <text x={x + bw / 2} y={H + 14} textAnchor="middle" className="fill-text-tertiary" fontSize={11}>
                  {d.x}
                </text>
              )}
              <title>{`${d.x}: ${aLabel} ${d.a.toLocaleString(undefined, { maximumFractionDigits: 2 })}, ${bLabel} ${d.b.toLocaleString(undefined, { maximumFractionDigits: 2 })}`}</title>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/** Scrollable data table with optional CSV download. Numeric cells are right-aligned (end). */
export function DataTable({ head, rows, csv, filename, c, title }: { head: string[]; rows: (string | number)[][]; csv?: string; filename?: string; c: Common; title?: ReactNode }) {
  return (
    <div className="panel p-0">
      {(title || csv) && (
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
          <div className="text-sm font-medium text-text-primary">{title}</div>
          {csv && filename && <DownloadButton data={csv} filename={filename} type="text/csv;charset=utf-8" c={c} label="CSV" />}
        </div>
      )}
      <div className="max-h-96 overflow-auto">
        <table className="w-full text-sm tabular-nums">
          <thead className="sticky top-0 bg-surface-section text-text-secondary">
            <tr>
              {head.map((h, i) => (
                <th key={i} scope="col" className={cn("whitespace-nowrap px-4 py-2 font-medium", i === 0 ? "text-start" : "text-end")}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="border-t border-border">
                {r.map((v, j) => (
                  <td key={j} className={cn("whitespace-nowrap px-4 py-1.5 text-text-primary", j === 0 ? "text-start" : "text-end")} dir={j === 0 ? undefined : "ltr"}>
                    {v}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Small "x of y" proportion bar (e.g. principal vs interest). */
export function SplitBar({ a, b, aLabel, bLabel }: { a: number; b: number; aLabel: string; bLabel: string }) {
  const tot = a + b;
  if (!(tot > 0)) return null;
  const pa = (a / tot) * 100;
  return (
    <div className="panel space-y-2">
      <div className="flex h-3 overflow-hidden rounded-full bg-surface-section" dir="ltr">
        <div className="bg-brand-primary-light" style={{ width: `${pa}%` }} />
        <div className="bg-brand-primary" style={{ width: `${100 - pa}%` }} />
      </div>
      <div className="flex flex-wrap justify-between gap-2 text-xs text-text-secondary">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-brand-primary-light" aria-hidden="true" />
          {aLabel} {pa.toFixed(1)}%
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm bg-brand-primary" aria-hidden="true" />
          {bLabel} {(100 - pa).toFixed(1)}%
        </span>
      </div>
    </div>
  );
}

/** Simple multi-series line chart. Series colors: brand, then muted tones. */
export function LineChart({ series, xLabels, ariaLabel, marker }: { series: { label: string; values: number[]; dashed?: boolean }[]; xLabels: string[]; ariaLabel: string; marker?: { x: number; label: string } }) {
  const [box, W] = useWidth();
  const n = xLabels.length;
  if (n < 2 || !series.length) return null;
  const all = series.flatMap((s) => s.values).filter(Number.isFinite);
  const max = Math.max(...all, 0),
    min = Math.min(...all, 0);
  const span = max - min || 1;
  const H = 200;
  const px = (i: number) => (i / (n - 1)) * W;
  const py = (v: number) => H - ((v - min) / span) * H;
  const cls = ["stroke-brand-primary", "stroke-text-tertiary", "stroke-semantic-success", "stroke-semantic-warning"];
  const dot = ["bg-brand-primary", "bg-text-tertiary", "bg-semantic-success", "bg-semantic-warning"];
  const step = Math.ceil(n / Math.max(3, Math.floor(W / 64)));
  return (
    <div className="panel" ref={box}>
      <div className="mb-3 flex flex-wrap items-center gap-4 text-xs text-text-secondary">
        {series.map((s, i) => (
          <span key={i} className="inline-flex items-center gap-1.5">
            <span className={cn("h-0.5 w-4 rounded", dot[i % dot.length])} aria-hidden="true" />
            {s.label}
          </span>
        ))}
      </div>
      <svg viewBox={`-4 -4 ${W + 8} ${H + 26}`} className="h-auto w-full" role="img" aria-label={ariaLabel} direction="ltr">
        {min < 0 && <line x1={0} x2={W} y1={py(0)} y2={py(0)} className="stroke-border" strokeWidth={1} />}
        <line x1={0} x2={W} y1={H} y2={H} className="stroke-border" strokeWidth={1} />
        {marker && marker.x >= 0 && marker.x <= n - 1 && (
          <g>
            <line x1={px(marker.x)} x2={px(marker.x)} y1={0} y2={H} className="stroke-border-hover" strokeDasharray="4 4" />
            <text x={Math.min(px(marker.x) + 4, W - 4)} y={12} textAnchor={px(marker.x) > W - 120 ? "end" : "start"} className="fill-text-secondary" fontSize={11}>
              {marker.label}
            </text>
          </g>
        )}
        {series.map((s, i) => (
          <polyline
            key={i}
            fill="none"
            strokeWidth={2}
            strokeLinejoin="round"
            strokeDasharray={s.dashed ? "6 4" : undefined}
            className={cls[i % cls.length]}
            points={s.values.map((v, j) => `${px(j)},${py(Number.isFinite(v) ? v : 0)}`).join(" ")}
          />
        ))}
        {xLabels.map((l, i) =>
          i % step === 0 || i === n - 1 ? (
            <text key={i} x={px(i)} y={H + 16} textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"} className="fill-text-tertiary" fontSize={11}>
              {l}
            </text>
          ) : null,
        )}
      </svg>
    </div>
  );
}

/** A small row of quick-pick chips (e.g. common rates). */
export function Chips({ items, onPick, label }: { items: { label: string; value: string }[]; onPick: (v: string) => void; label?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {label != null && <span className="me-1 text-xs text-text-tertiary">{label}</span>}
      {items.map((it) => (
        <button
          key={it.value}
          type="button"
          onClick={() => onPick(it.value)}
          className="rounded-lg border border-border bg-surface-card px-2.5 py-1 text-xs touch:min-h-9 touch:px-3 touch:text-[13px] text-text-secondary shadow-xs transition-colors hover:border-border-hover hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none"
          dir="ltr"
        >
          {it.label}
        </button>
      ))}
    </div>
  );
}

/** Pass to <Stats className>: smaller stat numbers on phones so long amounts do not break mid-number. */
export const statFit = "max-sm:[&_.tabular-nums]:text-xl max-sm:[&_.tabular-nums]:leading-7";
