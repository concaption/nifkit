"use client";
// Home design library (2026-12-06): a searchable gallery of ready-made modes (src/lib/start-designs.ts). Each card
// shows a live miniature of the design (the real layout template, rendered at 1280 px wide with placeholder widgets
// and scaled down, mounted only when the card scrolls into view). "Try" previews it on the page without saving
// (Esc returns), "Use" adds it as a new mode and switches to it, "Customize a copy" adds it and opens Customize.
import { useEffect, useMemo, useRef, useState } from "react";
import { Eye, Search, SlidersHorizontal } from "@/components/icons";
import ToolIcon from "@/components/ToolIcon";
import { Button } from "@/components/ui/Button";
import { CloseButton } from "@/components/ui/IconButton";
import { SearchInput } from "@/components/ui/SearchInput";
import { DESIGNS, DESIGN_GROUPS, designSlugs, type Design, type DesignGroup } from "@/lib/start-designs";
import { modeFromData, type Mode } from "@/lib/focus/modes";
import { isBase, sizeOf, toolOf, type BaseWidgetId, type WidgetSlot } from "@/lib/start";
import { cn } from "@/lib/utils";
import Sheet from "../os/Sheet";
import { useOS } from "../os/context";
import { WIDGET_ICON } from "../os/widgetIcons";
import TemplateLayout, { type Zone } from "../Layouts";
import { loadWallpapers } from "./useWallpaper";
import { CARD } from "../widgets/common";

type Filter = "all" | DesignGroup;

export const designName = (d: Design, ui: Record<string, string>) => ui[`startDz_${d.id}`] ?? d.id;

