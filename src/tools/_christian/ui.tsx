"use client";
// Small pieces shared by the christian pack: a note line, a liturgical colour chip, a big date readout,
// locale data loading from public/data/christian/ and the "add to calendar" buttons.
import { useEffect, useState, type ReactNode } from "react";
import { CalendarPlus, Download } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { cn } from "@/lib/utils";
import { download } from "../kit";
import { ICS_MIME, googleCalendarUrl, toIcs, type IcsEvent } from "../_faith/events";

export function Note({ icon, children }: { icon?: ReactNode; children: ReactNode }) {
  return (
    <p className="flex items-start gap-2 rounded-xl border border-border bg-surface-section p-3 text-[13px] text-text-secondary">
      {icon && <span className="mt-0.5 shrink-0 text-brand-primary">{icon}</span>}
      <span>{children}</span>
    </p>
  );
}

/** Fixed swatches for liturgical colours (they are content, not UI chrome). */
export const LIT_COLOR: Record<string, string> = {
  white: "#f5f3ea",
  red: "#c62828",
  green: "#2e7d32",
  violet: "#6a1b9a",
  rose: "#e48aa8",
  black: "#212121",
};

export function ColorChip({ color, label, className }: { color: string; label: string; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-sm text-text-secondary", className)}>
      <span aria-hidden="true" className="inline-block h-3.5 w-3.5 rounded-full border border-border" style={{ background: LIT_COLOR[color] ?? color }} />
      {label}
    </span>
  );
}

/** A large headline result: a small label, the value, and an optional line under it. */
export function BigResult({ label, value, sub, action }: { label: ReactNode; value: ReactNode; sub?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0" aria-live="polite">
        <p className="text-xs text-text-tertiary">{label}</p>
        <p className="text-2xl font-semibold text-text-primary sm:text-3xl">{value}</p>
        {sub && <p className="mt-0.5 text-sm text-text-secondary">{sub}</p>}
      </div>
      {action}
    </div>
  );
}

const jsonCache = new Map<string, Promise<unknown>>();
/** Fetch a same-origin JSON file once per page view. */
export function loadJson<T>(url: string): Promise<T> {
  let p = jsonCache.get(url);
  if (!p) {
    p = fetch(url).then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    });
    p.catch(() => jsonCache.delete(url));
    jsonCache.set(url, p);
  }
  return p as Promise<T>;
}

/** React hook for loadJson. `url` null loads nothing. */
export function useJson<T>(url: string | null) {
  const [s, set] = useState<{ data: T | null; error: string; loading: boolean }>({ data: null, error: "", loading: !!url });
  useEffect(() => {
    if (!url) return set({ data: null, error: "", loading: false });
    let alive = true;
    set((x) => ({ ...x, loading: true, error: "" }));
    loadJson<T>(url).then(
      (data) => alive && set({ data, error: "", loading: false }),
      (e: Error) => alive && set({ data: null, error: e.message, loading: false }),
    );
    return () => {
      alive = false;
    };
  }, [url]);
  return s;
}

/** Locale data under public/data/christian/<name>/<lang>.json, falling back to en.json. */
export function useLocaleData<T>(name: string, lang: string) {
  const [s, set] = useState<{ data: T | null; error: string }>({ data: null, error: "" });
  useEffect(() => {
    let alive = true;
    const l = lang.slice(0, 2);
    const en = `/data/christian/${name}/en.json`;
    (l === "en" ? loadJson<T>(en) : loadJson<T>(`/data/christian/${name}/${l}.json`).catch(() => loadJson<T>(en))).then(
      (data) => alive && set({ data, error: "" }),
      (e: Error) => alive && set({ data: null, error: e.message }),
    );
    return () => {
      alive = false;
    };
  }, [name, lang]);
  return s;
}

/** ".ics" download and "Google Calendar" link for a list of events (Google gets only the first). */
export function CalendarButtons({ events, filename, calName, icsLabel, googleLabel, size = "sm" }: { events: IcsEvent[]; filename: string; calName: string; icsLabel: string; googleLabel?: string; size?: "sm" | "md" }) {
  if (!events.length) return null;
  return (
    <div className="flex flex-wrap gap-2">
      <Button type="button" size={size} variant="secondary" onClick={() => download(toIcs(events, calName), filename, ICS_MIME)}>
        <Download size={15} aria-hidden="true" />
        {icsLabel}
      </Button>
      {googleLabel && events.length === 1 && (
        <a href={googleCalendarUrl(events[0])} target="_blank" rel="noopener noreferrer" className="inline-flex h-8 items-center gap-1.5 rounded-xl border border-border px-3 text-sm text-text-primary hover:bg-surface-section">
          <CalendarPlus size={15} aria-hidden="true" />
          {googleLabel}
        </a>
      )}
    </div>
  );
}

/** Read and write a small JSON value in localStorage (wrapped: storage can be blocked). */
export function useStored<T>(key: string, initial: T) {
  const [v, setV] = useState<T>(initial);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw !== null) setV(JSON.parse(raw) as T);
    } catch {
      /* blocked */
    }
  }, [key]);
  const set = (next: T | ((p: T) => T)) =>
    setV((p) => {
      const n = typeof next === "function" ? (next as (p: T) => T)(p) : next;
      try {
        localStorage.setItem(key, JSON.stringify(n));
      } catch {
        /* blocked */
      }
      return n;
    });
  return [v, set] as const;
}
