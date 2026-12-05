"use client";
import type { ReactNode } from "react";

/** Circular progress ring with content in the middle. `value` 0..1. */
export function Ring({ value, children, size = 280 }: { value: number; children: ReactNode; size?: number }) {
  const r = 46;
  const len = 2 * Math.PI * r;
  return (
    <div className="relative mx-auto aspect-square w-full" style={{ maxWidth: size }}>
      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden="true">
        <circle cx="50" cy="50" r={r} fill="none" strokeWidth="4" className="stroke-border" />
        <circle cx="50" cy="50" r={r} fill="none" strokeWidth="4" strokeLinecap="round" className="stroke-brand-primary transition-[stroke-dashoffset] duration-300" strokeDasharray={len} strokeDashoffset={len * (1 - Math.max(0, Math.min(1, value)))} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  );
}
