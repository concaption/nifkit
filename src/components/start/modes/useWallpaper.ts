"use client";
// Wallpaper state for the Start page: loads the library (code-split) only while the mode shows a wallpaper,
// runs the rotation (every new tab / hour / day), Alt+Shift+W for the next one, and works out whether text over
// it should be light. Rotation "every new tab" pre-picks the next tab's wallpaper so its first paint is cached.
import { useCallback, useEffect, useRef, useState } from "react";
import { updateMode, type Mode } from "@/lib/focus/modes";
import { getWp, setLastWp, setNextWp, slotKey, useWpFavs, WP_DEFAULT } from "@/lib/start-wp";

type Lib = typeof import("@/lib/start-wallpapers");
let libPromise: Promise<Lib> | null = null;
/** Load the wallpaper library once (shared by the page, the picker and the keyboard shortcut). */
export const loadWallpapers = () => (libPromise ??= import("@/lib/start-wallpapers"));

/** Over a light wallpaper with the dim at or above this, text switches to the light treatment. */
const DIM_DARK = 45;

export type WallState = {
  /** What the fixed layer paints, or null while the library loads. */
  view: { id: string; css: string; paint: string; overlay: number } | null;
  /** Text over the page should be light (dark wallpaper, or a light one dimmed enough). */
  textLight: boolean;
  next: () => void;
};

function inPool(lib: Lib, id: string, pool: string, favs: string[]) {
  const ids = lib.poolIds(pool, favs);
  return ids === "gen" ? id.startsWith("gen:") : ids.includes(id);
}

export function useWallpaper(mode: Mode): WallState {
  const on = mode.bg === "wallpaper";
  const favs = useWpFavs();
  const [lib, setLib] = useState<Lib | null>(null);
  const [upcoming, setUpcoming] = useState<string | null>(null);
  const rotated = useRef("");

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
    const t = window.setInterval(check, 60_000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, lib, mode.id, mode.wpRotate, mode.wpCat, mode.wpSlot, mode.wallpaper]);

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

  const wp = on && lib ? (lib.byId(mode.wallpaper) ?? lib.byId(WP_DEFAULT)!) : null;
  const paintWp = wp && mode.wpRotate === "tab" && upcoming ? (lib!.byId(upcoming) ?? wp) : wp;
  // Before the library arrives, guess from what was shown last so the text does not flip.
  let dark = false;
  if (wp) dark = wp.dark;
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
    if (wp) setLastWp(wp.id, wp.dark);
  }, [wp]);
  useEffect(() => {
    if (!forceLight) return;
    const html = document.documentElement;
    const wasDark = html.classList.contains("dark");
    html.classList.remove("dark");
    return () => {
      if (wasDark) html.classList.add("dark");
    };
  }, [forceLight]);

  return {
    view: wp ? { id: wp.id, css: wp.bg(), paint: paintWp!.bg(), overlay } : null,
    textLight,
    next,
  };
}
