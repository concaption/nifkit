"use client";
// Side panels of the wallpaper picker: colour controls (any wallpaper), the dynamic/festive options (festive switch,
// opt-in location for sunrise and sunset), and the photo sources (picture of the day credit, own-key Unsplash and
// Pexels, My photos manager). Exported for the Customize sheet to place wherever it likes.
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { ExternalLink, ImagePlus, MapPin, RotateCcw, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Slider } from "@/components/ui/Slider";
import { Switch } from "@/components/ui/Switch";
import { adjOf, isNeutral, patchWp, setAdj, useWpStore, type PhotoPick } from "@/lib/start-wp";
import { cn } from "@/lib/utils";
import type { Ui } from "../widgets/common";
import { loadWallpapers } from "./useWallpaper";

const VaultKeyPanel = dynamic(() => import("@/tools/kit-vault").then((m) => m.VaultKeyPanel), { ssr: false, loading: () => <div className="skeleton h-24 rounded-xl" aria-hidden="true" /> });

/** English fallback when a string is missing from the locale. */
export const str = (ui: Ui, k: string, en: string) => ui[k] ?? en;

const TINTS = ["accent", "#f59e0b", "#ef4444", "#ec4899", "#8b5cf6", "#3b82f6", "#14b8a6", "#22c55e"];

/** Hue, brightness, saturation, blur, grain and tint for the mode's wallpaper. */
export function WallpaperAdjustments({ modeId, ui }: { modeId: string; ui: Ui }) {
  const st = useWpStore();
  const a = adjOf(st, modeId);
  const set = (p: Partial<typeof a>) => setAdj(modeId, p);
  return (
    <div className="space-y-3">
      <div className="grid gap-x-5 gap-y-3 @md/wp:grid-cols-2">
        <Slider label={str(ui, "startWp_hue", "Hue")} value={a.hue} min={-180} max={180} step={5} onChange={(v) => set({ hue: v })} thumbLabel={str(ui, "startWp_hue", "Hue")} formatValue={(v) => `${v}°`} />
        <Slider label={str(ui, "startWp_bright", "Brightness")} value={a.bright} min={40} max={140} step={5} onChange={(v) => set({ bright: v })} thumbLabel={str(ui, "startWp_bright", "Brightness")} formatValue={(v) => `${v}%`} />
        <Slider label={str(ui, "startWp_sat", "Colour strength")} value={a.sat} min={0} max={200} step={10} onChange={(v) => set({ sat: v })} thumbLabel={str(ui, "startWp_sat", "Colour strength")} formatValue={(v) => `${v}%`} />
        <Slider label={str(ui, "startWp_blur", "Blur")} value={a.blur} min={0} max={24} step={1} onChange={(v) => set({ blur: v })} thumbLabel={str(ui, "startWp_blur", "Blur")} formatValue={(v) => `${v}px`} />
        <Slider label={str(ui, "startWp_grain", "Grain")} value={a.grain} min={0} max={100} step={5} onChange={(v) => set({ grain: v })} thumbLabel={str(ui, "startWp_grain", "Grain")} formatValue={(v) => `${v}%`} />
        <Slider label={str(ui, "startWp_tint", "Tint")} value={a.tint} min={0} max={100} step={5} onChange={(v) => set({ tint: v })} thumbLabel={str(ui, "startWp_tint", "Tint")} formatValue={(v) => `${v}%`} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-[12.5px] font-medium text-text-secondary">{str(ui, "startWp_tintColor", "Tint colour")}</span>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={str(ui, "startWp_tintColor", "Tint colour")}>
          {TINTS.map((c) => {
            const on = a.tintColor === c;
            const label = c === "accent" ? str(ui, "startWp_matchAccent", "Match accent") : c;
            return (
              <button
                key={c}
                type="button"
                aria-pressed={on}
                aria-label={label}
                title={label}
                onClick={() => set({ tintColor: c, tint: a.tint || 35 })}
                className={cn(
                  "relative h-7 w-7 rounded-full border-2 transition-shadow focus-visible:shadow-focus focus-visible:outline-none touch:h-9 touch:w-9",
                  on ? "border-text-primary" : "border-border/60 hover:border-border-hover",
                  c === "accent" && "bg-brand-primary",
                )}
                style={c === "accent" ? undefined : { background: c }}
              >
                {c === "accent" && <span className="absolute inset-0 grid place-items-center text-[9px] font-bold text-brand-on-primary">A</span>}
              </button>
            );
          })}
        </div>
        <Button variant="ghost" size="sm" className="ms-auto gap-1.5" disabled={isNeutral(a)} onClick={() => setAdj(modeId, null)}>
          <RotateCcw size={14} aria-hidden="true" />
          {str(ui, "startWp_reset", "Reset colours")}
        </Button>
      </div>
    </div>
  );
}

