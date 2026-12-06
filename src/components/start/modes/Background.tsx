"use client";
// Start page background layer (plain, gradient, moving gradient, pastel mesh, dusk, dot grid, night, own image,
// wallpaper from the procedural library) and the night-mode treatment (dark theme, warm dim overlay, no animation).
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { loadBgImage } from "@/lib/start";
import type { Bg, Mode } from "@/lib/focus/modes";
import type { WallState } from "./useWallpaper";
import { usePageVisible, useReducedMotion } from "@/lib/start-time";

/** Backgrounds that are always dark, so text over them uses the light "over an image" treatment. */
export const DARK_BGS: Bg[] = ["image", "night", "dusk"];
/** Whether text over this mode's background should be light; a wallpaper decides for itself (see useWallpaper). */
export const isDarkBg = (mode: Pick<Mode, "bg">, wall?: Pick<WallState, "textLight">) => (mode.bg === "wallpaper" ? !!wall?.textLight : DARK_BGS.includes(mode.bg));
/** Skip caching a first paint bigger than this (localStorage is read on every new tab). */
const PAINT_MAX = 24_000;
/** Backgrounds painted by a CSS class (globals.css, .start-bg-*), shared with the swatches in Customize. */
const PAINTED: Bg[] = ["gradient", "mesh", "dusk", "dots", "night"];

/** Where theme-script.ts finds the last painted background for the next new tab. */
const PAINT_KEY = "nifkit:start-paint";
type Paint = { i: string; c?: string; z?: string } | null;
function savePaint(p: Paint) {
  try {
    if (p) localStorage.setItem(PAINT_KEY, JSON.stringify(p));
    else localStorage.removeItem(PAINT_KEY);
  } catch {}
}
/** Drop the pre-paint from <html> once the real layer is up (or when leaving the Start page). */
export function clearPrePaint() {
  const h = document.documentElement;
  if (!("startPaint" in h.dataset)) return;
  delete h.dataset.startPaint;
  for (const k of ["backgroundImage", "backgroundColor", "backgroundSize", "backgroundPosition", "backgroundAttachment"] as const) h.style[k] = "";
}
/** A tiny JPEG of the photo (about 2 KB) to show blurred on the next new tab until the real one loads. */
async function thumb(src: string, dim: number): Promise<string | null> {
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = 48;
    c.height = Math.max(1, Math.round((48 * img.naturalHeight) / img.naturalWidth));
    const g = c.getContext("2d")!;
    g.drawImage(img, 0, 0, c.width, c.height);
    g.fillStyle = `rgb(0 0 0 / ${dim / 100})`;
    g.fillRect(0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.6);
  } catch {
    return null;
  }
}

