"use client";
// The Start page grid. Widgets flow into up to four columns (fewer on smaller screens, always one on a phone);
// each one is one column, two columns or the whole row wide, and can be limited to wide screens or phones.
// "Edit layout" turns every widget into a draggable card with a small toolbar: drag handle (pointer or arrow
// keys), width, where it shows, hide. Widget contents are inert while editing so nothing fires by accident.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { EyeOff, GripVertical, Monitor, Plus, Smartphone, Trash2 } from "@/components/icons";
import { isBase, sizeOf, type WidgetId, type WidgetShow, type WidgetSize, type WidgetSlot } from "@/lib/start";
import type { Cols, Mode } from "@/lib/focus/modes";
import { cn } from "@/lib/utils";
import type { Ui } from "./widgets/common";
import { IconCluster, isIconSlot } from "./os/ToolWidgets";

export const GRID_COLS: Record<Cols, string> = {
  1: "grid-cols-1",
  2: "grid-cols-1 @2xl:grid-cols-2",
  3: "grid-cols-1 @2xl:grid-cols-2 @4xl:grid-cols-3",
  4: "grid-cols-1 @2xl:grid-cols-2 @4xl:grid-cols-3 @6xl:grid-cols-4",
};
const AUTO_WIDTH: Record<Cols, string> = { 1: "max-w-3xl", 2: "max-w-5xl", 3: "max-w-7xl", 4: "max-w-[1680px]" };
/** Page width for a mode: "auto" follows the column count. */
export function widthClass(m: Pick<Mode, "width" | "cols">) {
  if (m.width === "narrow") return "max-w-2xl";
  if (m.width === "wide") return "max-w-7xl";
  if (m.width === "full") return "max-w-none";
  return AUTO_WIDTH[m.cols];
}
function spanClass(size: WidgetSize, cols: Cols) {
  if (size === "l" || cols === 1) return "col-span-full";
  return size === "m" ? "@2xl:col-span-2" : "";
}
const SHOW_CLASS: Record<WidgetShow, string> = { all: "", desktop: "max-md:hidden", mobile: "md:hidden" };
/** The hero widgets stay a readable width even in a full-width row. */
const INNER: Partial<Record<WidgetId, string>> = { search: "mx-auto w-full max-w-2xl", clock: "mx-auto w-full max-w-3xl" };
const reduced = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

type Drag = { id: WidgetId; pid: number; gx: number; gy: number; px: number; py: number };

