"use client";
// Shared pieces for the party-sc pack: prompt decks (drawn without repeats), a player list and a big prompt card.
import { useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { randInt, shuffle } from "../_random/rng";

/** Split a newline-separated string list from the strings file. */
export const lines = (s: string | undefined) =>
  (s ?? "")
    .split("\n")
    .map((x) => x.trim())
    .filter(Boolean);

/** Names typed one per line (or comma separated), trimmed, deduplicated in order. */
export function parsePlayers(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.split(/[\n,]/)) {
    const n = raw.trim();
    if (n && !out.includes(n)) out.push(n);
  }
  return out;
}

/**
 * A shuffled deck that never repeats a card until every card was seen. `key` changes (new category) reset it.
 * Returns the current card, a draw function, how many are left and the history of drawn cards.
 */
export function useDeck<T>(items: T[], key: string) {
  const order = useRef<number[]>([]);
  const lastKey = useRef("");
  const [card, setCard] = useState<T | null>(null);
  const [seen, setSeen] = useState(0);
  const [history, setHistory] = useState<T[]>([]);
  if (lastKey.current !== key) {
    lastKey.current = key;
    order.current = [];
  }
  const draw = useCallback(() => {
    if (!items.length) return null;
    if (!order.current.length) order.current = shuffle(items.map((_, i) => i));
    const i = order.current.pop()!;
    const next = items[i];
    setCard(next);
    setSeen((s) => s + 1);
    setHistory((h) => [next, ...h].slice(0, 50));
    return next;
  }, [items]);
  const reset = useCallback(() => {
    order.current = [];
    setCard(null);
    setSeen(0);
    setHistory([]);
  }, []);
  return { card, draw, reset, seen, left: order.current.length, history };
}

/** Pick a random element (crypto backed). */
export const pickOne = <T,>(xs: T[]): T | undefined => (xs.length ? xs[randInt(xs.length)] : undefined);

/** The large card that shows the current prompt. */
export function PromptCard({ eyebrow, children, tone = "brand", className }: { eyebrow?: ReactNode; children: ReactNode; tone?: "brand" | "success" | "error" | "plain"; className?: string }) {
  const tones = {
    brand: "border-brand-primary/30 bg-brand-primary-light/40",
    success: "border-semantic-success/40 bg-semantic-success/10",
    error: "border-semantic-error/40 bg-semantic-error/10",
    plain: "border-border bg-surface-card",
  };
  return (
    <div aria-live="polite" className={cn("rounded-2xl border px-5 py-8 text-center shadow-xs sm:px-8 sm:py-10", tones[tone], className)}>
      {eyebrow && <div className="mb-3 text-xs font-semibold uppercase tracking-wide text-text-secondary">{eyebrow}</div>}
      <div className="text-balance text-xl font-semibold leading-8 text-text-primary sm:text-2xl sm:leading-9" dir="auto">
        {children}
      </div>
    </div>
  );
}

/** Players textarea with a count. */
export function PlayersBox({ value, onChange, label, hint, rows = 4 }: { value: string; onChange: (s: string) => void; label: string; hint?: string; rows?: number }) {
  const n = useMemo(() => parsePlayers(value).length, [value]);
  return (
    <div className="min-w-0 flex-1 basis-56">
      <label className="label" htmlFor="party-players">
        {label} <span className="font-normal text-text-tertiary tabular-nums">({n})</span>
      </label>
      <textarea id="party-players" className="field resize-y" rows={rows} value={value} onChange={(e) => onChange(e.target.value)} dir="auto" spellCheck={false} />
      {hint && <p className="mt-1 text-xs text-text-tertiary">{hint}</p>}
    </div>
  );
}

/** Horizontal progress bar 0..1 with a label row. */
export function Meter({ label, value, display, tone = "brand" }: { label: ReactNode; value: number; display?: ReactNode; tone?: "brand" | "success" | "error" | "warning" }) {
  const bar = { brand: "bg-brand-primary", success: "bg-semantic-success", error: "bg-semantic-error", warning: "bg-semantic-warning" }[tone];
  const v = Math.max(0, Math.min(1, value));
  return (
    <div className="min-w-0">
      <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
        <span className="text-text-primary">{label}</span>
        <span className="tabular-nums text-text-secondary" dir="ltr">
          {display ?? `${Math.round(v * 100)}%`}
        </span>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-surface-section" role="presentation">
        <div className={cn("h-full rounded-full transition-[width] duration-300", bar)} style={{ width: `${v * 100}%` }} />
      </div>
    </div>
  );
}