export default function Background({ bg, dim, still, dark, wall }: { bg: Bg; dim: number; still: boolean; dark: boolean; wall?: WallState["view"] }) {
  const [url, setUrl] = useState<string | null>(null);
  const moving = useRef<HTMLDivElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);
  const visible = usePageVisible();
  const reduced = useReducedMotion();
  const drift = useRef<Animation | null>(null);
  useEffect(() => {
    if (bg !== "image") return;
    let u: string | null = null;
    let live = true;
    loadBgImage().then((b) => {
      if (!live || !b) return;
      u = URL.createObjectURL(b);
      setUrl(u);
    });
    const reload = () =>
      loadBgImage().then((b) => {
        if (!b || !live) return;
        if (u) URL.revokeObjectURL(u);
        u = URL.createObjectURL(b);
        setUrl(u);
      });
    window.addEventListener("nifkit:start-bg", reload);
    return () => {
      live = false;
      window.removeEventListener("nifkit:start-bg", reload);
      if (u) URL.revokeObjectURL(u);
      setUrl(null);
    };
  }, [bg]);
  const on = PAINTED.includes(bg) || bg === "aurora" || (bg === "image" && !!url) || (bg === "wallpaper" && !!wall);
  // The body paints the page colour; let the fixed layer below show through while a background is on.
  useEffect(() => {
    if (!on) return;
    const prev = document.body.style.background;
    document.body.style.background = "transparent";
    // Over a photo the footer's muted text is unreadable, so give it the page colour back.
    const foot = dark ? document.querySelector<HTMLElement>("footer") : null;
    const prevFoot = foot?.style.background ?? "";
    if (foot) foot.style.background = "rgb(var(--fx-surface-page))";
    return () => {
      document.body.style.background = prev;
      if (foot) foot.style.background = prevFoot;
    };
  }, [on, bg, dark]);
  // Remember what was painted (resolved colours, so CSS variables are baked in) for the next tab's first frame.
  useEffect(() => {
    // Keep the cached first paint on <html> until the wallpaper library has loaded and the layer is up.
    if (bg === "wallpaper" && !wall) return;
    const id = requestAnimationFrame(() => {
      clearPrePaint();
      if (bg === "image") {
        if (url) void thumb(url, dim).then((d) => d && savePaint({ i: `url(${d})`, c: "#000", z: "cover" }));
        return;
      }
      if (bg === "wallpaper") {
        // Cache the wallpaper the next tab will open with (with "every new tab" rotation, the pre-picked one), resolved
        // through a hidden probe so accent variables are baked in; the dim overlay rides along as a first layer.
        if (!wall) return;
        const probe = document.createElement("div");
        probe.style.cssText = "position:fixed;visibility:hidden;pointer-events:none;inset:0";
        probe.style.background = wall.paint;
        document.body.appendChild(probe);
        const cs = getComputedStyle(probe);
        let i = cs.backgroundImage;
        let z = cs.backgroundSize;
        const c = cs.backgroundColor;
        probe.remove();
        if (!i || i === "none" || i.length > PAINT_MAX) return savePaint(null);
        if (wall.overlay > 0) {
          const o = `rgba(0, 0, 0, ${wall.overlay / 100})`;
          i = `linear-gradient(${o}, ${o}), ${i}`;
          z = `auto, ${z}`;
        }
        return savePaint({ i, c, z });
      }
      const el = bg === "aurora" ? moving.current : layerRef.current;
      if (!el) return savePaint(null);
      const cs = getComputedStyle(el);
      savePaint(cs.backgroundImage && cs.backgroundImage !== "none" ? { i: cs.backgroundImage, c: getComputedStyle(layerRef.current ?? el).backgroundColor, z: cs.backgroundSize } : null);
    });
    return () => cancelAnimationFrame(id);
  }, [bg, url, dim, wall?.paint, wall?.overlay]);
  // Slow drift for the moving gradient (Web Animations; off for reduced motion and night).
  useEffect(() => {
    const el = moving.current;
    if (bg !== "aurora" || still || !el?.animate || reduced) return;
    const a = el.animate(
      [
        { transform: "translate3d(-6%, -4%, 0) scale(1.05) rotate(0deg)" },
        { transform: "translate3d(5%, 3%, 0) scale(1.15) rotate(8deg)" },
        { transform: "translate3d(-3%, 6%, 0) scale(1.08) rotate(-6deg)" },
      ],
      { duration: 90000, iterations: Infinity, direction: "alternate", easing: "ease-in-out" },
    );
    drift.current = a;
    return () => {
      a.cancel();
      drift.current = null;
    };
  }, [bg, still, reduced]);
  // Hold the drift while the tab is hidden (it resumes where it stopped).
  useEffect(() => {
    const a = drift.current;
    if (!a) return;
    if (visible) a.play();
    else a.pause();
  }, [visible, bg, still, reduced]);
  if (!on) return null;
  // Portal to <body>: an ancestor with a transform would otherwise clip the fixed layer to the content width.
  const layer = "pointer-events-none fixed inset-0 -z-10";
  if (bg === "wallpaper" && wall)
    return createPortal(
      <div ref={layerRef} aria-hidden="true" className={layer} style={{ background: wall.css }}>
        {wall.overlay > 0 && <div className="absolute inset-0 bg-black" style={{ opacity: wall.overlay / 100 }} />}
      </div>,
      document.body,
    );
  if (PAINTED.includes(bg)) return createPortal(<div ref={layerRef} aria-hidden="true" className={`${layer} start-bg start-bg-${bg}`} />, document.body);
  if (bg === "aurora")
    return createPortal(
      <div ref={layerRef} aria-hidden="true" className={`${layer} start-bg overflow-hidden`}>
        <div ref={moving} className="start-bg start-bg-aurora absolute -inset-[15%] will-change-transform" style={{ filter: "blur(30px)" }} />
      </div>,
      document.body,
    );
  return createPortal(
    <div aria-hidden="true" className={`${layer} bg-cover bg-center`} style={{ backgroundImage: `url(${url})` }}>
      <div className="absolute inset-0 bg-black" style={{ opacity: dim / 100 }} />
    </div>,
    document.body,
  );
}

/** Night treatment: force the dark theme while on, plus a warm, dim overlay. Restores the theme on leave. */
export function NightLayer({ on }: { on: boolean }) {
  useEffect(() => {
    if (!on) return;
    const html = document.documentElement;
    const wasDark = html.classList.contains("dark");
    html.classList.add("dark");
    return () => {
      if (!wasDark) html.classList.remove("dark");
    };
  }, [on]);
  if (!on) return null;
  return createPortal(
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[90]" style={{ background: "rgb(255 120 30 / 0.07)", mixBlendMode: "multiply", boxShadow: "inset 0 0 0 100vmax rgb(0 0 0 / 0.18)" }} />,
    document.body,
  );
}

/** Shrink big photos before saving them, so the page stays quick to open. */
export async function shrink(file: File): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file);
    const s = Math.min(1, 2560 / Math.max(bmp.width, bmp.height));
    if (s === 1 && file.size < 1.5e6) return file;
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * s);
    c.height = Math.round(bmp.height * s);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise<Blob>((res) => c.toBlob((b) => res(b ?? file), "image/jpeg", 0.86));
  } catch {
    return file;
  }
}
