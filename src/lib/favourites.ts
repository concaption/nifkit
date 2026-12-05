"use client";
// Favourite tools, stored only in this browser. Components stay in sync across tabs and on the same page.
import { useCallback, useSyncExternalStore } from "react";

const KEY = "toolkit:favs";
const EVENT = "toolkit:favs";

function read(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(v) ? v.filter((s) => typeof s === "string") : [];
  } catch {
    return [];
  }
}
let cache: string[] | null = null;
const snapshot = () => (cache ??= read());
const EMPTY: string[] = [];
function subscribe(cb: () => void) {
  const on = () => {
    cache = null;
    cb();
  };
  window.addEventListener(EVENT, on);
  window.addEventListener("storage", on);
  return () => {
    window.removeEventListener(EVENT, on);
    window.removeEventListener("storage", on);
  };
}

export function useFavourites() {
  const favs = useSyncExternalStore(subscribe, snapshot, () => EMPTY);
  const toggle = useCallback((slug: string) => {
    const cur = read();
    const next = cur.includes(slug) ? cur.filter((s) => s !== slug) : [slug, ...cur];
    try {
      localStorage.setItem(KEY, JSON.stringify(next.slice(0, 100)));
    } catch {}
    cache = null;
    window.dispatchEvent(new Event(EVENT));
  }, []);
  return { favs, isFav: (slug: string) => favs.includes(slug), toggle };
}
