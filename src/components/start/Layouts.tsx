"use client";
// Layout templates (2026-12-06). Each built-in mode has its own arrangement; any mode can pick any of them
// (Customize > Layout). A template takes the mode's visible widgets in the user's order and places them into
// its zones, so showing, hiding and reordering always work and unknown widgets (tools, categories, folders)
// land in the template's catch-all zone:
//   minimal    one centred column: big clock, search, anything else below, quiet
//   focus      a centred hero column (clock, one thing, timer) with a quiet side rail, sounds as a bottom dock
//   study      clock band, then a two-column masonry (timer and planner), sounds as a bottom dock
//   relax      full-bleed and calm: flip clock, quote, search in a centred column, sounds as a bottom dock
//   night      sparse: a large analog clock, the sleep-timer sound dock, anything else dimmed
//   dashboard  header band (clock beside search), full-width rows, then a masonry of cards
// Runs of tool icons and folders become one home-screen style icon grid. The dock(s) stick to the bottom.
// Multi-column zones are a measured masonry (CSS grid rows sized from each card's real height).
import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { sizeOf, type WidgetSlot } from "@/lib/start";
import type { Layout, Mode } from "@/lib/focus/modes";
import { cn } from "@/lib/utils";
import { IconCluster, isIconSlot } from "./os/ToolWidgets";

export type Zone = "hero" | "rail" | "main" | "col" | "band" | "dock";
export type RenderFn = (w: WidgetSlot, zone: Zone) => ReactNode;
type Item = { key: string; w?: WidgetSlot; icons?: WidgetSlot[] };

const SHOW: Record<string, string> = { all: "", desktop: "max-md:hidden", mobile: "md:hidden" };
/** Rough rendered height per widget (px): the masonry's first guess before it measures. */
const WEIGHT: Record<string, number> = { clock: 200, search: 60, onething: 100, pomodoro: 360, sounds: 430, stats: 400, worldclocks: 230, countdowns: 140, shortcuts: 170, favourites: 150, recent: 100, note: 190, todo: 230, quote: 150, breathing: 360, habits: 210, flashcards: 130, news: 600, radio: 320, dock: 70 };
function weight(it: Item) {
  if (it.icons) return 120 * Math.ceil(it.icons.length / 3);
  const w = it.w!;
  if (w.id.startsWith("cat:")) return sizeOf(w) === "l" ? 330 : 340;
  if (w.id.startsWith("tool:")) return sizeOf(w) === "l" ? 150 : 200;
  return WEIGHT[w.id] ?? 200;
}
/** Turn slots into items, merging each run of icon slots into one icon grid. */
function items(slots: WidgetSlot[]): Item[] {
  const out: Item[] = [];
  for (const w of slots) {
    const last = out[out.length - 1];
    if (isIconSlot(w)) {
      if (last?.icons) last.icons.push(w);
      else out.push({ key: `icons:${w.id}`, icons: [w] });
    } else out.push({ key: w.id, w });
  }
  return out;
}
function Cell({ it, zone, render, center, className }: { it: Item; zone: Zone; render: RenderFn; center?: boolean; className?: string }) {
  if (it.icons)
    return (
      <div className={cn("start-cell min-w-0", className)}>
        <IconCluster slots={it.icons} center={center} />
      </div>
    );
  const w = it.w!;
  return <div className={cn("start-cell @container relative min-w-0", SHOW[w.show ?? "all"], className)}>{render(w, zone)}</div>;
}
const Cells = ({ list, zone, render, center, className }: { list: Item[]; zone: Zone; render: RenderFn; center?: boolean; className?: string }) => (
  <>
    {list.map((it) => (
      <Cell key={it.key} it={it} zone={zone} render={render} center={center} className={className} />
    ))}
  </>
);
// Container queries (not viewport breakpoints): the page can be narrowed by the Customize studio beside it.
const MASONRY_COLS: Record<number, string> = { 1: "grid-cols-1", 2: "@2xl:grid-cols-2", 3: "@2xl:grid-cols-2 @4xl:grid-cols-3", 4: "@2xl:grid-cols-2 @4xl:grid-cols-3 @6xl:grid-cols-4" };
const ROW = 4;
const GAP = 20;
/**
 * Masonry on CSS grid: 4 px rows, each cell spans as many rows as its measured height (ResizeObserver), with
 * dense packing. Columns come from breakpoints, so nothing remounts on resize, and phones keep the user's order.
 */
