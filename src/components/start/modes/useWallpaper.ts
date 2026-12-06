"use client";
// Wallpaper state for the Start page: loads the library (code-split) only while the mode shows a wallpaper,
// runs the rotation (every new tab / hour / day), Alt+Shift+W for the next one, and works out whether text over
// it should be light. Rotation "every new tab" pre-picks the next tab's wallpaper so its first paint is cached.
// Also: dynamic wallpapers (time of day, theme pairs, moon, season) re-resolve every minute; the opt-in festive
// switch shows today's festival art on festival dates; photo sources fetch only once picked; live renderers and
// the colour controls go on a small extras layer above the background (src/lib/start-wallpapers/live/layer.ts).
import { useCallback, useEffect, useRef, useState } from "react";
import { updateMode, type Mode } from "@/lib/focus/modes";
import { usePageVisible } from "@/lib/start-time";
import { adjOf, getWp, isNeutral, setLastWp, setNextWp, setPhotoPick, slotKey, useWpFavs, useWpStore, WP_DEFAULT, type PhotoPick } from "@/lib/start-wp";

type Lib = typeof import("@/lib/start-wallpapers");
let libPromise: Promise<Lib> | null = null;
/** Load the wallpaper library once (shared by the page, the picker and the keyboard shortcut). */
export const loadWallpapers = () => (libPromise ??= import("@/lib/start-wallpapers"));

/** Over a light wallpaper with the dim at or above this, text switches to the light treatment. */
const DIM_DARK = 45;
/** Below this brightness (colour controls), a light wallpaper counts as dark. */
const BRIGHT_DARK = 62;

export type WallState = {
  /** What the fixed layer paints, or null while the library loads. */
  view: { id: string; css: string; paint: string; overlay: number } | null;
  /** Text over the page should be light (dark wallpaper, or a light one dimmed enough). */
  textLight: boolean;
  next: () => void;
  /** Credit for a photo wallpaper (title, author, licence with links), shown on the page and in the picker. */
  credit?: PhotoPick;
};

function inPool(lib: Lib, id: string, pool: string, favs: string[]) {
  const ids = lib.poolIds(pool, favs);
  return ids === "gen" ? id.startsWith("gen:") : ids.includes(id);
}
/** The site theme (stored choice or the system's); night mode always counts as dark. */
function siteTheme(night: boolean): "light" | "dark" {
  if (night) return "dark";
  try {
    const t = localStorage.getItem("theme");
    if (t === "dark" || t === "light") return t;
  } catch {}
  return matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}
const PHOTO_IDS = ["photo-wikimedia", "photo-unsplash", "photo-pexels", "my-photos"] as const;
type PhotoId = (typeof PHOTO_IDS)[number];
const isPhoto = (id: string): id is PhotoId => (PHOTO_IDS as readonly string[]).includes(id);

/**
 * Get a photo source's current picture: today's pick (cached in the store and IndexedDB) or a fresh fetch. Returns
 * the display URL (a blob URL when cached offline) and the credit. Throws when the source cannot answer.
 */
async function photoFor(id: PhotoId, slot: string): Promise<{ url: string; pick?: PhotoPick; revoke?: () => void }> {
  const P = await import("@/lib/start-wallpapers/photos");
  if (id === "my-photos") {
    const ids = await P.myPhotoIds();
    const pid = P.myPhotoFor(ids, slot);
    const b = pid ? await P.loadMyPhoto(pid) : undefined;
    if (!b) throw new Error("no photos");
    const url = URL.createObjectURL(b);
    return { url, revoke: () => URL.revokeObjectURL(url) };
  }
  const st = getWp();
  let pick = st.photos?.[id];
  if (!pick || pick.day !== P.today()) {
    if (id === "photo-wikimedia") pick = await P.wikimediaToday();
    else {
      const p = await P.stockToday(id === "photo-unsplash" ? "unsplash" : "pexels", st.photoQuery ?? "");
      const { track, ...rest } = p;
      pick = rest;
      if (id === "photo-unsplash") void P.trackUnsplash(track).then(() => setPhotoPick(id, { ...rest, tracked: true }));
    }
    setPhotoPick(id, pick);
  }
  if (id === "photo-wikimedia") {
    const blob = await P.cachedPhoto(id, pick.url);
    if (blob) {
      const url = URL.createObjectURL(blob);
      return { url, pick, revoke: () => URL.revokeObjectURL(url) };
    }
    void P.cachePhoto(id, pick.url);
  }
  return { url: pick.url, pick };
}

