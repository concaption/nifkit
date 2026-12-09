"use client";
// Settings mirrored into the URL hash (#shade=normals&grid=0), so a copied link reopens the same view. The hash is
// used (not the query) because it never reaches a server and never triggers navigation.
import { useCallback, useEffect, useRef, useState } from "react";

type Val = string | number | boolean;

function parse(raw: string, sample: Val): Val | undefined {
  if (typeof sample === "number") {
    const n = Number(raw);
    return raw.trim() !== "" && Number.isFinite(n) ? n : undefined;
  }
  if (typeof sample === "boolean") return raw === "1" || raw === "true" ? true : raw === "0" || raw === "false" ? false : undefined;
  return raw.slice(0, 2000);
}

/**
 * State backed by the location hash. Keys equal to their default are left out. `allowed` limits string values per key.
 * Returns [state, patch(partial), reset()].
 */
export function useHashState<T extends Record<string, Val>>(defaults: T, allowed: Partial<Record<keyof T, readonly string[]>> = {}) {
  const [state, setState] = useState<T>(defaults);
  const ready = useRef(false);
  const def = useRef(defaults);
  const ok = useRef(allowed);

  useEffect(() => {
    const h = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const next = { ...def.current };
    for (const k of Object.keys(next) as (keyof T)[]) {
      const raw = h.get(k as string);
      if (raw == null) continue;
      const v = parse(raw, def.current[k]);
      if (v === undefined) continue;
      const list = ok.current[k];
      if (list && typeof v === "string" && !list.includes(v)) continue;
      next[k] = v as T[keyof T];
    }
    setState(next);
    ready.current = true;
  }, []);

  useEffect(() => {
    if (!ready.current) return;
    const id = setTimeout(() => {
      const h = new URLSearchParams(window.location.hash.replace(/^#/, ""));
      for (const k of Object.keys(def.current)) {
        const v = state[k as keyof T];
        if (v === def.current[k as keyof T]) h.delete(k);
        else h.set(k, typeof v === "boolean" ? (v ? "1" : "0") : String(v));
      }
      const s = h.toString();
      const url = window.location.pathname + window.location.search + (s ? "#" + s : "");
      if (url !== window.location.pathname + window.location.search + window.location.hash) window.history.replaceState(window.history.state, "", url);
    }, 250);
    return () => clearTimeout(id);
  }, [state]);

  const patch = useCallback((p: Partial<T>) => setState((s) => ({ ...s, ...p })), []);
  const reset = useCallback(() => setState(def.current), []);
  return [state, patch, reset] as const;
}
