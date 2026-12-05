"use client";
// App-shell pieces: menu bar with dropdowns, a modal dialog and small toolbar helpers.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, X } from "@/components/icons";
import { IconButton } from "@/components/ui/IconButton";
import { cn } from "@/lib/utils";

export type MenuItem = { label: string; onClick: () => void; shortcut?: string; disabled?: boolean; checked?: boolean } | "sep";
export type Menu = { label: string; items: MenuItem[] };

/** File / Edit / View ... A dropdown is portalled to the body (fixed), so a scrolling toolbar never clips it. */
export function MenuBar({ menus }: { menus: Menu[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const btns = useRef<(HTMLButtonElement | null)[]>([]);
  return (
    <div role="menubar" className="flex shrink-0 items-center">
      {menus.map((m, i) => (
        <div key={m.label}>
          <button
            ref={(el) => void (btns.current[i] = el)}
            type="button"
            role="menuitem"
            aria-haspopup="menu"
            aria-expanded={open === i}
            onClick={() => setOpen(open === i ? null : i)}
            onPointerEnter={() => open != null && open !== i && setOpen(i)}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                e.preventDefault();
                setOpen(i);
              }
            }}
            className={cn(
              "rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-text-secondary transition-colors hover:bg-surface-section hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none touch:min-h-11",
              open === i && "bg-surface-section text-text-primary",
            )}
          >
            {m.label}
          </button>
          {open === i && (
            <Dropdown
              anchor={btns.current[i]}
              items={m.items}
              onClose={(focusBack) => {
                setOpen(null);
                if (focusBack) btns.current[i]?.focus();
              }}
              onSwitch={(d) => setOpen((i + d + menus.length) % menus.length)}
            />
          )}
        </div>
      ))}
    </div>
  );
}

function Dropdown({ anchor, items, onClose, onSwitch }: { anchor: HTMLElement | null; items: MenuItem[]; onClose: (focusBack?: boolean) => void; onSwitch: (d: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  useLayoutEffect(() => {
    if (!anchor) return;
    const r = anchor.getBoundingClientRect();
    const w = 248;
    const rtl = getComputedStyle(anchor).direction === "rtl";
    let left = rtl ? r.right - w : r.left;
    left = Math.max(8, Math.min(left, window.innerWidth - w - 8));
    setPos({ top: r.bottom + 4, left });
  }, [anchor]);
  useEffect(() => {
    const down = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node) && !anchor?.contains(e.target as Node)) onClose();
    };
    document.addEventListener("pointerdown", down);
    return () => document.removeEventListener("pointerdown", down);
  }, [anchor, onClose]);
  useEffect(() => {
    if (pos) ref.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
  }, [pos]);
  if (!pos) return null;
  return createPortal(
    <div
      ref={ref}
      role="menu"
      style={{ top: pos.top, left: pos.left, width: 248 }}
      className="animate-dropdown-in fixed z-[60] max-h-[70vh] overflow-auto rounded-xl border border-border bg-surface-card p-1 shadow-elevated"
      onKeyDown={(e) => {
        const list = Array.from(ref.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? []);
        const i = list.indexOf(document.activeElement as HTMLButtonElement);
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          onClose(true);
        } else if (e.key === "ArrowDown") {
          e.preventDefault();
          list[(i + 1) % list.length]?.focus();
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          list[(i - 1 + list.length) % list.length]?.focus();
        } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
          e.preventDefault();
          onSwitch(e.key === "ArrowRight" ? 1 : -1);
        } else if (e.key === "Tab") onClose();
      }}
    >
      {items.map((it, k) =>
        it === "sep" ? (
          <div key={k} role="separator" className="my-1 h-px bg-border" />
        ) : (
          <button
            key={k}
            type="button"
            role={it.checked != null ? "menuitemcheckbox" : "menuitem"}
            aria-checked={it.checked}
            disabled={it.disabled}
            onClick={() => {
              onClose(true);
              it.onClick();
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-start text-[13px] text-text-primary outline-none transition-colors hover:bg-surface-section focus-visible:bg-surface-section disabled:opacity-40 touch:min-h-11"
          >
            <span className="grid w-4 shrink-0 place-items-center text-brand-primary">{it.checked && <Check size={14} aria-hidden="true" />}</span>
            <span className="min-w-0 flex-1 truncate">{it.label}</span>
            {it.shortcut && (
              <span className="shrink-0 text-[11px] text-text-tertiary" dir="ltr">
                {it.shortcut}
              </span>
            )}
          </button>
        ),
      )}
    </div>,
    document.body,
  );
}

/** A modal inside the editor (or full-screen editor). Esc and the backdrop close it. */
export function Dialog({ title, onClose, children, wide, closeLabel }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; closeLabel: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    return () => prev?.focus?.();
  }, []);
  return createPortal(
    <div className="fixed inset-0 z-[70] grid place-items-center bg-black/40 p-4" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            onClose();
          }
        }}
        className={cn("animate-dropdown-in max-h-[90vh] w-full overflow-auto rounded-2xl border border-border bg-surface-card p-5 shadow-elevated outline-none", wide ? "max-w-2xl" : "max-w-lg")}
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-text-primary">{title}</h2>
          <IconButton label={closeLabel} size="sm" onClick={onClose}>
            <X size={16} aria-hidden="true" />
          </IconButton>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function Sep() {
  return <span aria-hidden="true" className="mx-1 h-5 w-px shrink-0 bg-border" />;
}

/** Labelled section of the properties panel. */
export function Section({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="space-y-3 border-b border-border px-3 py-3 last:border-b-0">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-text-tertiary">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}
