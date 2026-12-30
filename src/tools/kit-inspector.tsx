"use client";
// Inspector and editor parts (design-kit, 2026-12-06): ChipGrid, InspectorSection, EditorLayout, CanvasToolbar,
// ToolbarButton, ToolbarDivider, PairedNumber, SwatchRow, HexField, PresetGallery. Re-exported from ./kit.
// Concepts from the Broski design study (memory/discovery/2026-12-06-broski-gap.md); our own code, tokens only,
// logical properties only, light and dark, RTL.
import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { ChevronDown, Lock, Unlock } from "@/components/icons";
import { cn } from "@/lib/utils";
import { cssColorToHex, EyedropperIcon, normalizeHex } from "./kit-layout";
import { modKey } from "./kit-undo";
import { useShortcuts } from "@/lib/tool-chrome";

/* ------------------------------------------------------------ helpers */

/** True below the `md` breakpoint (768 px). False on the server and on the first client render. */
export function useIsPhone(): boolean {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 767px)");
    const on = () => setPhone(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return phone;
}

const rtlOf = (el: Element | null) => (el ? getComputedStyle(el).direction === "rtl" : false);

/** Arrow-key movement in a grid of `n` items with `cols` columns (Left/Right mirrored in RTL). Null = not a nav key. */
function gridMove(e: KeyboardEvent, i: number, n: number, cols: number, rtl: boolean): number | null {
  const fwd = rtl ? -1 : 1;
  switch (e.key) {
    case "ArrowRight":
      return Math.min(n - 1, Math.max(0, i + fwd));
    case "ArrowLeft":
      return Math.min(n - 1, Math.max(0, i - fwd));
    case "ArrowDown":
      return Math.min(n - 1, i + cols);
    case "ArrowUp":
      return Math.max(0, i - cols);
    case "Home":
      return 0;
    case "End":
      return n - 1;
    default:
      return null;
  }
}

const GRID_COLS: Record<number, string> = { 2: "grid-cols-2", 3: "grid-cols-3", 4: "grid-cols-4", 5: "grid-cols-5", 6: "grid-cols-6" };

/* ------------------------------------------------------------ ChipGrid */

export type ChipGridOption<V extends string | number> = {
  value: V;
  label: ReactNode;
  /** Leading icon (14-16 px). */
  icon?: ReactNode;
  /** A CSS colour or background shown as a small dot before the label. */
  swatch?: string;
  title?: string;
  disabled?: boolean;
  dir?: "ltr" | "rtl" | "auto";
};

/**
 * Equal-width option chips in rows of 3-5 (aspect ratios, scales, modes, looks). Same height as the inspector fields
 * (40 px, 44 on touch). Selected = a raised, filled chip. `role="radiogroup"`, one tab stop, arrow keys move and
 * select in two dimensions (mirrored in RTL), Home/End.
 */