/** Festive switch and the opt-in location for the dynamic wallpapers. */
export function DynamicOptions({ ui }: { ui: Ui }) {
  const st = useWpStore();
  const [today, setToday] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    loadWallpapers().then((l) => setToday(l.festivalToday().festival));
  }, []);
  const locate = () => {
    if (!navigator.geolocation) return setErr(str(ui, "startWp_locNo", "Your browser cannot share a location."));
    setBusy(true);
    setErr("");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setBusy(false);
        patchWp({ loc: { lat: p.coords.latitude, lon: p.coords.longitude } });
      },
      () => {
        setBusy(false);
        setErr(str(ui, "startWp_locDenied", "No location shared. The sky uses 06:30 and 18:30 instead."));
      },
      { maximumAge: 864e5, timeout: 15000 },
    );
  };
  return (
    <div className="space-y-3 rounded-xl bg-surface-section px-3 py-3 text-[12.5px] leading-5 text-text-secondary">
      <Switch
        checked={!!st.seasonal}
        onChange={(v) => patchWp({ seasonal: v })}
        label={
          <span>
            <span className="block font-medium text-text-primary">{str(ui, "startWp_seasonal", "Festive wallpapers on their days")}</span>
            <span className="block">{str(ui, "startWp_seasonalHint", "On Ramadan, Eid, Diwali, Holi, Christmas, Lunar New Year, Nowruz, Hanukkah and New Year, the Start page shows that day's art. Dates are approximate.")}</span>
          </span>
        }
      />
      {today && <p>{str(ui, "startWp_today", "Today: {name}").replace("{name}", str(ui, `startWpF_${today}`, today.replace(/-/g, " ")))}</p>}
      <div className="flex flex-wrap items-center gap-2">
        {st.loc ? (
          <>
            <MapPin size={14} aria-hidden="true" />
            <span dir="ltr">
              {st.loc.lat.toFixed(1)}, {st.loc.lon.toFixed(1)}
            </span>
            <span>{str(ui, "startWp_locOn", "Sunrise and sunset follow this place.")}</span>
            <Button variant="ghost" size="sm" onClick={() => patchWp({ loc: undefined })}>
              {str(ui, "startWp_locForget", "Forget location")}
            </Button>
          </>
        ) : (
          <>
            <Button variant="secondary" size="sm" className="gap-1.5" disabled={busy} onClick={locate}>
              <MapPin size={14} aria-hidden="true" />
              {str(ui, "startWp_locAsk", "Use my location for sunrise and sunset")}
            </Button>
            <span>{str(ui, "startWp_locHint", "Optional. Kept on this device, rounded to about 10 km.")}</span>
          </>
        )}
      </div>
      {err && (
        <p role="status" className="text-text-primary">
          {err}
        </p>
      )}
    </div>
  );
}

/** A photo's credit line with links (title, author, licence, source). */
export function PhotoCredit({ pick, className }: { pick?: PhotoPick; className?: string }) {
  if (!pick) return null;
  const parts = [
    [pick.title, pick.page],
    [pick.author, pick.authorUrl],
    [pick.licence, pick.licenceUrl],
    [pick.site, pick.siteUrl],
  ].filter(([t]) => !!t) as [string, string | undefined][];
  return (
    <p className={cn("text-[12px] leading-5 text-text-secondary", className)} dir="auto">
      {parts.map(([t, href], k) => (
        <span key={k}>
          {k > 0 && " · "}
          {href ? (
            <a href={href} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-text-primary">
              {t}
            </a>
          ) : (
            t
          )}
        </span>
      ))}
    </p>
  );
}

