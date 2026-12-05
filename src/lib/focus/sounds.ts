"use client";
// Ambient sound catalogue, presets and the shared mixer settings ("nifkit:focus-mix").
// No audio code here (that is ambient.ts, loaded on demand), so pages can import this cheaply.
// Recorded sounds (CC0 loops in public/sounds/ambient/) are listed in samples.ts; the rest are synthesized.
import { useSyncExternalStore } from "react";

export const SOUNDS = ["rain", "heavyRain", "thunder", "wind", "ocean", "stream", "fire", "birds", "forest", "crickets", "cafe", "library", "keyboard", "train", "city", "purr", "fan", "white", "pink", "brown", "heart", "binaural"] as const;
export type SoundId = (typeof SOUNDS)[number];
/** Volume per sound, 0-100. A missing or 0 entry is off. */
export type Levels = Partial<Record<SoundId, number>>;
export type Band = "alpha" | "beta" | "theta";
export const BANDS: Record<Band, number> = { alpha: 10, beta: 18, theta: 6 };

export const PRESETS: { id: string; levels: Levels }[] = [
  { id: "deep", levels: { brown: 60, fan: 18 } },
  { id: "rainy", levels: { rain: 55, thunder: 22, brown: 18 } },
  { id: "ocean", levels: { ocean: 70, wind: 14 } },
  { id: "fire", levels: { fire: 65, wind: 12, brown: 10 } },
  { id: "storm", levels: { heavyRain: 60, thunder: 55, wind: 30 } },
  { id: "forest", levels: { wind: 45, stream: 38 } },
  { id: "morning", levels: { birds: 55, forest: 30, stream: 18 } },
  { id: "cafe", levels: { cafe: 55, rain: 30 } },
  { id: "study", levels: { library: 55, keyboard: 18, rain: 15 } },
  { id: "night", levels: { crickets: 55, wind: 12 } },
  { id: "train", levels: { train: 60, heavyRain: 18 } },
  { id: "purr", levels: { purr: 55, fire: 25 } },
];

export type SavedMix = { id: string; name: string; levels: Levels };
export type MixState = { levels: Levels; master: number; animate: boolean; band: Band; saved: SavedMix[] };
export const DEFAULT_MIX: MixState = { levels: { brown: 40 }, master: 70, animate: false, band: "alpha", saved: [] };

export function cleanLevels(v: unknown): Levels {
  const out: Levels = {};
  if (v && typeof v === "object")
    for (const id of SOUNDS) {
      const n = Number((v as Record<string, unknown>)[id]);
      if (n > 0) out[id] = Math.min(100, Math.round(n));
    }
  return out;
}
export const anyOn = (l: Levels) => SOUNDS.some((s) => (l[s] ?? 0) > 0);
export const sameLevels = (a: Levels, b: Levels) => SOUNDS.every((s) => (a[s] ?? 0) === (b[s] ?? 0));

const KEY = "nifkit:focus-mix";
const EVENT = "nifkit:focus-mix";
let cache: MixState | null = null;

export function getMix(): MixState {
  if (cache) return cache;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "null");
    if (!raw) cache = { ...DEFAULT_MIX };
    else
      cache = {
        levels: cleanLevels(raw.levels),
        master: Math.max(0, Math.min(100, Number(raw.master ?? 70))),
        animate: !!raw.animate,
        band: raw.band in BANDS ? raw.band : "alpha",
        saved: Array.isArray(raw.saved)
          ? raw.saved.filter((m: SavedMix) => m && typeof m.name === "string").slice(0, 50).map((m: SavedMix) => ({ id: String(m.id), name: m.name.slice(0, 40), levels: cleanLevels(m.levels) }))
          : [],
      };
  } catch {
    cache = { ...DEFAULT_MIX };
  }
  return cache!;
}

export function setMix(patch: Partial<MixState>) {
  const next = { ...getMix(), ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {}
  cache = next;
  window.dispatchEvent(new Event(EVENT));
}

function subscribe(cb: () => void) {
  const on = (e: Event) => {
    if (e instanceof StorageEvent && e.key !== KEY) return;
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
export function useMix(): MixState {
  return useSyncExternalStore(subscribe, getMix, () => DEFAULT_MIX);
}

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
