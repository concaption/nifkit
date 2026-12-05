"use client";
// A small dialog: a centred card from sm up, a bottom sheet on phones (same look as the feedback dialog).
// `side` turns it into a panel on the end edge (used by the Start page "Customize" sheet).
import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { CloseButton } from "@/components/ui/IconButton";
import { cn } from "@/lib/utils";

export default function Modal({
  open,
  onClose,
  title,
  closeLabel,
  children,
  footer,
  side = false,
  wide = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  closeLabel: string;
  children: ReactNode;
  footer?: ReactNode;
  side?: boolean;
  wide?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!open) return;
    opener.current = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    requestAnimationFrame(() => (box.current?.querySelector<HTMLElement>("input,textarea,[data-autofocus]") ?? box.current)?.focus());
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
      opener.current?.focus?.();
    };
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div
      className={cn("animate-fade-in fixed inset-0 z-50 flex bg-black/40 backdrop-blur-[2px]", side ? "items-end justify-center sm:items-stretch sm:justify-end" : "items-end justify-center sm:items-center sm:px-4")}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={cn(
          "animate-pop-in flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-2xl border border-border bg-surface-card shadow-2xl outline-none",
          side ? "sm:max-h-none sm:w-[400px] sm:rounded-none sm:border-y-0 sm:border-e-0" : cn("sm:rounded-2xl", wide ? "max-w-lg" : "max-w-md"),
        )}
      >
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3.5">
          <h2 className="text-[15px] font-semibold text-text-primary">{title}</h2>
          <CloseButton label={closeLabel} onClick={onClose} />
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">{children}</div>
        {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border px-5 py-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
