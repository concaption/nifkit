"use client";
import { type ReactNode } from "react";
import { ColorField as KitColorField, MoreToggle } from "../kit";

/** Labelled colour swatch (kit ColorField, swatch only). */
export function ColorField({ label, value, onChange, disabled }: { label: string; value: string; onChange: (v: string) => void; disabled?: boolean }) {
  return <KitColorField label={label} value={value} onChange={onChange} disabled={disabled} hideHex />;
}

/** Flexible-width wrapper for sliders inside wrapping rows. */
export function Grow({ children, w = "min-w-44" }: { children: ReactNode; w?: string }) {
  return <div className={`${w} flex-1`}>{children}</div>;
}

/** Small section heading inside a panel. */
export function Section({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <div className="space-y-3">
      <h3 className="text-sm font-semibold text-text-primary">{title}</h3>
      {children}
    </div>
  );
}

/** "More options" / "Fewer options" toggle for rarely used settings. */
export function MoreBtn({ open, set, t }: { open: boolean; set: (v: boolean) => void; t: Record<string, string> }) {
  return (
    <MoreToggle open={open} onToggle={set} more={t.moreOptions} fewer={t.fewerOptions} />
  );
}