/** A small credit line for photo wallpapers, fixed at the bottom start corner (links to the source and licence). */
function useCredit(credit: PhotoPick | undefined, light: boolean) {
  useEffect(() => {
    if (!credit) return;
    const el = document.createElement("p");
    el.dataset.wpCredit = "";
    el.dir = "auto";
    el.className = "start-chrome";
    el.style.cssText = `position:fixed;bottom:8px;inset-inline-start:12px;z-index:5;max-width:min(560px,70vw);margin:0;font-size:11.5px;line-height:1.4;padding:3px 8px;border-radius:8px;background:${light ? "rgb(0 0 0 / 0.32)" : "rgb(255 255 255 / 0.6)"};color:${light ? "#fff" : "#222"};backdrop-filter:blur(6px);white-space:nowrap;overflow:hidden;text-overflow:ellipsis`;
    const link = (text: string, href?: string) => {
      if (!href) return document.createTextNode(text);
      const a = document.createElement("a");
      a.href = href;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = text;
      a.style.cssText = "color:inherit;text-decoration:underline;text-underline-offset:2px";
      return a;
    };
    const parts: Node[] = [];
    if (credit.title) parts.push(link(credit.title, credit.page));
    if (credit.author) parts.push(link(credit.author, credit.authorUrl));
    if (credit.licence) parts.push(link(credit.licence, credit.licenceUrl));
    if (credit.site) parts.push(link(credit.site, credit.siteUrl));
    parts.forEach((n, k) => {
      if (k) el.append(document.createTextNode(" · "));
      el.append(n);
    });
    document.body.appendChild(el);
    return () => el.remove();
  }, [credit, light]);
}

