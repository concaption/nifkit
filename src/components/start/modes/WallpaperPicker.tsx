"use client";
// Wallpaper picker in the Customize sheet (shown when the background is "Wallpaper"). Loaded with next/dynamic, and
// it loads the wallpaper library itself, so neither is part of the Start page until the sheet asks for them.
import { useEffect, useState } from "react";
import { Check, Heart, Shuffle, Sparkles } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Kbd } from "@/components/ui/Kbd";
import { Segmented } from "@/components/ui/Segmented";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import type { Mode } from "@/lib/focus/modes";
import { WP_CATS, WP_ROTATES, toggleFav, useWpFavs, type WpCategory, type WpPool, type WpRotate } from "@/lib/start-wp";
import { cn } from "@/lib/utils";
import type { Ui } from "../widgets/common";
import { loadWallpapers } from "./useWallpaper";

type Lib = Awaited<ReturnType<typeof loadWallpapers>>;
type Tab = WpCategory | "favourites";

/** "rose-gold" -> "Rose gold" (when en.json has no name for an id). */
const pretty = (id: string) => id.replace(/^doodle-/, "").replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase());

export default function WallpaperPicker({ mode, ui, set }: { mode: Mode; ui: Ui; set: (p: Partial<Mode>) => void }) {
  const [lib, setLib] = useState<Lib | null>(null);
  const favs = useWpFavs();
  const [tab, setTab] = useState<Tab | null>(null);
  const [genPage, setGenPage] = useState(0);
  useEffect(() => {
    let live = true;
    loadWallpapers().then((l) => {
      if (!live) return;
      setLib(l);
      setTab((t) => t ?? ((l.byId(mode.wallpaper)?.cat as Tab | undefined) ?? "gradients"));
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const names = (ui as unknown as { wallpapers?: Record<string, string> }).wallpapers ?? {};
  const nameOf = (id: string) => (id.startsWith("gen:") ? (ui.startWp_gen ?? "Surprise {n}").replace("{n}", id.slice(4)) : (names[id] ?? pretty(id)));
  const catLabel = (c: string) => ui[`startWp_cat_${c}`] ?? c;

  const shown = !lib || !tab ? [] : tab === "favourites" ? favs.map((id) => lib.byId(id)).filter((w) => !!w) : lib.list(tab, genPage);

  return (
    <div className="mt-3 space-y-3">
      <div className="-mx-1 overflow-x-auto px-1 pb-0.5">
        <Segmented size="sm" value={tab ?? "gradients"} onChange={(v: Tab) => setTab(v)} label={ui.startWp_type} options={[...WP_CATS, "favourites" as const].map((c) => ({ value: c, label: catLabel(c) }))} />
      </div>
      {!lib ? (
        <div className="grid grid-cols-4 gap-2" aria-hidden="true">
          {Array.from({ length: 8 }, (_, k) => (
            <span key={k} className="skeleton h-14 rounded-lg" />
          ))}
        </div>
      ) : shown.length ? (
        <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label={catLabel(tab ?? "gradients")}>
          {shown.map((w) => {
            const sel = mode.wallpaper === w.id;
            const fav = favs.includes(w.id);
            const name = nameOf(w.id);
            return (
              <div key={w.id} className="group/sw relative min-w-0">
                <button
                  type="button"
                  role="radio"
                  aria-checked={sel}
                  aria-label={name}
                  title={name}
                  onClick={() => set({ wallpaper: w.id })}
                  className={cn(
                    "relative block h-14 w-full overflow-hidden rounded-lg border transition-colors focus-visible:shadow-focus focus-visible:outline-none",
                    sel ? "border-brand-primary ring-2 ring-brand-primary/40" : "border-border/60 hover:border-border-hover",
                  )}
                >
                  {/* A third-size view of the whole screen: drawn 3x as large, then scaled down from the corner. */}
                  <span aria-hidden="true" className="pointer-events-none absolute h-[300%] w-[300%]" style={{ top: 0, left: 0, transform: "scale(0.3334)", transformOrigin: "0 0", background: w.bg() }} />
                  {sel && (
                    <span className="absolute end-1 top-1 grid h-4 w-4 place-items-center rounded-full bg-brand-primary text-brand-on-primary">
                      <Check size={11} aria-hidden="true" />
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  aria-pressed={fav}
                  aria-label={`${fav ? ui.startWp_unfav : ui.startWp_fav}: ${name}`}
                  title={fav ? ui.startWp_unfav : ui.startWp_fav}
                  onClick={() => toggleFav(w.id)}
                  className={cn(
                    "absolute bottom-1 end-1 grid h-6 w-6 place-items-center rounded-full bg-black/40 text-white backdrop-blur-sm transition-opacity focus-visible:opacity-100 focus-visible:shadow-focus focus-visible:outline-none touch:h-7 touch:w-7",
                    !fav && "[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover/sw:opacity-100",
                  )}
                >
                  <Heart size={13} aria-hidden="true" className={cn(fav && "[&_path]:fill-current")} />
                </button>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="rounded-xl bg-surface-section px-3 py-3 text-center text-[12.5px] leading-5 text-text-secondary">{ui.startWp_noFavs}</p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" size="sm" className="gap-1.5" disabled={!lib} onClick={() => lib && set({ wallpaper: lib.random(mode.wpCat, favs, mode.wallpaper) })}>
          <Shuffle size={14} aria-hidden="true" />
          {ui.startWp_shuffle}
        </Button>
        {tab === "generative" && (
          <Button variant="ghost" size="sm" className="gap-1.5" onClick={() => setGenPage((p) => p + 1)}>
            <Sparkles size={14} aria-hidden="true" />
            {ui.startWp_more}
          </Button>
        )}
        <span className="ms-auto hidden items-center gap-1 text-[12px] text-text-tertiary sm:inline-flex">
          <Kbd>Alt</Kbd>
          <Kbd>Shift</Kbd>
          <Kbd>W</Kbd>
          <span className="ms-0.5">{ui.startWp_next}</span>
        </span>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <p className="mb-1.5 text-[12.5px] font-medium text-text-secondary">{ui.startWp_rotate}</p>
          <Select
            size="sm"
            value={mode.wpRotate}
            aria-label={ui.startWp_rotate}
            onChange={(v) => set({ wpRotate: v as WpRotate, wpSlot: undefined })}
            options={WP_ROTATES.map((r) => ({ value: r, label: ui[`startWp_rotate_${r}`] ?? r }))}
          />
        </div>
        <div>
          <p className="mb-1.5 text-[12.5px] font-medium text-text-secondary">{ui.startWp_pool}</p>
          <Select
            size="sm"
            value={mode.wpCat}
            aria-label={ui.startWp_pool}
            disabled={mode.wpRotate === "off"}
            onChange={(v) => set({ wpCat: v as WpPool, wpSlot: undefined })}
            options={[{ value: "all", label: ui.startWp_pool_all }, ...[...WP_CATS, "favourites"].map((c) => ({ value: c, label: catLabel(c) }))]}
          />
        </div>
      </div>
      <Slider label={ui.startDim} value={mode.wpDim} min={0} max={80} step={5} onChange={(v) => set({ wpDim: v })} thumbLabel={ui.startDim} formatValue={(v) => `${v}%`} />
    </div>
  );
}
