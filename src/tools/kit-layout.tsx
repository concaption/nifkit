"use client";
// Layout and form parts (UI audit 2026-12-06, F4 F5 F10): EmptyState, SettingsCard, SettingsGroup, Disclosure,
// ColorField. Re-exported from ./kit. Tokens only, logical properties only, radii from the style themes.
import { useEffect, useId, useState, type ReactNode } from "react";
import { ChevronDown, Inbox, RotateCcw } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";

/* ---------------------------------------------------------------- EmptyState */

/**
 * "Nothing here yet" in place of a result or list: an icon tile, a title, one or two lines of text and an optional
 * action (a Button). Dashed card by default; `bare` drops the frame when it already sits inside a Panel or table.
 * `icon={null}` hides the icon; `compact` for small lists.
 */
export function EmptyState({
  icon,
  title,
  children,
  action,
  bare = false,
  compact = false,
  className,
}: {
  icon?: ReactNode;
  title: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  bare?: boolean;
  compact?: boolean;
  className?: string;
}) {
  const glyph = icon === undefined ? <Inbox size={compact ? 18 : 20} aria-hidden="true" /> : icon;
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center gap-2 text-center",
        compact ? "px-4 py-6" : "px-6 py-10",
        !bare && "rounded-2xl border border-dashed border-border bg-surface-card",
        className,
      )}
    >
      {glyph != null && glyph !== false && (
        <span className={cn("grid place-items-center rounded-xl bg-surface-section text-text-tertiary", compact ? "h-9 w-9" : "h-11 w-11")}>{glyph}</span>
      )}
      <p className="text-sm font-medium text-text-primary">{title}</p>
      {children != null && <div className="max-w-sm text-[13px] leading-5 text-text-secondary">{children}</div>}
      {action != null && <div className="mt-1 flex flex-wrap items-center justify-center gap-2">{action}</div>}
    </div>
  );
}

/* ---------------------------------------------------------------- SettingsCard */

/**
 * The settings side card of a tool (sidebar from `lg`, below or above the result on phones): a title row with an
 * optional Reset button (shown while `changed`), groups separated by dividers, and a quiet footer line.
 * Sticky under the header from `lg` unless `sticky={false}`.
 *
 *   <SettingsCard title={t.settings} changed={dirty} onReset={reset} resetLabel={c.reset}>
 *     <SettingsGroup label={t.page}>...</SettingsGroup>
 *   </SettingsCard>
 */
export function SettingsCard({
  title,
  children,
  action,
  changed,
  onReset,
  resetLabel,
  footer,
  sticky = true,
  className,
}: {
  title: ReactNode;
  children: ReactNode;
  /** Any control at the end of the title row (replaces the Reset button). */
  action?: ReactNode;
  changed?: boolean;
  onReset?: () => void;
  resetLabel?: ReactNode;
  footer?: ReactNode;
  sticky?: boolean;
  className?: string;
}) {
  const id = useId();
  return (
    <aside aria-labelledby={id} className={cn("panel min-w-0 space-y-4", sticky && "lg:sticky lg:top-20", className)}>
      <div className="flex min-h-8 items-center justify-between gap-2">
        <h2 id={id} className="text-sm font-semibold text-text-primary">
          {title}
        </h2>
        {action ??
          (changed && onReset && (
            <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={onReset}>
              <RotateCcw size={15} aria-hidden="true" />
              {resetLabel}
            </Button>
          ))}
      </div>
      {children}
      {footer != null && <p className="text-xs text-text-tertiary">{footer}</p>}
    </aside>
  );
}

/**
 * A group of settings inside a SettingsCard (or any panel): the uppercase section label, then its controls stacked
 * with 12 px gaps. Groups after the first get a divider. It is a fieldset, so the label names the group.
 */
export function SettingsGroup({ label, children, className }: { label: ReactNode; children: ReactNode; className?: string }) {
  return (
    <fieldset className={cn("min-w-0 space-y-3 border-t border-border pt-4 first-of-type:border-t-0 first-of-type:pt-0", className)}>
      <legend className="sr-only">{label}</legend>
      <div className="text-xs font-semibold uppercase tracking-wide text-text-tertiary" aria-hidden="true">
        {label}
      </div>
      {children}
    </fieldset>
  );
}

/* ---------------------------------------------------------------- Disclosure */

/**
 * A styled native details/summary: chevron at the end that turns when open, no browser triangle, smooth open where
 * the browser supports it (same `.faq` animation as the site FAQ). `card` (default) is a bordered box; `plain` is a
 * quiet text toggle like "More options". Uncontrolled by default; pass `open` + `onToggle` to control it.
 * Give several the same `name` for an accordion where one opens at a time.
 */
