"use client";
// Small UI pieces for the word editor: menu bar, toolbar buttons, popovers, colour picker, table size picker, modal.
// Every control that acts on the document prevents mousedown default so the editor keeps its selection.
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, Close as X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";

const keep = (e: React.MouseEvent) => e.preventDefault();

export type MenuItem = { label: string; shortcut?: string; onSelect: () => void; disabled?: boolean; checked?: boolean; danger?: boolean } | "sep" | { heading: string };
export type MenuDef = { id: string; label: string; items: MenuItem[] };

export function MenuBar({ menus, label }: { menus: MenuDef[]; label: string }) {
  const [open, setOpen] = useState<string | null>(null);
  const [focusIdx, setFocusIdx] = useState(-1);
  const [at, setAt] = useState<{ x: number; y: number; rtl: boolean }>({ x: 0, y: 0, rtl: false });
  const bar = useRef<HTMLDivElement>(null);
  const place = (btn: HTMLElement) => {
    const r = btn.getBoundingClientRect();
    const rtl = getComputedStyle(btn).direction === "rtl";
    setAt({ x: rtl ? window.innerWidth - r.right : r.left, y: r.bottom + 4, rtl });
  };
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!bar.current?.contains(e.target as Node)) setOpen(null);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(null);
      }
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc, true);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc, true);
    };
  }, [open]);
  const cur = menus.find((m) => m.id === open);
  const actionable = cur ? cur.items.filter((i): i is Extract<MenuItem, { onSelect: () => void }> => typeof i === "object" && "onSelect" in i && !i.disabled) : [];
  function onKey(e: React.KeyboardEvent) {
    if (!open) return;
    const i = menus.findIndex((m) => m.id === open);
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const rtl = getComputedStyle(bar.current!).direction === "rtl";
      const d = (e.key === "ArrowRight") !== rtl ? 1 : -1;
      const ni = (i + d + menus.length) % menus.length;
      const btn = bar.current?.querySelectorAll<HTMLElement>(":scope > div > button")[ni];
      if (btn) place(btn);
      setOpen(menus[ni].id);
      setFocusIdx(0);
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setFocusIdx((f) => (f + (e.key === "ArrowDown" ? 1 : -1) + actionable.length) % Math.max(1, actionable.length));
    } else if (e.key === "Enter" && focusIdx >= 0 && actionable[focusIdx]) {
      e.preventDefault();
      setOpen(null);
      actionable[focusIdx].onSelect();
    }
  }
  return (
    <div ref={bar} role="menubar" aria-label={label} className="flex items-center gap-0.5" onKeyDown={onKey}>
      {menus.map((m) => (
        <div key={m.id} className="relative">
          <button
            type="button"
            role="menuitem"
            aria-haspopup="menu"
            aria-expanded={open === m.id}
            onMouseDown={keep}
            onClick={(e) => {
              place(e.currentTarget);
              setOpen(open === m.id ? null : m.id);
              setFocusIdx(-1);
            }}
            onMouseEnter={(e) => {
              if (open && open !== m.id) {
                place(e.currentTarget);
                setOpen(m.id);
              }
            }}
            className={cn(
              "h-8 rounded-lg px-2.5 text-sm text-text-secondary transition-colors hover:bg-surface-section hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none touch:h-10",
              open === m.id && "bg-surface-section text-text-primary",
            )}
          >
            {m.label}
          </button>
          {open === m.id && (
            <div role="menu" aria-label={m.label} style={{ top: at.y, ...(at.rtl ? { right: Math.max(8, at.x) } : { left: Math.max(8, Math.min(at.x, window.innerWidth - 248)) }) }}
              className="fixed z-[65] max-h-[min(70vh,560px)] min-w-60 max-w-[calc(100vw-16px)] overflow-y-auto rounded-xl border border-border bg-surface-card p-1 shadow-elevated">
              {m.items.map((it, k) => {
                if (it === "sep") return <div key={k} role="separator" className="my-1 h-px bg-border" />;
                if ("heading" in it)
                  return (
                    <div key={k} className="px-2.5 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wide text-text-tertiary">
                      {it.heading}
                    </div>
                  );
                const fi = actionable.indexOf(it as never);
                return (
                  <button
                    key={k}
                    type="button"
                    role={it.checked != null ? "menuitemcheckbox" : "menuitem"}
                    aria-checked={it.checked}
                    disabled={it.disabled}
                    onMouseDown={keep}
                    onClick={() => {
                      setOpen(null);
                      it.onSelect();
                    }}
                    className={cn(
                      "flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-sm text-text-primary hover:bg-surface-section disabled:pointer-events-none disabled:opacity-40 touch:min-h-10",
                      fi === focusIdx && "bg-surface-section",
                      it.danger && "text-semantic-error",
                    )}
                  >
                    <span className="grid w-4 place-items-center">{it.checked && <Check size={14} aria-hidden="true" />}</span>
                    <span className="flex-1">{it.label}</span>
                    {it.shortcut && (
                      <span className="ms-4 text-xs text-text-tertiary" dir="ltr">
                        {it.shortcut}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

/** Icon toggle for the toolbar. */
export function TB({ label, onClick, active, disabled, children, className }: { label: string; onClick: () => void; active?: boolean; disabled?: boolean; children: ReactNode; className?: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      disabled={disabled}
      onMouseDown={keep}
      onClick={onClick}
      className={cn(
        "inline-grid h-8 w-8 flex-shrink-0 place-items-center rounded-lg text-text-secondary transition-colors hover:bg-surface-section hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none disabled:pointer-events-none disabled:opacity-40 touch:h-10 touch:w-10 [&_svg]:h-[18px] [&_svg]:w-[18px]",
        active && "bg-brand-primary-light text-brand-primary hover:bg-brand-primary-light hover:text-brand-primary",
        className,
      )}
    >
      {children}
    </button>
  );
}
export const Sep = () => <span aria-hidden="true" className="mx-1 h-5 w-px flex-shrink-0 bg-border" />;

/** Button with a popover below it. The panel is fixed-positioned so a scrolling toolbar never clips it. */
export function Pop({ label, button, children, wide, align = "start", open, setOpen }: { label: string; button: ReactNode; children: ReactNode; wide?: boolean; align?: "start" | "end"; open: boolean; setOpen: (b: boolean) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && (e.stopPropagation(), setOpen(false));
    const away = () => setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc, true);
    window.addEventListener("resize", away);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc, true);
      window.removeEventListener("resize", away);
    };
  }, [open, setOpen]);
  useLayoutEffect(() => {
    if (!open || !btn.current || !panel.current) return setPos(null);
    const b = btn.current.getBoundingClientRect();
    const w = panel.current.offsetWidth;
    const h = panel.current.offsetHeight;
    const rtl = getComputedStyle(btn.current).direction === "rtl";
    const toEnd = (align === "end") !== rtl;
    let left = toEnd ? b.right - w : b.left;
    left = Math.max(8, Math.min(left, window.innerWidth - w - 8));
    let top = b.bottom + 4;
    if (top + h > window.innerHeight - 8 && b.top - h - 4 > 8) top = b.top - h - 4;
    setPos({ left, top });
  }, [open, align]);
  return (
    <div ref={ref} className="relative flex-shrink-0">
      <button
        ref={btn}
        type="button"
        aria-label={label}
        title={label}
        aria-expanded={open}
        aria-haspopup="dialog"
        onMouseDown={keep}
        onClick={() => setOpen(!open)}
        className={cn(
          "inline-flex h-8 items-center gap-0.5 rounded-lg px-1.5 text-text-secondary transition-colors hover:bg-surface-section hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none touch:h-10 [&_svg]:h-[18px] [&_svg]:w-[18px]",
          open && "bg-surface-section text-text-primary",
        )}
      >
        {button}
        <ChevronDown className="!h-3 !w-3 opacity-60" aria-hidden="true" />
      </button>
      {open && (
        <div
          ref={panel}
          role="dialog"
          aria-label={label}
          style={pos ? { left: pos.left, top: pos.top } : { left: 0, top: 0, visibility: "hidden" }}
          className={cn("fixed z-[65] max-h-[80vh] overflow-y-auto rounded-xl border border-border bg-surface-card p-2 shadow-elevated", wide ? "w-72" : "w-60")}
        >
          {children}
        </div>
      )}
    </div>
  );
}

const PALETTE = [
  "#000000", "#434343", "#666666", "#999999", "#b7b7b7", "#d9d9d9", "#efefef", "#ffffff",
  "#980000", "#ff0000", "#ff9900", "#ffff00", "#00ff00", "#00ffff", "#4a86e8", "#9900ff",
  "#e6b8af", "#f4cccc", "#fce5cd", "#fff2cc", "#d9ead3", "#d0e0e3", "#c9daf8", "#d9d2e9",
  "#cc4125", "#e06666", "#f6b26b", "#ffd966", "#93c47d", "#76a5af", "#6d9eeb", "#8e7cc3",
  "#a61c00", "#cc0000", "#e69138", "#f1c232", "#6aa84f", "#45818e", "#3c78d8", "#674ea7",
  "#5b0f00", "#660000", "#783f04", "#7f6000", "#274e13", "#0c343d", "#1c4587", "#20124d",
];
export function ColorGrid({ value, onPick, noneLabel, customLabel }: { value?: string; onPick: (c: string) => void; noneLabel: string; customLabel: string }) {
  const id = useId();
  return (
    <div className="space-y-2">
      <button type="button" onMouseDown={keep} onClick={() => onPick("")} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-text-primary hover:bg-surface-section">
        <span className="relative h-4 w-4 rounded border border-border bg-white">
          <span className="absolute inset-0 m-auto h-px w-5 -rotate-45 bg-semantic-error" />
        </span>
        {noneLabel}
      </button>
      <div className="grid grid-cols-8 gap-1" dir="ltr">
        {PALETTE.map((c) => (
          <button
            key={c}
            type="button"
            title={c}
            aria-label={c}
            onMouseDown={keep}
            onClick={() => onPick(c)}
            className={cn("h-6 w-6 rounded-md border border-black/10 transition-transform hover:scale-110 touch:h-8 touch:w-8", value?.toLowerCase() === c && "ring-2 ring-brand-primary ring-offset-1")}
            style={{ background: c }}
          />
        ))}
      </div>
      <label htmlFor={id} className="flex items-center justify-between gap-2 px-1 text-sm text-text-secondary">
        {customLabel}
        <input id={id} type="color" className="color-input" value={value && /^#[0-9a-f]{6}$/i.test(value) ? value : "#000000"} onChange={(e) => onPick(e.target.value)} />
      </label>
    </div>
  );
}

export function TablePicker({ onPick, label }: { onPick: (r: number, c: number) => void; label: (r: number, c: number) => string }) {
  const [hover, setHover] = useState<[number, number]>([0, 0]);
  const R = 8,
    C = 10;
  return (
    <div>
      <div className="grid gap-0.5" style={{ gridTemplateColumns: `repeat(${C}, 1fr)` }} dir="ltr" onMouseLeave={() => setHover([0, 0])}>
        {Array.from({ length: R * C }, (_, i) => {
          const r = Math.floor(i / C) + 1,
            c = (i % C) + 1;
          const on = r <= hover[0] && c <= hover[1];
          return (
            <button
              key={i}
              type="button"
              aria-label={label(r, c)}
              onMouseDown={keep}
              onMouseEnter={() => setHover([r, c])}
              onFocus={() => setHover([r, c])}
              onClick={() => onPick(r, c)}
              className={cn("aspect-square rounded-[3px] border", on ? "border-brand-primary bg-brand-primary-light" : "border-border bg-surface-section")}
            />
          );
        })}
      </div>
      <div className="mt-2 text-center text-xs text-text-secondary" aria-live="polite">
        {hover[0] ? label(hover[0], hover[1]) : "\u00a0"}
      </div>
    </div>
  );
}

export function Modal({ title, onClose, children, footer, wide, closeLabel }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean; closeLabel: string }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const first = box.current?.querySelector<HTMLElement>("input,button:not([data-close]),select,textarea");
    first?.focus();
    const k = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("keydown", k, true);
    return () => {
      document.removeEventListener("keydown", k, true);
      prev?.focus?.({ preventScroll: true });
    };
  }, [onClose]);
  return (
    <div className="absolute inset-0 z-[60] grid place-items-center bg-black/30 p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} role="dialog" aria-modal="true" aria-label={title} className={cn("max-h-full w-full overflow-auto rounded-2xl border border-border bg-surface-card p-5 shadow-elevated", wide ? "max-w-xl" : "max-w-md")}>
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-text-primary">{title}</h2>
          <button type="button" data-close aria-label={closeLabel} onClick={onClose} className="grid h-8 w-8 place-items-center rounded-lg text-text-tertiary hover:bg-surface-section hover:text-text-primary">
            <X size={16} aria-hidden="true" />
          </button>
        </div>
        {children}
        {footer && <div className="mt-4 flex flex-wrap justify-end gap-2">{footer}</div>}
      </div>
    </div>
  );
}

export { Button };
