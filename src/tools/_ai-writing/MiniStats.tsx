"use client";
// Compact stat strip: one card, many label/value pairs. Keeps counters above the fold on phones,
// where a grid of full StatCards would push the text box off screen.
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const AUTO: Record<number, string> = { 1: "grid-cols-1", 2: "grid-cols-2", 3: "grid-cols-3", 4: "grid-cols-2 sm:grid-cols-4" };

export function MiniStats({ items, className }: { items: [ReactNode, ReactNode, ReactNode?][]; className?: string }) {
  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-surface-card shadow-card">
      {/* Cells draw their own end/bottom borders; the -1px margins hide the outer ones under the card edge. */}
      <dl aria-live="polite" className={cn("-mb-px -me-px grid", AUTO[items.length] ?? "grid-cols-3 sm:grid-cols-4", className)}>
        {items.map(([label, value, hint], i) => (
          <div key={i} className="min-w-0 border-b border-e border-border px-3 py-2.5 sm:px-4 sm:py-3">
            <dt className="truncate text-xs text-text-secondary">{label}</dt>
            <dd className="mt-0.5 truncate text-lg font-semibold tabular-nums leading-7 text-text-primary sm:text-xl" title={typeof value === "string" ? value : undefined}>
              <span dir="ltr">{value}</span>
              {hint && <span className="ms-1 text-xs font-normal text-text-tertiary">{hint}</span>}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