export function useWallpaper(mode: Mode): WallState {
  const on = mode.bg === "wallpaper";
  const favs = useWpFavs();
  const store = useWpStore();
  const [lib, setLib] = useState<Lib | null>(null);
  const [upcoming, setUpcoming] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [photo, setPhoto] = useState<{ id: string; url: string; pick?: PhotoPick } | null>(null);
  const rotated = useRef("");
  // Minute checks (rotation slot, dynamic wallpapers) pause while the tab is hidden and run at once on return.
  const visible = usePageVisible();
  const extras = useRef<{ update: (x: import("@/lib/start-wallpapers/live/layer").Extras) => void; destroy: () => void } | null>(null);

  useEffect(() => {
    if (!on || lib) return;
    let live = true;
    loadWallpapers().then((l) => live && setLib(l));
    return () => {
      live = false;
    };
  }, [on, lib]);

  // Rotation.
  useEffect(() => {
    if (!on || !lib) return;
    const pool = mode.wpCat;
    if (mode.wpRotate === "tab") {
      let cur = mode.wallpaper;
      if (rotated.current !== mode.id) {
        // A new Start page view: show the wallpaper pre-picked last time (its paint is what the tab opened with).
        rotated.current = mode.id;
        const st = getWp();
        const pre = st.next?.m === mode.id && lib.byId(st.next.id) && inPool(lib, st.next.id, pool, favs) ? st.next.id : null;
        cur = pre && pre !== mode.wallpaper ? pre : lib.random(pool, favs, mode.wallpaper);
        if (cur !== mode.wallpaper) updateMode(mode.id, { wallpaper: cur });
      }
      const st = getWp();
      const keep = st.next?.m === mode.id && st.next.id !== cur && st.next.id === upcoming && inPool(lib, upcoming, pool, favs);
      if (!keep) {
        const nx = lib.random(pool, favs, cur);
        setNextWp({ m: mode.id, id: nx, d: !!lib.byId(nx)?.dark });
        setUpcoming(nx);
      }
      return;
    }
    rotated.current = "";
    setUpcoming(null);
    if (mode.wpRotate === "off") return;
    // Hour / day: the pick follows the time slot, so all tabs agree; a manual pick sticks until the next slot.
    const rotate = mode.wpRotate;
    const check = () => {
      const slot = slotKey(rotate);
      if (slot !== mode.wpSlot) updateMode(mode.id, { wallpaper: lib.pick(pool, favs, lib.hash(slot), mode.wallpaper), wpSlot: slot });
    };
    check();
    if (!visible) return;
    const t = window.setInterval(check, 60_000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, lib, mode.id, mode.wpRotate, mode.wpCat, mode.wpSlot, mode.wallpaper, visible]);

  const next = useCallback(() => {
    if (!lib) return;
    updateMode(mode.id, { wallpaper: lib.random(mode.wpCat, favs, mode.wallpaper) });
  }, [lib, mode.id, mode.wpCat, mode.wallpaper, favs]);

  // Alt+Shift+W: next wallpaper (code, not key: Alt changes the character on some layouts).
  useEffect(() => {
    if (!on) return;
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey || e.code !== "KeyW" || e.repeat) return;
      e.preventDefault();
      next();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [on, next]);

  // Which wallpaper shows: on festival dates with the festive switch on, today's festive art wins.
  let shownId = mode.wallpaper;
  if (lib && on && store.seasonal) {
    const f = lib.festivalToday();
    if (!["harvest", "winter", "spring", "summer", "autumn"].includes(f.festival) && !lib.byId(mode.wallpaper)?.live) shownId = f.wp;
  }
  const photoId = on && isPhoto(shownId) ? shownId : null;
  const photoSlot = mode.wpRotate === "hour" || mode.wpRotate === "day" ? slotKey(mode.wpRotate) : mode.wpRotate === "tab" ? `tab${rotated.current}${mode.wallpaper}` : slotKey("day");

  // Context for dynamic wallpapers: theme, sun times (opt-in location), photos; refreshed every minute.
  const theme = typeof window === "undefined" ? "light" : siteTheme(mode.night);
  if (lib) {
    const loc = store.loc;
    lib.setWpContext({ now: undefined, theme, lat: loc?.lat, sun: loc ? lib.sunTimesAt(loc.lat, loc.lon) : undefined, photos: photo ? { [photo.id]: photo.url } : {} });
  }
  const dynamicShown = !!lib?.byId(shownId)?.dynamic;
  useEffect(() => {
    if (!on || !dynamicShown || !visible) return;
    setTick((n) => n + 1); // back on screen: re-resolve now (sky phase, moon) instead of up to a minute later
    const t = window.setInterval(() => setTick((n) => n + 1), 60_000);
    const onTheme = () => setTick((n) => n + 1);
    const mq = matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener?.("change", onTheme);
    window.addEventListener("storage", onTheme);
    return () => {
      clearInterval(t);
      mq.removeEventListener?.("change", onTheme);
      window.removeEventListener("storage", onTheme);
    };
  }, [on, dynamicShown, visible]);

  // Photo sources: fetched only while one is the wallpaper.
  useEffect(() => {
    if (!photoId) {
      setPhoto(null);
      return;
    }
    let live = true;
    let revoke: (() => void) | undefined;
    photoFor(photoId, photoSlot)
      .then((r) => {
        revoke = r.revoke;
        if (live) setPhoto({ id: photoId, url: r.url, pick: r.pick });
        else revoke?.();
      })
      .catch(() => live && setPhoto(null));
    return () => {
      live = false;
      revoke?.();
    };
  }, [photoId, photoSlot]);

  const wp = on && lib ? (lib.byId(shownId) ?? lib.byId(WP_DEFAULT)!) : null;
  const paintWp = wp && mode.wpRotate === "tab" && upcoming ? (lib!.byId(upcoming) ?? wp) : wp;
  const adj = adjOf(store, mode.id);
  // Before the library arrives, guess from what was shown last so the text does not flip.
  let dark = false;
  if (wp) dark = wp.dark || (!isNeutral(adj) && adj.bright <= BRIGHT_DARK);
  else if (on) {
    const st = getWp();
    dark = st.last?.id === mode.wallpaper ? st.last.d : mode.wpRotate === "tab" && st.next?.m === mode.id ? st.next.d : false;
  }
  // Night mode keeps the page dark: a light wallpaper gets dimmed instead.
  const overlay = !dark && mode.night ? Math.max(mode.wpDim, 55) : mode.wpDim;
  const textLight = dark || overlay >= DIM_DARK;
  // A light wallpaper shown in the light treatment also turns the page light (cards, text), like night forces dark.
  const forceLight = on && !textLight && !mode.night;

  useEffect(() => {
    if (wp) setLastWp(wp.id, dark);
  }, [wp, dark]);
  useEffect(() => {
    if (!forceLight) return;
    const html = document.documentElement;
    const wasDark = html.classList.contains("dark");
    html.classList.remove("dark");
    return () => {
      if (wasDark) html.classList.add("dark");
    };
  }, [forceLight]);

  // Extras layer: live renderer and colour controls (mounted only when needed).
  const liveId = wp?.live;
  const needExtras = on && !!wp && (!!liveId || !isNeutral(adj));
  const adjKey = JSON.stringify(adj);
  useEffect(() => {
    if (!needExtras) {
      extras.current?.destroy();
      extras.current = null;
      return;
    }
    let live = true;
    import("@/lib/start-wallpapers/live/layer").then((m) => {
      if (!live) return;
      extras.current ??= m.mountExtras();
      extras.current.update({ live: liveId, adj: isNeutral(adj) ? undefined : adj, overlay });
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needExtras, liveId, adjKey, overlay]);
  useEffect(
    () => () => {
      extras.current?.destroy();
      extras.current = null;
    },
    [],
  );

  const credit = photo && photo.id === wp?.id ? photo.pick : undefined;
  useCredit(on ? credit : undefined, textLight);

  void tick;
  // The next tab's first paint cannot use a blob URL (it dies with this page): cache the photo's https URL instead,
  // or for own photos just the source's still colour.
  let paint = paintWp ? paintWp.bg() : "";
  if (paintWp && photo && paintWp.id === photo.id && photo.url.startsWith("blob:")) {
    if (photo.pick) paint = paint.replace(photo.url, photo.pick.url);
    else {
      lib!.setWpContext({ photos: {} });
      paint = paintWp.bg();
      lib!.setWpContext({ photos: { [photo.id]: photo.url } });
    }
  }
  return {
    view: wp ? { id: wp.id, css: wp.bg(), paint, overlay } : null,
    textLight,
    next,
    credit,
  };
}
