"use client";
// Small UI pieces for the spreadsheet editor shell: menu bar, context menu, dialog, colour buttons, custom glyphs.
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Check, X } from "@/components/icons";
import { IconButton } from "@/components/ui/IconButton";
import { cn } from "@/lib/utils";

export type MenuItem = { label: string; onClick?: () => void; kbd?: string; disabled?: boolean; checked?: boolean; danger?: boolean } | "sep";
export type MenuDef = { label: string; items: MenuItem[] };

/** Floating list of menu items at a fixed screen position. */
export function MenuList({ items, x, y, onClose, label, firstFocus = true }: { items: MenuItem[]; x: number; y: number; onClose: () => void; label: string; firstFocus?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x, y });
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const nx = Math.max(8, Math.min(x, window.innerWidth - r.width - 8));
    const ny = y + r.height > window.innerHeight - 8 ? Math.max(8, window.innerHeight - r.height - 8) : y;
    setPos({ x: nx, y: ny });
    if (firstFocus) (el.querySelector("button:not([disabled])") as HTMLButtonElement | null)?.focus();
  }, [x, y, firstFocus]);
  useEffect(() => {
    const down = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) onClose();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("keydown", key, true);
    };
  }, [onClose]);
  const onKey = (e: React.KeyboardEvent) => {
    const btns = Array.from(box.current?.querySelectorAll("button:not([disabled])") ?? []) as HTMLButtonElement[];
    const i = btns.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      btns[(i + 1) % btns.length]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      btns[(i - 1 + btns.length) % btns.length]?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      btns[0]?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      btns[btns.length - 1]?.focus();
    }
  };
  return (
    <div
      ref={box}
      role="menu"
      aria-label={label}
      onKeyDown={onKey}
      className="animate-dropdown-in fixed z-[70] max-h-[70vh] min-w-52 overflow-auto rounded-xl border border-border bg-surface-card p-1 shadow-elevated"
      style={{ left: pos.x, top: pos.y }}
    >
      {items.map((it, i) =>
        it === "sep" ? (
          <div key={i} role="separator" className="my-1 h-px bg-border" />
        ) : (
          <button
            key={i}
            type="button"
            role={it.checked === undefined ? "menuitem" : "menuitemcheckbox"}
            aria-checked={it.checked}
            disabled={it.disabled}
            onClick={() => {
              onClose();
              it.onClick?.();
            }}
            className={cn(
              "flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-[13px] text-text-primary transition-colors hover:bg-surface-section focus-visible:bg-surface-section focus-visible:outline-none disabled:opacity-40 touch:min-h-10",
              it.danger && "text-semantic-error",
            )}
          >
            <span className="grid w-4 shrink-0 place-items-center">{it.checked && <Check size={14} aria-hidden="true" />}</span>
            <span className="flex-1 truncate">{it.label}</span>
            {it.kbd && (
              <span className="ms-4 shrink-0 text-[11px] text-text-tertiary" dir="ltr">
                {it.kbd}
              </span>
            )}
          </button>
        ),
      )}
    </div>
  );
}

