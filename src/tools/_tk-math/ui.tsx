"use client";
// UI shared by the tk-math pack: a numbered "show the steps" panel with copy, and a row of example chips.
import type { ReactNode } from "react";
import { ChipGroup, CopyButton, type Common } from "../kit";

export type StepLine = { title: ReactNode; math?: string; note?: ReactNode; depth?: number };

/** Worked steps, one per line. `copy` is the plain-text version for the copy button. */
export function Steps({ title, steps, copy, c }: { title: ReactNode; steps: StepLine[]; copy: string; c: Common }) {
  if (!steps.length) return null;
  return (
    <section className="panel space-y-3" aria-label={typeof title === "string" ? title : undefined}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-text-primary">{title}</h2>
        <CopyButton text={copy} c={c} />
      </div>
      <ol className="space-y-2.5 text-sm">
        {steps.map((s, i) => (
          <li key={i} className="flex gap-3" style={s.depth ? { paddingInlineStart: `${Math.min(s.depth, 6) * 14}px` } : undefined}>
            <span className="mt-0.5 flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-surface-section px-1 text-[11px] font-medium tabular-nums text-text-secondary">{i + 1}</span>
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="text-text-primary">{s.title}</div>
              {s.math && (
                <div className="overflow-x-auto font-mono text-[13px] text-text-secondary [overflow-wrap:anywhere]" dir="ltr">
                  {s.math}
                </div>
              )}
              {s.note && <div className="text-xs text-text-tertiary">{s.note}</div>}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Plain text of steps for copying. */
export function stepsText(steps: { title: string; math?: string }[]) {
  return steps.map((s, i) => `${i + 1}. ${s.title}${s.math ? `\n   ${s.math}` : ""}`).join("\n");
}

/** Quick-pick sample values. */
export function Examples({ label, items, onPick }: { label: string; items: string[]; onPick: (v: string) => void }) {
  return <ChipGroup size="sm" label={label} showLabel="inline" onPick={onPick} options={items.map((v) => ({ value: v, label: v, dir: "ltr" as const }))} />;
}
