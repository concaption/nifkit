"use client";
// Start page background layer (plain, gradient, own image, slow moving gradient, night) and the night-mode
// treatment (dark theme, warm dim overlay, no animation).
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { loadBgImage } from "@/lib/start";
import type { Bg } from "@/lib/focus/modes";

const GRADIENT =
  "radial-gradient(70% 55% at 12% 0%, rgb(var(--fx-brand-primary) / 0.20), transparent 70%), radial-gradient(55% 50% at 95% 20%, rgb(var(--fx-brand-primary-hover) / 0.16), transparent 70%), radial-gradient(60% 60% at 50% 110%, rgb(var(--fx-brand-primary-strong) / 0.14), transparent 70%), rgb(var(--fx-surface-page))";
const AURORA =
  "radial-gradient(40% 35% at 20% 25%, rgb(var(--fx-brand-primary) / 0.26), transparent 70%), radial-gradient(35% 40% at 80% 30%, rgb(var(--fx-brand-primary-hover) / 0.22), transparent 70%), radial-gradient(45% 40% at 45% 80%, rgb(var(--fx-brand-primary-strong) / 0.2), transparent 70%), radial-gradient(30% 30% at 85% 85%, rgb(var(--fx-brand-primary) / 0.16), transparent 70%)";
const NIGHT = "radial-gradient(80% 60% at 50% 0%, rgb(60 22 8 / 0.55), transparent 70%), rgb(10 7 6)";

export default function Background({ bg, dim, still }: { bg: Bg; dim: number; still: boolean }) {
  const [url, setUrl] = useState<string | null>(null);
  const moving = useRef<HTMLDivElement>(null);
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
  const on = bg === "gradient" || bg === "aurora" || bg === "night" || (bg === "image" && !!url);
  // The body paints the page colour; let the fixed layer below show through while a background is on.
  useEffect(() => {
    if (!on) return;
    const prev = document.body.style.background;
    document.body.style.background = "transparent";
    // Over a photo the footer's muted text is unreadable, so give it the page colour back.
    const foot = bg === "image" || bg === "night" ? document.querySelector<HTMLElement>("footer") : null;
    const prevFoot = foot?.style.background ?? "";
    if (foot) foot.style.background = "rgb(var(--fx-surface-page))";
    return () => {
      document.body.style.background = prev;
      if (foot) foot.style.background = prevFoot;
    };
  }, [on, bg]);
  // Slow drift for the moving gradient (Web Animations; off for reduced motion and night).
  useEffect(() => {
    const el = moving.current;
    if (bg !== "aurora" || still || !el?.animate || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const a = el.animate(
      [
        { transform: "translate3d(-6%, -4%, 0) scale(1.05) rotate(0deg)" },
        { transform: "translate3d(5%, 3%, 0) scale(1.15) rotate(8deg)" },
        { transform: "translate3d(-3%, 6%, 0) scale(1.08) rotate(-6deg)" },
      ],
      { duration: 90000, iterations: Infinity, direction: "alternate", easing: "ease-in-out" },
    );
    return () => a.cancel();
  }, [bg, still]);
  if (!on) return null;
  // Portal to <body>: an ancestor with a transform would otherwise clip the fixed layer to the content width.
  const layer = "pointer-events-none fixed inset-0 -z-10";
  if (bg === "gradient") return createPortal(<div aria-hidden="true" className={layer} style={{ background: GRADIENT }} />, document.body);
  if (bg === "night") return createPortal(<div aria-hidden="true" className={layer} style={{ background: NIGHT }} />, document.body);
  if (bg === "aurora")
    return createPortal(
      <div aria-hidden="true" className={`${layer} overflow-hidden`} style={{ background: "rgb(var(--fx-surface-page))" }}>
        <div ref={moving} className="absolute -inset-[15%] will-change-transform" style={{ background: AURORA, filter: "blur(30px)" }} />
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