/** File / Edit / View ... bar. Scrolls horizontally inside itself on narrow screens. */
export function MenuBar({ menus, label }: { menus: MenuDef[]; label: string }) {
  const [open, setOpen] = useState<{ i: number; x: number; y: number } | null>(null);
  const btns = useRef<(HTMLButtonElement | null)[]>([]);
  const openAt = useCallback((i: number) => {
    const b = btns.current[i];
    if (!b) return;
    const r = b.getBoundingClientRect();
    setOpen({ i, x: r.left, y: r.bottom + 4 });
  }, []);
  return (
    <div role="menubar" aria-label={label} className="flex min-w-0 items-center overflow-x-auto [scrollbar-width:none]">
      {menus.map((m, i) => (
        <button
          key={m.label}
          ref={(el) => {
            btns.current[i] = el;
          }}
          type="button"
          role="menuitem"
          aria-haspopup="menu"
          aria-expanded={open?.i === i}
          onClick={() => (open?.i === i ? setOpen(null) : openAt(i))}
          onPointerEnter={() => open && open.i !== i && openAt(i)}
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") btns.current[(i + 1) % menus.length]?.focus();
            if (e.key === "ArrowLeft") btns.current[(i - 1 + menus.length) % menus.length]?.focus();
            if (e.key === "ArrowDown") {
              e.preventDefault();
              openAt(i);
            }
          }}
          className={cn(
            "shrink-0 rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-text-secondary transition-colors hover:bg-surface-section hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none touch:min-h-10",
            open?.i === i && "bg-surface-section text-text-primary",
          )}
        >
          {m.label}
        </button>
      ))}
      {open && <MenuList items={menus[open.i].items} x={open.x} y={open.y} label={menus[open.i].label} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** Modal dialog above the editor (also above full screen). */
export function Dialog({ title, onClose, children, footer, closeLabel, wide }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; closeLabel: string; wide?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const el = box.current?.querySelector("input, textarea, button[data-primary]") as HTMLElement | null;
    (el ?? box.current)?.focus();
    return () => prev?.focus?.();
  }, []);
  return (
    <div
      className="fixed inset-0 z-[65] grid place-items-center bg-black/30 p-4"
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onClose();
        }
        if (e.key === "Tab") {
          const f = Array.from(box.current?.querySelectorAll<HTMLElement>("button, input, textarea, select, [tabindex]:not([tabindex='-1'])") ?? []).filter((x) => !x.hasAttribute("disabled"));
          if (!f.length) return;
          if (e.shiftKey && document.activeElement === f[0]) {
            e.preventDefault();
            f[f.length - 1].focus();
          } else if (!e.shiftKey && document.activeElement === f[f.length - 1]) {
            e.preventDefault();
            f[0].focus();
          }
        }
      }}
    >
      <div ref={box} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} className={cn("animate-dropdown-in flex max-h-[85vh] w-full flex-col rounded-2xl border border-border bg-surface-card shadow-elevated focus:outline-none", wide ? "max-w-2xl" : "max-w-md")}>
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
          <h2 className="text-[15px] font-semibold text-text-primary">{title}</h2>
          <IconButton label={closeLabel} size="sm" onClick={onClose}>
            <X aria-hidden="true" />
          </IconButton>
        </div>
        <div className="min-h-0 flex-1 overflow-auto px-4 py-3">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-border px-4 py-3">{footer}</div>}
      </div>
    </div>
  );
}

/** Icon button that opens a colour picker; the bar under the glyph shows the current colour. */
export function ColorButton({ label, value, onChange, onClear, clearLabel, children }: { label: string; value?: string; onChange: (v: string) => void; onClear: () => void; clearLabel: string; children: ReactNode }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <span className="relative inline-flex shrink-0 items-center">
      <IconButton label={label} size="sm" onClick={() => input.current?.click()}>
        <span className="relative grid place-items-center">
          {children}
          <span className="absolute -bottom-1 h-[3px] w-4 rounded-full border border-border" style={{ background: value ?? "transparent" }} />
        </span>
      </IconButton>
      <input
        ref={input}
        type="color"
        aria-label={label}
        tabIndex={-1}
        className="pointer-events-none absolute start-0 top-full h-0 w-0 opacity-0"
        value={value && /^#[0-9a-f]{6}$/i.test(value) ? value : "#000000"}
        onChange={(e) => onChange(e.target.value.toUpperCase())}
      />
      {value && (
        <button type="button" onClick={onClear} className="sr-only focus:not-sr-only focus:ms-1 focus:text-xs">
          {clearLabel}
        </button>
      )}
    </span>
  );
}

/** Preset swatches + custom colour + clear (used in the format panel). */
export const SWATCHES = ["#000000", "#434343", "#999999", "#FFFFFF", "#C00000", "#FF0000", "#FFC000", "#FFFF00", "#92D050", "#00B050", "#00B0F0", "#0070C0", "#002060", "#7030A0", "#FCE4D6", "#FFF2CC", "#E2EFDA", "#DDEBF7", "#EDE7F6", "#F2F2F2"];

