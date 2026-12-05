"use client";
// Tool settings remembered on this device (localStorage). Falls back to defaults when storage is
// blocked or holds an older shape. Returns [settings, update, reset, changedFromDefaults].
import { useCallback, useEffect, useState } from "react";

export function useStoredSettings<T extends Record<string, unknown>>(key: string, defaults: T) {
  const storageKey = `nifkit:settings:${key}`;
  const [s, setS] = useState<T>(defaults);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return;
      const saved = JSON.parse(raw) as Partial<T>;
      const next = { ...defaults };
      for (const k of Object.keys(defaults) as (keyof T)[]) if (k in saved && typeof saved[k] === typeof defaults[k]) next[k] = saved[k] as T[keyof T];
      setS(next);
    } catch {
      /* storage blocked or bad JSON */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey]);
  const save = (v: T) => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(v));
    } catch {
      /* ignore */
    }
  };
  const update = useCallback(
    (patch: Partial<T>) =>
      setS((cur) => {
        const v = { ...cur, ...patch };
        save(v);
        return v;
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [storageKey],
  );
  const reset = useCallback(() => {
    setS(defaults);
    try {
      localStorage.removeItem(storageKey);
    } catch {
      /* ignore */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey]);
  const changed = (Object.keys(defaults) as (keyof T)[]).some((k) => s[k] !== defaults[k]);
  return [s, update, reset, changed] as const;
}
