"use client";
// Result and data display parts (UI audit 2026-12-06, F5): DataTable, KeyValue, ResultHero, ProgressBar.
// Re-exported from ./kit. Tokens only, logical properties only, radii from the style themes.
import { isValidElement, useCallback, useEffect, useRef, useState, type HTMLAttributes, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { ChevronRight } from "@/components/icons";
import { TONE, type Tone } from "@/components/ui/tones";
import { cn } from "@/lib/utils";

/* ---------------------------------------------------------------- DataTable */

export type DataColumn<R> = {
  /** Key into a record row; also the React key. Array rows are read by column position instead. */
  key?: string;
  header: ReactNode;
  /** Logical alignment. Defaults to "end" for `numeric` columns, otherwise "start". */
  align?: "start" | "center" | "end";
  /** Tabular figures, end-aligned, value kept left-to-right ("-1,234.50" never reorders in RTL). */
  numeric?: boolean;
  /** Monospace 13 px, value kept left-to-right (hashes, codes, hex). */
  mono?: boolean;
  /** Let long text wrap (default: cells never wrap; the table scrolls sideways instead). */
  wrap?: boolean;
  /** Fixed or minimum width, e.g. "8rem". */
  width?: string;
  /** Custom cell; gets the row and its index. */
  render?: (row: R, index: number) => ReactNode;
  className?: string;
  /** `aria-sort` on the header cell, for tables whose headers sort (put the sort button in `header`). */
  sort?: "ascending" | "descending" | "none";
};

/** A row: an array read by column position, or any object (records, interfaces such as `File`) read by `key`/`render`. */
type Row = readonly ReactNode[] | object;

function isColumn<R>(c: unknown): c is DataColumn<R> {
  return typeof c === "object" && c !== null && !isValidElement(c) && "header" in c;
}

const ALIGN = { start: "text-start", center: "text-center", end: "text-end" } as const;

/** Tracks whether a box scrolls sideways and which ends still have hidden content (RTL-aware). */
function useOverflowX() {
  const ref = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState({ start: false, end: false });
  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    // scrollLeft runs 0 -> -max in RTL (all current engines); abs() gives distance from the start edge.
    const pos = Math.abs(el.scrollLeft);
    const next = { start: max > 1 && pos > 1, end: max > 1 && pos < max - 1 };
    setEdge((e) => (e.start === next.start && e.end === next.end ? e : next));
  }, []);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    return () => ro.disconnect();
  }, [measure]);
  return { ref, edge, measure };
}

export type DataTableProps<R extends Row> = {
  /** Column definitions, or plain header labels (then rows are arrays read by position). */
  columns: readonly (DataColumn<R> | ReactNode)[];
  rows: readonly R[];
  /** Accessible table name (screen readers). Defaults to `title` when that is a string. */
  caption?: string;
  /** Visible title in a header bar above the table. */
  title?: ReactNode;
  /** Controls at the end of the header bar (CSV download, copy). */
  actions?: ReactNode;
  /** Height cap of the scroll box; the header sticks inside it. Default "24rem". `null` = no cap. */
  maxHeight?: string | null;
  /** Sticky header (default true; only has an effect with a height cap). */
  sticky?: boolean;
  /** Zebra rows instead of plain dividers. Use for wide numeric tables that are read across. */
  striped?: boolean;
  /** Tighter rows (12 px side padding, 6 px vertical) for long tables. */
  dense?: boolean;
  /** First cell of each row is its header (`<th scope="row">`). */
  rowHeader?: boolean;
  /** Shown in place of the body when there are no rows. */
  empty?: ReactNode;
  rowKey?: (row: R, index: number) => string | number;
  /** Highlight a row (current period, selected match). */
  rowClassName?: (row: R, index: number) => string | undefined;
  /** false = no card frame (the table is already inside a Panel). Default true. */
  framed?: boolean;
  /**
   * Row activation (select, open, jump). Rows become focusable, show a hover tint and activate on click, Enter or
   * Space. Clicks on a button, link or field inside the row do not activate it.
   */
  onRowClick?: (row: R, index: number) => void;
  /** Extra attributes per row (`aria-selected`, `data-*`, `id`, `title`). A `className` here is merged. */
  rowProps?: (row: R, index: number) => HTMLAttributes<HTMLTableRowElement> & Record<`data-${string}`, string | number | boolean | undefined>;
  /** Extra classes per cell (a tint for a changed value, a status colour). */
  cellClassName?: (row: R, column: DataColumn<R>, rowIndex: number, columnIndex: number) => string | undefined;
  /** Hide the header row visually (it stays in the table for screen readers). For headerless 2-column lists. */
  hideHeader?: boolean;
  className?: string;
};

