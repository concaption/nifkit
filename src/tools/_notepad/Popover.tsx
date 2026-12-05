"use client";
// A small panel under a toolbar button (end-aligned). On phones it is a bottom sheet without a backdrop, so the note
// stays visible while you change its look. Closes on outside click, Esc, or when `open` turns false.
import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

export function Popover({ open, onClose, label, children, className }: { open: boolean; onClose: () => void; label: string; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      const el = ref.current;
      if (el && !el.contains(e.target as Node) && !(e.target as Element).closest?.("[data-popover-anchor]")) onClose();
    };
    const key = (e: KeyboardEvent) => e.key === "Escape" && (e.stopPropagation(), onClose());
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("keydown", key, true);
    };
  }, [open, onClose]);
  if (!open) return null;
  // Phones: portal to <body>, since an animated (transformed) ancestor would trap the fixed bottom sheet.
  const phone = window.matchMedia("(max-width: 639px)").matches;
  const panel = (
    <div
      ref={ref}
      role="dialog"
      aria-label={label}
      className={cn(
        "z-50 border border-border bg-surface-card shadow-elevated",
        "max-sm:animate-sheet-in max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:max-h-[70dvh] max-sm:overflow-y-auto max-sm:rounded-t-2xl max-sm:pb-[env(safe-area-inset-bottom)]",
        "sm:animate-dropdown-in sm:absolute sm:end-0 sm:top-full sm:mt-2 sm:rounded-xl",
        className,
      )}
    >
      <span aria-hidden="true" className="mx-auto mt-2 block h-1 w-10 rounded-full bg-border sm:hidden" />
      {children}
    </div>
  );
  return phone ? createPortal(panel, document.body) : panel;
}
