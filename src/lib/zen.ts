"use client";
// Zen mode: a tool page with everything but the tool hidden. Remembered per tool ("nifkit:zen" holds the slugs),
// applied before paint by the layout's inline script (data-zen on <html>) and styled in globals.css.
import { track } from "@/lib/analytics";
import { useCallback, useSyncExternalStore } from "react";

export const ZEN_KEY = "nifkit:zen";
const EVENT = "nifkit:zen";

function read(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(ZEN_KEY) || "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
const isOn = () => typeof document !== "undefined" && document.documentElement.dataset.zen !== undefined;
function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
}

export function useZen(slug: string) {
  const on = useSyncExternalStore(subscribe, isOn, () => false);
  const set = useCallback(
    (next: boolean) => {
      const html = document.documentElement;
      track(next ? "Zen Mode On" : "Zen Mode Off", { tool: slug });
      if (next) html.dataset.zen = "";
      else delete html.dataset.zen;
      try {
        const list = read().filter((s) => s !== slug);
        localStorage.setItem(ZEN_KEY, JSON.stringify(next ? [slug, ...list].slice(0, 200) : list));
      } catch {}
      if (!next && document.fullscreenElement) document.exitFullscreen().catch(() => {});
      window.dispatchEvent(new Event(EVENT));
      scrollTo({ top: 0 });
    },
    [slug],
  );
  return [on, set] as const;
}
