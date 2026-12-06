"use client";
// Shared bits for Start page widgets.
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { loadIndex } from "@/lib/palette";
import { prepareIndex, type PreparedIndex } from "@/lib/palette-index";
import type { Category } from "@/lib/tools";
import { cn } from "@/lib/utils";

export type Ui = Record<string, string>;

const PHONE_Q = "(max-width: 639px)";
/** True below the `sm` breakpoint, where Start widgets collapse to phone-sized summaries. False on the server. */
export function usePhone() {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(PHONE_Q);
      m.addEventListener("change", cb);
      return () => m.removeEventListener("change", cb);
    },
    () => window.matchMedia(PHONE_Q).matches,
    () => false,
  );
}
export type ToolRow = { slug: string; category: Category; name: string };

export const MUTED = "text-[13px] text-text-tertiary group-data-[img]/start:text-white/90 group-data-[img]/start:[text-shadow:0_1px_8px_rgb(0_0_0/0.5)]";
/** Card look for the focus widgets (matches the to-do card). */
export const CARD = "start-card rounded-2xl border border-border bg-surface-card/90 shadow-xs";

/** Quiet header buttons: no frame until hovered, light text over dark backgrounds. */
export const GHOST_BTN =
  "inline-flex h-9 items-center gap-1.5 rounded-xl px-2.5 text-[13px] font-medium text-text-secondary transition-colors hover:bg-surface-card/80 hover:text-text-primary hover:shadow-xs focus-visible:shadow-focus focus-visible:outline-none aria-expanded:bg-surface-card/80 aria-expanded:text-text-primary touch:h-11 group-data-[img]/start:text-white/85 group-data-[img]/start:[text-shadow:0_1px_8px_rgb(0_0_0/0.45)] group-data-[img]/start:hover:bg-black/25 group-data-[img]/start:hover:text-white group-data-[img]/start:aria-expanded:bg-black/25";
/** The search index, loaded once per page when something needs it. */
export function useIndex(locale: string, need: boolean) {
  const [ix, setIx] = useState<PreparedIndex | null>(null);
  // A failed fetch (offline blip, a busy server) used to leave tool icons as skeletons for good: retry with backoff.
  const [tries, setTries] = useState(0);
  useEffect(() => {
    if (!need || ix) return;
    let live = true;
    let timer = 0;
    loadIndex(locale)
      .then((i) => live && setIx(prepareIndex(i)))
      .catch(() => {
        if (live && tries < 5) timer = window.setTimeout(() => setTries((n) => n + 1), 1000 * 2 ** tries);
      });
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [need, ix, locale, tries]);
  return ix;
}

export function Label({ icon, children, action, className }: { icon: ReactNode; children: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("mb-2.5 flex items-center justify-between gap-2", className)}>
      <h2 className="flex min-w-0 items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wider text-text-tertiary group-data-[img]/start:text-white/90 group-data-[img]/start:[text-shadow:0_1px_8px_rgb(0_0_0/0.5)]">
        {icon}
        {children}
      </h2>
      {action && <div className="start-reveal flex shrink-0 items-center gap-1">{action}</div>}
    </div>
  );
}

/** Same as Label's action links. */
export const ACTION = "text-[12.5px] font-medium text-text-secondary hover:text-text-primary hover:underline group-data-[img]/start:text-white/90 group-data-[img]/start:[text-shadow:0_1px_8px_rgb(0_0_0/0.5)] group-data-[img]/start:hover:text-white";

/** Pull the keys that start with `prefix` out of the site strings, prefix removed. */
export function pick(ui: Ui, prefix: string): Ui {
  const out: Ui = {};
  for (const k in ui) if (k.startsWith(prefix)) out[k.slice(prefix.length)] = ui[k];
  return out;
}

/** Local "YYYY-MM-DD". */
export function todayKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Read and write a JSON value in localStorage, loaded after mount. */
export function useStored<T>(key: string, fallback: T, clean: (v: unknown) => T): [T, (v: T) => void, boolean] {
  const [v, setV] = useState<T>(fallback);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw != null) setV(clean(JSON.parse(raw)));
    } catch {}
    setReady(true);
    const on = (e: StorageEvent) => {
      if (e.key !== key) return;
      try {
        setV(e.newValue == null ? fallback : clean(JSON.parse(e.newValue)));
      } catch {}
    };
    window.addEventListener("storage", on);
    return () => window.removeEventListener("storage", on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const save = (next: T) => {
    setV(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {}
  };
  return [v, save, ready];
}
