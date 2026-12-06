"use client";
// Use-case presets (2026-12-06, presets pass): a labelled chip row above a tool's input that applies a bundle of
// settings in one click ("Email", "Website", "X post 280"), plus optional "Use cases" cards lower on the page.
// Re-exported from ./kit.
//
//   const presets = usePresets(
//     [{ id: "email", label: t.presetEmail, hint: t.presetEmailHint, values: { quality: 70, maxW: 1600 } }, ...],
//     { quality: [quality, setQuality], maxW: [maxW, setMaxW] },
//   );
//   <Presets ctl={presets} c={c} />          // above the input
//   <PresetCards ctl={presets} c={c} />      // optional, lower on the page
//
// - A preset is active while every value it sets still matches the tool's state, so changing a setting by hand
//   clears it (and changing it back shows it again). Nothing is active on arrival unless the URL asked for one.
// - `?preset=<id>` applies a preset on load (links, home "Start from a task" cards). The active id is written back
//   to the URL and removed once the user leaves the preset, so a copied link reopens the same setup.
import { useCallback, useId, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { ChipGroup } from "./kit-chips";
import { useUrlState } from "./kit-url";

export type Preset<S> = {
  /** URL id (`?preset=<id>`): lowercase letters, digits and hyphens. Keep it stable, home cards link to it. */
  id: string;
  /** Chip text: short, a use case not a setting ("Email", "X post", "Print"). */
  label: string;
  /** One line for the Use cases card and the chip tooltip ("Under 1 MB, sharp on screens"). */
  hint?: string;
  /** Settings this preset applies. Every key must be a key of the bindings. */
  values: Partial<S>;
  /** Extra one-off action after the values are set (switch a tab, load sample text). Not part of the match. */
  run?: () => void;
};

/** Tool state bound to presets: `{ quality: [quality, setQuality], ... }`. Setters must not depend on each other. */
export type PresetBindings<S> = { [K in keyof S]: readonly [S[K], (v: S[K]) => void] };

export type PresetsCtl = {
  items: { id: string; label: string; hint?: string }[];
  /** Id of the preset whose values the tool currently shows, or null. */
  active: string | null;
  /** Apply a preset by id (unknown ids are ignored). */
  pick: (id: string) => void;
  /** DOM id of the chip row, so the cards can scroll back to it. */
  rowId: string;
};

function same(a: unknown, b: unknown) {
  if (Object.is(a, b)) return true;
  if (a && b && typeof a === "object" && typeof b === "object") return JSON.stringify(a) === JSON.stringify(b);
  return false;
}

export type UsePresetsOptions = {
  /** Read and write `?<param>=<id>` (default true). */
  url?: boolean;
  /** Query parameter name (default "preset"). */
  param?: string;
  /** Called after a preset was applied (by a chip, a card or the URL). */
  onPick?: (id: string) => void;
};

export function usePresets<S extends Record<string, unknown>>(presets: readonly Preset<NoInfer<S>>[], fields: PresetBindings<S>, { url = true, param = "preset", onPick }: UsePresetsOptions = {}): PresetsCtl {
  const [picked, setPicked] = useState<string | null>(null);
  const rowId = useId();

  const matches = (p: Preset<S>) => (Object.keys(p.values) as (keyof S)[]).every((k) => fields[k] !== undefined && same(fields[k][0], p.values[k]));

  const pick = useCallback(
    (id: string) => {
      const p = presets.find((x) => x.id === id);
      if (!p) return;
      for (const k of Object.keys(p.values) as (keyof S)[]) {
        const b = fields[k];
        if (b) b[1](p.values[k] as S[keyof S]);
      }
      p.run?.();
      setPicked(id);
      onPick?.(id);
    },
    // Setters from useState are stable; presets and fields are rebuilt each render, so read the latest.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [presets, fields, onPick],
  );

  const cur = picked ? presets.find((p) => p.id === picked) : undefined;
  const active = cur && matches(cur) ? cur.id : null;

  useUrlState({ [param]: { value: active ?? "", default: "", maxLen: 40, set: url ? (id: string) => pick(id.toLowerCase()) : undefined } }, { enabled: url });

  return { items: presets.map(({ id, label, hint }) => ({ id, label, hint })), active, pick, rowId };
}

/** The chip row: small "Presets" label, then one chip per preset; the active one is highlighted. */
export function Presets({ ctl, c, label, className }: { ctl: PresetsCtl; c?: Record<string, string>; label?: string; className?: string }) {
  if (!ctl.items.length) return null;
  return (
    <div id={ctl.rowId} className={cn("scroll-mt-24", className)}>
      <ChipGroup label={label ?? c?.presets ?? "Presets"} showLabel="inline" value={ctl.active} onChange={ctl.pick} options={ctl.items.map((p) => ({ value: p.id, label: p.label, title: p.hint }))} />
    </div>
  );
}

/** "Use cases" cards: one line each, a click applies the preset and scrolls back to the chip row. */
export function PresetCards({ ctl, c, title, intro, className }: { ctl: PresetsCtl; c?: Record<string, string>; title?: ReactNode; intro?: ReactNode; className?: string }) {
  const items = ctl.items.filter((p) => p.hint);
  if (!items.length) return null;
  function go(id: string) {
    ctl.pick(id);
    const el = document.getElementById(ctl.rowId);
    if (!el) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "nearest" });
  }
  return (
    <section className={cn("space-y-3", className)} aria-label={typeof title === "string" ? title : (c?.useCases ?? "Use cases")}>
      <div>
        <h2 className="text-sm font-semibold text-text-primary">{title ?? c?.useCases ?? "Use cases"}</h2>
        <p className="text-[13px] text-text-secondary">{intro ?? c?.useCasesSub ?? "One click to the right settings."}</p>
      </div>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {items.map((p) => {
          const on = ctl.active === p.id;
          return (
            <button
              key={p.id}
              type="button"
              aria-pressed={on}
              onClick={() => go(p.id)}
              className={cn(
                "flex min-h-11 flex-col items-start gap-0.5 rounded-xl border px-3.5 py-2.5 text-start shadow-xs transition-colors duration-150 focus-visible:shadow-focus focus-visible:outline-none",
                on ? "border-brand-primary/40 bg-brand-primary/10" : "border-border bg-surface-card hover:border-border-hover",
              )}
            >
              <span className={cn("text-sm font-medium", on ? "text-brand-primary-ink dark:text-brand-primary" : "text-text-primary")}>{p.label}</span>
              <span className="text-[13px] leading-5 text-text-secondary">{p.hint}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
