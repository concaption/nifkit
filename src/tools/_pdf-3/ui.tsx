"use client";
// Settings sidebar pieces shared by the pdf-3 tools.
import type { ReactNode } from "react";
import { RotateCcw } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { SwitchTrack } from "@/components/ui/Switch";

/** Sticky settings panel (sidebar on desktop, below the result on phones) with a Reset button when changed. */
export function SettingsPanel({ title, reset, changed, onReset, children, footer }: { title: string; reset: string; changed: boolean; onReset: () => void; children: ReactNode; footer?: ReactNode }) {
  return (
    <aside aria-label={title} className="panel space-y-5 lg:sticky lg:top-20">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-text-primary">{title}</h2>
        {changed && (
          <Button type="button" size="sm" variant="ghost" className="gap-1.5" onClick={onReset}>
            <RotateCcw size={14} aria-hidden="true" />
            {reset}
          </Button>
        )}
      </div>
      {children}
      {footer && <p className="text-xs text-text-tertiary">{footer}</p>}
    </aside>
  );
}

export function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="min-w-0 space-y-3 border-t border-border pt-4 first-of-type:border-0 first-of-type:pt-0">
      <legend className="sr-only">{title}</legend>
      <div className="text-xs font-semibold uppercase tracking-wide text-text-tertiary" aria-hidden="true">
        {title}
      </div>
      {children}
    </fieldset>
  );
}

/** A whole-row switch: label and help text on one side, the switch on the other; the row is the button. */
export function Toggle({ label, hint, v, set }: { label: string; hint?: string; v: boolean; set: (v: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={v} onClick={() => set(!v)} className="group flex w-full items-start justify-between gap-3 rounded-lg text-start focus-visible:outline-none touch:min-h-11">
      <span className="min-w-0">
        <span className="block text-sm text-text-primary">{label}</span>
        {hint && <span className="mt-0.5 block text-xs text-text-tertiary">{hint}</span>}
      </span>
      <SwitchTrack checked={v} className="mt-0.5" />
    </button>
  );
}

/** Small info note. */
export function Note({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <p className="flex items-start gap-2 rounded-xl border border-border bg-surface-section p-3 text-[13px] text-text-secondary">
      <span className="mt-0.5 shrink-0 text-brand-primary">{icon}</span>
      <span>{children}</span>
    </p>
  );
}
