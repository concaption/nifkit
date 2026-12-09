"use client";
// Once the tool's title block ([data-tool-hero]) scrolls under the site header, the header turns into the tool's bar:
// tool icon and name (tap to go back to the top), the tool's own actions (rendered there by kit HeaderActions), help,
// zen mode and the favourite star. It fades and slides in and out. On phones it takes the place of the language,
// sound and theme buttons (html[data-toolbar] in globals.css) so the bar fits one row.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import FavouriteButton from "./FavouriteButton";
import { HelpButton } from "./ToolHelp";
import { ZenToggle } from "./Zen";
import { setHeaderSlot } from "@/lib/tool-chrome";
import { cn } from "@/lib/utils";

type Ui = { helpTip: string; top: string; zenMode: string; zenModeTip: string; zenExit: string; zenFullscreen: string; zenExitFullscreen: string };

export default function ToolHeaderBar({ slug, name, icon, ui }: { slug: string; name: string; icon: ReactNode; ui: Ui }) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [on, setOn] = useState(false);
  const actions = useRef<HTMLDivElement>(null);

  useEffect(() => setHost(document.getElementById("hdr-tool")), []);

  useEffect(() => {
    const hero = document.querySelector("[data-tool-hero]");
    if (!hero) return;
    const header = document.querySelector("header");
    const h = () => header?.getBoundingClientRect().height ?? 56;
    const io = new IntersectionObserver(([e]) => setOn(!e.isIntersecting && e.boundingClientRect.top < h()), { rootMargin: `-${Math.round(h())}px 0px 0px 0px` });
    io.observe(hero);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (on) root.dataset.toolbar = "";
    else delete root.dataset.toolbar;
    return () => void delete root.dataset.toolbar;
  }, [on]);

  useEffect(() => {
    setHeaderSlot(actions.current);
    return () => setHeaderSlot(null);
  }, [host]);

  if (!host) return null;
  return createPortal(
    <div
      inert={!on}
      aria-hidden={!on}
      className={cn(
        "tool-bar flex min-w-0 flex-1 items-center gap-1 transition-[opacity,transform] duration-200 ease-out motion-reduce:transition-none",
        on ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-1.5 opacity-0",
      )}
    >
      <button
        type="button"
        onClick={() => window.scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })}
        title={ui.top}
        className="flex min-w-0 items-center gap-2 rounded-lg py-1 pe-2 ps-1 text-start transition-colors hover:bg-surface-section focus-visible:shadow-focus focus-visible:outline-none"
      >
        <span className="shrink-0 [&>*]:!h-7 [&>*]:!w-7 [&>*]:!rounded-lg">{icon}</span>
        <span className="min-w-0 truncate text-[14px] font-semibold text-text-primary">{name}</span>
      </button>
      <span className="flex-1" />
      <div ref={actions} className="flex shrink-0 items-center gap-0.5 empty:hidden sm:[&:not(:empty)]:me-1 sm:[&:not(:empty)]:border-e sm:[&:not(:empty)]:border-border sm:[&:not(:empty)]:pe-1.5" />
      <HelpButton ui={ui} size="sm" />
      <span className="max-sm:hidden">
        <ZenToggle slug={slug} ui={ui} size="sm" />
      </span>
      <FavouriteButton slug={slug} name={name} variant="card" className="shrink-0 opacity-100" />
    </div>,
    host,
  );
}
