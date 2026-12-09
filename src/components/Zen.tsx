"use client";
// Zen mode controls for a tool page: a small icon toggle next to the favourite star, and two small icon buttons
// pinned to the top corner in zen mode (help, full screen, leave). Esc leaves zen mode unless a dialog or menu has it.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Fullscreen, FullscreenExit, Help, Maximize2, Minimize2 } from "@/components/icons";
import { useZen } from "@/lib/zen";
import { openHelp } from "@/lib/tool-chrome";
import { cn } from "@/lib/utils";

type Ui = { zenMode: string; zenModeTip: string; zenExit: string; zenFullscreen: string; zenExitFullscreen: string; helpTip?: string };

// Esc belongs to open dialogs, menus and listboxes; anywhere else (text fields included) it leaves zen mode.
const busy = (el: Element | null) => !!el?.closest("[role=dialog], [role=listbox], [role=menu], [role=combobox][aria-expanded=true]");

export function ZenToggle({ slug, ui, size = "md" }: { slug: string; ui: Ui; size?: "sm" | "md" }) {
  const [, setZen] = useZen(slug);
  // An icon button the same size and style as the favourite star beside it.
  return (
    <button
      type="button"
      onClick={() => setZen(true)}
      aria-label={ui.zenMode}
      title={`${ui.zenMode}: ${ui.zenModeTip}`}
      className={cn(
        "grid shrink-0 place-items-center rounded-lg text-text-muted transition-[color,background-color,border-color,transform] duration-150 hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none active:scale-90",
        size === "md" ? "h-10 w-10 border border-border bg-surface-card shadow-xs hover:border-border-hover" : "h-8 w-8 hover:bg-surface-section touch:h-10 touch:w-10",
      )}
    >
      <Maximize2 size={size === "md" ? 17 : 15} aria-hidden="true" />
    </button>
  );
}

/**
 * In zen mode: two small icon buttons in the top end corner (full screen, leave zen). The tool runs edge to edge,
 * so the bar stays hidden (and click-through) until the pointer touches that corner or a key focuses it, so it never
 * covers the tool's own corner controls. It shows for a moment on entering zen so people know where it is.
 * On touch screens (no hover) it is always shown.
 */
export function ZenBar({ slug, ui }: { slug: string; name?: string; ui: Ui }) {
  const [on, setZen] = useZen(slug);
  const [full, setFull] = useState(false);
  const [show, setShow] = useState(true);
  const over = useRef(false);
  useEffect(() => {
    if (!on) return;
    setShow(true);
    let hide = setTimeout(() => !over.current && setShow(false), 2500);
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      const rtl = document.documentElement.dir === "rtl";
      const near = e.clientY < 16 && (rtl ? e.clientX < 120 : e.clientX > window.innerWidth - 120);
      if (near || over.current) {
        clearTimeout(hide);
        setShow(true);
      } else {
        clearTimeout(hide);
        hide = setTimeout(() => !over.current && setShow(false), 400);
      }
    };
    document.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      clearTimeout(hide);
      document.removeEventListener("pointermove", onMove);
    };
  }, [on]);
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
    <div
      onPointerEnter={() => ((over.current = true), setShow(true))}
      onPointerLeave={() => ((over.current = false), setShow(false))}
      className={cn(
        "zen-bar fixed end-1.5 top-1.5 z-40 flex items-center gap-0.5 rounded-xl border border-border bg-surface-card/90 p-0.5 shadow-md backdrop-blur transition-[opacity,transform] duration-200 focus-within:pointer-events-auto focus-within:translate-y-0 focus-within:opacity-100 [@media(hover:none)]:pointer-events-auto [@media(hover:none)]:translate-y-0 [@media(hover:none)]:opacity-100",
        show ? "translate-y-0 opacity-100" : "pointer-events-none -translate-y-2 opacity-0",
      )}
    >
      {ui.helpTip && (
        <button type="button" className={btn} onClick={openHelp} aria-label={ui.helpTip} title={`${ui.helpTip} (?)`} aria-haspopup="dialog">
          <Help size={16} aria-hidden="true" />
        </button>
      )}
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
