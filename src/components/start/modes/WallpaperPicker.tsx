"use client";
// Wallpaper picker (Customize sheet, shown when the background is "Wallpaper"). Loaded with next/dynamic, and it
// loads the wallpaper library itself, so neither is part of the Start page until the sheet asks for them.
// Layout follows its own width (container queries), so the same picker works in a wide panel and a 390 px phone
// sheet: search (name, colour, tag), light/dark filter, shuffle, category chips with counts, a big preview of the
// hovered or focused wallpaper, a lazily painted grid with favourites, kind-specific options (festive switch and
// location, photo sources, live note), colour controls, auto change, pool and dim.
// Props stay { mode, ui, set } (the Customize sheet mounts it). Pieces are also exported for custom layouts:
// WallpaperAdjustments, DynamicOptions, PhotoOptions, PhotoCredit (./WpPanels) and WpThumb (./WpThumb).
import { useEffect, useMemo, useState } from "react";
import { Check, Heart, Play, Shuffle, SlidersHorizontal, Sparkles } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Kbd } from "@/components/ui/Kbd";
import { SearchInput } from "@/components/ui/SearchInput";
import { Segmented } from "@/components/ui/Segmented";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import type { Mode } from "@/lib/focus/modes";
import { adjOf, isNeutral, patchWp, toggleFav, useWpFavs, useWpStore, WP_ROTATES, type WpPool, type WpRotate } from "@/lib/start-wp";
import { cn } from "@/lib/utils";
import type { Ui } from "../widgets/common";
import { loadWallpapers } from "./useWallpaper";
import { DynamicOptions, PhotoCredit, PhotoOptions, str, WallpaperAdjustments } from "./WpPanels";
import { WpThumb } from "./WpThumb";

export { DynamicOptions, PhotoCredit, PhotoOptions, WallpaperAdjustments } from "./WpPanels";
export { WpThumb } from "./WpThumb";

type Lib = Awaited<ReturnType<typeof loadWallpapers>>;
type W = Lib["ALL"][number];
type Tab = string; // a WpCat or "favourites"
type Tone = "all" | "light" | "dark";

/** "rose-gold" -> "Rose gold" (when en.json has no name for an id). */
const pretty = (id: string) => id.replace(/^(doodle|solid|duo|tex|geo|land|city|space|live|pair|photo)-/, "").replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase());

const chip = (on: boolean) =>
  cn(
    "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition-colors focus-visible:shadow-focus focus-visible:outline-none touch:h-10",
    on ? "border-text-primary bg-text-primary text-surface-page" : "border-border bg-surface-card/70 text-text-secondary hover:border-border-hover hover:text-text-primary",
  );

