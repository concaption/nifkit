"use client";
// Generic tool widgets for every tool in the registry, built from the search index (name, description,
// category, icon) so no tool pack loads with the Start page:
//   tool:<slug> at size S  -> app icon (consecutive icons and folders share one icon grid, like a home screen)
//   tool:<slug> at size M/L -> tool card (open, or "open here" in a side panel that lazy-loads the real tool)
//   cat:<category>          -> category section (list at S/M, icon grid at L) with "See all"
//   folder:<id>             -> app folder (2x2 preview, opens a sheet to launch, rename, add and remove tools)
//   dock                    -> dock row of up to 10 tools plus the app drawer button
import dynamic from "next/dynamic";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { ArrowUpRight, ChevronRight, LayoutGrid, PanelRight, Pencil } from "@/components/icons";
import * as Icons from "@/components/icons";
import type { IconComponent } from "@/components/icons";
import ToolIcon from "@/components/ToolIcon";
import { Button } from "@/components/ui/Button";
import { rememberTool } from "@/components/CommandPalette";
import { useFavourites } from "@/lib/favourites";
import { CATEGORY_STYLE } from "@/lib/categories";
import type { Category } from "@/lib/tools";
import { catOf, sizeOf, toolOf, type WidgetSlot } from "@/lib/start";
import { cn } from "@/lib/utils";
import { CARD, Label, ACTION } from "../widgets/common";
import { NO_PANEL, toolsIn, useOS, type IndexTool } from "./context";

const EditTools = dynamic(() => import("./EditTools"), { ssr: false });

/** Is this slot drawn as an app icon (so it joins its neighbours' icon grid)? */
export const isIconSlot = (w: WidgetSlot) => (w.id.startsWith("tool:") && sizeOf(w) === "s") || w.id.startsWith("folder:");

const TILE_TEXT = "text-text-primary group-data-[img]/start:text-white group-data-[img]/start:[text-shadow:0_1px_8px_rgb(0_0_0/0.55)]";
const LIFT = "transition-transform duration-150 hover:-translate-y-0.5 motion-reduce:hover:translate-y-0";

/** One app icon: a 56 px tile and a two-line name, like a phone home screen. */
export function ToolTile({ t, className }: { t: IndexTool; className?: string }) {
  const { locale } = useOS();
  return (
    <Link
      href={`/${locale}/${t.slug}/`}
      prefetch={false}
      data-tile=""
      title={t.desc}
      onClick={() => rememberTool(t.slug)}
      className={cn("group/tile flex w-[5.5rem] flex-col items-center gap-1.5 rounded-2xl p-1.5 text-center focus-visible:shadow-focus focus-visible:outline-none", className)}
    >
      <ToolIcon slug={t.slug} category={t.category} size="lg" className={cn("!rounded-[18px] shadow-card", LIFT)} />
      <span className={cn("line-clamp-2 w-full text-[12px] font-medium leading-[15px]", TILE_TEXT)}>{t.name}</span>
    </Link>
  );
}

function TileSkeleton() {
  return (
    <div className="flex w-[5.5rem] flex-col items-center gap-1.5 p-1.5" aria-hidden="true">
      <div className="skeleton h-14 w-14 rounded-[18px]" />
      <div className="skeleton h-3 w-14 rounded" />
    </div>
  );
}

/** A run of icon widgets (tools at size S and folders) laid out as one icon grid. */
export function IconCluster({ slots, center }: { slots: WidgetSlot[]; center?: boolean }) {
  const { ix, tool } = useOS();
  return (
    <ul className={cn("flex flex-wrap gap-x-1 gap-y-3", center ? "justify-center" : "justify-start")}>
      {slots.map((w) => {
        if (w.id.startsWith("folder:")) return <li key={w.id} className={showCls(w)}><FolderTile slot={w} /></li>;
        const t = tool(toolOf(w.id));
        if (!t && ix) return null;
        return <li key={w.id} className={showCls(w)}>{t ? <ToolTile t={t} /> : <TileSkeleton />}</li>;
      })}
    </ul>
  );
}
const showCls = (w: WidgetSlot) => (w.show === "desktop" ? "max-md:hidden" : w.show === "mobile" ? "md:hidden" : "");

