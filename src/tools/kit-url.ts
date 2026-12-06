"use client";
// Shared URL state for tools: a few typed values mirrored into the query string, so the page link
// reopens the same setup (a named coin, a timer preset, a mortgage quote). Re-exported from ./kit.
import { useEffect, useState } from "react";

/** One query parameter bound to a piece of tool state. */
export type UrlField<T> = {
  /** Current value (written to the URL). */
  value: T;
  /** Called once after mount with the parsed URL value. Leave out for a write-only field (the tool reads it some other way). */
  set?: (v: T) => void;
  /** Value that is left out of the URL (compared after `format`). */
  default?: T;
  /** Raw parameter to value; return null or undefined to ignore it. Default: by the type of `default` (or `value`): string (cut to `maxLen`), finite number, boolean ("1"/"true"/"0"/"false"). */
  parse?: (raw: string) => T | null | undefined;
  /** Value to parameter text; null or "" removes the parameter. Default: String(v), booleans as "1"/"0", null/undefined removed. */
  format?: (v: T) => string | null | undefined;
  /** Longest string accepted by the default string parser (default 200). */
  maxLen?: number;
  /** Once the parameter is in the URL, keep writing it even when it equals `default`. */
  sticky?: boolean;
};

export type UrlStateOptions = {
  /** Milliseconds to wait after the last change before history.replaceState (default 250). */
  debounce?: number;
  /** False stops writing (reading still happens once). */
  enabled?: boolean;
};

const defaultFormat = (v: unknown): string | null => {
  if (v == null) return null;
  if (typeof v === "boolean") return v ? "1" : "0";
  return String(v);
};

function defaultParse(raw: string, sample: unknown, maxLen: number): unknown {
  if (typeof sample === "number") {
    const n = Number(raw);
    return raw.trim() !== "" && Number.isFinite(n) ? n : undefined;
  }
  if (typeof sample === "boolean") {
    const x = raw.toLowerCase();
    return x === "1" || x === "true" ? true : x === "0" || x === "false" ? false : undefined;
  }
  return raw.slice(0, maxLen);
}

/**
 * Two-way link between tool state and the query string.
 *
 * - Reads every field with a `set` once after mount (never during render, so the static export
 *   hydrates cleanly), then calls `set` with the parsed value.
 * - Writes with `window.history.replaceState` (no new history entries, no Next navigation),
 *   debounced, starting from the render that carries the parsed values.
 * - Values equal to their default, null or "" are left out. Parameters it does not own and the
 *   `#hash` are kept, so several hooks (or a tool's own hash state) can share one URL.
 *
 * Returns `ready`: false until the URL has been read, so a tool can wait for it (for example to
 * draw a first result from the URL's range).
 *
 * Uses `window.history` explicitly: a tool state variable named `history` would shadow the global.
 */
export function useUrlState<T extends Record<string, unknown>>(fields: { [K in keyof T]: UrlField<T[K]> }, { debounce = 250, enabled = true }: UrlStateOptions = {}): boolean {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    for (const [k, f] of Object.entries(fields) as [string, UrlField<unknown>][]) {
      if (!f.set) continue;
      const raw = q.get(k);
      if (raw == null) continue;
      const v = f.parse ? f.parse(raw) : defaultParse(raw, f.default !== undefined ? f.default : f.value, f.maxLen ?? 200);
      if (v !== undefined && v !== null) f.set(v);
    }
    setReady(true);
    // Read once, on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const entries = (Object.entries(fields) as [string, UrlField<unknown>][]).map(([k, f]) => {
    const fmt = f.format ?? defaultFormat;
    const s = fmt(f.value);
    const def = f.default !== undefined ? fmt(f.default) : null;
    return [k, s == null || s === "" ? null : s, def ?? null, !!f.sticky] as const;
  });
  const sig = JSON.stringify(entries);

  useEffect(() => {
    if (!ready || !enabled) return;
    const id = window.setTimeout(() => {
      const loc = window.location;
      const q = new URLSearchParams(loc.search);
      for (const [k, s, def, sticky] of entries) {
        if (s == null || (s === def && !(sticky && q.has(k)))) q.delete(k);
        else q.set(k, s);
      }
      const qs = q.toString();
      const next = loc.pathname + (qs ? `?${qs}` : "") + loc.hash;
      if (next !== loc.pathname + loc.search + loc.hash) window.history.replaceState(window.history.state, "", next);
    }, debounce);
    return () => window.clearTimeout(id);
    // `entries` is captured fresh with each `sig`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, ready, enabled, debounce]);

  return ready;
}