export default function WallpaperPicker({ mode, ui, set }: { mode: Mode; ui: Ui; set: (p: Partial<Mode>) => void }) {
  const [lib, setLib] = useState<Lib | null>(null);
  const favs = useWpFavs();
  const store = useWpStore();
  const [tab, setTab] = useState<Tab | null>(null);
  const [genPage, setGenPage] = useState(0);
  const [q, setQ] = useState("");
  const [peek, setPeek] = useState<string | null>(null);
  const [colours, setColours] = useState(() => !isNeutral(adjOf(store, mode.id)));
  const tone: Tone = store.ui?.tone ?? "all";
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
  // Photo previews show today's picture when one is already known (nothing is fetched from here).
  if (lib) {
    const ph: Record<string, string> = {};
    for (const [k, v] of Object.entries(store.photos ?? {})) if (v) ph[k] = v.url;
    if (!lib.getWpContext().photos || Object.keys(ph).some((k) => lib.getWpContext().photos?.[k] !== ph[k])) lib.setWpContext({ photos: { ...lib.getWpContext().photos, ...ph } });
  }

  const names = (ui as unknown as { wallpapers?: Record<string, string> }).wallpapers ?? {};
  const nameOf = (id: string) => (id.startsWith("gen:") ? str(ui, "startWp_gen", "Surprise {n}").replace("{n}", id.slice(4)) : (names[id] ?? pretty(id)));
  const catLabel = (c: string) => ui[`startWp_cat_${c}`] ?? pretty(c);
  const toneOk = (w: W) => tone === "all" || (tone === "dark") === w.dark;

  const shown: W[] = useMemo(() => {
    if (!lib || !tab) return [];
    if (q.trim()) return lib.ALL.filter((w) => toneOk(w) && lib.matches(w, q, nameOf(w.id), catLabel(w.cat))).slice(0, 240);
    const base = tab === "favourites" ? favs.map((id) => lib.byId(id)).filter((w): w is W => !!w) : lib.list(tab as never, genPage);
    return base.filter(toneOk);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lib, tab, q, favs, genPage, tone]);

  const counts = useMemo(() => {
    const m: Record<string, number> = {};
    if (lib) for (const w of lib.ALL) if (toneOk(w)) m[w.cat] = (m[w.cat] ?? 0) + 1;
    return m;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lib, tone]);

  const current = lib?.byId(mode.wallpaper);
  const big = (peek && lib?.byId(peek)) || current;
  const tabs: Tab[] = lib ? ["favourites", ...lib.CATS] : [];
  const searching = !!q.trim();
  const ctxCat = searching ? null : tab;
  const shuffle = () => {
    if (!lib) return;
    const ids = shown.map((w) => w.id).filter((id) => id !== mode.wallpaper);
    set({ wallpaper: ids.length ? ids[Math.floor(Math.random() * ids.length)] : lib.random(mode.wpCat, favs, mode.wallpaper) });
  };
  const pools = lib ? ["all", ...lib.CATS, "favourites"] : ["all"];

  return (
    <div data-wp-picker="" className="@container/wp mt-3 space-y-3">
      {/* Search, light/dark, shuffle */}
      <div className="flex flex-wrap items-center gap-2">
        <SearchInput size="sm" className="min-w-0 flex-1 basis-full @lg/wp:basis-48" value={q} onChange={setQ} debounceMs={120} placeholder={str(ui, "startWp_search", "Search by name, colour or mood")} ariaLabel={str(ui, "startWp_search", "Search by name, colour or mood")} />
        <Segmented
          size="sm"
          value={tone}
          onChange={(v: Tone) => patchWp({ ui: { tone: v } })}
          label={str(ui, "startWp_tone", "Light or dark")}
          options={[
            { value: "all", label: str(ui, "startWp_toneAll", "All") },
            { value: "light", label: str(ui, "startWp_toneLight", "Light") },
            { value: "dark", label: str(ui, "startWp_toneDark", "Dark") },
          ]}
        />
        <Button variant="secondary" size="sm" className="ms-auto gap-1.5 @lg/wp:ms-0" disabled={!lib} onClick={shuffle}>
          <Shuffle size={14} aria-hidden="true" />
          {ui.startWp_shuffle ?? "Shuffle"}
        </Button>
      </div>

      {/* Categories */}
      {!searching && (
        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:thin]" role="group" aria-label={ui.startWp_type ?? "Wallpaper type"}>
          {tabs.map((c) => (
            <button key={c} type="button" aria-pressed={tab === c} className={chip(tab === c)} onClick={() => setTab(c)}>
              {c === "favourites" && <Heart size={13} aria-hidden="true" className={cn(favs.length && "[&_path]:fill-current")} />}
              {c === "live" && <Play size={12} aria-hidden="true" />}
              {catLabel(c)}
              {c !== "generative" && <span className="tabular-nums opacity-70">{c === "favourites" ? favs.length : (counts[c] ?? 0)}</span>}
            </button>
          ))}
        </div>
      )}

      {/* Big preview of the hovered / focused wallpaper (else the current one) */}
      {big && (
        <div className="grid grid-cols-[8rem_minmax(0,1fr)] items-center gap-3 @lg/wp:grid-cols-[13rem_minmax(0,1fr)]">
          <div className="relative aspect-[16/10] overflow-hidden rounded-xl border border-border/60">
            <WpThumb css={big.bg()} eager>
              <span className={cn("absolute inset-0 flex flex-col items-center justify-center gap-0.5", big.dark ? "text-white [text-shadow:0_1px_3px_rgb(0_0_0/0.5)]" : "text-neutral-900")}>
                <span className="text-[17px] font-semibold leading-none tabular-nums @lg/wp:text-[26px]" dir="ltr">
                  10:42
                </span>
                <span className="text-[8px] opacity-90 @lg/wp:text-[10px]">{str(ui, "startWp_sample", "Good morning")}</span>
              </span>
            </WpThumb>
          </div>
          <div className="min-w-0 space-y-1">
            <p className="line-clamp-2 text-[14px] font-semibold text-text-primary">{nameOf(big.id)}</p>
            <p className="text-[12px] text-text-tertiary">
              {catLabel(big.cat)} · {big.dark ? str(ui, "startWp_toneDark", "Dark") : str(ui, "startWp_toneLight", "Light")}
              {big.live && ` · ${str(ui, "startWp_liveBadge", "Animated")}`}
              {big.dynamic && big.cat !== "photos" && ` · ${str(ui, "startWp_dynBadge", "Changes by itself")}`}
            </p>
            {big.tags && <p className="hidden truncate text-[12px] text-text-tertiary @lg/wp:block">{big.tags.slice(0, 6).join(", ")}</p>}
            {big.cat === "photos" && <PhotoCredit pick={store.photos?.[big.id as keyof NonNullable<typeof store.photos>]} />}
          </div>
        </div>
      )}

      {/* Grid */}
      {!lib ? (
        <div className="grid grid-cols-3 gap-2 @md/wp:grid-cols-4 @2xl/wp:grid-cols-6" aria-hidden="true">
          {Array.from({ length: 12 }, (_, k) => (
            <span key={k} className="skeleton aspect-[16/10] rounded-lg" />
          ))}
        </div>
      ) : shown.length ? (
        <div className="grid max-h-[min(26rem,55vh)] grid-cols-3 gap-2 overflow-y-auto p-0.5 [scrollbar-width:thin] @md/wp:grid-cols-4 @2xl/wp:grid-cols-6" role="radiogroup" aria-label={searching ? str(ui, "startWp_results", "Results") : catLabel(tab ?? "gradients")} onMouseLeave={() => setPeek(null)}>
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
                  onMouseEnter={() => setPeek(w.id)}
                  onFocus={() => setPeek(w.id)}
                  onBlur={() => setPeek(null)}
                  className={cn(
                    "relative block aspect-[16/10] w-full overflow-hidden rounded-lg border transition-colors focus-visible:shadow-focus focus-visible:outline-none",
                    sel ? "border-brand-primary ring-2 ring-brand-primary/40" : "border-border/60 hover:border-border-hover",
                  )}
                >
                  <WpThumb css={w.bg()} />
                  {w.live && (
                    <span className="absolute bottom-1 start-1 grid h-5 w-5 place-items-center rounded-full bg-black/45 text-white">
                      <Play size={10} aria-hidden="true" />
                    </span>
                  )}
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
        <p className="rounded-xl bg-surface-section px-3 py-3 text-center text-[12.5px] leading-5 text-text-secondary">{searching ? str(ui, "startWp_noMatch", "No wallpaper matches. Try a colour like blue or a word like night.") : tab === "favourites" ? ui.startWp_noFavs : str(ui, "startWp_noTone", "None in this filter.")}</p>
      )}
      <p className="sr-only" aria-live="polite">
        {lib && searching ? str(ui, "startWp_count", "{n} wallpapers").replace("{n}", String(shown.length)) : ""}
      </p>

      {/* Kind-specific options */}
      {ctxCat === "generative" && (
        <Button variant="ghost" size="sm" className="gap-1.5" onClick={() => setGenPage((p) => p + 1)}>
          <Sparkles size={14} aria-hidden="true" />
          {ui.startWp_more ?? "New surprises"}
        </Button>
      )}
      {(ctxCat === "dynamic" || ctxCat === "festive") && <DynamicOptions ui={ui} />}
      {ctxCat === "live" && <p className="rounded-xl bg-surface-section px-3 py-3 text-[12.5px] leading-5 text-text-secondary">{str(ui, "startWp_liveHint", "Animated wallpapers run at a gentle 30 frames a second, pause while the tab is hidden, and show a still picture when your device asks for less motion.")}</p>}
      {(ctxCat === "photos" || current?.cat === "photos") && <PhotoOptions ui={ui} source={current?.cat === "photos" ? current.id : "photo-wikimedia"} />}

      {/* Colour controls */}
      <div className="rounded-xl border border-border/60">
        <button type="button" aria-expanded={colours} onClick={() => setColours((v) => !v)} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-start text-[13px] font-medium text-text-primary focus-visible:shadow-focus focus-visible:outline-none">
          <SlidersHorizontal size={15} aria-hidden="true" />
          {str(ui, "startWp_colours", "Colours, blur and grain")}
          {!isNeutral(adjOf(store, mode.id)) && <span className="ms-auto h-2 w-2 rounded-full bg-brand-primary" aria-hidden="true" />}
        </button>
        {colours && (
          <div className="border-t border-border/60 px-3 py-3">
            <WallpaperAdjustments modeId={mode.id} ui={ui} />
          </div>
        )}
      </div>

      {/* Auto change and pool */}
      <div className="grid gap-4 @md/wp:grid-cols-2">
        <div>
          <p className="mb-1.5 text-[12.5px] font-medium text-text-secondary">{ui.startWp_rotate}</p>
          <Select size="sm" value={mode.wpRotate} aria-label={ui.startWp_rotate} onChange={(v) => set({ wpRotate: v as WpRotate, wpSlot: undefined })} options={WP_ROTATES.map((r) => ({ value: r, label: ui[`startWp_rotate_${r}`] ?? r }))} />
        </div>
        <div>
          <p className="mb-1.5 text-[12.5px] font-medium text-text-secondary">{ui.startWp_pool}</p>
          <Select
            size="sm"
            value={mode.wpCat}
            aria-label={ui.startWp_pool}
            disabled={mode.wpRotate === "off"}
            onChange={(v) => set({ wpCat: v as WpPool, wpSlot: undefined })}
            options={pools.map((c) => ({ value: c, label: c === "all" ? ui.startWp_pool_all : catLabel(c) }))}
          />
        </div>
      </div>
      <Slider label={ui.startDim} value={mode.wpDim} min={0} max={80} step={5} onChange={(v) => set({ wpDim: v })} thumbLabel={ui.startDim} formatValue={(v) => `${v}%`} />
      <p className="hidden items-center gap-1 text-[12px] text-text-tertiary @md/wp:flex">
        <Kbd>Alt</Kbd>
        <Kbd>Shift</Kbd>
        <Kbd>W</Kbd>
        <span className="ms-0.5">{ui.startWp_next}</span>
      </p>
    </div>
  );
}
