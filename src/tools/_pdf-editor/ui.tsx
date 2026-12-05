"use client";
// Small UI pieces for the PDF editor: menu bar, dialog, colour field, panel section.
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Check as CheckIcon } from "@/components/icons";
import { CloseButton } from "@/components/ui/IconButton";
import { cn } from "@/lib/utils";
import { hexOk } from "./model";

export type MenuItem = { label: string; onClick?: () => void; kbd?: string; disabled?: boolean; checked?: boolean } | "sep";
export type Menu = { label: string; items: MenuItem[] };

export function MenuBar({ menus, label }: { menus: Menu[]; label: string }) {
  const [open, setOpen] = useState<number | null>(null);
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open === null) return;
    const close = (e: MouseEvent) => !bar.current?.contains(e.target as Node) && setOpen(null);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  useEffect(() => {
    if (open === null) return;
    bar.current?.querySelector<HTMLElement>(`[data-menu="${open}"] [role="menuitem"]:not([disabled])`)?.focus();
  }, [open]);
  const onKey = (e: React.KeyboardEvent, i: number) => {
    const items = [...(bar.current?.querySelectorAll<HTMLElement>(`[data-menu="${i}"] [role="menuitem"]:not([disabled])`) ?? [])];
    const at = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === "ArrowDown") (e.preventDefault(), items[(at + 1) % items.length]?.focus());
    else if (e.key === "ArrowUp") (e.preventDefault(), items[(at - 1 + items.length) % items.length]?.focus());
    else if (e.key === "ArrowRight") (e.preventDefault(), setOpen((i + 1) % menus.length));
    else if (e.key === "ArrowLeft") (e.preventDefault(), setOpen((i - 1 + menus.length) % menus.length));
  };
  return (
    <div ref={bar} role="menubar" aria-label={label} className="flex items-center gap-0.5">
      {menus.map((m, i) => (
        <div key={m.label} className="relative" data-menu={i} onKeyDown={(e) => onKey(e, i)}>
          <button
            type="button"
            role="menuitem"
            aria-haspopup="menu"
            aria-expanded={open === i}
            className={cn("rounded-lg px-2.5 py-1.5 text-sm font-medium text-text-primary hover:bg-surface-section focus-visible:shadow-focus focus-visible:outline-none", open === i && "bg-surface-section")}
            onClick={() => setOpen(open === i ? null : i)}
            onPointerEnter={() => open !== null && open !== i && setOpen(i)}
          >
            {m.label}
          </button>
          {open === i && (
            <div role="menu" aria-label={m.label} className="absolute start-0 top-full z-40 mt-1 min-w-60 rounded-xl border border-border bg-surface-card p-1 shadow-elevated">
              {m.items.map((it, j) =>
                it === "sep" ? (
                  <div key={j} className="my-1 h-px bg-border" role="separator" />
                ) : (
                  <button
                    key={j}
                    type="button"
                    role={it.checked === undefined ? "menuitem" : "menuitemcheckbox"}
                    aria-checked={it.checked}
                    disabled={it.disabled}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-sm text-text-primary hover:bg-surface-section focus:bg-surface-section focus:outline-none disabled:opacity-40"
                    onClick={() => {
                      setOpen(null);
                      it.onClick?.();
                    }}
                  >
                    <span className="grid w-4 place-items-center">{it.checked && <CheckIcon size={14} aria-hidden="true" />}</span>
                    <span className="flex-1">{it.label}</span>
                    {it.kbd && (
                      <span className="text-xs text-text-tertiary" dir="ltr">
                        {it.kbd}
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

export function Dialog({ title, onClose, children, footer, wide }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>("input, textarea, button:not([data-close])")?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("keydown", key, true);
      prev?.focus?.();
    };
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-black/40 p-4" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={id} className={cn("flex max-h-[90vh] w-full flex-col rounded-2xl border border-border bg-surface-card shadow-elevated", wide ? "max-w-2xl" : "max-w-md")}>
        <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-3">
          <h2 id={id} className="text-base font-semibold text-text-primary">
            {title}
          </h2>
          <CloseButton data-close onClick={onClose} />
        </div>
        <div className="min-h-0 flex-1 space-y-4 overflow-auto p-4">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-border px-4 py-3">{footer}</div>}
      </div>
    </div>
  );
}

/** Swatch + hex field, like the screenshot's colour rows. */
export function ColorField({ label, value, onChange, none, noneLabel }: { label: string; value: string | null | undefined; onChange: (v: string | null) => void; none?: boolean; noneLabel?: string }) {
  const [text, setText] = useState(value ?? "");
  useEffect(() => setText(value ?? ""), [value]);
  const id = useId();
  return (
    <div className="min-w-0">
      <label className="label" htmlFor={id}>
        {label}
      </label>
      <div className="flex items-center gap-2">
        <input type="color" className="color-input h-10 w-12 flex-shrink-0" aria-label={label} value={value && hexOk(value) ? value : "#ffffff"} onChange={(e) => onChange(e.target.value)} />
        <input
          id={id}
          dir="ltr"
          className="field h-10 min-w-0 flex-1 font-mono uppercase"
          value={text}
          placeholder={none ? noneLabel : "#000000"}
          onChange={(e) => {
            const v = e.target.value.trim();
            setText(v);
            const h = v.startsWith("#") ? v : `#${v}`;
            if (hexOk(h)) onChange(h.toLowerCase());
            else if (!v && none) onChange(null);
          }}
        />
      </div>
    </div>
  );
}

export function Section({ title, children, actions }: { title: string; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className="space-y-3 border-b border-border px-4 py-4 last:border-b-0">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-[0.12em] text-text-tertiary">{title}</h3>
        {actions && <div className="flex items-center gap-0.5">{actions}</div>}
      </div>
      {children}
    </section>
  );
}

/** Row of toggle buttons (B / I / U / S, alignment). */
export function ToggleRow({ items, label }: { items: { key: string; label: string; icon: ReactNode; on: boolean; onClick: () => void }[]; label: string }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-1">
      {items.map((it) => (
        <button key={it.key} type="button" aria-pressed={it.on} aria-label={it.label} title={it.label} onClick={it.onClick} className={cn("grid h-9 w-9 place-items-center rounded-lg border text-text-secondary transition-colors focus-visible:shadow-focus focus-visible:outline-none [&_svg]:h-[18px] [&_svg]:w-[18px]", it.on ? "border-text-primary bg-text-primary text-surface-card" : "border-border bg-surface-card hover:border-border-hover hover:text-text-primary")}>
          {it.icon}
        </button>
      ))}
    </div>
  );
}

/** Eraser, ellipse and arrow-line glyphs the icon set does not have. */
export function Glyph({ name }: { name: "eraser" | "ellipse" | "highlighter" | "line" | "whiteout" }) {
  const p = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  return (
    <svg viewBox="0 0 24 24" width={18} height={18} aria-hidden="true">
      {name === "eraser" && (
        <>
          <path {...p} d="M7 21h12" />
          <path {...p} d="M4.6 15.4l9.8-9.8a2 2 0 0 1 2.8 0l2.2 2.2a2 2 0 0 1 0 2.8L11 19H8.2l-3.6-3.6z" />
          <path {...p} d="M9.5 10.5l5 5" />
        </>
      )}
      {name === "ellipse" && <ellipse {...p} cx={12} cy={12} rx={9} ry={6.5} />}
      {name === "highlighter" && (
        <>
          <path {...p} d="M9 11l-4 4v3h3l4-4" />
          <path {...p} d="M9 11l6-6 4 4-6 6z" />
          <path {...p} d="M4 21h8" />
        </>
      )}
      {name === "line" && <path {...p} d="M5 19L19 5" />}
      {name === "whiteout" && (
        <>
          <rect {...p} x={3.5} y={6} width={17} height={12} rx={2} />
          <path {...p} d="M7 10h6M7 14h10" strokeOpacity={0.45} />
        </>
      )}
    </svg>
  );
}
