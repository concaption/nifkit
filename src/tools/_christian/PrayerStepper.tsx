"use client";
// A step-by-step prayer guide shared by the rosary and the Divine Mercy chaplet: one prayer at a time, a row
// of beads showing where you are, previous/next buttons (also arrow keys, Space and Enter), a jump to each
// group (decade), and the prayer text in a chosen prayer language. The position is remembered per tool.
import { useEffect, useRef, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, RotateCcw } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import { fmt } from "../kit";
import { num } from "../_faith/format";
import { prayer, type PrayerId, type PrayerLang } from "./prayers";

export type Step = {
  /** Prayer to say, or null for an announcement only (e.g. a mystery). */
  prayer: PrayerId | null;
  /** Group (decade) index, -1 for the opening and 99 for the closing. */
  group: number;
  /** "of n" counter inside a run of the same prayer, e.g. Hail Mary 4 of 10. */
  i?: number;
  n?: number;
  /** Optional heading shown above the prayer (mystery name, intention). */
  heading?: string;
  /** Optional line under the heading (scripture reference, fruit). */
  sub?: string;
  /** Big bead (Our Father, Eternal Father) vs small bead. */
  big?: boolean;
};

export type StepperTx = { prev: string; next: string; restart: string; stepOf: string; countOf: string; done: string; keys: string };

export function PrayerStepper({ steps, pos, setPos, plang, lang, tx, groups, aside }: { steps: Step[]; pos: number; setPos: (n: number) => void; plang: PrayerLang; lang: string; tx: StepperTx; groups?: { label: string; first: number }[]; aside?: ReactNode }) {
  const p = Math.min(Math.max(pos, 0), steps.length - 1);
  const s = steps[p];
  const pr = s.prayer ? prayer(s.prayer, plang) : null;
  const box = useRef<HTMLDivElement>(null);
  const go = (n: number) => setPos(Math.min(Math.max(n, 0), steps.length - 1));

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const rtl = getComputedStyle(el).direction === "rtl";
      if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
        e.preventDefault();
        go(p + ((e.key === "ArrowRight") !== rtl ? 1 : -1));
      } else if ((e.key === " " || e.key === "Enter") && e.target === el) {
        e.preventDefault();
        go(p + 1);
      }
    };
    el.addEventListener("keydown", onKey);
    return () => el.removeEventListener("keydown", onKey);
  });

  const group = steps.filter((x) => x.group === s.group);
  const gFirst = steps.findIndex((x) => x.group === s.group);

  return (
    <div className="space-y-3">
      {groups && (
        <div className="flex flex-wrap gap-1.5" role="group">
          {groups.map((g, k) => {
            const active = steps[g.first]?.group === s.group;
            return (
              <button key={k} type="button" onClick={() => go(g.first)} aria-current={active ? "step" : undefined} className={cn("rounded-full border px-3 py-1 text-xs", active ? "border-brand-primary bg-brand-primary/10 text-text-primary" : "border-border text-text-secondary hover:bg-surface-section")}>
                {g.label}
              </button>
            );
          })}
        </div>
      )}

      <div ref={box} tabIndex={0} className="panel space-y-4 outline-none focus-visible:ring-2 focus-visible:ring-brand-primary" aria-roledescription="prayer guide" aria-keyshortcuts="ArrowLeft ArrowRight Space">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-text-tertiary">
          <span>{fmt(tx.stepOf, { n: num(p + 1, lang), total: num(steps.length, lang) })}</span>
          {s.n && s.n > 1 ? <span>{fmt(tx.countOf, { i: num(s.i ?? 1, lang), n: num(s.n, lang) })}</span> : null}
        </div>
        {s.heading && (
          <div>
            <h2 className="text-lg font-semibold text-text-primary">{s.heading}</h2>
            {s.sub && <p className="text-sm text-text-secondary">{s.sub}</p>}
          </div>
        )}
        {pr && (
          <div aria-live="polite">
            <p className="text-sm font-medium text-brand-primary">{pr.title}</p>
            <p lang={pr.lang} className="mt-1 whitespace-pre-line text-lg leading-relaxed text-text-primary">
              {pr.text}
            </p>
          </div>
        )}
        {p === steps.length - 1 && <p className="text-sm text-text-secondary">{tx.done}</p>}

        <div className="flex flex-wrap items-center gap-1" aria-hidden="true">
          {group.map((x, k) => (
            <span key={k} className={cn("inline-block rounded-full border", x.big ? "h-3.5 w-3.5" : "h-2.5 w-2.5", gFirst + k < p ? "border-brand-primary bg-brand-primary/60" : gFirst + k === p ? "border-brand-primary bg-brand-primary" : "border-border bg-surface-section")} />
          ))}
        </div>
        <div className="h-1 overflow-hidden rounded-full bg-surface-section" aria-hidden="true">
          <div className="h-full bg-brand-primary transition-[width]" style={{ width: `${((p + 1) / steps.length) * 100}%` }} />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="secondary" onClick={() => go(p - 1)} disabled={p === 0}>
            <ChevronLeft size={16} aria-hidden="true" className="rtl:rotate-180" />
            {tx.prev}
          </Button>
          <Button type="button" onClick={() => go(p + 1)} disabled={p === steps.length - 1} className="min-w-32">
            {tx.next}
            <ChevronRight size={16} aria-hidden="true" className="rtl:rotate-180" />
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={() => go(0)} className="ms-auto">
            <RotateCcw size={14} aria-hidden="true" />
            {tx.restart}
          </Button>
        </div>
        <p className="text-xs text-text-tertiary">{tx.keys}</p>
      </div>
      {aside}
    </div>
  );
}

/** Stepper strings from a tool's t. */
export const stepperTx = (t: Record<string, string>): StepperTx => ({ prev: t.prev, next: t.next, restart: t.restart, stepOf: t.stepOf, countOf: t.countOf, done: t.done, keys: t.keys });