/** Tool card (size M; size L is wider with a longer description). */
export function ToolCard({ slot }: { slot: WidgetSlot }) {
  const { ix, tool, ui, locale, openPanel, catName } = useOS();
  const t = tool(toolOf(slot.id));
  const wide = sizeOf(slot) === "l";
  if (!t) return ix ? null : <div className={cn("skeleton rounded-2xl", wide ? "h-28" : "h-40")} aria-hidden="true" />;
  return (
    <section className={cn(CARD, "flex h-full p-4", wide ? "flex-col gap-3 @lg:flex-row @lg:items-center @lg:gap-5" : "flex-col gap-3")}>
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <ToolIcon slug={t.slug} category={t.category} size={wide ? "lg" : "md"} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[15px] font-semibold leading-6 text-text-primary">{t.name}</h2>
          <p className="truncate text-[12px] text-text-tertiary">{catName(t.category)}</p>
          {wide && <p className="mt-1 line-clamp-2 text-[13px] leading-5 text-text-secondary">{t.desc}</p>}
        </div>
      </div>
      {!wide && <p className="line-clamp-2 text-[13px] leading-5 text-text-secondary">{t.desc}</p>}
      <div className={cn("flex flex-wrap items-center gap-2", !wide && "mt-auto")}>
        <Link
          href={`/${locale}/${t.slug}/`}
          prefetch={false}
          onClick={() => rememberTool(t.slug)}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-brand-primary px-3.5 text-[13px] font-semibold text-brand-on-primary shadow-xs transition-colors hover:bg-brand-primary-hover focus-visible:shadow-focus focus-visible:outline-none touch:h-11"
        >
          {ui.startOpenTool}
          <ArrowUpRight size={14} aria-hidden="true" className="rtl:-scale-x-100" />
        </Link>
        {!NO_PANEL(t) && (
          <Button variant="secondary" size="sm" className="gap-1.5" onClick={() => openPanel(t.slug)}>
            <PanelRight size={14} aria-hidden="true" className="rtl:-scale-x-100" />
            {ui.startOpenHere}
          </Button>
        )}
      </div>
    </section>
  );
}

const ICONS = Icons as unknown as Record<string, IconComponent>;