/** True when the event started on an interactive element inside the row (it handles its own activation). */
function fromControl(e: { target: EventTarget | null; currentTarget: Element }) {
  const el = e.target instanceof Element ? e.target.closest("button, a[href], input, select, textarea, label, summary, [role='button'], [contenteditable='true']") : null;
  return !!el && el !== e.currentTarget && e.currentTarget.contains(el);
}

/**
 * The shared data table. Card frame, header in `bg-surface-section`, dividers (or zebra), sticky header inside a
 * height-capped scroll box, sideways scroll with a fade and chevron on the end edge while more columns are hidden
 * (phones), logical alignment, numeric and mono cells kept left-to-right inside RTL pages.
 *
 *   <DataTable caption="Schedule" columns={[{ header: "Month" }, { header: "Payment", numeric: true }]} rows={[["Jan", "1,200.00"]]} />
 */
export function DataTable<R extends Row>({
  columns,
  rows,
  caption,
  title,
  actions,
  maxHeight = "24rem",
  sticky = true,
  striped = false,
  dense = false,
  rowHeader = false,
  empty,
  rowKey,
  rowClassName,
  framed = true,
  onRowClick,
  rowProps,
  cellClassName,
  hideHeader = false,
  className,
}: DataTableProps<R>) {
  const cols: DataColumn<R>[] = columns.map((c) => (isColumn<R>(c) ? c : { header: c as ReactNode }));
  const { ref, edge, measure } = useOverflowX();
  const pad = dense ? "px-3 py-1.5" : "px-4 py-2";
  const cell = (r: R, i: number, c: DataColumn<R>, j: number): ReactNode => {
    if (c.render) return c.render(r, i);
    const v = Array.isArray(r) ? (r as readonly ReactNode[])[j] : c.key ? (r as Record<string, unknown>)[c.key] : undefined;
    return v as ReactNode;
  };
  const name = caption ?? (typeof title === "string" ? title : undefined);
  return (
    <div className={cn("min-w-0", framed && "overflow-hidden rounded-2xl border border-border bg-surface-card shadow-card", className)}>
      {(title != null || actions) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2.5">
          <div className="min-w-0 text-sm font-medium text-text-primary">{title}</div>
          {actions && <div className="flex flex-wrap items-center gap-1.5">{actions}</div>}
        </div>
      )}
      <div className="relative">
        <div ref={ref} onScroll={measure} className="overflow-auto overscroll-x-contain" style={maxHeight ? { maxHeight } : undefined} tabIndex={edge.start || edge.end ? 0 : undefined} role={edge.start || edge.end ? "region" : undefined} aria-label={edge.start || edge.end ? name : undefined}>
          <table className="w-full border-collapse text-sm">
            {name && <caption className="sr-only">{name}</caption>}
            <thead className={cn(hideHeader ? "sr-only" : "bg-surface-section text-[13px] text-text-secondary", !hideHeader && sticky && maxHeight && "sticky top-0 z-[1]")}>
              <tr>
                {cols.map((c, j) => (
                  <th
                    key={c.key ?? j}
                    scope="col"
                    aria-sort={c.sort}
                    style={c.width ? { minWidth: c.width, width: c.width } : undefined}
                    className={cn("whitespace-nowrap font-medium", pad, ALIGN[c.align ?? (c.numeric ? "end" : "start")], c.className)}
                  >
                    {c.header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && empty != null ? (
                <tr>
                  <td colSpan={cols.length} className="px-4 py-8 text-center text-[13px] text-text-tertiary">
                    {empty}
                  </td>
                </tr>
              ) : (
                rows.map((r, i) => {
                  const extra = rowProps?.(r, i);
                  const { className: extraClass, onClick: extraClick, onKeyDown: extraKey, ...extraRest } = extra ?? {};
                  const click = onRowClick
                    ? (e: MouseEvent<HTMLTableRowElement>) => {
                        extraClick?.(e);
                        if (!e.defaultPrevented && !fromControl(e)) onRowClick(r, i);
                      }
                    : extraClick;
                  const key = onRowClick
                    ? (e: KeyboardEvent<HTMLTableRowElement>) => {
                        extraKey?.(e);
                        if (e.defaultPrevented || e.target !== e.currentTarget) return;
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          onRowClick(r, i);
                        }
                      }
                    : extraKey;
                  return (
                  <tr
                    key={rowKey ? rowKey(r, i) : i}
                    tabIndex={onRowClick ? 0 : undefined}
                    {...extraRest}
                    onClick={click}
                    onKeyDown={key}
                    className={cn(
                      "border-t border-border",
                      hideHeader && i === 0 && "border-t-0",
                      striped && "border-t-0 even:bg-surface-section/60",
                      onRowClick && "cursor-pointer transition-colors duration-100 hover:bg-surface-section focus-visible:bg-surface-section focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-primary",
                      rowClassName?.(r, i),
                      extraClass,
                    )}
                  >
                    {cols.map((c, j) => {
                      const v = cell(r, i, c, j);
                      const Tag = rowHeader && j === 0 ? "th" : "td";
                      return (
                        <Tag
                          key={c.key ?? j}
                          scope={Tag === "th" ? "row" : undefined}
                          className={cn(
                            pad,
                            "align-top text-text-primary",
                            Tag === "th" && "font-medium",
                            ALIGN[c.align ?? (c.numeric ? "end" : "start")],
                            c.wrap ? "[overflow-wrap:anywhere]" : "whitespace-nowrap",
                            c.numeric && "tabular-nums",
                            c.mono && "font-mono text-[13px]",
                            c.className,
                            cellClassName?.(r, c, i, j),
                          )}
                        >
                          {c.numeric || c.mono ? <span dir="ltr">{v}</span> : v}
                        </Tag>
                      );
                    })}
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        {/* Scroll hint: a fade (and chevron) on whichever edge still hides columns. Mirrored in RTL. */}
        <div
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute inset-y-0 start-0 w-6 bg-linear-to-r from-surface-card to-transparent transition-opacity duration-150 rtl:bg-linear-to-l",
            edge.start ? "opacity-100" : "opacity-0",
          )}
        />
        <div
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute inset-y-0 end-0 flex w-10 items-center justify-end bg-linear-to-l from-surface-card via-surface-card/80 to-transparent pe-1 text-text-tertiary transition-opacity duration-150 rtl:bg-linear-to-r",
            edge.end ? "opacity-100" : "opacity-0",
          )}
        >
          <ChevronRight size={16} className="rtl:-scale-x-100" />
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- KeyValue */

export type KeyValueItem = {
  label: ReactNode;
  value: ReactNode;
  /** Monospace, left-to-right value. Overrides the list's `mono`. */
  mono?: boolean;
  /** Per-row control at the end (a copy IconButton). */
  action?: ReactNode;
  highlight?: boolean;
};

/**
 * Label / value list. `rows` (default): label at the start, value at the end, dividers; the value drops under the
 * label when the box is narrow. `grid`: two aligned columns from `sm` (document properties, metadata).
 * Items are `[label, value]` pairs or KeyValueItem objects. Empty values show a muted "-".
 * With `title` (or `framed`) it sits in its own panel.
 */
export function KeyValue({
  items,
  layout = "rows",
  mono = false,
  title,
  framed,
  className,
}: {
  items: readonly (readonly [ReactNode, ReactNode] | KeyValueItem)[];
  layout?: "rows" | "grid";
  mono?: boolean;
  title?: ReactNode;
  framed?: boolean;
  className?: string;
}) {
  const list: KeyValueItem[] = items.map((it) => (Array.isArray(it) ? { label: it[0], value: it[1] } : (it as KeyValueItem)));
  const show = (it: KeyValueItem) => {
    const m = it.mono ?? mono;
    const v = it.value === "" || it.value == null ? <span className="text-text-muted">-</span> : it.value;
    return m ? (
      <span dir="ltr" className="font-mono text-[13px]">
        {v}
      </span>
    ) : (
      v
    );
  };
  const dl =
    layout === "grid" ? (
      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[minmax(9rem,auto)_1fr]">
        {list.map((it, i) => (
          <div key={i} className={cn("contents", it.highlight && "[&>*]:font-semibold")}>
            <dt className="text-text-secondary">{it.label}</dt>
            <dd className="flex min-w-0 items-start gap-2 text-text-primary [overflow-wrap:anywhere] max-sm:mb-1">
              <span className="min-w-0 flex-1">{show(it)}</span>
              {it.action}
            </dd>
          </div>
        ))}
      </dl>
    ) : (
      <dl className="divide-y divide-border text-sm">
        {list.map((it, i) => (
          <div key={i} className={cn("flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2 first:pt-0 last:pb-0", it.highlight && "font-semibold")}>
            <dt className="text-text-secondary">{it.label}</dt>
            <dd className="flex min-w-0 items-center gap-2 text-end text-text-primary [overflow-wrap:anywhere]">
              {show(it)}
              {it.action}
            </dd>
          </div>
        ))}
      </dl>
    );
  if (!(framed ?? title != null)) return <div className={cn("min-w-0", className)}>{dl}</div>;
  return (
    <div className={cn("panel min-w-0", className)}>
      {title != null && <h3 className="mb-3 text-sm font-medium text-text-primary">{title}</h3>}
      {dl}
    </div>
  );
}

/* ---------------------------------------------------------------- ResultHero */

/**
 * The headline answer of a calculator or converter: label, one big value (24 px on phones, 28 px from `sm`), an
 * optional sub line and an action (a CopyButton) at the end. Brand-tinted panel by default; `tone="neutral"` for a
 * plain card. The value is kept left-to-right (`valueDir="auto"` for words). `live` announces changes politely.
 */
export function ResultHero({
  label,
  value,
  sub,
  action,
  tone = "brand",
  valueDir = "ltr",
  live,
  className,
  children,
}: {
  label?: ReactNode;
  value: ReactNode;
  sub?: ReactNode;
  action?: ReactNode;
  tone?: "brand" | "neutral";
  valueDir?: "ltr" | "auto";
  live?: boolean;
  className?: string;
  /** Extra content under the sub line (a SplitBar, chips). */
  children?: ReactNode;
}) {
  return (
    <div
      aria-live={live ? "polite" : undefined}
      className={cn("panel flex flex-wrap items-start justify-between gap-3", tone === "brand" && "border-brand-primary/30 bg-brand-primary-light/30", className)}
    >
      <div className="min-w-0 flex-1">
        {label != null && label !== "" && <div className="mb-1 text-sm text-text-secondary">{label}</div>}
        <div className="text-[24px] font-semibold leading-8 tracking-tight text-text-primary tabular-nums [overflow-wrap:anywhere] sm:text-[28px] sm:leading-9">
          <span dir={valueDir}>{value}</span>
        </div>
        {sub != null && <div className="mt-1 text-[13px] text-text-secondary">{sub}</div>}
        {children != null && <div className="mt-3">{children}</div>}
      </div>
      {action && <div className="flex shrink-0 flex-wrap items-center gap-1.5">{action}</div>}
    </div>
  );
}

/* ---------------------------------------------------------------- ProgressBar */

/**
 * Determinate or indeterminate progress. `value` is 0..1 by default (pass `max` for another scale, e.g. 100);
 * `value={null}` = indeterminate (pulsing bar, no aria-valuenow). `label` is the visible line above and the
 * accessible name (`ariaLabel` names a bar with no visible label, or one whose label is not plain text).
 * `showValue` adds the percentage at the end of that line, `showValue="count"` shows "done / total" instead and
 * `valueLabel` replaces it with any text. `minFill` keeps a sliver (2 %, or the number given) visible, also at 0 (a
 * download that has started). `limit` is for limit bars (characters left, quota): above `max` the bar stays full, turns the
 * error tone and the value text shows the real figure (e.g. 112 %). Fills from the start edge (RTL-safe).
 */
export function ProgressBar({
  value,
  max = 1,
  label,
  ariaLabel,
  showValue = false,
  valueLabel,
  minFill,
  limit = false,
  tone = "brand",
  size = "md",
  className,
}: {
  value: number | null;
  max?: number;
  label?: ReactNode;
  /** Accessible name when there is no visible label (or the label is not a string). */
  ariaLabel?: string;
  /** true = "42%", "count" = "21 / 50" (value / max as given). */
  showValue?: boolean | "count";
  /** Custom text at the end of the label line (overrides `showValue`). */
  valueLabel?: ReactNode;
  /** Minimum visible fill (also at 0): true = 2 %, or a percentage. */
  minFill?: boolean | number;
  /** Limit bar: values over `max` show a full bar in the error tone and the real percentage. */
  limit?: boolean;
  tone?: Extract<Tone, "brand" | "success" | "warning" | "error" | "info">;
  size?: "sm" | "md";
  className?: string;
}) {
  const ratio = value == null ? null : max > 0 ? value / max : 0;
  const pct = ratio == null ? null : Math.round(Math.max(0, Math.min(1, ratio)) * 100);
  const over = limit && ratio != null && ratio > 1;
  const realPct = ratio == null ? null : Math.round(Math.max(0, ratio) * 100);
  const floor = minFill === true ? 2 : typeof minFill === "number" ? minFill : 0;
  const width = pct == null ? null : floor > 0 ? Math.max(pct, floor) : pct;
  const countText = value == null ? null : `${Number.isInteger(value) ? value : +value.toFixed(2)} / ${max}`;
  const endText: ReactNode =
    valueLabel != null ? valueLabel : value == null ? null : showValue === "count" ? countText : showValue ? `${limit ? realPct : pct}%` : null;
  const name = ariaLabel ?? (typeof label === "string" ? label : undefined);
  const fillTone = over ? "error" : tone;
  return (
    <div className={cn("min-w-0 space-y-1.5", className)}>
      {(label != null || endText != null) && (
        <div className="flex items-baseline justify-between gap-3 text-[13px] text-text-secondary">
          <span className="min-w-0 truncate">{label}</span>
          {endText != null && (
            <span className={cn("shrink-0 tabular-nums", over && "text-semantic-error")} dir="ltr">
              {endText}
            </span>
          )}
        </div>
      )}
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct ?? undefined}
        aria-valuetext={showValue === "count" && countText ? countText : over ? `${realPct}%` : undefined}
        aria-label={name}
        className={cn("overflow-hidden rounded-full bg-surface-muted", size === "sm" ? "h-1.5" : "h-2")}
      >
        <div
          className={cn("h-full rounded-full", TONE[fillTone].dot, width == null ? "w-full animate-pulse opacity-60" : "transition-[width] duration-200 motion-reduce:transition-none")}
          style={width == null ? undefined : { width: `${width}%` }}
        />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ MiniStats */

const MINI_COLS: Record<number, string> = { 1: "grid-cols-1", 2: "grid-cols-2", 3: "grid-cols-3", 4: "grid-cols-2 sm:grid-cols-4" };

/**
 * Compact stat strip: one card, many `[label, value, hint?]` cells. The phone-friendly alternative to a `Stats` grid
 * of full `Stat` cards, so counters stay above the fold and the text box is not pushed off screen. Values sit in
 * `dir="ltr"` so numbers and units keep their order in RTL. `live` (default on) announces changes politely.
 */
export function MiniStats({ items, className, live = true }: { items: [ReactNode, ReactNode, ReactNode?][]; className?: string; live?: boolean }) {
  return (
    <div className="panel overflow-hidden p-0">
      {/* Cells draw their own end/bottom borders; the -1px margins hide the outer ones under the card edge. */}
      <dl aria-live={live ? "polite" : undefined} className={cn("-mb-px -me-px grid", MINI_COLS[items.length] ?? "grid-cols-3 sm:grid-cols-4", className)}>
        {items.map(([label, value, hint], i) => (
          <div key={i} className="min-w-0 border-b border-e border-border px-3 py-2.5 sm:px-4 sm:py-3">
            <dt className="truncate text-xs text-text-secondary">{label}</dt>
            <dd className="mt-0.5 truncate text-lg font-semibold tabular-nums leading-7 text-text-primary sm:text-xl" title={typeof value === "string" ? value : undefined}>
              <span dir="ltr">{value}</span>
              {hint && <span className="ms-1 text-xs font-normal text-text-tertiary">{hint}</span>}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

const STRIP_COLS: Record<number, string> = { 1: "grid-cols-1", 2: "grid-cols-2", 3: "grid-cols-3", 4: "grid-cols-4", 5: "grid-cols-5" };

/**
 * Score strip: one slim row of `[label, value]` cells (label over a 16 px value), about half the height of a
 * `Stats` card row. For live readouts beside a board or canvas (game score, best, lives, timer). Always a single
 * row, up to 5 cells; labels truncate on narrow phones. Not a live region by default, because game scores change
 * many times a second; pass `live` for slow-changing values.
 */
export function ScoreStrip({ items, className, live = false }: { items: [ReactNode, ReactNode][]; className?: string; live?: boolean }) {
  return (
    <dl aria-live={live ? "polite" : undefined} className={cn("panel grid overflow-hidden p-0", STRIP_COLS[items.length] ?? "grid-cols-5", className)}>
      {items.map(([label, value], i) => (
        <div key={i} className="min-w-0 border-e border-border px-2 py-1.5 text-center last:border-e-0 sm:px-3">
          <dt className="truncate text-[11px] leading-4 text-text-secondary sm:text-xs">{label}</dt>
          <dd className="truncate text-base font-semibold leading-6 tabular-nums text-text-primary" title={typeof value === "string" ? value : undefined}>
            <span dir="ltr">{value}</span>
          </dd>
        </div>
      ))}
    </dl>
  );
}