function Masonry({ list, cols, render, swipe }: { list: Item[]; cols: number; render: RenderFn; swipe?: boolean }) {
  return (
    <div className="@container">
    <div
      className={cn(
        "grid gap-x-5 sm:grid-flow-row-dense sm:auto-rows-[4px]",
        MASONRY_COLS[cols] ?? MASONRY_COLS[3],
        // Phones (dashboard): one swipeable row of cards (next card peeks in), like home-screen pages, instead of one long stack.
        swipe && list.length > 2 && "start-swipe max-sm:-mx-4 max-sm:snap-x max-sm:snap-mandatory max-sm:auto-cols-[86%] max-sm:grid-flow-col max-sm:items-start max-sm:overflow-x-auto max-sm:scroll-px-4 max-sm:px-4 max-sm:pb-2",
      )}
    >
      {list.map((it) => (
        <MasonryCell key={it.key} it={it} render={render} />
      ))}
    </div>
    </div>
  );
}
function MasonryCell({ it, render }: { it: Item; render: RenderFn }) {
  const [span, setSpan] = useState(() => Math.ceil((weight(it) + GAP) / ROW));
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const h = el.offsetHeight; // layout height: unaffected by a scaled parent (design previews)
      if (h > 0) setSpan(Math.ceil((h + GAP) / ROW));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  const hidden = it.w?.show && it.w.show !== "all" ? SHOW[it.w.show] : "";
  return (
    <div className={cn("min-w-0 max-sm:snap-start sm:[grid-row-end:span_var(--span)]", hidden)} style={{ "--span": span } as CSSProperties}>
      <div ref={setEl}>
        <Cell it={it} zone="col" render={render} />
      </div>
    </div>
  );
}
/**
 * Docks. `inflow` (relax, night: short pages) sits under the content. Otherwise it is sticky to the viewport
 * bottom (safe-area aware); being the last element in the flow it also reserves its own height plus a gap at
 * the end of the page, so scrolling to the bottom always reveals everything above it.
 */
function DockArea({ slots, render, inflow }: { slots: WidgetSlot[]; render: RenderFn; inflow?: boolean }) {
  if (!slots.length) return null;
  return (
    <div
      className={cn(
        "flex flex-col items-center gap-3",
        inflow ? "mt-9" : "pointer-events-none sticky bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-20 mt-10 pb-1 sm:bottom-[max(1.25rem,env(safe-area-inset-bottom))] [&>*]:pointer-events-auto",
      )}
    >
      {slots.map((w) => (
        <div key={w.id} className={cn("start-cell w-full min-w-0", SHOW[w.show ?? "all"])}>
          {render(w, "dock")}
        </div>
      ))}
    </div>
  );
}

const DOCKED: Partial<Record<Layout, string[]>> = { focus: ["sounds", "dock"], study: ["sounds", "dock"], relax: ["sounds", "dock"], night: ["sounds", "dock"] };

