"use client";
// Zen mode controls for a tool page: a small icon toggle next to the favourite star, and two small icon buttons
// pinned to the top corner in zen mode (full screen, leave). Esc leaves zen mode unless a dialog or menu has it.
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Fullscreen, FullscreenExit, Maximize2, Minimize2 } from "@/components/icons";
import { useZen } from "@/lib/zen";

type Ui = { zenMode: string; zenModeTip: string; zenExit: string; zenFullscreen: string; zenExitFullscreen: string };

// Esc belongs to open dialogs, menus and listboxes; anywhere else (text fields included) it leaves zen mode.
const busy = (el: Element | null) => !!el?.closest("[role=dialog], [role=listbox], [role=menu], [role=combobox][aria-expanded=true]");

export function ZenToggle({ slug, ui }: { slug: string; ui: Ui }) {
  const [, setZen] = useZen(slug);
  // An icon button the same size and style as the favourite star beside it.
  return (
    <button
      type="button"
      onClick={() => setZen(true)}
      aria-label={ui.zenMode}
      title={`${ui.zenMode}: ${ui.zenModeTip}`}
      className="grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-border bg-surface-card text-text-muted shadow-xs transition-[color,border-color,transform] duration-150 hover:border-border-hover hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none active:scale-90"
    >
      <Maximize2 size={17} aria-hidden="true" />
    </button>
  );
}

/** In zen mode: two small icon buttons floating at the top centre (full screen, leave zen), clear of the tool's corner controls. Quiet until hovered. */
export function ZenBar({ slug, ui }: { slug: string; name?: string; ui: Ui }) {
  const [on, setZen] = useZen(slug);
  const [full, setFull] = useState(false);
  useEffect(() => {
    const onFs = () => setFull(!!document.fullscreenElement);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented && document.documentElement.dataset.zen !== undefined && !document.fullscreenElement && !busy(document.activeElement)) setZen(false);
    };
    document.addEventListener("fullscreenchange", onFs);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("fullscreenchange", onFs);
      document.removeEventListener("keydown", onKey);
    };
  }, [setZen]);
  if (!on) return null;
  const btn =
    "grid h-8 w-8 place-items-center rounded-lg text-text-secondary transition-colors hover:bg-surface-section hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none active:scale-90 touch:h-10 touch:w-10";
  // Portalled to <body>: an animated (transformed) ancestor would otherwise turn "fixed" into "inside the page".
  return createPortal(
    <div className="zen-bar animate-fade-in fixed start-1/2 top-2 z-40 -translate-x-1/2 rtl:translate-x-1/2 flex items-center gap-0.5 rounded-xl border border-border bg-surface-page/80 p-0.5 opacity-60 shadow-sm backdrop-blur transition-opacity duration-200 hover:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100">
      {"requestFullscreen" in document.documentElement && (
        <button
          type="button"
          className={btn}
          aria-label={full ? ui.zenExitFullscreen : ui.zenFullscreen}
          title={full ? ui.zenExitFullscreen : ui.zenFullscreen}
          onClick={() => (full ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {})}
        >
          {full ? <FullscreenExit size={16} aria-hidden="true" /> : <Fullscreen size={16} aria-hidden="true" />}
        </button>
      )}
      <button type="button" className={btn} onClick={() => setZen(false)} aria-label={ui.zenExit} title={`${ui.zenExit} (Esc)`}>
        <Minimize2 size={15} aria-hidden="true" />
      </button>
    </div>,
    document.body,
  );
}
