"use client";
// "Add widget" gallery: every built-in widget, every tool (as an icon or a card), every category section,
// a new folder and the dock, with search, a live preview of the chosen size (S / M / L) and one-click add
// into the active mode. Opens from the mode menu and the layout editor.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Check, Folder, LayoutGrid, Plus } from "@/components/icons";
import * as Icons from "@/components/icons";
import type { IconComponent } from "@/components/icons";
import ToolIcon from "@/components/ToolIcon";
import { Button } from "@/components/ui/Button";
import { CloseButton } from "@/components/ui/IconButton";
import { SearchInput } from "@/components/ui/SearchInput";
import { Segmented } from "@/components/ui/Segmented";
import { search } from "@/lib/search";
import { CATEGORY_STYLE } from "@/lib/categories";
import type { Category } from "@/lib/tools";
import { WIDGETS, type BaseWidgetId, type WidgetSize } from "@/lib/start";
import { cn } from "@/lib/utils";
import Sheet from "./Sheet";
import { useOS, type IndexTool } from "./context";
import { WIDGET_ICON } from "./widgetIcons";

type Tab = "widgets" | "tools" | "cats" | "folders";
const ICONS = Icons as unknown as Record<string, IconComponent>;

export default function WidgetGallery({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { ix, need, ui, catName, addWidget, hasWidget, modeName } = useOS();
  const [tab, setTab] = useState<Tab>("widgets");
  const [q, setQ] = useState("");
  const [size, setSize] = useState<WidgetSize>("s");
  const [say, setSay] = useState("");
  useEffect(() => {
    if (open) need();
  }, [open, need]);
  useEffect(() => setSize(tab === "cats" ? "m" : tab === "tools" ? "s" : "s"), [tab]);
  const added = (name: string) => setSay(ui.startAdded.replace("{name}", name).replace("{mode}", modeName));
  const norm = (s: string) => s.toLowerCase();
  const widgets = WIDGETS.filter((id) => !q.trim() || norm(ui[`startW_${id}`] ?? id).includes(norm(q.trim())));
  const tools = useMemo(() => (!ix ? [] : q.trim() ? search(ix.engine, q, 60) : ix.tools.filter((t) => t.rank === 1).concat(ix.tools.filter((t) => t.rank < 1 && t.rank >= 0.95))).slice(0, 60), [ix, q]);
  const cats = (ix?.cats ?? []).filter(([id]) => !q.trim() || norm(catName(id)).includes(norm(q.trim())));
  const sizes: { value: WidgetSize; label: string }[] =
    tab === "tools"
      ? [
          { value: "s", label: ui.startSizeIcon },
          { value: "m", label: ui.startSizeCard },
          { value: "l", label: ui.startSizeWide },
        ]
      : tab === "cats"
        ? [
            { value: "s", label: ui.startSizeShort },
            { value: "m", label: ui.startSizeList },
            { value: "l", label: ui.startSizeIcons },
          ]
        : [
            { value: "s", label: ui.startSizeS },
            { value: "m", label: ui.startSizeM },
            { value: "l", label: ui.startSizeL },
          ];
  const tabs: { id: Tab; label: string }[] = [
    { id: "widgets", label: ui.startGalWidgets },
    { id: "tools", label: ui.startGalTools },
    { id: "cats", label: ui.startGalCats },
    { id: "folders", label: ui.startGalFolders },
  ];
  return (
    <Sheet open={open} onClose={onClose} label={ui.startAddWidget} kind="center">
      <div className="border-b border-border px-5 pb-3 pt-4">
        <div className="flex items-center gap-3">
          <h2 className="flex-1 text-[17px] font-semibold text-text-primary">{ui.startAddWidget}</h2>
          <CloseButton onClick={onClose} label={ui.startClose} />
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
          <div className="min-w-48 flex-1">
            <SearchInput value={q} onChange={setQ} debounceMs={80} placeholder={ui.startGalSearch} ariaLabel={ui.startGalSearch} size="sm" autoFocus />
          </div>
          {tab !== "folders" && <Segmented value={size} onChange={setSize} options={sizes} label={ui.startSize} size="sm" />}
        </div>
        <div className="mt-3 flex gap-1 overflow-x-auto" role="tablist" aria-label={ui.startAddWidget}>
          {tabs.map((x) => (
            <button
              key={x.id}
              type="button"
              role="tab"
              aria-selected={tab === x.id}
              onClick={() => setTab(x.id)}
              className={cn(
                "h-8 shrink-0 rounded-lg px-3 text-[13px] font-medium transition-colors focus-visible:shadow-focus focus-visible:outline-none touch:h-11",
                tab === x.id ? "bg-surface-section text-text-primary" : "text-text-secondary hover:text-text-primary",
              )}
            >
              {x.label}
            </button>
          ))}
        </div>
      </div>
      <p className="sr-only" aria-live="polite">
        {say}
      </p>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain bg-surface-section/40 p-4 sm:p-5" role="tabpanel">
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {tab === "widgets" &&
            widgets.map((id) => {
              const on = hasWidget(id);
              const I = WIDGET_ICON[id];
              return (
                <Item key={id} name={ui[`startW_${id}`] ?? id} desc={ui[`startWD_${id}`]} on={on} onAdd={() => (addWidget({ id, on: true, ...(size !== "s" || id === "clock" || id === "search" ? { size } : {}) }), added(ui[`startW_${id}`] ?? id))} ui={ui}>
                  <WidgetPreview id={id} size={size} icon={I} />
                </Item>
              );
            })}
          {tab === "tools" &&
            (!ix
              ? Array.from({ length: 9 }, (_, i) => <li key={i} className="skeleton h-44 rounded-2xl" aria-hidden="true" />)
              : tools.map((t) => {
                  const id = `tool:${t.slug}` as const;
                  return (
                    <Item key={t.slug} name={t.name} desc={catName(t.category)} on={hasWidget(id)} onAdd={() => (addWidget({ id, on: true, size }), added(t.name))} ui={ui}>
                      <ToolPreview t={t} size={size} />
                    </Item>
                  );
                }))}
          {tab === "cats" &&
            cats.map(([id, , , n]) => {
              const wid = `cat:${id}` as const;
              const st = CATEGORY_STYLE[id as Category];
              const top = (ix?.tools ?? []).filter((t) => t.category === id).slice(0, size === "l" ? 8 : 3);
              return (
                <Item key={id} name={catName(id)} desc={n != null ? ui.startAppsCount.replace("{n}", String(n)) : undefined} on={hasWidget(wid)} onAdd={() => (addWidget({ id: wid, on: true, size }), added(catName(id)))} ui={ui}>
                  <div className={cn("flex h-full w-full", size === "l" ? "flex-wrap content-center justify-center gap-1.5 p-3" : "flex-col justify-center gap-1.5 px-4")}>
                    {size === "l"
                      ? top.map((t) => <ToolIcon key={t.slug} slug={t.slug} category={t.category} size="sm" className="!h-7 !w-7 !rounded-lg" />)
                      : top.map((t) => (
                          <span key={t.slug} className="flex items-center gap-2">
                            <ToolIcon slug={t.slug} category={t.category} size="sm" className="!h-5 !w-5 !rounded-md [&_svg]:!h-3 [&_svg]:!w-3" />
                            <span className="h-2 flex-1 rounded-full bg-border" />
                          </span>
                        ))}
                    {!top.length && st && (() => {
                      const I = ICONS[st.icon];
                      return I ? <I size={28} className="mx-auto text-text-tertiary" aria-hidden="true" /> : null;
                    })()}
                  </div>
                </Item>
              );
            })}
          {tab === "folders" && (
            <>
              <Item
                name={ui.startFolderNew}
                desc={ui.startFolderNewDesc}
                on={false}
                onAdd={() => {
                  addWidget({ id: `folder:${Date.now().toString(36).slice(-8)}`, on: true, name: ui.startFolder, tools: [] });
                  added(ui.startFolder);
                }}
                ui={ui}
              >
                <Folder size={34} className="text-text-tertiary" aria-hidden="true" />
              </Item>
              <Item name={ui.startW_dock} desc={ui.startWD_dock} on={hasWidget("dock")} onAdd={() => (addWidget({ id: "dock", on: true }), added(ui.startW_dock))} ui={ui}>
                <span className="flex items-center gap-1 rounded-xl border border-border bg-surface-card p-1 shadow-card">
                  {["#e5484d", "#8e4ec6", "#30a46c", "#0091ff"].map((c) => (
                    <span key={c} className="h-6 w-6 rounded-lg" style={{ background: c }} />
                  ))}
                  <LayoutGrid size={16} className="mx-1 text-text-tertiary" aria-hidden="true" />
                </span>
              </Item>
            </>
          )}
        </ul>
        {tab === "tools" && !q.trim() && ix && <p className="mt-4 text-center text-[12.5px] text-text-tertiary">{ui.startGalToolsHint.replace("{n}", String(ix.tools.length))}</p>}
      </div>
    </Sheet>
  );
}

function Item({ name, desc, on, onAdd, children, ui }: { name: string; desc?: string; on: boolean; onAdd: () => void; children: ReactNode; ui: Record<string, string> }) {
  return (
    <li className="flex flex-col overflow-hidden rounded-2xl border border-border bg-surface-card shadow-xs">
      <div className="grid h-28 place-items-center overflow-hidden border-b border-border bg-surface-section/60" aria-hidden="true">
        {children}
      </div>
      <div className="flex flex-1 items-center gap-2 p-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13.5px] font-semibold text-text-primary">{name}</p>
          {desc && <p className="truncate text-[12px] text-text-tertiary">{desc}</p>}
        </div>
        <Button variant={on ? "ghost" : "secondary"} size="sm" className="shrink-0 gap-1" onClick={onAdd} disabled={on} aria-label={on ? `${name}: ${ui.startOnStart}` : `${ui.startAddToStart}: ${name}`}>
          {on ? <Check size={14} aria-hidden="true" /> : <Plus size={14} aria-hidden="true" />}
          {on ? ui.startOnStart : ui.startAdd}
        </Button>
      </div>
    </li>
  );
}

/** Schematic preview of a built-in widget at a size: its icon on a card of that width. */
function WidgetPreview({ id, size, icon: I }: { id: BaseWidgetId; size: WidgetSize; icon?: IconComponent }) {
  const w = size === "l" ? "w-[88%]" : size === "m" ? "w-[62%]" : "w-[36%]";
  return (
    <span className={cn("flex h-[70%] flex-col justify-center gap-1.5 rounded-xl border border-border bg-surface-card px-3 shadow-card", w)}>
      <span className="flex items-center gap-1.5 text-text-secondary">
        {I && <I size={15} aria-hidden="true" />}
        <span className="h-1.5 w-10 rounded-full bg-border-hover" />
      </span>
      <span className="h-1.5 w-full rounded-full bg-border" />
      <span className={cn("h-1.5 rounded-full bg-border", id === "clock" ? "w-1/2" : "w-3/4")} />
    </span>
  );
}

function ToolPreview({ t, size }: { t: IndexTool; size: WidgetSize }) {
  if (size === "s")
    return (
      <span className="flex flex-col items-center gap-1">
        <ToolIcon slug={t.slug} category={t.category} size="lg" className="!rounded-[18px] shadow-card" />
        <span className="max-w-24 truncate text-[11px] font-medium text-text-secondary">{t.name}</span>
      </span>
    );
  return (
    <span className={cn("flex items-center gap-2.5 rounded-xl border border-border bg-surface-card p-2.5 shadow-card", size === "l" ? "w-[90%]" : "w-[70%] flex-col items-start")}>
      <ToolIcon slug={t.slug} category={t.category} size="sm" />
      <span className="min-w-0 flex-1 space-y-1">
        <span className="block truncate text-[12px] font-semibold text-text-primary">{t.name}</span>
        <span className="block h-1.5 w-full rounded-full bg-border" />
      </span>
    </span>
  );
}