export default function TemplateLayout({ mode, slots, render }: { mode: Mode; slots: WidgetSlot[]; render: RenderFn }) {
  const layout = mode.layout;
  const docked = DOCKED[layout] ?? ["dock"];
  const dock = slots.filter((w) => docked.includes(w.id));
  const rest = slots.filter((w) => !docked.includes(w.id));
  let body: ReactNode = null;

  if (layout === "relax") {
    // Calm and within one desktop viewport: clock on top, the cards side by side on wide screens (vertically
    // centred against each other), the quiet search under them, the sound dock last.
    const clock = items(rest.filter((w) => w.id === "clock"));
    const search = items(rest.filter((w) => w.id === "search"));
    const mid = items(rest.filter((w) => w.id !== "clock" && w.id !== "search"));
    body = (
      <div className="@container mx-auto flex w-full max-w-4xl flex-col gap-7">
        <Cells list={clock} zone="main" render={render} center />
        {mid.length > 0 && (
          <div className={cn("mx-auto grid w-full gap-7", mid.length > 1 ? "max-w-2xl items-center @3xl:max-w-none @3xl:grid-cols-2" : "max-w-2xl")}>
            <Cells list={mid} zone="main" render={render} />
          </div>
        )}
        <div className="mx-auto w-full max-w-2xl">
          <Cells list={search} zone="main" render={render} center className="start-night-quiet" />
        </div>
      </div>
    );
  } else if (layout === "minimal" || layout === "night") {
    body = (
      <div className={cn("mx-auto flex w-full flex-col", layout === "night" ? "max-w-xl gap-10" : "max-w-2xl gap-8")}>
        {items(rest).map((it) => (
          <Cell key={it.key} it={it} zone="main" render={render} center className={cn(layout === "night" && it.w?.id !== "clock" && "start-night-quiet")} />
        ))}
      </div>
    );
  } else if (layout === "focus") {
    const HERO = ["clock", "onething", "pomodoro", "search"];
    const hero = items(rest.filter((w) => HERO.includes(w.id)));
    const rail = items(rest.filter((w) => !HERO.includes(w.id)));
    body = (
      <div className="@container">
      <div className="grid items-start gap-x-12 gap-y-10 @5xl:grid-cols-[minmax(0,1fr)_minmax(0,34rem)_minmax(0,1fr)]">
        <div className="mx-auto flex w-full max-w-[34rem] flex-col gap-6 @5xl:col-start-2 @5xl:row-start-1">
          <Cells list={hero} zone="hero" render={render} center />
        </div>
        {rail.length > 0 && (
          <aside className="start-rail mx-auto grid w-full max-w-[34rem] gap-5 @2xl:max-w-none @2xl:grid-cols-2 @5xl:col-start-3 @5xl:row-start-1 @5xl:max-w-[21rem] @5xl:grid-cols-1">
            <Cells list={rail} zone="rail" render={render} />
          </aside>
        )}
      </div>
      </div>
    );
  } else if (layout === "study") {
    const top = items(rest.filter((w) => w.id === "clock" || w.id === "search"));
    const main = items(rest.filter((w) => w.id !== "clock" && w.id !== "search"));
    body = (
      <div className="flex flex-col gap-8">
        {top.length > 0 && (
          <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
            <Cells list={top} zone="band" render={render} center />
          </div>
        )}
        {main.length > 0 && <Masonry list={main} cols={2} render={render} />}
      </div>
    );
  } else {
    // dashboard
    const clock = rest.find((w) => w.id === "clock");
    const search = rest.find((w) => w.id === "search");
    const others = items(rest.filter((w) => w !== clock && w !== search));
    const wide = others.filter((it) => it.icons || sizeOf(it.w!) === "l");
    const cards = others.filter((it) => !wide.includes(it));
    body = (
      <div className="@container flex flex-col gap-8">
        {(clock || search) && (
          <div className={cn("grid items-end gap-x-10 gap-y-6", clock && search && "@3xl:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]")}>
            {clock && <Cell it={{ key: "clock", w: clock }} zone="band" render={render} />}
            {search && <Cell it={{ key: "search", w: search }} zone="band" render={render} className={cn(clock && "@3xl:pb-3")} />}
          </div>
        )}
        {wide.length > 0 && (
          <div className="flex flex-col gap-6">
            <Cells list={wide} zone="main" render={render} />
          </div>
        )}
        {cards.length > 0 && <Masonry list={cards} cols={Math.max(1, Math.min(4, mode.cols))} render={render} swipe />}
      </div>
    );
  }
  return (
    <div data-layout={layout}>
      {body}
      <DockArea slots={dock} render={render} inflow={layout === "relax" || layout === "night"} />
    </div>
  );
}
