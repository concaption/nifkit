"use client";
// Desktop-style menu bar (File / Edit / ...) and small popovers, keyboard accessible.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check } from "@/components/icons";
import { cn } from "@/lib/utils";

export type MenuItem = { label: string; onClick?: () => void; shortcut?: string; disabled?: boolean; checked?: boolean } | "sep" | { heading: string };
export type MenuDef = { id: string; label: string; items: MenuItem[] };

/** Fixed position for a dropdown under a trigger (so scrolling toolbars never clip it). */
function placeUnder(el: HTMLElement | null, align: "start" | "end" = "start"): React.CSSProperties {
  if (!el) return {};
  const r = el.getBoundingClientRect();
  const rtl = getComputedStyle(el).direction === "rtl";
  const W = window.innerWidth;
  const top = Math.min(r.bottom + 4, window.innerHeight - 120);
  const atStart = (align === "start") !== rtl;
  return atStart ? { position: "fixed", top, left: Math.max(8, Math.min(r.left, W - 248)), zIndex: 80 } : { position: "fixed", top, right: Math.max(8, Math.min(W - r.right, W - 248)), zIndex: 80 };
}

function useOutside(ref: React.RefObject<HTMLElement | null>, open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const onScroll = (e: Event) => {
      if (ref.current && e.target instanceof Node && ref.current.contains(e.target)) return;
      close();
    };
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", close);
    const on = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close();
      }
    };
    document.addEventListener("pointerdown", on, true);
    document.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("pointerdown", on, true);
      document.removeEventListener("keydown", key, true);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", close);
    };
  }, [open, close, ref]);
}

export function MenuList({ items, close }: { items: MenuItem[]; close: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
  }, []);
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const list = Array.from(ref.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? []);
    const i = list.indexOf(document.activeElement as HTMLButtonElement);
    list[(i + (e.key === "ArrowDown" ? 1 : -1) + list.length) % list.length]?.focus();
  };
  return (
    <div ref={ref} role="menu" onKeyDown={onKey} className="max-h-[70vh] min-w-56 max-w-[min(20rem,calc(100vw-2rem))] overflow-auto rounded-xl border border-border bg-surface-card p-1 shadow-elevated">
      {items.map((it, i) =>
        it === "sep" ? (
          <div key={i} role="separator" className="my-1 h-px bg-border" />
        ) : "heading" in it ? (
          <div key={i} className="px-2.5 pb-0.5 pt-1.5 text-xs font-medium text-text-muted">
            {it.heading}
          </div>
        ) : (
          <button
            key={i}
            type="button"
            role="menuitem"
            disabled={it.disabled}
            onClick={() => {
              close();
              it.onClick?.();
            }}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-start text-sm text-text-primary hover:bg-surface-section focus-visible:bg-surface-section focus-visible:outline-none disabled:opacity-40"
          >
            <span className="flex w-4 shrink-0 justify-center">{it.checked ? <Check size={14} aria-hidden="true" /> : null}</span>
            <span className="flex-1 truncate">{it.label}</span>
            {it.shortcut ? (
              <span className="text-xs text-text-muted" dir="ltr">
                {it.shortcut}
              </span>
            ) : null}
          </button>
        ),
      )}
    </div>
  );
}

export function MenuBar({ menus }: { menus: MenuDef[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const [pos, setPos] = useState<React.CSSProperties>({});
  const ref = useRef<HTMLDivElement>(null);
  useOutside(ref, !!open, () => setOpen(null));
  const openAt = (id: string | null, el: HTMLElement) => {
    setPos(placeUnder(el));
    setOpen(id);
  };
  return (
    <div ref={ref} role="menubar" className="flex shrink-0 items-center">
      {menus.map((m) => (
        <div key={m.id} className="relative">
          <button
            type="button"
            role="menuitem"
            aria-haspopup="menu"
            aria-expanded={open === m.id}
            onClick={(e) => openAt(open === m.id ? null : m.id, e.currentTarget)}
            onPointerEnter={(e) => open && open !== m.id && openAt(m.id, e.currentTarget)}
            className={cn("rounded-md px-2.5 py-1 text-sm text-text-secondary hover:bg-surface-section hover:text-text-primary", open === m.id && "bg-surface-section text-text-primary")}
          >
            {m.label}
          </button>
          {open === m.id ? (
            <div style={pos}>
              <MenuList items={m.items} close={() => setOpen(null)} />
            </div>
          ) : null}
        </div>
      ))}
    </div>
  );
}

/** A button that opens a popover with arbitrary content. */
export function Popover({ trigger, children, align = "start", className }: { trigger: (p: { open: boolean; toggle: () => void }) => ReactNode; children: (close: () => void) => ReactNode; align?: "start" | "end"; className?: string }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<React.CSSProperties>({});
  const ref = useRef<HTMLDivElement>(null);
  useOutside(ref, open, () => setOpen(false));
  return (
    <div ref={ref} className={cn("relative", className)}>
      {trigger({
        open,
        toggle: () => {
          setPos(placeUnder(ref.current, align));
          setOpen((o) => !o);
        },
      })}
      {open ? <div style={pos}>{children(() => setOpen(false))}</div> : null}
    </div>
  );
}
