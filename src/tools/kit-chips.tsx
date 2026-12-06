"use client";
// Chip and ChipGroup: the one "pick one of these" chip (UI audit 2026-12-06, F2). Re-exported from ./kit.
// Shape is rounded-lg (owner decision), height matches the 32 px compact controls (Select sm, Button sm),
// 40 px on touch. Built on design tokens only; the radius follows the style themes.
import { useRef, type ButtonHTMLAttributes, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export type ChipSize = "sm" | "md";

const SIZE: Record<ChipSize, string> = {
  // md = 32 px (compact control height), sm = 28 px for dense rows. Touch grows both.
  md: "h-8 gap-1.5 px-3 text-[13px] touch:h-10 touch:px-3.5",
  sm: "h-7 gap-1 px-2.5 text-xs touch:h-9 touch:px-3",
};

/** Class string of a chip, for the rare case where a chip must be a link or another element. */
export function chipClass({ active, size = "md", className }: { active?: boolean; size?: ChipSize; className?: string } = {}) {
  return cn(
    "inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap rounded-lg border font-medium shadow-xs transition-colors duration-150",
    "focus-visible:shadow-focus focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:shrink-0",
    SIZE[size],
    active
      ? "border-brand-primary/40 bg-brand-primary/10 text-brand-primary-ink dark:text-brand-primary"
      : "border-border bg-surface-card text-text-secondary hover:border-border-hover hover:text-text-primary",
    className,
  );
}

export type ChipProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "type"> & {
  /** Selected state. When given (true or false) the chip is a toggle and gets `aria-pressed`. Leave undefined for a plain action chip. */
  active?: boolean;
  size?: ChipSize;
  /** Leading icon (14 px reads best). */
  icon?: ReactNode;
  children?: ReactNode;
};

/**
 * One chip: a quick-pick action ("5%", "A4") or, with `active`, a toggle. For a set of options use ChipGroup,
 * which adds radio / multi-select semantics and arrow-key navigation.
 */
export function Chip({ active, size = "md", icon, children, className, ...rest }: ChipProps) {
  return (
    <button type="button" aria-pressed={active === undefined ? undefined : active} {...rest} className={chipClass({ active, size, className })}>
      {icon}
      {children}
    </button>
  );
}

export type ChipOption<V extends string | number> = {
  value: V;
  label: ReactNode;
  icon?: ReactNode;
  title?: string;
  disabled?: boolean;
  /** Text direction of this option's label: "ltr" keeps codes, units and Latin names in order on RTL pages. */
  dir?: "ltr" | "rtl" | "auto";
};

type ChipGroupBase<V extends string | number> = {
  options: readonly ChipOption<V>[];
  /** Accessible name of the group. Shown above the chips with `showLabel`, or before them with `showLabel="inline"`. */
  label: string;
  showLabel?: boolean | "inline";
  size?: ChipSize;
  className?: string;
};

export type ChipGroupProps<V extends string | number> = ChipGroupBase<V> &
  (
    | { multi?: false; value: V | null | undefined; onChange: (v: V) => void; onPick?: never }
    | { multi: true; value: readonly V[]; onChange: (v: V[]) => void; onPick?: never }
    | { onPick: (v: V) => void; multi?: never; value?: never; onChange?: never }
  );

/**
 * A wrapping row of chips.
 * - Single choice (`value` + `onChange`): a radiogroup. One tab stop, arrow keys move and select (mirrored in RTL),
 *   Home/End jump to the ends.
 * - Multi choice (`multi`, `value` array): a group of toggles with `aria-pressed`; each chip is a tab stop.
 * - Quick picks (`onPick`): plain action chips with no selected state (common rates, sample values).
 */
export function ChipGroup<V extends string | number>(props: ChipGroupProps<V>) {
  const { options, label, showLabel, size = "md", className } = props;
  const box = useRef<HTMLDivElement>(null);
  const mode: "single" | "multi" | "pick" = props.onPick ? "pick" : props.multi ? "multi" : "single";
  const selected = (v: V) => (mode === "multi" ? (props.value as readonly V[]).includes(v) : mode === "single" ? props.value === v : false);
  const enabled = options.map((o, i) => (o.disabled ? -1 : i)).filter((i) => i >= 0);
  const selIndex = mode === "single" ? options.findIndex((o) => o.value === props.value && !o.disabled) : -1;
  const tabIndexOf = (i: number) => (mode !== "single" ? undefined : i === (selIndex >= 0 ? selIndex : enabled[0]) ? 0 : -1);

  function choose(o: ChipOption<V>) {
    if (o.disabled) return;
    if (props.onPick) props.onPick(o.value);
    else if (props.multi) {
      const cur = props.value;
      props.onChange(cur.includes(o.value) ? cur.filter((x) => x !== o.value) : [...cur, o.value]);
    } else props.onChange(o.value);
  }

  function onKeyDown(e: KeyboardEvent<HTMLButtonElement>, i: number) {
    if (mode !== "single" || !enabled.length) return;
    const rtl = box.current ? getComputedStyle(box.current).direction === "rtl" : false;
    const fwd = rtl ? "ArrowLeft" : "ArrowRight";
    const back = rtl ? "ArrowRight" : "ArrowLeft";
    const pos = enabled.indexOf(i);
    let next = -1;
    if (e.key === fwd || e.key === "ArrowDown") next = enabled[(pos + 1) % enabled.length];
    else if (e.key === back || e.key === "ArrowUp") next = enabled[(pos - 1 + enabled.length) % enabled.length];
    else if (e.key === "Home") next = enabled[0];
    else if (e.key === "End") next = enabled[enabled.length - 1];
    if (next < 0) return;
    e.preventDefault();
    choose(options[next]);
    box.current?.querySelectorAll<HTMLButtonElement>("button")[next]?.focus();
  }

  const group = (
    <div
      ref={box}
      role={mode === "single" ? "radiogroup" : "group"}
      aria-label={label}
      className={cn("flex min-w-0 flex-wrap items-center gap-1.5", !showLabel && className)}
    >
      {options.map((o, i) => {
        const on = selected(o.value);
        return (
          <button
            key={String(o.value)}
            type="button"
            role={mode === "single" ? "radio" : undefined}
            aria-checked={mode === "single" ? on : undefined}
            aria-pressed={mode === "multi" ? on : undefined}
            tabIndex={tabIndexOf(i)}
            title={o.title}
            disabled={o.disabled}
            onClick={() => choose(o)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={chipClass({ active: on, size })}
          >
            {o.icon}
            {o.dir ? <span dir={o.dir}>{o.label}</span> : o.label}
          </button>
        );
      })}
    </div>
  );
  if (showLabel === "inline")
    return (
      <div className={cn("flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5", className)}>
        <span className="text-xs text-text-tertiary" aria-hidden="true">
          {label}
        </span>
        {group}
      </div>
    );
  if (!showLabel) return group;
  return (
    <div className={cn("min-w-0", className)}>
      <span className="label" aria-hidden="true">
        {label}
      </span>
      {group}
    </div>
  );
}
