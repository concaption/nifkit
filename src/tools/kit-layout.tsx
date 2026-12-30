"use client";
// Layout and form parts (UI audit 2026-12-06, F4 F5 F10): EmptyState, SettingsCard, SettingsGroup, Disclosure,
// ColorField, Stage. Re-exported from ./kit. Tokens only, logical properties only, radii from the style themes.
import { useEffect, useId, useState, type CSSProperties, type HTMLAttributes, type ReactNode } from "react";
import { ChevronDown, Inbox, RotateCcw } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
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
    <aside aria-labelledby={id} className={cn("panel settings-col min-w-0 space-y-4", sticky && "scroll-edges lg:sticky lg:top-20 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto lg:overscroll-contain", className)}>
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
 * A group of settings inside a SettingsCard (or any panel): its heading, then its controls stacked
 * with 12 px gaps. Groups after the first get a divider. It is a fieldset, so the label names the group.
 */
export function SettingsGroup({ label, children, className }: { label: ReactNode; children: ReactNode; className?: string }) {
  return (
    <fieldset className={cn("min-w-0 space-y-3 border-t border-border pt-4 first-of-type:border-t-0 first-of-type:pt-0", className)}>
      <legend className="sr-only">{label}</legend>
      <div className="text-[13px] font-semibold text-text-primary" aria-hidden="true">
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

/** Any CSS colour text ("rgb(0 0 0 / .5)", "hsl(...)", "rebeccapurple") -> "#rrggbb" (alpha dropped), or null. */
export function cssColorToHex(text: string): string | null {
  const t = text.trim();
  if (!t) return null;
  const hex = normalizeHex(t);
  if (hex) return hex;
  if (typeof CSS === "undefined" || !CSS.supports?.("color", t) || typeof document === "undefined") return null;
  const ctx = document.createElement("canvas").getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#000000";
  ctx.fillStyle = t;
  const v = String(ctx.fillStyle);
  if (v.startsWith("#")) return normalizeHex(v);
  const m = /rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(v);
  if (!m) return null;
  return `#${[m[1], m[2], m[3]].map((n) => Math.round(+n).toString(16).padStart(2, "0")).join("")}`;
}

type EyeDropperCtor = new () => { open: () => Promise<{ sRGBHex: string }> };

export function EyedropperIcon() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M14.5 6.5 17.5 9.5M15.5 4.5c1.1-1.1 2.9-1.1 4 0s1.1 2.9 0 4l-2 2-4-4ZM13.5 7.5 5.6 15.4c-.4.4-.6.9-.6 1.4v1.7L3.5 20.5M16.5 10.5 8.6 18.4c-.4.4-.9.6-1.4.6H5" />
    </svg>
  );
}

/* A swatch with a diagonal stroke: "no colour". */
const NONE_SWATCH: CSSProperties = {
  backgroundImage: "linear-gradient(to top right, transparent calc(50% - 1px), rgb(var(--fx-error)) calc(50% - 1px), rgb(var(--fx-error)) calc(50% + 1px), transparent calc(50% + 1px))",
};

type ColorFieldBase = {
  label: string;
  hideHex?: boolean;
  hideLabel?: boolean;
  disabled?: boolean;
  hint?: ReactNode;
  className?: string;
  /** "compact" = 32 px controls (40 on touch) and a small label, for dense editor panels and toolbars. */
  size?: "md" | "compact";
  /**
   * Accept any CSS colour text (`rgb()`, `hsl()`, names, `#rgba`), validated with `CSS.supports`. The text is
   * passed to `onChange` as typed once it is valid; while it is not, the box is marked invalid (`aria-invalid`) and
   * reverts on blur. The native swatch still writes `#rrggbb`.
   */
  acceptCss?: boolean;
  /** Custom parser for `acceptCss` (text -> "#rrggbb" or null). Default: `cssColorToHex`. */
  parse?: (text: string) => string | null;
  /** Label of an eyedropper button (shown only where the browser has `EyeDropper`). Omit for no eyedropper. */
  eyedropperLabel?: string;
};

export type ColorFieldProps = ColorFieldBase &
  (
    | { allowNone?: false; value: string; onChange: (color: string) => void; noneLabel?: never }
    | {
        /** Adds a "none" swatch; `value` null (or "") means no colour and picking it calls `onChange(null)`. */
        allowNone: true;
        value: string | null;
        onChange: (color: string | null) => void;
        /** Name of the "none" swatch (tooltip, screen readers, hex placeholder). */
        noneLabel: string;
      }
  );

/**
 * Colour picker for a field row: the native swatch (`color-input`) plus a hex text box, both 42 px, under a field
 * label. The hex box accepts "#abc", "abc" or "#aabbcc" and only calls `onChange` with a full lowercase "#rrggbb";
 * a half-typed value is kept locally and reverts on blur. `hideHex` shows the swatch alone; `hideLabel` keeps the
 * label for screen readers only. `size="compact"` (32 px), `allowNone` (a "none" swatch, null value), `acceptCss`
 * (any CSS colour text) and `eyedropperLabel` (screen colour picker) cover the dense editor panels.
 */
