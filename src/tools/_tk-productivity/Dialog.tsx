"use client";
// A modal built on the native <dialog> (focus trap, Esc and the backdrop come from the browser).
import { useEffect, useRef, type ReactNode } from "react";
import { X } from "@/components/icons";
import { IconButton } from "@/components/ui/IconButton";

export function Dialog({ open, onClose, title, children, closeLabel, footer }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; closeLabel: string; footer?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    else if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onMouseDown={(e) => {
        if (e.target === ref.current) onClose();
      }}
      className="m-auto w-[min(34rem,calc(100vw-1.5rem))] max-h-[calc(100dvh-2rem)] overflow-visible rounded-2xl border border-border bg-surface-card p-0 text-text-primary shadow-elevated backdrop:bg-black/40"
    >
      {open && (
        <div className="flex max-h-[calc(100dvh-2rem)] flex-col">
          <div className="flex items-center gap-2 border-b border-border px-4 py-3">
            <h2 className="min-w-0 flex-1 truncate text-[15px] font-semibold">{title}</h2>
            <IconButton label={closeLabel} onClick={onClose}>
              <X />
            </IconButton>
          </div>
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">{children}</div>
          {footer && <div className="flex flex-wrap items-center gap-2 border-t border-border px-4 py-3">{footer}</div>}
        </div>
      )}
    </dialog>
  );
}

/** Colours for labels, notes and map branches. Fixed hues are fine here: they are the user's content. */
export const SWATCHES = [
  { id: "yellow", bg: "#fef3a0", ink: "#5c4a00", solid: "#eab308" },
  { id: "orange", bg: "#fed7aa", ink: "#7c2d12", solid: "#f97316" },
  { id: "red", bg: "#fecaca", ink: "#7f1d1d", solid: "#ef4444" },
  { id: "pink", bg: "#fbcfe8", ink: "#831843", solid: "#ec4899" },
  { id: "purple", bg: "#ddd6fe", ink: "#4c1d95", solid: "#8b5cf6" },
  { id: "blue", bg: "#bfdbfe", ink: "#1e3a8a", solid: "#3b82f6" },
  { id: "teal", bg: "#99f6e4", ink: "#134e4a", solid: "#14b8a6" },
  { id: "green", bg: "#bbf7d0", ink: "#14532d", solid: "#22c55e" },
  { id: "gray", bg: "#e5e7eb", ink: "#1f2937", solid: "#6b7280" },
] as const;
export type SwatchId = (typeof SWATCHES)[number]["id"];
export const swatch = (id: string | undefined) => SWATCHES.find((s) => s.id === id) ?? SWATCHES[0];

export function SwatchPicker({ value, onChange, label, names }: { value: string; onChange: (id: SwatchId) => void; label: string; names: Record<string, string> }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
      {SWATCHES.map((s) => (
        <button
          key={s.id}
          type="button"
          role="radio"
          aria-checked={value === s.id}
          aria-label={names[`c_${s.id}`] ?? s.id}
          title={names[`c_${s.id}`] ?? s.id}
          onClick={() => onChange(s.id)}
          className="grid h-7 w-7 place-items-center rounded-full border border-black/10 outline-none focus-visible:shadow-focus touch:h-9 touch:w-9"
          style={{ background: s.bg }}
        >
          {value === s.id && <span className="h-2.5 w-2.5 rounded-full" style={{ background: s.ink }} />}
        </button>
      ))}
    </div>
  );
}
