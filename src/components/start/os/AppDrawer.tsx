"use client";
// The app drawer: every tool as an app icon, full screen, with search and category tabs (like an OS launcher).
// Opens from the top bar, the dock or Alt+Shift+A. Icons render in pages of 120 as you scroll (1,700 tools).
// Arrow keys move between icons; ArrowDown in the search box jumps to the first; Enter there opens it.
// Each icon has an "Add to Start" button (as an icon in the active mode).
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Check, Plus } from "@/components/icons";
import { CloseButton } from "@/components/ui/IconButton";
import { useEdgeFade } from "@/components/ui/useEdgeFade";
import { SearchInput } from "@/components/ui/SearchInput";
import { search } from "@/lib/search";
import { cn } from "@/lib/utils";
import Sheet from "./Sheet";
import { ToolTile } from "./ToolWidgets";
import { useOS } from "./context";

const PAGE = 120;

export default function AppDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { ix, need, ui, catName, addWidget, hasWidget, modeName } = useOS();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState("all");
  const [count, setCount] = useState(PAGE);
  const [say, setSay] = useState("");
  const grid = useRef<HTMLUListElement>(null);
  const more = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (open) need();
  }, [open, need]);
  useEffect(() => setCount(PAGE), [q, cat]);
  const list = useMemo(() => {
    if (!ix) return [];
    const pool = q.trim() ? search(ix.engine, q, 400) : ix.tools;
    return cat === "all" ? pool : pool.filter((t) => t.category === cat);
  }, [ix, q, cat]);
  // Next page when the sentinel scrolls into view.
  useEffect(() => {
    const el = more.current;
    if (!el) return;
    const io = new IntersectionObserver((e) => e[0].isIntersecting && setCount((c) => c + PAGE), { rootMargin: "600px" });
    io.observe(el);
    return () => io.disconnect();
  }, [list, count, open]);
  const tiles = () => [...(grid.current?.querySelectorAll<HTMLElement>("a[data-tile]") ?? [])];
  const onGridKey = (e: KeyboardEvent) => {
    const all = tiles();
    const i = all.indexOf(document.activeElement as HTMLElement);
    if (i < 0) return;
    const rtl = document.dir === "rtl";
    // Columns: tiles sharing the first tile's top.
    const top = all[0].offsetTop;
    const cols = Math.max(1, all.findIndex((el) => el.offsetTop !== top) === -1 ? all.length : all.findIndex((el) => el.offsetTop !== top));
    const step = { ArrowRight: rtl ? -1 : 1, ArrowLeft: rtl ? 1 : -1, ArrowDown: cols, ArrowUp: -cols, Home: -i, End: all.length - 1 - i }[e.key];
    if (step === undefined) return;
    e.preventDefault();
    if (e.key === "ArrowUp" && i - cols < 0) return grid.current?.closest("[role=dialog]")?.querySelector<HTMLInputElement>("input")?.focus();
    all[Math.max(0, Math.min(all.length - 1, i + step))]?.focus();
  };
  const cats = ix?.cats ?? [];
  const chips = useEdgeFade<HTMLDivElement>("3rem", [cats.length, open]);
  const chip = (on: boolean) =>
    cn(
      "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition-colors focus-visible:shadow-focus focus-visible:outline-none touch:h-11",
      on ? "border-text-primary bg-text-primary text-surface-page" : "border-border bg-surface-card/70 text-text-secondary hover:border-border-hover hover:text-text-primary",
    );
  return (
    <Sheet open={open} onClose={onClose} label={ui.startApps} kind="full">
      <div className="mx-auto flex h-full w-full max-w-6xl flex-col px-4 pt-4 sm:px-8 sm:pt-8">
        <div
          className="flex items-center gap-3"
          onKeyDown={(e) => {
            if (e.target instanceof HTMLInputElement && e.key === "ArrowDown") {
              e.preventDefault();
              tiles()[0]?.focus();
            } else if (e.target instanceof HTMLInputElement && e.key === "Enter") {
              e.preventDefault();
              tiles()[0]?.click();
            }
          }}
        >
          <div className="min-w-0 flex-1" data-autofocus-wrap>
            <SearchInput
              value={q}
              onChange={setQ}
              debounceMs={60}
              placeholder={ui.startAppsSearch}
              ariaLabel={ui.startAppsSearch}
              autoFocus
              end={<CloseButton onClick={onClose} label={ui.startClose} size="sm" />}
            />
          </div>
        </div>
        <div ref={chips.ref} onScroll={chips.onScroll} style={chips.style} className={cn("-mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-2 [scrollbar-width:none] sm:-mx-8 sm:px-8", chips.className)} role="group" aria-label={ui.startAppsCats}>
          <button type="button" aria-pressed={cat === "all"} className={chip(cat === "all")} onClick={() => setCat("all")}>
            {ui.startAppsAll}
            {ix && <span className="tabular-nums opacity-70">{ix.tools.length}</span>}
          </button>
          {cats.map(([id, , , n]) => (
            <button key={id} type="button" aria-pressed={cat === id} className={chip(cat === id)} onClick={() => setCat(id)}>
              {catName(id)}
              {n != null && <span className="tabular-nums opacity-70">{n}</span>}
            </button>
          ))}
        </div>
        <p className="sr-only" aria-live="polite">
          {ix ? ui.startAppsCount.replace("{n}", String(list.length)) : ""}
          {say}
        </p>
        <div className="-mx-4 mt-1 min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-10 [mask-image:linear-gradient(to_bottom,transparent,#000_1rem,#000_calc(100%-2rem),transparent)] sm:-mx-8 sm:px-8">
          {!ix ? (
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(6rem,1fr))] gap-y-5 pt-2" aria-hidden="true">
              {Array.from({ length: 30 }, (_, i) => (
                <li key={i} className="flex flex-col items-center gap-2">
                  <div className="skeleton h-14 w-14 rounded-[18px]" />
                  <div className="skeleton h-3 w-16 rounded" />
                </li>
              ))}
            </ul>
          ) : !list.length ? (
            <p className="py-16 text-center text-[14px] text-text-secondary">{ui.startAppsNone}</p>
          ) : (
            <ul ref={grid} onKeyDown={onGridKey} className="grid grid-cols-[repeat(auto-fill,minmax(6rem,1fr))] gap-y-4 pt-2">
              {list.slice(0, count).map((t) => {
                const id = `tool:${t.slug}` as const;
                const added = hasWidget(id);
                return (
                  <li key={t.slug} className="group/app relative flex justify-center">
                    <ToolTile t={t} />
                    <button
                      type="button"
                      disabled={added}
                      onClick={() => {
                        addWidget({ id, on: true, size: "s" });
                        setSay(ui.startAdded.replace("{name}", t.name).replace("{mode}", modeName));
                      }}
                      aria-label={added ? `${t.name}: ${ui.startOnStart}` : `${ui.startAddToStart}: ${t.name}`}
                      title={added ? ui.startOnStart : ui.startAddToStart}
                      className={cn(
                        "absolute end-[calc(50%-2.6rem)] top-0 grid h-6 w-6 place-items-center rounded-full border border-border bg-surface-card text-text-secondary shadow-xs transition-opacity hover:text-brand-primary focus-visible:opacity-100 focus-visible:shadow-focus focus-visible:outline-none disabled:text-semantic-success",
                        "touch:end-[calc(50%-2.9rem)] touch:-top-1.5 touch:h-9 touch:w-9",
                        added ? "opacity-100" : "[@media(pointer:fine)]:opacity-0 [@media(pointer:fine)]:group-hover/app:opacity-100 [@media(pointer:fine)]:group-focus-within/app:opacity-100",
                      )}
                    >
                      {added ? <Check size={13} aria-hidden="true" /> : <Plus size={13} aria-hidden="true" />}
                    </button>
                  </li>
                );
              })}
              {count < list.length && <li ref={more} className="col-span-full h-10" aria-hidden="true" />}
            </ul>
          )}
        </div>
      </div>
    </Sheet>
  );
}
