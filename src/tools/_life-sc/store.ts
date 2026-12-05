"use client";
// Small shared pieces for the life-sc pack: remembered inputs (localStorage) and a JSON fetch with a timeout.
import { useEffect, useRef, useState } from "react";

const PREFIX = "nifkit:life:";

export function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (raw == null) return fallback;
    return (JSON.parse(raw) as T) ?? fallback;
  } catch {
    return fallback;
  }
}

export function save(key: string, value: unknown) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* storage blocked: the tool still works, it just does not remember */
  }
}

/** useState that persists to localStorage (read after mount so the static page never mismatches). */
export function useSaved<T>(key: string, initial: T): [T, (v: T | ((p: T) => T)) => void] {
  const [v, setV] = useState<T>(initial);
  const loaded = useRef(false);
  useEffect(() => {
    setV(load(key, initial));
    loaded.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const set = (nv: T | ((p: T) => T)) =>
    setV((p) => {
      const next = typeof nv === "function" ? (nv as (p: T) => T)(p) : nv;
      if (loaded.current) save(key, next);
      return next;
    });
  return [v, set];
}

/** GET a JSON document; throws on HTTP errors and after `ms` milliseconds. */
export async function getJson<T>(url: string, signal?: AbortSignal, ms = 15000): Promise<T> {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), ms);
  const onAbort = () => ac.abort();
  signal?.addEventListener("abort", onAbort);
  try {
    const r = await fetch(url, { signal: ac.signal, credentials: "omit", referrerPolicy: "no-referrer" });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return (await r.json()) as T;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}

/** Month offset from today as "Mar 2027". */
export function monthLabel(n: number) {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth() + n, 1).toLocaleDateString(undefined, { year: "numeric", month: "short" });
}

let uid = 0;
export const newId = () => `${Date.now().toString(36)}${(uid++).toString(36)}`;
