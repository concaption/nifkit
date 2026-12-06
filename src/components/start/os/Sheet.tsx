"use client";
// Overlay for the Start page launcher surfaces: the app drawer (full screen), the widget gallery (large centred
// card, a bottom sheet on phones) and the tool panel (end-edge side panel). Escape and the backdrop close it,
// Tab stays inside, focus goes to [data-autofocus] (or the panel) and back to the opener on close.
import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),textarea:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])';

export default function Sheet({ open, onClose, label, kind, children, className }: { open: boolean; onClose: () => void; label: string; kind: "full" | "center" | "side"; children: ReactNode; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) {
        e.preventDefault();
        close.current();
      } else if (e.key === "Tab" && box.current) {
        const els = [...box.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null || el === document.activeElement);
        if (!els.length) return;
        const first = els[0];
        const last = els[els.length - 1];
        if (e.shiftKey && (document.activeElement === first || !box.current.contains(document.activeElement))) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    requestAnimationFrame(() => {
      if (box.current?.contains(document.activeElement)) return;
      (box.current?.querySelector<HTMLElement>("[data-autofocus], input") ?? box.current)?.focus({ preventScroll: true });
    });
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
      opener?.focus?.({ preventScroll: true });
    };
  }, [open]);
  if (!open) return null;
  return createPortal(
    <div
      className={cn(
        "animate-fade-in fixed inset-0 z-50 flex",
        kind === "full" ? "bg-surface-page/80 backdrop-blur-xl" : "bg-black/40 backdrop-blur-[2px]",
        kind === "center" && "items-end justify-center sm:items-center sm:p-6",
        kind === "side" && "items-end justify-center sm:items-stretch sm:justify-end",
      )}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        className={cn(
          "animate-pop-in flex min-h-0 w-full flex-col overflow-hidden outline-none",
          kind === "full" && "h-full",
          kind === "center" && "max-h-[92dvh] rounded-t-2xl border border-border bg-surface-card shadow-2xl sm:h-[min(760px,90dvh)] sm:max-w-4xl sm:rounded-2xl",
          kind === "side" && "max-h-[94dvh] rounded-t-2xl border border-border bg-surface-card shadow-2xl sm:max-h-none sm:w-[min(760px,100vw)] sm:rounded-none sm:border-y-0 sm:border-e-0",
          className,
        )}
      >
        {children}
      </div>
    </div>,
    document.body,
  );
}
