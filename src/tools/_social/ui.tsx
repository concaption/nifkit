"use client";
import { useId, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { SlidersHorizontal } from "@/components/icons";
import { Field } from "../kit";

/** Labelled native colour picker styled with the `color-input` utility. */
export function ColorField({ label, value, onChange, disabled }: { label: string; value: string; onChange: (v: string) => void; disabled?: boolean }) {
  const id = useId();
  return (
    <Field label={label} htmlFor={id}>
      <input id={id} type="color" className="color-input w-16" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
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
    <Button type="button" size="sm" variant="ghost" className="gap-1.5" aria-expanded={open} onClick={() => set(!open)}>
      <SlidersHorizontal size={15} aria-hidden="true" />
      {open ? t.fewerOptions : t.moreOptions}
    </Button>
  );
}