export function Disclosure({
  summary,
  children,
  defaultOpen,
  open,
  onToggle,
  name,
  variant = "card",
  className,
  bodyClassName,
}: {
  summary: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
  open?: boolean;
  onToggle?: (open: boolean) => void;
  name?: string;
  variant?: "card" | "plain";
  className?: string;
  bodyClassName?: string;
}) {
  const card = variant === "card";
  return (
    <details
      name={name}
      open={open ?? defaultOpen}
      onToggle={onToggle ? (e) => onToggle(e.currentTarget.open) : undefined}
      className={cn("faq group/disc min-w-0", card && "overflow-hidden rounded-xl border border-border bg-surface-card", className)}
    >
      <summary
        className={cn(
          "flex cursor-pointer list-none items-center gap-2 focus-visible:shadow-focus focus-visible:outline-none [&::-webkit-details-marker]:hidden",
          card
            ? "justify-between px-4 py-3 text-sm font-medium text-text-primary transition-colors hover:bg-surface-section touch:min-h-11"
            : "w-fit rounded-lg py-1 text-[13px] font-medium text-text-secondary transition-colors hover:text-text-primary touch:min-h-11",
        )}
      >
        {!card && <ChevronDown size={15} aria-hidden="true" className="shrink-0 transition-transform duration-200 group-open/disc:rotate-180" />}
        <span className="min-w-0">{summary}</span>
        {card && <ChevronDown size={16} aria-hidden="true" className="shrink-0 text-text-tertiary transition-transform duration-200 group-open/disc:rotate-180" />}
      </summary>
      <div className={cn(card ? "border-t border-border px-4 py-3 text-sm text-text-secondary" : "pt-2 text-sm text-text-secondary", bodyClassName)}>{children}</div>
    </details>
  );
}

/* ---------------------------------------------------------------- ColorField */

const HEX_FULL = /^#?([0-9a-f]{6})$/i;
const HEX_SHORT = /^#?([0-9a-f]{3})$/i;

/** "#abc" / "abc" / "#AABBCC" -> "#aabbcc"; anything else -> null. */
export function normalizeHex(s: string): string | null {
  const t = s.trim();
  const f = HEX_FULL.exec(t);
  if (f) return `#${f[1].toLowerCase()}`;
  const h = HEX_SHORT.exec(t);
  if (h) return `#${h[1].split("").map((ch) => ch + ch).join("").toLowerCase()}`;
  return null;
}

/**
 * Colour picker for a field row: the native swatch (`color-input`) plus a hex text box, both 42 px, under a field
 * label. The hex box accepts "#abc", "abc" or "#aabbcc" and only calls `onChange` with a full lowercase "#rrggbb";
 * a half-typed value is kept locally and reverts on blur. `hideHex` shows the swatch alone; `hideLabel` keeps the
 * label for screen readers only.
 */
export function ColorField({
  label,
  value,
  onChange,
  hideHex = false,
  hideLabel = false,
  disabled,
  hint,
  className,
}: {
  label: string;
  value: string;
  onChange: (hex: string) => void;
  hideHex?: boolean;
  hideLabel?: boolean;
  disabled?: boolean;
  hint?: ReactNode;
  className?: string;
}) {
  const id = useId();
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const swatch = normalizeHex(value) ?? "#000000";
  return (
    <div className={cn("min-w-0", className)}>
      <label htmlFor={hideHex ? `${id}-c` : id} className={hideLabel ? "sr-only" : "label"}>
        {label}
      </label>
      <div className="flex items-center gap-2">
        <input
          id={hideHex ? `${id}-c` : undefined}
          type="color"
          aria-label={hideHex ? undefined : label}
          disabled={disabled}
          className="color-input h-[42px] w-12 shrink-0 disabled:cursor-not-allowed disabled:opacity-50 touch:h-11"
          value={swatch}
          onChange={(e) => onChange(e.target.value.toLowerCase())}
        />
        {!hideHex && (
          <input
            id={id}
            type="text"
            dir="ltr"
            inputMode="text"
            autoComplete="off"
            spellCheck={false}
            maxLength={7}
            disabled={disabled}
            className="field w-28 font-mono text-[13px] touch:min-h-11"
            value={draft}
            onChange={(e) => {
              setDraft(e.target.value);
              const hex = normalizeHex(e.target.value);
              if (hex && /^#?[0-9a-f]{6}$/i.test(e.target.value.trim())) onChange(hex);
            }}
            onBlur={() => {
              const hex = normalizeHex(draft);
              if (hex && hex !== normalizeHex(value)) onChange(hex);
              else setDraft(value);
            }}
          />
        )}
      </div>
      {hint != null && <p className="mt-1 text-xs text-text-tertiary">{hint}</p>}
    </div>
  );
}