export function ChipGrid<V extends string | number>({
  options,
  value,
  onChange,
  label,
  showLabel = false,
  columns,
  size = "md",
  className,
}: {
  options: readonly ChipGridOption<V>[];
  value: V | null | undefined;
  onChange: (v: V) => void;
  /** Accessible name (and visible label with `showLabel`). */
  label: string;
  showLabel?: boolean;
  /** Chips per row, 2-6. Default: the option count, capped at 5 (and at least 3 when there are more than 3). */
  columns?: 2 | 3 | 4 | 5 | 6;
  size?: "md" | "compact";
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  const cols = columns ?? (Math.min(5, options.length) as 2 | 3 | 4 | 5);
  const sel = options.findIndex((o) => o.value === value);
  const focusIdx = sel >= 0 ? sel : 0;
  const onKey = (e: KeyboardEvent, i: number) => {
    const j = gridMove(e, i, options.length, cols, rtlOf(ref.current));
    if (j == null) return;
    e.preventDefault();
    e.stopPropagation();
    let k = j;
    // Skip disabled options in the direction of travel.
    const dir = j >= i ? 1 : -1;
    while (options[k]?.disabled && k + dir >= 0 && k + dir < options.length) k += dir;
    if (options[k]?.disabled) return;
    onChange(options[k].value);
    (ref.current?.querySelectorAll<HTMLButtonElement>("[role=radio]")[k])?.focus();
  };
  return (
    <div className={cn("min-w-0", className)}>
      {showLabel && (
        <span id={id} className="mb-1.5 block text-xs text-text-tertiary">
          {label}
        </span>
      )}
      <div ref={ref} role="radiogroup" aria-label={showLabel ? undefined : label} aria-labelledby={showLabel ? id : undefined} className={cn("grid gap-1.5", GRID_COLS[cols] ?? "grid-cols-4")}>
        {options.map((o, i) => {
          const on = i === sel;
          return (
            <button
              key={String(o.value)}
              type="button"
              role="radio"
              aria-checked={on}
              tabIndex={i === focusIdx ? 0 : -1}
              disabled={o.disabled}
              title={o.title}
              dir={o.dir}
              onClick={() => onChange(o.value)}
              onKeyDown={(e) => onKey(e, i)}
              className={cn(
                "inline-flex min-w-0 items-center justify-center gap-1.5 truncate rounded-xl border px-1.5 font-medium transition-[background-color,border-color,color,box-shadow] duration-150",
                "focus-visible:shadow-focus focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40 [&_svg]:shrink-0",
                size === "compact" ? "h-8 text-xs touch:h-10" : "h-10 text-[13px] touch:h-11",
                on
                  ? "border-border-hover bg-surface-card text-text-primary shadow-card dark:bg-text-primary/[0.12]"
                  : "border-transparent bg-text-primary/[0.04] text-text-tertiary hover:bg-text-primary/[0.07] hover:text-text-primary",
              )}
            >
              {o.swatch && <span aria-hidden="true" className="h-3 w-3 shrink-0 rounded-full border border-border" style={{ background: o.swatch }} />}
              {o.icon}
              {o.label != null && <span className="truncate">{o.label}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ InspectorSection */

/** Which sections of this tool the person folded or opened, kept per tool: { "Label": open }. */
const foldKey = () => `nifkit:folds:${location.pathname.split("/").filter(Boolean).pop() ?? ""}`;
function readFolds(): Record<string, boolean> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(foldKey()) ?? "{}");
    return v && typeof v === "object" ? (v as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

/**
 * One inspector group: a heading that folds the group, an optional end-side text action (Reset, Copy CSS) in the same
 * row, then the controls (`space-y-2`). Groups after the first get a divider. The tool remembers what was folded
 * (string labels only). `defaultOpen={false}` for groups most people skip in a long inspector;
 * `collapsible={false}` for a plain heading.
 */
export function InspectorSection({
  label,
  action,
  children,
  collapsible = true,
  defaultOpen = true,
  className,
}: {
  label: ReactNode;
  /** End-side action: a node, or `{ label, onClick }` for the standard quiet text button. */
  action?: ReactNode | { label: ReactNode; onClick: () => void; disabled?: boolean };
  children: ReactNode;
  collapsible?: boolean;
  defaultOpen?: boolean;
  className?: string;
}) {
  const id = useId();
  const [open, setOpen] = useState(defaultOpen);
  const name = typeof label === "string" ? label : "";
  useEffect(() => {
    const kept = collapsible && name ? readFolds()[name] : undefined;
    if (typeof kept === "boolean") setOpen(kept);
  }, [collapsible, name]);
  const toggle = () => {
    setOpen(!open);
    if (!name) return;
    const all = readFolds();
    if (!open === defaultOpen) delete all[name];
    else all[name] = !open;
    try {
      localStorage.setItem(foldKey(), JSON.stringify(all));
    } catch {}
  };
  const shown = !collapsible || open;
  const act =
    action && typeof action === "object" && "onClick" in action ? (
      <InspectorAction onClick={action.onClick} disabled={action.disabled}>
        {action.label}
      </InspectorAction>
    ) : (
      (action as ReactNode)
    );
  return (
    <section aria-labelledby={id} className={cn("inspector-section min-w-0", className)}>
      <div className="flex min-h-8 items-center justify-between gap-2">
        <h3 id={id} className="min-w-0 flex-1 text-[13px] font-semibold text-text-primary">
          {collapsible ? (
            <button type="button" aria-expanded={open} onClick={toggle} className="group/fold -ms-1.5 flex min-h-8 w-full items-center gap-1.5 rounded-lg px-1.5 text-start focus-visible:shadow-focus focus-visible:outline-none touch:min-h-11">
              <ChevronDown size={14} aria-hidden="true" className={cn("shrink-0 text-text-tertiary transition-transform duration-200 group-hover/fold:text-text-primary", !open && "-rotate-90 rtl:rotate-90")} />
              <span className="min-w-0">{label}</span>
            </button>
          ) : (
            label
          )}
        </h3>
        {shown && act}
      </div>
      {/* Folded groups stay mounted, so nothing typed or chosen inside is lost. */}
      <div hidden={!shown} className="space-y-2 pt-2">
        {children}
      </div>
    </section>
  );
}

/** The quiet end-side text button of an InspectorSection header. */
export function InspectorAction({ children, onClick, disabled }: { children: ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="rounded-md px-1.5 py-0.5 text-xs text-text-tertiary transition-colors hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none disabled:opacity-40 touch:min-h-9"
    >
      {children}
    </button>
  );
}

/** A dim one-line note under inspector controls ("Click a dot to edit its color"). */
export function InspectorHint({ children }: { children: ReactNode }) {
  return <p className="text-xs text-text-tertiary">{children}</p>;
}

/* ------------------------------------------------------------ EditorLayout */

const DOTS: CSSProperties = {
  backgroundImage: "radial-gradient(rgb(var(--fx-text-primary) / 0.09) 1px, transparent 1.2px)",
  backgroundSize: "16px 16px",
};

/**
 * The framed editor workspace: a canvas area at the start and a ~320 px inspector at the end that scrolls on its own.
 * Under `md` they stack (canvas first) and the canvas sticks under the site header while the inspector scrolls.
 *
 * - `hint` / `footHint`: one quiet line at the top / bottom of the canvas ("Drag a dot to move it").
 * - `toolbar`: floats at the bottom centre of the canvas (a CanvasToolbar).
 * - `dots`: a dotted-grid canvas background (the empty and drop state look).
 * - `height`: desktop height of the frame (default `min(820px, 100dvh - 8rem)`); the canvas content is centred and
 *   should size itself to fit (`max-h-full max-w-full`).
 */
export function EditorLayout({
  canvas,
  inspector,
  hint,
  footHint,
  toolbar,
  inspectorLabel,
  dots = false,
  height,
  stickyCanvas = true,
  className,
  canvasClassName,
  inspectorClassName,
}: {
  canvas: ReactNode;
  inspector: ReactNode;
  hint?: ReactNode;
  footHint?: ReactNode;
  toolbar?: ReactNode;
  /** Accessible name of the inspector region (e.g. "Settings"). */
  inspectorLabel?: string;
  dots?: boolean;
  height?: string;
  stickyCanvas?: boolean;
  className?: string;
  canvasClassName?: string;
  inspectorClassName?: string;
}) {
  return (
    <div
      className={cn("tool-frame overflow-clip rounded-2xl border border-border bg-surface-card shadow-card md:grid md:h-[var(--ed-h)] md:grid-cols-[minmax(0,1fr)_320px] lg:grid-cols-[minmax(0,1fr)_336px]", className)}
      style={{ "--ed-h": height ?? "min(820px, calc(100dvh - 8rem))" } as CSSProperties}
    >
      <div
        className={cn(
          "relative z-10 flex min-h-0 min-w-0 flex-col bg-surface-section max-md:h-[46vh] max-md:min-h-64 max-md:border-b max-md:border-border",
          stickyCanvas && "max-md:sticky max-md:top-14",
          canvasClassName,
        )}
        style={dots ? DOTS : undefined}
      >
        {hint != null && <p className="shrink-0 px-4 pt-3 text-center text-xs text-text-tertiary">{hint}</p>}
        <div className={cn("relative flex min-h-0 flex-1 items-center justify-center p-4 sm:p-6", toolbar != null && "pb-16 sm:pb-[4.5rem]")}>{canvas}</div>
        {footHint != null && <p className={cn("shrink-0 px-4 pb-3 text-center text-xs text-text-tertiary", toolbar != null && "hidden")}>{footHint}</p>}
        {toolbar != null && <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center px-3 [&>*]:pointer-events-auto">{toolbar}</div>}
      </div>
      <div role="region" aria-label={inspectorLabel} className={cn("settings-col scroll-edges min-h-0 min-w-0 space-y-4 p-4 md:overflow-y-auto md:overscroll-contain md:border-s md:border-border md:p-5", inspectorClassName)}>
        {inspector}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ CanvasToolbar */

/**
 * The floating pill at the bottom of a canvas: icon tools, dividers, shuffle, undo, redo. `role="toolbar"` with one
 * tab stop and arrow-key movement between its buttons (RTL aware).
 */
export function CanvasToolbar({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const onKey = (e: KeyboardEvent) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
    const btns = Array.from(ref.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? []);
    const i = btns.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    e.preventDefault();
    const j = gridMove(e, i, btns.length, btns.length, rtlOf(ref.current)) ?? i;
    btns.forEach((b, k) => (b.tabIndex = k === j ? 0 : -1));
    btns[j]?.focus();
  };
  // One tab stop: the first enabled button (or the last focused one) is tabbable.
  useEffect(() => {
    const btns = Array.from(ref.current?.querySelectorAll<HTMLButtonElement>("button") ?? []);
    if (!btns.some((b) => b.tabIndex === 0 && !b.disabled)) {
      const first = btns.find((b) => !b.disabled);
      btns.forEach((b) => (b.tabIndex = b === first ? 0 : -1));
    }
  });
  return (
    <div
      ref={ref}
      role="toolbar"
      aria-label={label}
      onKeyDown={onKey}
      className={cn("inline-flex max-w-full items-center gap-0.5 overflow-x-auto rounded-2xl border border-border bg-surface-card/95 p-1 shadow-elevated backdrop-blur", className)}
    >
      {children}
    </div>
  );
}

/**
 * One icon button of a CanvasToolbar. `shortcut` (e.g. "mod+Z", "V") shows in the tooltip and as
 * `aria-keyshortcuts`; "mod" becomes Ctrl or the Mac command key. `active` = a selected tool (`aria-pressed`).
 */
export function ToolbarButton({
  label,
  shortcut,
  active,
  disabled,
  onClick,
  children,
}: {
  label: string;
  shortcut?: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  const [mod, setMod] = useState("Ctrl");
  useEffect(() => setMod(modKey()), []);
  // Listed in the page's help dialog ("?"); "Mod" shows as Ctrl or ⌘ there.
  useShortcuts(shortcut ? [{ keys: shortcut.split("+").map((k) => (k === "mod" ? "Mod" : k)), label }] : []);
  const keys = shortcut?.replace(/mod/g, mod);
  const aria = shortcut?.replace(/mod/g, mod === "Ctrl" ? "Control" : "Meta");
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active === undefined ? undefined : active}
      aria-keyshortcuts={aria}
      title={keys ? `${label} (${keys})` : label}
      disabled={disabled}
      tabIndex={-1}
      onClick={onClick}
      className={cn(
        "grid h-9 w-9 shrink-0 place-items-center rounded-xl text-text-secondary transition-colors touch:h-11 touch:w-11",
        "hover:bg-text-primary/[0.06] hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none disabled:pointer-events-none disabled:opacity-35 [&_svg]:h-[18px] [&_svg]:w-[18px]",
        active && "bg-text-primary/[0.08] text-text-primary",
      )}
    >
      {children}
    </button>
  );
}

export function ToolbarDivider() {
  return <span aria-hidden="true" className="mx-1 h-5 w-px shrink-0 bg-border" />;
}

/* ------------------------------------------------------------ PairedNumber */

function NumBox({ prefix, label, value, onCommit, min, max, step }: { prefix: string; label: string; value: number; onCommit: (n: number) => void; min: number; max: number; step: number }) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);
  const commit = (s = draft) => {
    const n = Number(s.replace(",", "."));
    if (s.trim() === "" || !Number.isFinite(n)) return setDraft(String(value));
    const c = Math.min(max, Math.max(min, n));
    if (c !== value) onCommit(c);
    setDraft(String(c));
  };
  return (
    <label className="flex h-10 min-w-0 flex-1 cursor-text items-center gap-2 rounded-xl border border-border bg-surface-card px-3 shadow-xs transition-colors focus-within:border-brand-primary focus-within:shadow-focus hover:border-border-hover touch:h-11">
      <span aria-hidden="true" className="font-mono text-xs text-text-muted">
        {prefix}
      </span>
      <input
        dir="ltr"
        inputMode="decimal"
        aria-label={label}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => commit()}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") commit();
          if (e.key === "ArrowUp" || e.key === "ArrowDown") {
            e.preventDefault();
            const d = (e.shiftKey ? 10 : 1) * step * (e.key === "ArrowUp" ? 1 : -1);
            commit(String(+(value + d).toFixed(6)));
          }
        }}
        className="w-full min-w-0 bg-transparent font-mono text-[13px] tabular-nums text-text-primary outline-none"
      />
    </label>
  );
}

/**
 * Two numbers side by side with dim prefix letters (W 1600 / H 900), monospace. Commits on Enter or blur; Up/Down step
 * (Shift = 10). With `lockLabel` a lock button keeps the ratio: changing one side scales the other.
 */
export function PairedNumber({
  value,
  onChange,
  labels,
  prefixes = ["W", "H"],
  min = 1,
  max = 10000,
  step = 1,
  locked,
  onLockedChange,
  lockLabel,
  className,
}: {
  value: readonly [number, number];
  onChange: (v: [number, number]) => void;
  /** Accessible names, e.g. [c.width, c.height]. */
  labels: [string, string];
  prefixes?: [string, string];
  min?: number;
  max?: number;
  step?: number;
  locked?: boolean;
  onLockedChange?: (locked: boolean) => void;
  /** Shows the ratio lock button (its accessible name). */
  lockLabel?: string;
  className?: string;
}) {
  const [a, b] = value;
  const round = (n: number) => Math.min(max, Math.max(min, step >= 1 ? Math.round(n) : +n.toFixed(4)));
  return (
    <div className={cn("flex min-w-0 items-center gap-1.5", className)}>
      <NumBox prefix={prefixes[0]} label={labels[0]} value={a} min={min} max={max} step={step} onCommit={(n) => onChange([n, locked && a ? round((b * n) / a) : b])} />
      {lockLabel && (
        <button
          type="button"
          aria-label={lockLabel}
          title={lockLabel}
          aria-pressed={!!locked}
          onClick={() => onLockedChange?.(!locked)}
          className={cn(
            "grid h-8 w-8 shrink-0 place-items-center rounded-lg text-text-tertiary transition-colors hover:bg-text-primary/[0.06] hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none touch:h-10 touch:w-10",
            locked && "text-brand-primary hover:text-brand-primary",
          )}
        >
          {locked ? <Lock size={14} aria-hidden="true" /> : <Unlock size={14} aria-hidden="true" />}
        </button>
      )}
      <NumBox prefix={prefixes[1]} label={labels[1]} value={b} min={min} max={max} step={step} onCommit={(n) => onChange([locked && b ? round((a * n) / b) : a, n])} />
    </div>
  );
}

/* ------------------------------------------------------------ SwatchRow */

/**
 * Round colour swatches with a caption under each (palettes, looks, themes). `role="radiogroup"` with arrow keys.
 * `color` is any CSS background (a colour or a gradient).
 */
export function SwatchRow<V extends string>({
  options,
  value,
  onChange,
  label,
  className,
}: {
  options: readonly { value: V; color: string; label: string }[];
  value: V | null | undefined;
  onChange: (v: V) => void;
  label: string;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const sel = options.findIndex((o) => o.value === value);
  return (
    <div ref={ref} role="radiogroup" aria-label={label} className={cn("flex flex-wrap gap-x-2 gap-y-3", className)}>
      {options.map((o, i) => {
        const on = i === sel;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={i === (sel >= 0 ? sel : 0) ? 0 : -1}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => {
              const j = gridMove(e, i, options.length, options.length, rtlOf(ref.current));
              if (j == null) return;
              e.preventDefault();
              e.stopPropagation();
              onChange(options[j].value);
              ref.current?.querySelectorAll<HTMLButtonElement>("[role=radio]")[j]?.focus();
            }}
            className="group flex w-16 flex-col items-center gap-1.5 rounded-lg py-1 focus-visible:shadow-focus focus-visible:outline-none"
          >
            <span
              aria-hidden="true"
              className={cn(
                "h-8 w-8 rounded-full border border-black/10 shadow-xs transition-transform group-hover:scale-105 dark:border-white/15 touch:h-10 touch:w-10",
                on && "ring-2 ring-text-primary/70 ring-offset-2 ring-offset-surface-card",
              )}
              style={{ background: o.color }}
            />
            <span className={cn("line-clamp-2 max-w-full text-center text-[11px] leading-tight", on ? "text-text-primary" : "text-text-tertiary")}>{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------ HexField */

type EyeDropperCtor = new () => { open: () => Promise<{ sRGBHex: string }> };

/**
 * A colour field for inspectors: a large swatch block at the start (click it for the system picker), the hex in
 * monospace, and an eyedropper button where the browser has `EyeDropper`. Typing any CSS colour ("tomato",
 * "rgb(0 0 0)", "oklch(70% .1 200)") is accepted on Enter or blur through `cssColorToHex`; a full hex applies
 * live. `onChange` always gets a lowercase "#rrggbb".
 */
export function HexField({
  label,
  value,
  onChange,
  showLabel = false,
  eyedropperLabel,
  disabled,
  className,
}: {
  label: string;
  value: string;
  onChange: (hex: string) => void;
  showLabel?: boolean;
  eyedropperLabel?: string;
  disabled?: boolean;
  className?: string;
}) {
  const id = useId();
  const hex = cssColorToHex(value) ?? normalizeHex(value) ?? "#000000";
  const [draft, setDraft] = useState(hex.slice(1));
  const [bad, setBad] = useState(false);
  useEffect(() => {
    setDraft(hex.slice(1));
    setBad(false);
  }, [hex]);
  const [canDrop, setCanDrop] = useState(false);
  useEffect(() => setCanDrop("EyeDropper" in window), []);
  const commit = () => {
    const t = draft.trim();
    const h = normalizeHex(t) ?? cssColorToHex(t);
    if (!h) {
      setDraft(hex.slice(1));
      setBad(false);
      return;
    }
    if (h !== hex) onChange(h);
    setDraft(h.slice(1));
    setBad(false);
  };
  return (
    <div className={cn("min-w-0", className)}>
      {showLabel && (
        <label htmlFor={id} className="mb-1.5 block text-xs text-text-tertiary">
          {label}
        </label>
      )}
      <div
        dir="ltr"
        className={cn(
          "flex h-10 min-w-0 items-stretch overflow-hidden rounded-xl border bg-surface-card shadow-xs transition-colors focus-within:shadow-focus touch:h-11",
          bad ? "border-semantic-error" : "border-border focus-within:border-brand-primary hover:border-border-hover",
          disabled && "opacity-50",
        )}
      >
        <span className="relative w-11 shrink-0 border-e border-border" style={{ background: hex }}>
          <input
            type="color"
            aria-label={label}
            tabIndex={-1}
            disabled={disabled}
            value={hex}
            onChange={(e) => onChange(e.target.value.toLowerCase())}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </span>
        <span aria-hidden="true" className="flex items-center ps-3 font-mono text-[13px] text-text-muted" dir="ltr">
          #
        </span>
        <input
          id={id}
          dir="ltr"
          autoComplete="off"
          spellCheck={false}
          aria-label={showLabel ? undefined : label}
          aria-invalid={bad || undefined}
          disabled={disabled}
          value={draft}
          onChange={(e) => {
            const v = e.target.value.replace(/^#/, "");
            setDraft(v);
            const full = /^[0-9a-f]{6}$/i.test(v) ? `#${v.toLowerCase()}` : null;
            if (full && full !== hex) onChange(full);
            setBad(v.trim() !== "" && !full && !/^[0-9a-f]{0,6}$/i.test(v) && !cssColorToHex(v));
          }}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Enter") commit();
            if (e.key === "Escape") setDraft(hex.slice(1));
          }}
          onBlur={commit}
          className="w-full min-w-0 bg-transparent pe-2 ps-0.5 font-mono text-[13px] text-text-primary outline-none"
        />
        {eyedropperLabel && canDrop && (
          <button
            type="button"
            aria-label={eyedropperLabel}
            title={eyedropperLabel}
            disabled={disabled}
            onClick={async () => {
              try {
                const ED = (window as unknown as { EyeDropper: EyeDropperCtor }).EyeDropper;
                const r = await new ED().open();
                onChange(r.sRGBHex.slice(0, 7).toLowerCase());
              } catch {
                /* cancelled */
              }
            }}
            className="grid w-10 shrink-0 place-items-center text-text-tertiary transition-colors hover:text-text-primary focus-visible:bg-text-primary/[0.06] focus-visible:outline-none"
          >
            <EyedropperIcon />
          </button>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ PresetGallery */

export type GalleryItem<V extends string> = {
  value: V;
  /** Name (tooltip and accessible name). */
  label: string;
  /** Image URL of the thumbnail (a data URL the tool rendered, see `thumbnail()`). */
  src?: string;
  /** Or any node that fills the square (a CSS-gradient div, an inline SVG). Wins over `src`. */
  preview?: ReactNode;
};

/**
 * Square thumbnail grid of real outputs ("looks"), 4 per row in a 320 px inspector. A click loads the look.
 * `role="radiogroup"` when `value` is given (the active look is ringed), else a group of buttons; arrow keys move in
 * two dimensions (RTL aware), Home/End.
 */
export function PresetGallery<V extends string>({
  items,
  value,
  onPick,
  label,
  columns = 4,
  captions = false,
  className,
}: {
  items: readonly GalleryItem<V>[];
  value?: V | null;
  onPick: (v: V) => void;
  label: string;
  columns?: 3 | 4 | 5 | 6;
  /** Show each item's label under its thumbnail (one line, truncated). Added 2026-12-06 (design-adopt). */
  captions?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const radio = value !== undefined;
  const sel = items.findIndex((x) => x.value === value);
  const [focus, setFocus] = useState(0);
  const tab = radio && sel >= 0 ? sel : Math.min(focus, items.length - 1);
  return (
    <div ref={ref} role={radio ? "radiogroup" : "group"} aria-label={label} className={cn("grid gap-2", GRID_COLS[columns], className)}>
      {items.map((it, i) => {
        const on = radio && i === sel;
        const btn = (
          <button
            key={it.value}
            type="button"
            role={radio ? "radio" : undefined}
            aria-checked={radio ? on : undefined}
            aria-label={it.label}
            title={it.label}
            tabIndex={i === tab ? 0 : -1}
            onFocus={() => setFocus(i)}
            onClick={() => onPick(it.value)}
            onKeyDown={(e) => {
              const j = gridMove(e, i, items.length, columns, rtlOf(ref.current));
              if (j == null) return;
              e.preventDefault();
              e.stopPropagation();
              setFocus(j);
              ref.current?.querySelectorAll<HTMLButtonElement>("button")[j]?.focus();
            }}
            className={cn(
              "relative aspect-square overflow-hidden rounded-xl border border-black/10 bg-surface-section transition-transform duration-150 hover:scale-[1.03] focus-visible:shadow-focus focus-visible:outline-none dark:border-white/10 motion-reduce:hover:scale-100",
              on && "ring-2 ring-text-primary/80 ring-offset-2 ring-offset-surface-card",
              captions && "block w-full",
            )}
          >
            {it.preview ?? (it.src ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={it.src} alt="" draggable={false} className="absolute inset-0 h-full w-full object-cover" />
            ) : null)}
          </button>
        );
        if (!captions) return btn;
        return (
          <div key={it.value} className="min-w-0">
            {btn}
            <span aria-hidden="true" className={cn("mt-1 block truncate text-center text-[11px] leading-4", on ? "font-medium text-text-primary" : "text-text-secondary")}>
              {it.label}
            </span>
          </div>
        );
      })}
    </div>
  );
}

const thumbs = new Map<string, string>();
/**
 * Render a square thumbnail once and cache it (module-level, per `key`): draws on a `size` x `size` canvas (default
 * 96 px at device pixel ratio up to 2) and returns a data URL. Client only: call it in an effect or a memo that runs
 * after mount; returns "" on the server.
 */
export function thumbnail(key: string, draw: (ctx: CanvasRenderingContext2D, size: number) => void, size = 96): string {
  if (typeof document === "undefined") return "";
  const k = `${key}@${size}`;
  const hit = thumbs.get(k);
  if (hit) return hit;
  const px = Math.round(size * Math.min(2, window.devicePixelRatio || 1));
  const cv = document.createElement("canvas");
  cv.width = cv.height = px;
  const ctx = cv.getContext("2d");
  if (!ctx) return "";
  draw(ctx, px);
  const url = cv.toDataURL("image/png");
  thumbs.set(k, url);
  return url;
}

/* ------------------------------------------------------------ AngleDial */

/**
 * A round angle control (0-359 degrees, 0 = up, clockwise like CSS gradients): drag around the dial, arrow keys step
 * 1 degree (Shift = 15), Home = 0. `role="slider"`. Pair it with a ValueSlider for typing an exact value.
 */
export function AngleDial({ label, value, onChange, onChangeEnd, size = 40, className }: { label: string; value: number; onChange: (deg: number) => void; onChangeEnd?: (deg: number) => void; size?: number; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const norm = (d: number) => ((Math.round(d) % 360) + 360) % 360;
  const fromPointer = (x: number, y: number, snap: boolean) => {
    const r = ref.current!.getBoundingClientRect();
    const d = (Math.atan2(x - (r.left + r.width / 2), -(y - (r.top + r.height / 2))) * 180) / Math.PI;
    return norm(snap ? Math.round(d / 15) * 15 : d);
  };
  return (
    <div
      ref={ref}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={359}
      aria-valuenow={value}
      aria-valuetext={`${value}°`}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        dragging.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
        onChange(fromPointer(e.clientX, e.clientY, e.shiftKey));
      }}
      onPointerMove={(e) => dragging.current && onChange(fromPointer(e.clientX, e.clientY, e.shiftKey))}
      onPointerUp={() => {
        if (!dragging.current) return;
        dragging.current = false;
        onChangeEnd?.(value);
      }}
      onKeyDown={(e) => {
        const s = e.shiftKey ? 15 : 1;
        const m: Record<string, number> = { ArrowUp: s, ArrowRight: s, ArrowDown: -s, ArrowLeft: -s, PageUp: 15, PageDown: -15 };
        let next: number | null = m[e.key] != null ? norm(value + m[e.key]) : null;
        if (e.key === "Home") next = 0;
        if (next == null) return;
        e.preventDefault();
        e.stopPropagation();
        onChange(next);
        onChangeEnd?.(next);
      }}
      className={cn("relative shrink-0 cursor-grab touch-none select-none rounded-full border border-border bg-surface-card shadow-xs outline-none transition-colors hover:border-border-hover focus-visible:border-brand-primary focus-visible:shadow-focus active:cursor-grabbing", className)}
      style={{ width: size, height: size }}
    >
      <span aria-hidden="true" className="absolute inset-[3px] rounded-full" style={{ transform: `rotate(${value}deg)` }}>
        <span className="absolute inset-x-0 top-0.5 mx-auto h-[42%] w-0.5 rounded-full bg-text-primary" />
      </span>
      <span aria-hidden="true" className="absolute inset-0 m-auto h-1.5 w-1.5 rounded-full bg-text-primary" />
    </div>
  );
}
