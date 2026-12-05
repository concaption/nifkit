"use client";
// The cue list: a virtualized grid (fixed row height) so files with thousands of cues stay smooth.
import { memo, useEffect, useRef, useState } from "react";
import { TriangleAlert } from "@/components/icons";
import { cn } from "@/lib/utils";
import { cps, formatTime, plainText, type Cue } from "./formats";

const ROW = 40;
const COLS = "grid-cols-[2rem_5.25rem_minmax(0,1fr)_2.5rem] @xl:grid-cols-[2.5rem_5.5rem_5.5rem_3.25rem_minmax(0,1fr)_3rem]";

export type TableLabels = { list: string; num: string; start: string; end: string; dur: string; text: string; cps: string; overlap: string; tooFast: string; empty: string; emptyCue: string; noMatches: string };

export const CueTable = memo(function CueTable({
  cues,
  index,
  selected,
  activeId,
  overlaps,
  maxCps,
  filtered,
  onSelect,
  onOpen,
  labels,
}: {
  cues: Cue[];
  /** Number shown for each cue (its position in the full, time-ordered list). */
  index: Map<string, number>;
  selected: Set<string>;
  activeId: string | null;
  overlaps: Set<string>;
  maxCps: number;
  filtered: boolean;
  onSelect: (id: string, mode: "single" | "toggle" | "range") => void;
  onOpen: (id: string) => void;
  labels: TableLabels;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [scroll, setScroll] = useState({ top: 0, h: 400 });

  useEffect(() => {
    const el = box.current!;
    const read = () => setScroll({ top: el.scrollTop, h: el.clientHeight });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Keep the selected (or playing) row in view.
  const focusId = activeId ?? (selected.size === 1 ? [...selected][0] : null);
  useEffect(() => {
    if (!focusId) return;
    const i = cues.findIndex((c) => c.id === focusId);
    const el = box.current;
    if (i < 0 || !el) return;
    const y = i * ROW;
    if (y < el.scrollTop) el.scrollTop = y;
    else if (y + ROW > el.scrollTop + el.clientHeight) el.scrollTop = y + ROW - el.clientHeight;
  }, [focusId, cues]);

  const first = Math.max(0, Math.floor(scroll.top / ROW) - 6);
  const last = Math.min(cues.length, Math.ceil((scroll.top + scroll.h) / ROW) + 6);

  return (
    <div className="@container flex min-h-0 flex-1 flex-col" dir="ltr">
      <div role="row" className={cn("grid shrink-0 items-center gap-2 border-b border-border bg-surface-section px-2 text-[11px] font-semibold uppercase tracking-wide text-text-tertiary", COLS)} style={{ height: 30 }}>
        <span role="columnheader">{labels.num}</span>
        <span role="columnheader">{labels.start}</span>
        <span role="columnheader" className="hidden @xl:block">
          {labels.end}
        </span>
        <span role="columnheader" className="hidden @xl:block">
          {labels.dur}
        </span>
        <span role="columnheader" dir="auto">
          {labels.text}
        </span>
        <span role="columnheader" className="text-end">
          {labels.cps}
        </span>
      </div>
      <div
        ref={box}
        role="grid"
        aria-label={labels.list}
        aria-multiselectable="true"
        tabIndex={0}
        className="relative min-h-0 flex-1 overflow-y-auto focus-visible:shadow-focus focus-visible:outline-none"
        onScroll={(e) => setScroll({ top: e.currentTarget.scrollTop, h: e.currentTarget.clientHeight })}
      >
        {!cues.length && <p className="p-4 text-center text-sm text-text-tertiary">{filtered ? labels.noMatches : labels.empty}</p>}
        <div style={{ height: cues.length * ROW }} className="relative">
          {cues.slice(first, last).map((c, k) => {
            const i = first + k;
            const sel = selected.has(c.id);
            const rate = cps(c);
            const fast = rate > maxCps;
            const ov = overlaps.has(c.id);
            const txt = plainText(c.text).replace(/\n/g, " / ");
            return (
              <div
                key={c.id}
                role="row"
                aria-selected={sel}
                onPointerDown={(e) => {
                  if (e.button !== 0) return;
                  onSelect(c.id, e.shiftKey ? "range" : e.ctrlKey || e.metaKey ? "toggle" : "single");
                }}
                onDoubleClick={() => onOpen(c.id)}
                className={cn(
                  "absolute inset-x-0 grid cursor-default items-center gap-2 border-b border-border/60 px-2 text-[13px] tabular-nums",
                  COLS,
                  sel ? "bg-brand-primary-light/70" : c.id === activeId ? "bg-surface-section" : "hover:bg-surface-section/70",
                  c.id === activeId && "shadow-[inset_3px_0_0_rgb(var(--fx-semantic-error,239_68_68))]",
                )}
                style={{ top: i * ROW, height: ROW }}
              >
                <span role="gridcell" className="text-text-tertiary">
                  {index.get(c.id) ?? i + 1}
                </span>
                <span role="gridcell" className="text-text-secondary">
                  {formatTime(c.start, "short")}
                </span>
                <span role="gridcell" className="hidden text-text-secondary @xl:block">
                  {formatTime(c.end, "short")}
                </span>
                <span role="gridcell" className={cn("hidden @xl:block", c.end - c.start < 700 ? "text-semantic-warning" : "text-text-tertiary")}>
                  {((c.end - c.start) / 1000).toFixed(2)}
                </span>
                <span role="gridcell" className={cn("flex min-w-0 items-center gap-1", !txt.trim() && "italic text-text-muted")} dir="auto">
                  {ov && <TriangleAlert size={13} className="shrink-0 text-semantic-warning" aria-label={labels.overlap} />}
                  <span className="truncate">{txt.trim() ? txt : labels.emptyCue}</span>
                </span>
                <span role="gridcell" className={cn("text-end text-xs", fast ? "font-semibold text-semantic-error" : "text-text-tertiary")} title={fast ? labels.tooFast : undefined}>
                  {isFinite(rate) ? rate.toFixed(0) : "-"}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
});
