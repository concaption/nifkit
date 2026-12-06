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
// One pair of window listeners for every subscriber (a page can show hundreds of stars), not two per star.
const subs = new Set<() => void>();
const onChange = () => {
  cache = null;
  subs.forEach((cb) => cb());
};
function subscribe(cb: () => void) {
  if (!subs.size) {
    window.addEventListener(EVENT, onChange);
    window.addEventListener("storage", onChange);
  }
  subs.add(cb);
  return () => {
    subs.delete(cb);
    if (!subs.size) {
      window.removeEventListener(EVENT, onChange);
      window.removeEventListener("storage", onChange);
    }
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
