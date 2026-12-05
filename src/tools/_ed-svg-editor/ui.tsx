"use client";
// Small UI pieces for the SVG editor: the store hook, the menu bar, compact number and colour inputs for the dense
// side panels, panel sections and a modal dialog.
import { useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Check, ChevronDown } from "@/components/icons";
import { cn } from "@/lib/utils";
import type { Editor } from "./store";

export function useEditor(ed: Editor) {
  return useSyncExternalStore(
    ed.subscribe,
    () => ed.version,
    () => 0,
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Menu bar
// ---------------------------------------------------------------------------------------------------------------
export type MenuItem = { label: string; onClick?: () => void; shortcut?: string; disabled?: boolean; checked?: boolean } | "-";
export type Menu = { label: string; items: MenuItem[] };

export function MenuBar({ menus, label }: { menus: Menu[]; label: string }) {
  const [open, setOpen] = useState<number | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open === null) return;
    const away = (e: PointerEvent) => {
      if (!bar.current?.contains(e.target as Node)) setOpen(null);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);
  const focusItem = (menu: number, which: "first" | "last" | 1 | -1) => {
    requestAnimationFrame(() => {
      const list = Array.from(bar.current?.querySelectorAll<HTMLButtonElement>(`[data-menu="${menu}"] [role^=menuitem]:not(:disabled)`) ?? []);
      if (!list.length) return;
      const cur = list.indexOf(document.activeElement as HTMLButtonElement);
      const next = which === "first" ? 0 : which === "last" ? list.length - 1 : (cur + which + list.length) % list.length;
      list[next]?.focus();
    });
  };
  return (
    <div ref={bar} role="menubar" aria-label={label} className="flex shrink-0 items-center">
      {menus.map((m, i) => (
        <div key={m.label} className="relative" data-menu={i}>
          <button
            type="button"
            role="menuitem"
            aria-haspopup="menu"
            aria-expanded={open === i}
            className={cn("rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-text-secondary transition-colors hover:bg-surface-section hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none touch:min-h-10", open === i && "bg-surface-section text-text-primary")}
            onClick={() => setOpen(open === i ? null : i)}
            onPointerEnter={() => open !== null && open !== i && setOpen(i)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setOpen(i);
                focusItem(i, "first");
              } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                e.preventDefault();
                const n = (i + (e.key === "ArrowRight" ? 1 : -1) + menus.length) % menus.length;
                (bar.current?.querySelector<HTMLButtonElement>(`[data-menu="${n}"] > button`))?.focus();
                if (open !== null) setOpen(n);
              }
            }}
          >
            {m.label}
          </button>
          {open === i && (
            <div
              role="menu"
              aria-label={m.label}
              className="absolute start-0 top-full z-50 mt-1 min-w-[230px] rounded-xl border border-border bg-surface-card p-1 shadow-elevated"
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.preventDefault();
                  e.stopPropagation();
                  setOpen(null);
                  (bar.current?.querySelector<HTMLButtonElement>(`[data-menu="${i}"] > button`))?.focus();
                } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                  e.preventDefault();
                  focusItem(i, e.key === "ArrowDown" ? 1 : -1);
                } else if (e.key === "Home" || e.key === "End") {
                  e.preventDefault();
                  focusItem(i, e.key === "Home" ? "first" : "last");
                }
              }}
            >
              {m.items.map((it, k) =>
                it === "-" ? (
                  <div key={k} role="separator" className="my-1 h-px bg-border" />
                ) : (
                  <button
                    key={k}
                    type="button"
                    role={it.checked === undefined ? "menuitem" : "menuitemcheckbox"}
                    aria-checked={it.checked}
                    disabled={it.disabled}
                    className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-start text-[13px] text-text-primary transition-colors hover:bg-surface-section focus-visible:bg-surface-section focus-visible:outline-none disabled:opacity-40 touch:min-h-10"
                    onClick={() => {
                      setOpen(null);
                      it.onClick?.();
                    }}
                  >
                    <span className="grid w-4 shrink-0 place-items-center">{it.checked && <Check size={14} aria-hidden="true" />}</span>
                    <span className="flex-1">{it.label}</span>
                    {it.shortcut && (
                      <span className="text-[11px] text-text-tertiary" dir="ltr">
                        {it.shortcut}
                      </span>
                    )}
                  </button>
                ),
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Compact inputs
// ---------------------------------------------------------------------------------------------------------------
/** Evaluate + - * / and parentheses (no eval). NaN when invalid. */
export function calc(src: string): number {
  const s = src.replace(/\s+/g, "");
  let i = 0;
  const num = (): number => {
    if (s[i] === "(") {
      i++;
      const v = expr();
      if (s[i++] !== ")") return NaN;
      return v;
    }
    if (s[i] === "-") {
      i++;
      return -num();
    }
    const m = /^(?:\d+\.?\d*|\.\d+)/.exec(s.slice(i));
    if (!m) return NaN;
    i += m[0].length;
    return parseFloat(m[0]);
  };
  const term = (): number => {
    let v = num();
    while (s[i] === "*" || s[i] === "/") v = s[i++] === "*" ? v * num() : v / num();
    return v;
  };
  const expr = (): number => {
    let v = term();
    while (s[i] === "+" || s[i] === "-") v = s[i++] === "+" ? v + term() : v - term();
    return v;
  };
  const v = expr();
  return i === s.length ? v : NaN;
}

const fmtNum = (v: number | null, digits: number) => (v === null || !isFinite(v) ? "" : String(Math.round(v * Math.pow(10, digits)) / Math.pow(10, digits)));

/** A small labelled number box. Arrow keys step (Shift x10); Enter or blur commits; drag the label to scrub. */
export function Num({ label, value, onChange, step = 1, min, max, digits = 2, suffix, title, disabled, className }: { label: ReactNode; value: number | null; onChange: (v: number) => void; step?: number; min?: number; max?: number; digits?: number; suffix?: string; title?: string; disabled?: boolean; className?: string }) {
  const id = useId();
  const [text, setText] = useState(fmtNum(value, digits));
  const editing = useRef(false);
  useEffect(() => {
    if (!editing.current) setText(fmtNum(value, digits));
  }, [value, digits]);
  const clamp = (v: number) => Math.max(min ?? -Infinity, Math.min(max ?? Infinity, v));
  const commit = (raw: string) => {
    editing.current = false;
    // Simple arithmetic is allowed: "120/2", "10+5".
    let v = Number(raw);
    if (!isFinite(v)) v = calc(raw);
    if (raw.trim() === "" || !isFinite(v)) return setText(fmtNum(value, digits));
    const c = clamp(v);
    setText(fmtNum(c, digits));
    if (c !== value) onChange(c);
  };
  const scrub = useRef<{ x: number; v: number } | null>(null);
  return (
    <div className={cn("flex h-8 min-w-0 items-center rounded-lg border border-border bg-surface-card shadow-xs transition-[border-color,box-shadow] focus-within:border-brand-primary focus-within:shadow-focus hover:border-border-hover touch:h-10", disabled && "pointer-events-none opacity-50", className)} title={title}>
      <label
        htmlFor={id}
        className="flex h-full shrink-0 cursor-ew-resize select-none items-center ps-2 pe-1 text-[11px] font-medium text-text-tertiary"
        onPointerDown={(e) => {
          if (value === null) return;
          scrub.current = { x: e.clientX, v: value };
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const s = scrub.current;
          if (!s) return;
          const v = clamp(s.v + Math.round((e.clientX - s.x) / 2) * step * (e.shiftKey ? 10 : 1));
          setText(fmtNum(v, digits));
          onChange(v);
        }}
        onPointerUp={() => (scrub.current = null)}
      >
        {label}
      </label>
      <input
        id={id}
        dir="ltr"
        inputMode="decimal"
        className="h-full min-w-0 flex-1 bg-transparent pe-1.5 text-[12px] tabular-nums text-text-primary outline-none"
        value={text}
        disabled={disabled}
        onFocus={() => (editing.current = true)}
        onChange={(e) => setText(e.target.value)}
        onBlur={(e) => commit(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") {
            commit((e.target as HTMLInputElement).value);
            (e.target as HTMLInputElement).blur();
          } else if (e.key === "Escape") {
            editing.current = false;
            setText(fmtNum(value, digits));
            (e.target as HTMLInputElement).blur();
          } else if ((e.key === "ArrowUp" || e.key === "ArrowDown") && value !== null) {
            e.preventDefault();
            const v = clamp(value + (e.key === "ArrowUp" ? 1 : -1) * step * (e.shiftKey ? 10 : 1));
            setText(fmtNum(v, digits));
            onChange(v);
          }
        }}
      />
      {suffix && <span className="shrink-0 pe-2 text-[11px] text-text-tertiary">{suffix}</span>}
    </div>
  );
}

type EyeDropperCtor = new () => { open: () => Promise<{ sRGBHex: string }> };

/** Colour swatch + hex box (+ the screen eyedropper where the browser has one). */
export function ColorField({ value, onChange, label, pickLabel }: { value: string; onChange: (hex: string) => void; label: string; pickLabel: string }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const ED = typeof window !== "undefined" ? (window as unknown as { EyeDropper?: EyeDropperCtor }).EyeDropper : undefined;
  const commit = (raw: string) => {
    let s = raw.trim();
    if (/^[0-9a-f]{3}([0-9a-f]{3})?$/i.test(s)) s = "#" + s;
    if (/^#[0-9a-f]{3}$/i.test(s)) s = "#" + s.slice(1).replace(/./g, "$&$&");
    if (/^#[0-9a-f]{6}$/i.test(s)) onChange(s.toLowerCase());
    else setText(value);
  };
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <input type="color" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className="color-input h-8 w-9 shrink-0 rounded-lg p-0.5 touch:h-10" />
      <input
        aria-label={label}
        dir="ltr"
        className="h-8 min-w-0 flex-1 rounded-lg border border-border bg-surface-card px-2 font-mono text-[12px] text-text-primary shadow-xs outline-none focus:border-brand-primary focus:shadow-focus touch:h-10"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={(e) => commit(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Enter") commit((e.target as HTMLInputElement).value);
        }}
      />
      {ED && (
        <button
          type="button"
          aria-label={pickLabel}
          title={pickLabel}
          className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-text-tertiary hover:bg-surface-section hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none touch:h-10 touch:w-10"
          onClick={async () => {
            try {
              const r = await new ED().open();
              onChange(r.sRGBHex.slice(0, 7));
            } catch {
              /* cancelled */
            }
          }}
        >
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M14.5 6.5 17.5 9.5M15.5 4.5c1.1-1.1 2.9-1.1 4 0s1.1 2.9 0 4l-2 2-4-4ZM13.5 7.5 5.6 15.4c-.4.4-.6.9-.6 1.4v1.7L3.5 20.5M16.5 10.5 8.6 18.4c-.4.4-.9.6-1.4.6H5" />
          </svg>
        </button>
      )}
    </div>
  );
}

/** A collapsible section of the properties panel. */
export function Section({ title, children, actions, defaultOpen = true }: { title: string; children: ReactNode; actions?: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="border-b border-border px-3 py-2.5 last:border-b-0">
      <div className="flex items-center gap-1">
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex flex-1 items-center gap-1 rounded-md py-0.5 text-start text-[11px] font-semibold uppercase tracking-wide text-text-tertiary hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none">
          <ChevronDown size={12} aria-hidden="true" className={cn("transition-transform", !open && "-rotate-90 rtl:rotate-90")} />
          {title}
        </button>
        {actions}
      </div>
      {open && <div className="mt-2 space-y-2">{children}</div>}
    </section>
  );
}

/** Small icon button row item for dense panels. */
export function Tiny({ label, onClick, children, active, disabled }: { label: string; onClick: () => void; children: ReactNode; active?: boolean; disabled?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-lg text-text-secondary transition-colors hover:bg-surface-section hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none disabled:opacity-40 touch:h-10 touch:w-10 [&_svg]:h-4 [&_svg]:w-4", active && "bg-surface-elevated text-text-primary")}
    >
      {children}
    </button>
  );
}

/** A modal dialog over the editor. */
export function Modal({ title, onClose, children, footer, wide, closeLabel }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean; closeLabel: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const first = ref.current?.querySelector<HTMLElement>("button, input, textarea, select, [tabindex]");
    first?.focus();
    return () => prev?.focus?.();
  }, []);
  return (
    <div
      className="fixed inset-0 z-[60] grid place-items-center bg-black/40 p-4"
      onPointerDown={(e) => e.target === e.currentTarget && onClose()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Escape") onClose();
      }}
    >
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title} className={cn("flex max-h-[90vh] w-full flex-col overflow-hidden rounded-2xl border border-border bg-surface-card shadow-elevated", wide ? "max-w-2xl" : "max-w-md")}>
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h2 className="text-[15px] font-semibold text-text-primary">{title}</h2>
          <button type="button" aria-label={closeLabel} title={closeLabel} onClick={onClose} className="grid h-8 w-8 place-items-center rounded-lg text-text-tertiary hover:bg-surface-section hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
              <path d="M5.5 5.5 18.5 18.5M18.5 5.5 5.5 18.5" />
            </svg>
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">{children}</div>
        {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border px-4 py-3">{footer}</div>}
      </div>
    </div>
  );
}