export function Swatches({ value, onPick, onClear, clearLabel, customLabel, label }: { value?: string; onPick: (v: string) => void; onClear: () => void; clearLabel: string; customLabel: string; label: string }) {
  return (
    <div className="flex flex-wrap items-center gap-1" role="group" aria-label={label}>
      <button type="button" onClick={onClear} title={clearLabel} aria-label={clearLabel} className={cn("relative h-6 w-6 rounded-md border border-border bg-surface-card focus-visible:shadow-focus focus-visible:outline-none", !value && "ring-2 ring-brand-primary")}>
        <span className="absolute inset-x-1 top-1/2 h-px -rotate-45 bg-semantic-error" />
      </button>
      {SWATCHES.map((c) => (
        <button
          key={c}
          type="button"
          onClick={() => onPick(c)}
          title={c}
          aria-label={c}
          className={cn("h-6 w-6 rounded-md border border-border focus-visible:shadow-focus focus-visible:outline-none", value?.toUpperCase() === c && "ring-2 ring-brand-primary ring-offset-1")}
          style={{ background: c }}
        />
      ))}
      <label className="relative inline-flex h-6 cursor-pointer items-center rounded-md border border-border px-1.5 text-[11px] text-text-secondary hover:border-border-hover">
        {customLabel}
        <input type="color" className="absolute inset-0 cursor-pointer opacity-0" value={value && /^#[0-9a-f]{6}$/i.test(value) ? value : "#000000"} onChange={(e) => onPick(e.target.value.toUpperCase())} aria-label={customLabel} />
      </label>
    </div>
  );
}

// ---- custom glyphs (24x24, stroke-only, like the icon set) ----
type G = { size?: number; className?: string };
const svg = (paths: ReactNode, { size = 16, className }: G) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
    {paths}
  </svg>
);
export const AlignLeftG = (p: G) => svg(<path d="M4 6h16M4 10h10M4 14h16M4 18h10" />, p);
export const AlignCenterG = (p: G) => svg(<path d="M4 6h16M7 10h10M4 14h16M7 18h10" />, p);
export const AlignRightG = (p: G) => svg(<path d="M4 6h16M10 10h10M4 14h16M10 18h10" />, p);
export const VTopG = (p: G) => svg(<path d="M4 4h16M12 20V8M8 12l4-4 4 4" />, p);
export const VMiddleG = (p: G) => svg(<path d="M4 12h16M12 3v5M9 6l3 2 3-2M12 21v-5M9 18l3-2 3 2" />, p);
export const VBottomG = (p: G) => svg(<path d="M4 20h16M12 4v12M8 12l4 4 4-4" />, p);
export const WrapG = (p: G) => svg(<path d="M4 6h16M4 12h13a3 3 0 0 1 0 6h-4M15 16l-2 2 2 2M4 18h5" />, p);
export const BordersG = (p: G) => svg(<path d="M4 4h16v16H4zM4 12h16M12 4v16" />, p);
export const FillG = (p: G) => svg(<path d="M5 13l7-7 6 6-7 7zM12 6l-2-2M19 15s2 2.2 2 3.5a2 2 0 0 1-4 0c0-1.3 2-3.5 2-3.5z" />, p);
export const TextColorG = (p: G) => svg(<path d="M7 16l5-12 5 12M9 12h6" />, p);
export const SigmaG = (p: G) => svg(<path d="M18 6V4H6l6 8-6 8h12v-2" />, p);
export const FreezeG = (p: G) => svg(<path d="M4 4h16v16H4zM4 9h16M9 4v16" />, p);
export const FunctionG = (p: G) => svg(<path d="M14 4h-1a3 3 0 0 0-3 3v13M7 10h7M15 13l5 6M20 13l-5 6" />, p);
export const DecMoreG = (p: G) => svg(<path d="M3 17h.01M7 13v4M11 13v4M15 13h2v4h-2zM19 7v4M17 9h4" />, p);
export const DecLessG = (p: G) => svg(<path d="M3 17h.01M7 13v4M11 13v4M17 9h4" />, p);