export default function DesignGallery({ open, onClose, onTry, onUse, onCopy }: { open: boolean; onClose: () => void; onTry: (d: Design) => void; onUse: (d: Design) => void; onCopy: (d: Design) => void }) {
  const { ui, tool, need, ix } = useOS();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  useEffect(() => {
    if (open) need();
  }, [open, need]);
  // Search text per design: name, persona line, group, tags, colours, layout, typeface and every tool it holds.
  const hay = useMemo(
    () =>
      new Map(
        DESIGNS.map((d) => [
          d.id,
          [designName(d, ui), ui[`startDzP_${d.id}`], ui[`startDzG_${d.group}`], d.tags, d.colors, ui[`startL_${d.data.layout}`], d.data.font, d.data.accent, ...designSlugs(d).flatMap((s) => [s.replace(/-/g, " "), tool(s)?.name ?? ""])]
            .join(" ")
            .toLowerCase(),
        ]),
      ),
    [ui, tool, ix], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const list = DESIGNS.filter((d) => (filter === "all" || d.group === filter) && words.every((w) => hay.get(d.id)!.includes(w)));
  const count = (g: Filter) => DESIGNS.filter((d) => (g === "all" || d.group === g) && words.every((w) => hay.get(d.id)!.includes(w))).length;
  return (
    <Sheet open={open} onClose={onClose} label={ui.startDesigns} kind="full">
      <div className="mx-auto flex h-full w-full max-w-7xl flex-col">
        <div className="px-4 pb-3 pt-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="min-w-0 flex-1">
              <h2 className="text-[18px] font-semibold text-text-primary">{ui.startDesigns}</h2>
              <p className="text-[13px] text-text-secondary">{ui.startDesignsDesc.replace("{n}", String(DESIGNS.length))}</p>
            </div>
            <CloseButton onClick={onClose} label={ui.startClose} />
          </div>
          <div className="mt-3">
            <SearchInput value={q} onChange={setQ} debounceMs={60} placeholder={ui.startDesignsSearch} ariaLabel={ui.startDesignsSearch} autoFocus />
          </div>
          <div className="start-swipe -mx-4 mt-3 flex gap-1.5 overflow-x-auto px-4 sm:-mx-6 sm:px-6" role="group" aria-label={ui.startDesignsFilter}>
            {(["all", ...DESIGN_GROUPS] as Filter[]).map((g) => (
              <button
                key={g}
                type="button"
                aria-pressed={filter === g}
                onClick={() => setFilter(g)}
                className={cn(
                  "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium transition-colors focus-visible:shadow-focus focus-visible:outline-none touch:h-11",
                  filter === g ? "border-text-primary bg-text-primary text-surface-page" : "border-border bg-surface-card text-text-secondary hover:border-border-hover hover:text-text-primary",
                )}
              >
                {g === "all" ? ui.startDesignsAll : ui[`startDzG_${g}`]}
                <span className={cn("tabular-nums", filter === g ? "opacity-70" : "text-text-tertiary")}>{count(g)}</span>
              </button>
            ))}
          </div>
        </div>
        <p className="sr-only" aria-live="polite">
          {ui.startDesignsCount.replace("{n}", String(list.length))}
        </p>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-8 pt-1 sm:px-6">
          {list.length ? (
            <ul className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {list.map((d) => (
                <li key={d.id}>
                  <DesignCard d={d} onTry={() => onTry(d)} onUse={() => onUse(d)} onCopy={() => onCopy(d)} />
                </li>
              ))}
            </ul>
          ) : (
            <div className="grid place-items-center py-20 text-center text-[14px] text-text-secondary">
              <Search size={22} aria-hidden="true" className="mb-2 text-text-tertiary" />
              {ui.startDesignsNone}
            </div>
          )}
        </div>
      </div>
    </Sheet>
  );
}

function DesignCard({ d, onTry, onUse, onCopy }: { d: Design; onTry: () => void; onUse: () => void; onCopy: () => void }) {
  const { ui } = useOS();
  const name = designName(d, ui);
  return (
    <article className="group/dz flex h-full flex-col overflow-hidden rounded-2xl border border-border bg-surface-card shadow-xs transition-shadow hover:shadow-card">
      <button type="button" onClick={onTry} className="block w-full focus-visible:shadow-focus focus-visible:outline-none" aria-label={`${ui.startDesignTry}: ${name}`}>
        <MiniPreview d={d} />
      </button>
      <div className="flex flex-1 flex-col gap-3 p-3.5">
        <div className="min-w-0">
          <h3 className="truncate text-[14.5px] font-semibold text-text-primary">{name}</h3>
          <p className="line-clamp-2 text-[12.5px] leading-[18px] text-text-secondary">{ui[`startDzP_${d.id}`]}</p>
        </div>
        <div className="mt-auto flex items-center gap-1.5">
          <Button size="sm" variant="primary" className="flex-1" onClick={onUse} aria-label={`${ui.startDesignUse}: ${name}`}>
            {ui.startDesignUse}
          </Button>
          <Button size="sm" variant="secondary" className="gap-1.5" onClick={onTry} aria-label={`${ui.startDesignTry}: ${name}`}>
            <Eye size={14} aria-hidden="true" />
            {ui.startDesignTry}
          </Button>
          <Button size="sm" variant="ghost" className="!px-2.5" onClick={onCopy} aria-label={`${ui.startDesignCopy}: ${name}`} title={ui.startDesignCopy}>
            <SlidersHorizontal size={15} aria-hidden="true" />
          </Button>
        </div>
      </div>
    </article>
  );
}

const FRAME = 1280;
const FONT: Record<string, string | undefined> = { sans: "var(--fx-stack-sans)", serif: "var(--fx-stack-serif)", mono: "var(--fx-stack-mono)", rounded: "var(--fx-stack-rounded)" };

/**
 * A design rendered at 1280 px and scaled to the card: real template, placeholder widgets, its background. Built only
 * once near the viewport (IntersectionObserver); after that content-visibility lets the browser skip painting and
 * laying out previews that are scrolled away (the box keeps its size from aspect-ratio, so nothing moves).
 */
export function MiniPreview({ d, mode: given }: { d?: Design; mode?: Mode }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  const [seen, setSeen] = useState(false);
  const [wpBg, setWpBg] = useState<{ bg: string; dark: boolean } | null>(null);
  const mode = useMemo<Mode>(() => given ?? { id: `dz-${d!.id}`, ...modeFromData(d!.data) }, [d, given]);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => e.isIntersecting && (setSeen(true), io.disconnect()), { rootMargin: "200px" });
    io.observe(el);
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    return () => (io.disconnect(), ro.disconnect());
  }, []);
  useEffect(() => {
    if (!seen || mode.bg !== "wallpaper") return;
    let live = true;
    loadWallpapers()
      .then((lib) => {
        const wp = lib.byId(mode.wallpaper);
        if (live && wp) setWpBg({ bg: wp.bg(), dark: wp.dark });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [seen, mode.bg, mode.wallpaper]);
  const dark = mode.night || mode.bg === "night" || !!wpBg?.dark;
  const slots = mode.widgets.filter((x) => x.on);
  const scale = w ? w / FRAME : 0;
  return (
    <div
      ref={box}
      className={cn("relative aspect-[16/10] w-full overflow-hidden [content-visibility:auto]", mode.bg !== "wallpaper" && `start-bg start-bg-${mode.bg === "image" ? "plain" : mode.bg}`, mode.bg === "wallpaper" && !wpBg && "bg-surface-section")}
      style={wpBg ? { background: wpBg.bg } : undefined}
      aria-hidden="true"
    >
      {seen && scale > 0 && (
        <div
          inert
          data-img={dark || undefined}
          data-cards={mode.cards}
          data-radius={mode.radius}
          data-palette={mode.accent === "site" || mode.accent === "orange" ? undefined : mode.accent}
          className={cn("group/start pointer-events-none absolute start-0 top-0 px-16 pt-8 [&_.sticky]:!static [transform-origin:top_left] rtl:[transform-origin:top_right]", dark && "text-white")}
          style={{ width: FRAME, transform: `scale(${scale})`, fontFamily: FONT[mode.font] }}
        >
          <div className={cn("mx-auto", mode.width === "narrow" ? "max-w-3xl" : mode.width === "full" ? "max-w-none" : mode.width === "wide" ? "max-w-6xl" : "max-w-5xl", mode.valign === "center" && "pt-24")}>
            <div className="mb-10 flex items-center gap-3 opacity-60">
              <span className={cn("h-5 w-24 rounded-full", dark ? "bg-white/25" : "bg-text-primary/15")} />
              <span className={cn("h-5 w-5 rounded-full", dark ? "bg-white/25" : "bg-text-primary/15")} />
            </div>
            {mode.layout === "grid" ? <GridMini mode={mode} slots={slots} dark={dark} /> : <TemplateLayout mode={mode} slots={slots} render={(x, zone) => <Mini w={x} zone={zone} mode={mode} dark={dark} />} />}
          </div>
        </div>
      )}
    </div>
  );
}

function GridMini({ mode, slots, dark }: { mode: Mode; slots: WidgetSlot[]; dark: boolean }) {
  const cols = mode.cols;
  return (
    <div className="grid gap-6" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
      {slots.map((x) => (
        <div key={x.id} style={{ gridColumn: `span ${Math.min(cols, sizeOf(x) === "l" ? cols : sizeOf(x) === "m" ? 2 : 1)}` }}>
          <Mini w={x} zone="col" mode={mode} dark={dark} />
        </div>
      ))}
    </div>
  );
}

const H: Partial<Record<BaseWidgetId, number>> = { onething: 70, pomodoro: 300, stats: 230, worldclocks: 150, countdowns: 110, shortcuts: 120, favourites: 120, recent: 80, note: 150, todo: 190, quote: 110, breathing: 230, habits: 150, flashcards: 100, news: 330, radio: 120, sounds: 220 };

function Mini({ w, zone, mode, dark }: { w: WidgetSlot; zone: Zone; mode: Mode; dark: boolean }) {
  const { tool } = useOS();
  const cat = (s: string) => tool(s)?.category ?? "utilities";
  const bar = dark ? "bg-white/25" : "bg-text-primary/12";
  const label = <span className={cn("mb-3 block h-3 w-28 rounded-full", bar)} />;
  if (w.id === "clock") {
    const big = zone === "main" && (mode.layout === "minimal" || mode.layout === "relax" || mode.layout === "night");
    const start = mode.layout === "dashboard" && zone === "band";
    if (mode.clockStyle === "analog") {
      const s = big ? 280 : zone === "hero" ? 150 : 200;
      return (
        <div className={cn("flex", start ? "justify-start" : "justify-center")}>
          <span className={cn("block rounded-full border-[6px]", dark ? "border-white/40 bg-black/30" : "border-text-primary/25 bg-surface-card")} style={{ width: s, height: s }} />
        </div>
      );
    }
    if (mode.clockStyle === "flip") {
      const s = big ? 156 : 104;
      return (
        <div className={cn("flex gap-4", start ? "justify-start" : "justify-center")}>
          {[0, 1].map((i) => (
            <span key={i} className={cn("grid place-items-center rounded-2xl text-[80px] font-semibold", dark ? "bg-black/40 text-white" : "bg-surface-card text-text-primary shadow-card")} style={{ width: s * 1.05, height: s }}>
              {i ? "41" : "09"}
            </span>
          ))}
        </div>
      );
    }
    return <p className={cn("font-semibold leading-none tracking-tight", big ? "text-[150px]" : zone === "hero" || zone === "band" ? "text-[90px]" : "text-[80px]", start ? "text-start" : "text-center", dark ? "text-white" : "text-text-primary")}>9:41</p>;
  }
  if (w.id === "search") return <div className={cn("mx-auto h-14 w-full max-w-2xl rounded-2xl border", dark ? "border-white/25 bg-white/10" : "border-border bg-surface-card shadow-xs")} />;
  if (zone === "dock" || w.id === "dock") {
    const tools = w.id === "dock" ? (w.tools ?? []).slice(0, 7) : [];
    return (
      <div className={cn("mx-auto flex w-fit items-center gap-2 rounded-full border p-2", dark ? "border-white/15 bg-black/40" : "border-border bg-surface-card/80 shadow-card")}>
        {tools.length
          ? tools.map((s) => <ToolIcon key={s} slug={s} category={cat(s)} size="md" className="!rounded-[14px]" />)
          : Array.from({ length: 8 }, (_, i) => <span key={i} className={cn("h-11 w-11 rounded-full", i === 0 ? "bg-brand-primary" : bar)} />)}
      </div>
    );
  }
  if (w.id.startsWith("tool:")) {
    const slug = toolOf(w.id);
    return (
      <div className={cn(CARD, "flex items-center gap-4 p-5")}>
        <ToolIcon slug={slug} category={cat(slug)} size="lg" />
        <span className="flex-1 space-y-2">
          <span className={cn("block h-3.5 w-2/3 rounded-full", bar)} />
          <span className={cn("block h-3 w-1/2 rounded-full", bar)} />
        </span>
        <span className="h-9 w-20 rounded-xl bg-brand-primary/70" />
      </div>
    );
  }
  const id = w.id as BaseWidgetId;
  const I = isBase(w.id) ? WIDGET_ICON[id] : null;
  const h = w.id.startsWith("cat:") ? 200 : (H[id] ?? 120);
  return (
    <div>
      {label}
      <div className={cn(CARD, "relative overflow-hidden p-5")} style={{ height: h }}>
        {I && <I size={26} className="text-brand-primary" />}
        <span className="mt-4 block space-y-2.5">
          {Array.from({ length: Math.max(1, Math.floor((h - 70) / 34)) }, (_, i) => (
            <span key={i} className={cn("block h-3 rounded-full", bar)} style={{ width: `${88 - ((i * 23) % 40)}%` }} />
          ))}
        </span>
      </div>
    </div>
  );
}