export function ColorField(props: ColorFieldProps) {
  const { label, value, hideHex = false, hideLabel = false, disabled, hint, className, size = "md", acceptCss = false, parse, eyedropperLabel } = props;
  const allowNone = props.allowNone === true;
  const emit = props.onChange as (v: string | null) => void;
  const id = useId();
  const text = value ?? "";
  const [draft, setDraft] = useState(text);
  useEffect(() => setDraft(value ?? ""), [value]);
  const toHex = acceptCss ? (parse ?? cssColorToHex) : normalizeHex;
  const isNone = allowNone && (value == null || value === "" || value === "none");
  const swatch = (isNone ? null : toHex(text)) ?? (allowNone ? "#ffffff" : "#000000");
  const compact = size === "compact";
  const draftValid = !draft.trim() ? allowNone : acceptCss ? toHex(draft) != null : true;
  const [canDrop, setCanDrop] = useState(false);
  useEffect(() => setCanDrop(typeof window !== "undefined" && "EyeDropper" in window), []);
  const h = compact ? "h-8 touch:h-10" : "h-[42px] touch:min-h-11";
  return (
    <div className={cn("min-w-0", className)}>
      <label htmlFor={hideHex ? `${id}-c` : id} className={hideLabel ? "sr-only" : compact ? "mb-1 block text-xs text-text-tertiary" : "label"}>
        {label}
      </label>
      <div className={cn("flex items-center", compact ? "gap-1.5" : "gap-2")}>
        <input
          id={hideHex ? `${id}-c` : undefined}
          type="color"
          aria-label={hideHex ? undefined : label}
          disabled={disabled}
          className={cn("color-input shrink-0 disabled:cursor-not-allowed disabled:opacity-50", compact ? "h-8 w-9 rounded-lg p-0.5 touch:h-10" : "h-[42px] w-12 touch:h-11")}
          value={swatch}
          onChange={(e) => emit(e.target.value.toLowerCase())}
        />
        {!hideHex && (
          <input
            id={id}
            type="text"
            dir="ltr"
            inputMode="text"
            autoComplete="off"
            spellCheck={false}
            maxLength={acceptCss ? undefined : 7}
            disabled={disabled}
            placeholder={allowNone ? props.noneLabel : undefined}
            aria-invalid={!draftValid || undefined}
            className={cn(
              "field font-mono",
              compact ? "h-8 rounded-lg px-2 py-0 text-xs" : "text-[13px]",
              compact || acceptCss ? "min-w-0 flex-1" : "w-28",
              h,
              !draftValid && "border-semantic-error focus:border-semantic-error",
            )}
            value={draft}
            onKeyDown={(e) => {
              // Editors bind single-key shortcuts on the window; typing here must not trigger them.
              e.stopPropagation();
              if (e.key === "Enter") (e.target as HTMLInputElement).blur();
            }}
            onChange={(e) => {
              const v = e.target.value;
              setDraft(v);
              if (acceptCss) {
                if (toHex(v) != null) emit(v.trim());
                return;
              }
              const hex = normalizeHex(v);
              if (hex && /^#?[0-9a-f]{6}$/i.test(v.trim())) emit(hex);
            }}
            onBlur={() => {
              if (allowNone && !draft.trim()) {
                if (!isNone) emit(null);
                return;
              }
              if (acceptCss) {
                if (toHex(draft) == null) setDraft(text);
                return;
              }
              const hex = normalizeHex(draft);
              if (hex && hex !== normalizeHex(text)) emit(hex);
              else setDraft(text);
            }}
          />
        )}
        {allowNone && (
          <button
            type="button"
            disabled={disabled}
            aria-pressed={isNone}
            aria-label={props.noneLabel}
            title={props.noneLabel}
            onClick={() => emit(null)}
            className={cn(
              "shrink-0 rounded-lg border border-border bg-surface-card shadow-xs transition-colors hover:border-border-hover focus-visible:shadow-focus focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50",
              compact ? "h-8 w-8 touch:h-10 touch:w-10" : "h-[42px] w-[42px] rounded-xl touch:h-11 touch:w-11",
              isNone && "border-brand-primary ring-2 ring-brand-primary/30",
            )}
            style={NONE_SWATCH}
          />
        )}
        {eyedropperLabel && canDrop && (
          <IconButton
            label={eyedropperLabel}
            size={compact ? "toolbar" : "lg"}
            variant={compact ? "ghost" : "secondary"}
            disabled={disabled}
            onClick={async () => {
              try {
                const ED = (window as unknown as { EyeDropper: EyeDropperCtor }).EyeDropper;
                const r = await new ED().open();
                emit(r.sRGBHex.slice(0, 7).toLowerCase());
              } catch {
                /* cancelled */
              }
            }}
          >
            <EyedropperIcon />
          </IconButton>
        )}
      </div>
      {hint != null && <p className="mt-1 text-xs text-text-tertiary">{hint}</p>}
    </div>
  );
}

/* ---------------------------------------------------------------- Stage */

/** The checkerboard used behind images and canvases that may be transparent. Theme-neutral (grey at 12 %). */
export const STAGE_CHECKER: CSSProperties = {
  backgroundImage: "repeating-conic-gradient(rgb(128 128 128 / 0.12) 0% 25%, transparent 0% 50%)",
  backgroundSize: "20px 20px",
};

/**
 * The media/canvas frame of the image and media tools: a `rounded-2xl` bordered `bg-surface-section` box that
 * centres its content, clips it and (by default) shows a checkerboard so transparency is visible. `checker={false}`
 * for video or opaque canvases; `padded={false}` for edge-to-edge media. Other div attributes pass through.
 */
export function Stage({
  children,
  className,
  checker = true,
  padded = true,
  style,
  ...rest
}: { children?: ReactNode; className?: string; checker?: boolean; padded?: boolean } & HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      {...rest}
      className={cn("relative flex min-h-48 items-center justify-center overflow-hidden rounded-2xl border border-border bg-surface-section", padded && "p-3", className)}
      style={checker ? { ...STAGE_CHECKER, ...style } : style}
    >
      {children}
    </div>
  );
}