/** Photo sources: what each needs, the own-key panel, the topic, and the My photos manager. */
export function PhotoOptions({ ui, source }: { ui: Ui; source: string }) {
  const st = useWpStore();
  const pick = st.photos?.[source as keyof NonNullable<typeof st.photos>];
  return (
    <div className="space-y-3 rounded-xl bg-surface-section px-3 py-3 text-[12.5px] leading-5 text-text-secondary">
      <p>{str(ui, "startWp_photosHint", "Photos load from the internet only after you pick a source. Your own photos stay on this device.")}</p>
      {source === "photo-wikimedia" && <p>{str(ui, "startWp_wikiHint", "A new free-licence picture from Wikimedia Commons every day, cached for offline use. The credit shows in the corner.")}</p>}
      {(source === "photo-unsplash" || source === "photo-pexels") && (
        <div className="space-y-2">
          <p>{str(ui, "startWp_stockHint", "Uses your own free key, kept in the encrypted key vault on this device. One photo a day on your topic, credited to the photographer.")}</p>
          <Input
            label={str(ui, "startWp_topic", "Topic")}
            placeholder="landscape"
            defaultValue={st.photoQuery ?? ""}
            maxLength={60}
            onBlur={(e) => {
              const v = e.currentTarget.value.trim();
              if (v !== (st.photoQuery ?? "")) patchWp({ photoQuery: v || undefined, photos: { ...st.photos, "photo-unsplash": undefined, "photo-pexels": undefined } });
            }}
          />
          <VaultKeyPanel providers={[source === "photo-unsplash" ? "unsplash" : "pexels"]} hidePicker />
        </div>
      )}
      {source === "my-photos" && <MyPhotos ui={ui} />}
      {pick && <PhotoCredit pick={pick} />}
      {pick?.page && (
        <a href={pick.page} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-text-primary underline underline-offset-2">
          <ExternalLink size={13} aria-hidden="true" />
          {str(ui, "startWp_photoPage", "Photo page")}
        </a>
      )}
    </div>
  );
}

function MyPhotos({ ui }: { ui: Ui }) {
  const [ids, setIds] = useState<string[] | null>(null);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const input = useRef<HTMLInputElement>(null);
  // Blob URLs held by this panel. A state updater does not run after unmount, so they are tracked here and revoked
  // on close (each one keeps a full photo alive until revoked); a refresh that lands after close revokes its own.
  const held = useRef<Record<string, string>>({});
  const alive = useRef(true);
  const refresh = async () => {
    const P = await import("@/lib/start-wallpapers/photos");
    const list = await P.myPhotoIds();
    const next: Record<string, string> = {};
    for (const id of list) {
      const b = await P.loadMyPhoto(id);
      if (b) next[id] = URL.createObjectURL(b);
    }
    if (!alive.current) return Object.values(next).forEach((u) => URL.revokeObjectURL(u));
    Object.values(held.current).forEach((u) => URL.revokeObjectURL(u));
    held.current = next;
    setUrls(next);
    setIds(list);
  };
  useEffect(() => {
    alive.current = true;
    void refresh();
    return () => {
      alive.current = false;
      Object.values(held.current).forEach((u) => URL.revokeObjectURL(u));
      held.current = {};
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    const P = await import("@/lib/start-wallpapers/photos");
    await P.addMyPhotos([...files]);
    await refresh();
    window.dispatchEvent(new Event("nifkit:start-wp"));
  };
  return (
    <div className="space-y-2">
      <p>{str(ui, "startWp_mineHint", "Add up to 24 photos. They stay on this device and take turns: one a day, or with Auto change.")}</p>
      <div className="grid grid-cols-4 gap-2 @md/wp:grid-cols-6">
        {(ids ?? []).map((id) => (
          <div key={id} className="relative aspect-[4/3] overflow-hidden rounded-lg border border-border/60 bg-surface-card">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {urls[id] && <img src={urls[id]} alt="" width={160} height={120} loading="lazy" decoding="async" className="h-full w-full object-cover" />}
            <button
              type="button"
              aria-label={str(ui, "startWp_mineRemove", "Remove photo")}
              title={str(ui, "startWp_mineRemove", "Remove photo")}
              onClick={async () => {
                const P = await import("@/lib/start-wallpapers/photos");
                await P.removeMyPhoto(id);
                await refresh();
              }}
              className="absolute end-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-black/50 text-white focus-visible:shadow-focus focus-visible:outline-none touch:h-8 touch:w-8"
            >
              <Trash2 size={12} aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
      <input ref={input} type="file" accept="image/*" multiple className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => void add(e.currentTarget.files).then(() => input.current && (input.current.value = ""))} />
      <Button variant="secondary" size="sm" className="gap-1.5" disabled={(ids?.length ?? 0) >= 24} onClick={() => input.current?.click()}>
        <ImagePlus size={14} aria-hidden="true" />
        {str(ui, "startWp_mineAdd", "Add photos")}
      </Button>
    </div>
  );
}