export default function StartGrid({
  mode,
  editing,
  gap,
  ui,
  render,
  label,
  onChange,
}: {
  mode: Mode;
  editing: boolean;
  gap: string;
  ui: Ui;
  render: (w: WidgetSlot) => ReactNode;
  /** Display name of a widget (tool widgets use the tool's name). */
  label: (id: WidgetId) => string;
  onChange: (widgets: WidgetSlot[]) => void;
}) {
  // While dragging, the order lives here and is saved on drop (one write instead of one per hop).
  const [order, setOrder] = useState<WidgetSlot[] | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [say, setSay] = useState("");
  const cells = useRef(new Map<WidgetId, HTMLElement>());
  const before = useRef<Map<WidgetId, DOMRect> | null>(null);
  // After a reorder, neighbours are still gliding; hit-testing them then would bounce the order back and forth.
  const settle = useRef(0);
  const widgets = order ?? mode.widgets;
  const shown = widgets.filter((w) => w.on);
  const name = label;

  // FLIP: neighbours glide to their new place after a reorder; the dragged card follows the pointer.
  useLayoutEffect(() => {
    const prev = before.current;
    before.current = null;
    if (drag) follow(drag);
    if (!prev || reduced()) return;
    for (const [id, el] of cells.current) {
      if (id === drag?.id) continue;
      const a = prev.get(id);
      if (!a) continue;
      const b = el.getBoundingClientRect();
      const dx = a.left - b.left;
      const dy = a.top - b.top;
      if (dx || dy) el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: 200, easing: "cubic-bezier(.2,.8,.2,1)" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [widgets]);

  const snapshot = () => {
    const m = new Map<WidgetId, DOMRect>();
    for (const [id, el] of cells.current) m.set(id, el.getBoundingClientRect());
    before.current = m;
  };
  /** Place the dragged card under the pointer, measured from its untransformed layout box. */
  function follow(d: Drag) {
    const el = cells.current.get(d.id);
    if (!el) return;
    el.style.transform = "";
    const r = el.getBoundingClientRect();
    el.style.transform = `translate(${d.px - d.gx - r.left}px, ${d.py - d.gy - r.top}px)`;
  }
  /** Move `id` next to `target`: before it, or after it when `after`. Returns the same list when nothing changes. */
  const moveTo = (list: WidgetSlot[], id: WidgetId, target: WidgetId, after?: boolean) => {
    const from = list.findIndex((w) => w.id === id);
    if (from < 0 || id === target) return list;
    const next = list.filter((w) => w.id !== id);
    const t = next.findIndex((w) => w.id === target);
    if (t < 0) return list;
    // Keyboard moves (no side given) take the target's place.
    const at = after === undefined ? (from <= list.findIndex((w) => w.id === target) ? t + 1 : t) : after ? t + 1 : t;
    next.splice(at, 0, list[from]);
    return next.every((w, i) => w === list[i]) ? list : next;
  };

  const onDown = (e: ReactPointerEvent, id: WidgetId) => {
    if (e.button !== 0) return;
    const el = cells.current.get(id);
    if (!el) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const r = el.getBoundingClientRect();
    const d = { id, pid: e.pointerId, gx: e.clientX - r.left, gy: e.clientY - r.top, px: e.clientX, py: e.clientY };
    setOrder(mode.widgets);
    setDrag(d);
  };
  const onMove = (e: ReactPointerEvent) => {
    if (!drag || e.pointerId !== drag.pid) return;
    const d = { ...drag, px: e.clientX, py: e.clientY };
    setDrag(d);
    follow(d);
    // The card under the pointer (ignoring the dragged one) becomes the drop target.
    for (const [id, el] of performance.now() < settle.current ? [] : cells.current) {
      if (id === d.id) continue;
      const r = el.getBoundingClientRect();
      if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) {
        const cur = order ?? mode.widgets;
        // The target's top-start half means "before it", the bottom-end half "after it" (a diagonal split works for rows and columns).
        const fx = (e.clientX - r.left) / r.width;
        const fy = (e.clientY - r.top) / r.height;
        const rtl = document.dir === "rtl";
        const next = moveTo(cur, d.id, id, (rtl ? 1 - fx : fx) + fy > 1);
        if (next !== cur) {
          snapshot();
          setOrder(next);
          settle.current = performance.now() + 220;
        }
        break;
      }
    }
    // Scroll the page when dragging near the top or bottom edge.
    const edge = 48;
    if (e.clientY < edge) window.scrollBy(0, -12);
    else if (e.clientY > window.innerHeight - edge) window.scrollBy(0, 12);
  };
  const onUp = (e: ReactPointerEvent) => {
    if (!drag || e.pointerId !== drag.pid) return;
    const el = cells.current.get(drag.id);
    if (el) {
      const t = el.style.transform;
      el.style.transform = "";
      if (t && !reduced()) el.animate([{ transform: t }, { transform: "none" }], { duration: 180, easing: "cubic-bezier(.2,.8,.2,1)" });
    }
    if (order && order !== mode.widgets) {
      onChange(order);
      const vis = order.filter((w) => w.on);
      setSay((ui.startMoved ?? "{name}: {n} / {total}").replace("{name}", name(drag.id)).replace("{n}", String(vis.findIndex((w) => w.id === drag.id) + 1)).replace("{total}", String(vis.length)));
    }
    setDrag(null);
    setOrder(null);
  };
  useEffect(() => {
    if (!editing) {
      setDrag(null);
      setOrder(null);
    }
  }, [editing]);

  /** Arrow keys on the handle move the widget one place among the visible ones. */
  const onKey = (e: ReactKeyboardEvent, id: WidgetId) => {
    const back = e.key === "ArrowUp" || (e.key === "ArrowLeft" && document.dir !== "rtl") || (e.key === "ArrowRight" && document.dir === "rtl");
    const fwd = e.key === "ArrowDown" || (e.key === "ArrowRight" && document.dir !== "rtl") || (e.key === "ArrowLeft" && document.dir === "rtl");
    const first = e.key === "Home";
    const last = e.key === "End";
    if (!back && !fwd && !first && !last) return;
    e.preventDefault();
    const vis = shown.map((w) => w.id);
    const i = vis.indexOf(id);
    const j = first ? 0 : last ? vis.length - 1 : i + (fwd ? 1 : -1);
    if (j < 0 || j >= vis.length || j === i) return;
    snapshot();
    onChange(moveTo(mode.widgets, id, vis[j]));
    setSay((ui.startMoved ?? "{name}: {n} / {total}").replace("{name}", name(id)).replace("{n}", String(j + 1)).replace("{total}", String(vis.length)));
  };
  const patch = (id: WidgetId, p: Partial<WidgetSlot>) => onChange(mode.widgets.map((w) => (w.id === id ? { ...w, ...p } : w)));
  const turnOn = (id: WidgetId) => {
    // A widget switched on lands after the last visible one.
    const rest = mode.widgets.filter((w) => w.id !== id);
    const lastOn = rest.reduce((a, w, i) => (w.on ? i : a), -1);
    const w = { ...mode.widgets.find((x) => x.id === id)!, on: true };
    snapshot();
    onChange([...rest.slice(0, lastOn + 1), w, ...rest.slice(lastOn + 1)]);
  };

  const SIZES: { v: WidgetSize; label: string; short: string }[] = [
    { v: "s", label: ui.startSizeS, short: "S" },
    { v: "m", label: ui.startSizeM, short: "M" },
    { v: "l", label: ui.startSizeL, short: "L" },
  ];
  const nextShow: Record<WidgetShow, WidgetShow> = { all: "desktop", desktop: "mobile", mobile: "all" };
  const showLabel: Record<WidgetShow, string> = { all: ui.startShowAll, desktop: ui.startShowDesktop, mobile: ui.startShowMobile };
  const off = mode.widgets.filter((w) => !w.on);
  const tool = "grid h-8 w-8 place-items-center rounded-lg text-text-secondary transition-colors hover:bg-surface-section hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none touch:h-10 touch:w-10";

  return (
    <>
      <div className="@container">
      <div className={cn("grid grid-flow-row-dense items-start", GRID_COLS[mode.cols], gap, editing && "select-none pt-2")} onPointerMove={editing ? onMove : undefined} onPointerUp={editing ? onUp : undefined} onPointerCancel={editing ? onUp : undefined}>
        {shown.map((w, i) => {
          // Outside the editor a run of app icons (tools at size S, folders) shares one full-width icon grid.
          if (!editing && isIconSlot(w)) {
            if (i > 0 && isIconSlot(shown[i - 1])) return null;
            const run: WidgetSlot[] = [];
            for (let j = i; j < shown.length && isIconSlot(shown[j]); j++) run.push(shown[j]);
            return (
              <div key={`icons:${w.id}`} className="start-cell col-span-full min-w-0">
                <IconCluster slots={run} />
              </div>
            );
          }
          const size = sizeOf(w);
          const show = w.show ?? "all";
          const dragging = drag?.id === w.id;
          return (
            <div
              key={w.id}
              ref={(el) => {
                if (el) cells.current.set(w.id, el);
                else cells.current.delete(w.id);
              }}
              className={cn(
                "start-cell @container relative min-w-0",
                spanClass(size, mode.cols),
                editing ? show === "desktop" ? "max-md:opacity-50" : show === "mobile" ? "md:opacity-50" : "" : SHOW_CLASS[show],
                editing && "start-cell-frame rounded-2xl outline-2 outline-offset-[6px] outline-dashed outline-border-hover",
                editing && size === "l" && w.id !== "shortcuts" && "[&>[role=toolbar]]:mx-auto [&>[role=toolbar]]:max-w-xl",
                dragging && "z-30 cursor-grabbing opacity-95 shadow-2xl outline-brand-primary",
              )}
              style={dragging ? ({ willChange: "transform" } as CSSProperties) : undefined}
            >
              {editing && (
                <div className="mb-3 flex items-center gap-0.5 rounded-xl border border-border bg-surface-card p-0.5 shadow-card" role="toolbar" aria-label={name(w.id)}>
                  <button
                    type="button"
                    className={cn(tool, "cursor-grab touch-none active:cursor-grabbing")}
                    aria-label={(ui.startDrag ?? "{name}").replace("{name}", name(w.id))}
                    aria-roledescription={ui.startDragRole}
                    onPointerDown={(e) => onDown(e, w.id)}
                    onKeyDown={(e) => onKey(e, w.id)}
                  >
                    <GripVertical size={16} aria-hidden="true" />
                  </button>
                  <span className="min-w-0 flex-1 truncate px-1 text-[12.5px] font-medium text-text-primary">
                    {name(w.id)}
                    {show !== "all" && <span className="ms-1.5 font-normal text-text-tertiary">· {show === "desktop" ? ui.startDesktopOnly : ui.startMobileOnly}</span>}
                  </span>
                  {mode.cols > 1 && (
                    <div className="flex items-center rounded-lg bg-surface-section p-0.5 max-md:hidden" role="radiogroup" aria-label={ui.startSize}>
                      {SIZES.map((s) => (
                        <button
                          key={s.v}
                          type="button"
                          role="radio"
                          aria-checked={size === s.v}
                          aria-label={s.label}
                          title={s.label}
                          onClick={() => {
                            snapshot();
                            patch(w.id, { size: s.v });
                          }}
                          className={cn(
                            "h-7 min-w-7 rounded-md px-1.5 text-[11.5px] font-semibold transition-colors focus-visible:shadow-focus focus-visible:outline-none touch:h-9 touch:min-w-9",
                            size === s.v ? "bg-surface-card text-text-primary shadow-xs" : "text-text-tertiary hover:text-text-primary",
                          )}
                        >
                          {s.short}
                        </button>
                      ))}
                    </div>
                  )}
                  <button type="button" className={cn(tool, show !== "all" && "text-brand-primary")} aria-label={`${ui.startShow}: ${showLabel[show]}`} title={`${ui.startShow}: ${showLabel[show]}`} onClick={() => patch(w.id, { show: nextShow[show] })}>
                    {show === "mobile" ? <Smartphone size={15} aria-hidden="true" /> : show === "desktop" ? <Monitor size={15} aria-hidden="true" /> : <span className="relative grid place-items-center" aria-hidden="true"><Monitor size={15} /><Smartphone size={10} className="absolute -bottom-1 -end-1.5 rounded-sm bg-surface-card" /></span>}
                  </button>
                  <button
                    type="button"
                    className={tool}
                    aria-label={((isBase(w.id) ? ui.startHideWidget : ui.startRemoveWidget) ?? "{name}").replace("{name}", name(w.id))}
                    title={((isBase(w.id) ? ui.startHideWidget : ui.startRemoveWidget) ?? "{name}").replace("{name}", name(w.id))}
                    onClick={() => {
                      snapshot();
                      // Built-in widgets are hidden (they stay in the list); tool, category and folder widgets are removed.
                      if (isBase(w.id)) patch(w.id, { on: false });
                      else onChange(mode.widgets.filter((x) => x.id !== w.id));
                    }}
                  >
                    {isBase(w.id) ? <EyeOff size={15} aria-hidden="true" /> : <Trash2 size={15} aria-hidden="true" />}
                  </button>
                </div>
              )}
              <div className={cn(INNER[w.id], editing && "pointer-events-none select-none")} inert={editing || undefined}>
                {render(w)}
              </div>
            </div>
          );
        })}
      </div>
      </div>
      {editing && off.length > 0 && (
        <section className="mt-10" aria-label={ui.startAddWidgets}>
          <h2 className="mb-2.5 text-[12px] font-semibold uppercase tracking-wider text-text-tertiary group-data-[img]/start:text-white/90">{ui.startAddWidgets}</h2>
          <ul className="flex flex-wrap gap-2">
            {off.map((w) => (
              <li key={w.id}>
                <button
                  type="button"
                  onClick={() => turnOn(w.id)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full border border-dashed border-border-hover bg-surface-card/80 pe-3.5 ps-2.5 text-[13px] font-medium text-text-secondary backdrop-blur transition-colors hover:border-brand-primary hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none touch:h-11"
                >
                  <Plus size={14} aria-hidden="true" />
                  {name(w.id)}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="sr-only" aria-live="polite">
        {say}
      </p>
    </>
  );
}
