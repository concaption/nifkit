"use client";
// Body-level popover anchored to a trigger (ported from FoxReach). A picker opened inside a dialog or a
// scrolling panel would be clipped otherwise. Opens below the trigger, flips above when there is no room,
// stays inside the window horizontally, and aligns to the inline start in RTL too. Escape closes only the popover.
import { type ReactNode, type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

export function PickerPopover({ anchor, open, onClose, align = "start", label, children }: { anchor: RefObject<HTMLElement | null>; open: boolean; onClose: () => void; align?: "start" | "end"; label: string; children: ReactNode }) {
  const panelRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  useLayoutEffect(() => {
    if (!open) {
      setPos(null);
      return;
    }
    const place = () => {
      const el = anchor.current;
      const rect = el?.getBoundingClientRect();
      const panel = panelRef.current;
      if (!el || !rect || !panel) return;
      const rtl = getComputedStyle(el).direction === "rtl";
      const w = panel.offsetWidth;
      const h = panel.offsetHeight;
      const atEnd = (align === "end") !== rtl;
      let left = atEnd ? rect.right - w : rect.left;
      left = Math.max(8, Math.min(left, window.innerWidth - w - 8));
      let top = rect.bottom + 6;
      if (top + h > window.innerHeight - 8 && rect.top - h - 6 >= 8) top = rect.top - h - 6;
      setPos({ top, left });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    const ro = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(place);
    if (panelRef.current) ro?.observe(panelRef.current);
    return () => {
      ro?.disconnect();
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, anchor, align]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (anchor.current?.contains(t) || panelRef.current?.contains(t)) return;
      onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose();
        anchor.current?.querySelector<HTMLElement>("button")?.focus();
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open, onClose, anchor]);

  if (!open || typeof document === "undefined") return null;
  const dir = anchor.current ? getComputedStyle(anchor.current).direction : undefined;
  return createPortal(
    <div
      ref={panelRef}
      role="dialog"
      aria-label={label}
      dir={dir}
      style={{ top: pos?.top ?? -9999, left: pos?.left ?? -9999 }}
      className="animate-dropdown-in fixed z-[60] max-h-[calc(100vh-1rem)] max-w-[calc(100vw-1rem)] overflow-auto rounded-xl border border-border bg-surface-card shadow-elevated"
    >
      {children}
    </div>,
    document.body,
  );
}
