"use client";
// Preselected from/to units for the unit converters. Two sources, the URL winning:
// - `?from=cm&to=in` on any converter page (shareable; unknown ids are ignored), and
// - <UnitPreset from to> around the tool, which the unit-pair pages (/<locale>/cm-to-inches/) use.
// Converters read it once for their initial state; after that the user's choices are local state as usual.
import { createContext, useContext, useState, type ReactNode } from "react";

export type Preset = { from?: string; to?: string };

const Ctx = createContext<Preset>({});

export function UnitPreset({ from, to, children }: Preset & { children: ReactNode }) {
  const [value] = useState<Preset>(() => ({ from, to }));
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

function fromUrl(): Preset {
  if (typeof window === "undefined") return {};
  try {
    const q = new URLSearchParams(window.location.search);
    const clean = (v: string | null) => (v && /^[\w.-]{1,24}$/.test(v) ? v : undefined);
    return { from: clean(q.get("from")), to: clean(q.get("to")) };
  } catch {
    return {};
  }
}

/**
 * The preset for a converter, computed once on mount. `ok` says whether a unit id exists in this converter;
 * each side falls back independently (URL, then the page preset, then undefined = the converter's default).
 */
export function useUnitPreset(ok: (id: string) => boolean): Preset {
  const ctx = useContext(Ctx);
  const [p] = useState<Preset>(() => {
    const url = fromUrl();
    const pick = (...ids: (string | undefined)[]) => ids.find((id) => id !== undefined && ok(id));
    return { from: pick(url.from, ctx.from), to: pick(url.to, ctx.to) };
  });
  return p;
}
