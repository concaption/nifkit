"use client";
// Settings sidebar pieces shared by the pdf-3 tools.
import type { ReactNode } from "react";
import { SwitchTrack } from "@/components/ui/Switch";
import { SettingsCard, SettingsGroup } from "../kit";

/** Sticky settings panel (sidebar on desktop, below the result on phones) with a Reset button when changed. Thin wrapper over the kit SettingsCard; the API stays for the many tools that import it. */
export function SettingsPanel({ title, reset, changed, onReset, children, footer }: { title: string; reset: string; changed: boolean; onReset: () => void; children: ReactNode; footer?: ReactNode }) {
  return (
    <SettingsCard title={title} resetLabel={reset} changed={changed} onReset={onReset} footer={footer}>
      {children}
    </SettingsCard>
  );
}

/** A titled group of settings (kit SettingsGroup). */
export function Group({ title, children }: { title: string; children: ReactNode }) {
  return <SettingsGroup label={title}>{children}</SettingsGroup>;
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
    <p className="subpanel flex items-start gap-2 text-[13px] text-text-secondary">
      <span className="mt-0.5 shrink-0 text-brand-primary">{icon}</span>
      <span>{children}</span>
    </p>
  );
}