/** A category section: its best tools as a list (S/M) or an icon grid (L), with "See all". */
export function CategorySection({ slot }: { slot: WidgetSlot }) {
  const { ix, locale, ui, catName } = useOS();
  const cat = catOf(slot.id);
  const style = CATEGORY_STYLE[cat as Category];
  const list = toolsIn(ix, cat);
  const icons = sizeOf(slot) === "l";
  if (ix && !list.length) return null;
  const Icon = style ? ICONS[style.icon] : LayoutGrid;
  return (
    <section className="flex h-full flex-col">
      <Label
        icon={Icon ? <Icon size={13} aria-hidden="true" /> : null}
        action={
          <Link prefetch={false} href={`/${locale}/c/${cat}/`} className={cn(ACTION, "inline-flex items-center gap-0.5")}>
            {ui.startSeeAll}
            <ChevronRight size={13} aria-hidden="true" className="rtl:-scale-x-100" />
          </Link>
        }
      >
        <span className="truncate">{catName(cat)}</span>
        {ix && <span className="font-normal normal-case tracking-normal opacity-80">· {list.length}</span>}
      </Label>
      <div className={cn(CARD, "flex-1", icons ? "p-3" : "p-1.5")}>
        {!ix ? (
          <div className="space-y-2 p-2" aria-hidden="true">
            {[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-9 rounded-xl" />)}
          </div>
        ) : icons ? (
          <ul className="flex flex-wrap justify-start gap-x-1 gap-y-3">
            {list.slice(0, 12).map((t) => <li key={t.slug}><ToolTile t={t} /></li>)}
          </ul>
        ) : (
          <ul>
            {list.slice(0, sizeOf(slot) === "s" ? 5 : 6).map((t) => (
              <li key={t.slug}>
                <Link prefetch={false} href={`/${locale}/${t.slug}/`} onClick={() => rememberTool(t.slug)} className="flex items-center gap-3 rounded-xl px-2 py-1.5 transition-colors hover:bg-surface-section focus-visible:shadow-focus focus-visible:outline-none touch:py-2.5">
                  <ToolIcon slug={t.slug} category={t.category} size="sm" className="!h-8 !w-8 !rounded-lg" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13.5px] font-medium text-text-primary">{t.name}</span>
                    <span className="block truncate text-[12px] text-text-tertiary">{t.desc}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

/** Folder icon: a 2x2 preview of its tools; opens a sheet to launch, rename and edit. */
export function FolderTile({ slot }: { slot: WidgetSlot }) {
  const { tool, ui } = useOS();
  const [open, setOpen] = useState(false);
  const tools = (slot.tools ?? []).map(tool).filter((t): t is IndexTool => !!t);
  const name = slot.name || ui.startFolder;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" className="group/tile flex w-[5.5rem] flex-col items-center gap-1.5 rounded-2xl p-1.5 text-center focus-visible:shadow-focus focus-visible:outline-none">
        <span className={cn("start-card grid h-14 w-14 grid-cols-2 gap-1 rounded-[18px] border border-border bg-surface-card/70 p-1.5 shadow-card backdrop-blur", LIFT)} aria-hidden="true">
          {[0, 1, 2, 3].map((i) =>
            tools[i] ? <ToolIcon key={i} slug={tools[i].slug} category={tools[i].category} size="sm" className="!h-[19px] !w-[19px] !rounded-[6px] [&_svg]:!h-3 [&_svg]:!w-3" /> : <span key={i} className="rounded-[6px] bg-surface-section" />,
          )}
        </span>
        <span className={cn("line-clamp-2 w-full text-[12px] font-medium leading-[15px]", TILE_TEXT)} dir="auto">
          {name}
        </span>
      </button>
      {open && <EditTools slot={slot} kind="folder" onClose={() => setOpen(false)} />}
    </>
  );
}

/** The dock: up to 10 tools (its own list, else favourites, else popular picks) and the app drawer button. */
export function Dock({ slot }: { slot: WidgetSlot }) {
  const { ix, tool, ui, locale, openDrawer } = useOS();
  const { favs } = useFavourites();
  const [edit, setEdit] = useState(false);
  const own = slot.tools;
  const slugs = own && own.length ? own : favs.length ? favs.slice(0, 8) : ix ? ix.tools.filter((t) => t.rank === 1).slice(0, 7).map((t) => t.slug) : [];
  const tools = slugs.map(tool).filter((t): t is IndexTool => !!t);
  const btn = "grid h-11 w-11 shrink-0 place-items-center rounded-[14px] text-text-secondary transition-colors hover:bg-surface-section hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none";
  return (
    <nav aria-label={ui.startW_dock} className="start-dock mx-auto flex w-fit max-w-full items-center gap-1 overflow-x-auto rounded-[22px] border border-border bg-surface-card/75 p-1.5 shadow-2xl backdrop-blur-xl [scrollbar-width:none]">
      {!ix && !tools.length
        ? [0, 1, 2, 3, 4].map((i) => <span key={i} className="skeleton h-11 w-11 shrink-0 rounded-[14px]" aria-hidden="true" />)
        : tools.map((t, i) => (
            <Link key={t.slug} href={`/${locale}/${t.slug}/`} prefetch={false} onClick={() => rememberTool(t.slug)} aria-label={t.name} title={t.name} className={cn("group/dock shrink-0 rounded-[14px] focus-visible:shadow-focus focus-visible:outline-none", i >= 5 && "max-sm:hidden")}>
              <ToolIcon slug={t.slug} category={t.category} size="md" className={cn("!rounded-[14px]", LIFT, "hover:-translate-y-1")} />
            </Link>
          ))}
      <span className="mx-1 h-8 w-px shrink-0 bg-border" aria-hidden="true" />
      <button type="button" onClick={openDrawer} className={btn} aria-label={ui.startApps} title={`${ui.startApps} (Alt+Shift+A)`}>
        <LayoutGrid size={19} aria-hidden="true" />
      </button>
      <button type="button" onClick={() => setEdit(true)} className={btn} aria-label={ui.startDockEdit} title={ui.startDockEdit} aria-haspopup="dialog">
        <Pencil size={16} aria-hidden="true" />
      </button>
      {edit && <EditTools slot={{ ...slot, tools: own && own.length ? own : tools.map((t) => t.slug) }} kind="dock" onClose={() => setEdit(false)} />}
    </nav>
  );
}

/** Pick the right generic component for a tool / category / folder slot (icons are grouped by the layout). */
export function GenericWidget({ slot }: { slot: WidgetSlot }): ReactNode {
  if (slot.id === "dock") return <Dock slot={slot} />;
  if (slot.id.startsWith("cat:")) return <CategorySection slot={slot} />;
  if (slot.id.startsWith("folder:")) return <IconCluster slots={[slot]} />;
  if (slot.id.startsWith("tool:")) return sizeOf(slot) === "s" ? <IconCluster slots={[slot]} /> : <ToolCard slot={slot} />;
  return null;
}
