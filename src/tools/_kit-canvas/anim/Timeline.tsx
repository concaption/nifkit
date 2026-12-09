"use client";
// The frame strip of the animation tool: a thumbnail per frame (with its number and hold), select by click or arrow
// keys, drag to reorder (mouse and pen), and the frame actions. Thumbnails redraw only when their frame changed.
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { ArrowLeft, ArrowRight, Duplicate, Minus, Plus, Trash2 } from "@/components/icons";
import { IconButton } from "@/components/ui/IconButton";
import { cn } from "@/lib/utils";
import { fmt } from "../../kit";
import { STAGE_CHECKER } from "../../kit-layout";
import { drawBackground, drawFrameLayers, type AnimDoc, type AnimFrame } from "./model";

const TH = 56;

function Thumb({ doc, frame, version }: { doc: AnimDoc; frame: AnimFrame; version: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const tw = Math.max(24, Math.round((TH * doc.w) / doc.h));
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.round(tw * dpr);
    c.height = Math.round(TH * dpr);
    const x = c.getContext("2d")!;
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.clearRect(0, 0, c.width, c.height);
    x.scale(c.width / doc.w, c.height / doc.h);
    drawBackground(x, doc);
    drawFrameLayers(x, doc, frame);
  }, [doc, frame, version, tw]);
  return <canvas ref={ref} style={{ width: tw, height: TH, ...STAGE_CHECKER }} className="block rounded-md" aria-hidden="true" />;
}

export type TimelineLabels = Record<"frames" | "frame" | "addFrame" | "duplicateFrame" | "deleteFrame" | "moveEarlier" | "moveLater" | "holdMore" | "holdLess" | "holdN" | "frameN", string>;

export function Timeline({
  doc,
  current,
  versions,
  playing,
  L,
  onSelect,
  onAdd,
  onDuplicate,
  onDelete,
  onMove,
  onHold,
}: {
  doc: AnimDoc;
  current: number;
  versions: Map<string, number>;
  playing: boolean;
  L: TimelineLabels;
  onSelect: (i: number) => void;
  onAdd: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onMove: (from: number, to: number) => void;
  onHold: (delta: number) => void;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ from: number; over: number } | null>(null);
  const frames = doc.frames;
  const cur = frames[current];

  // Keep the current frame in view.
  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-i="${current}"]`);
    el?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [current]);

  const onKey = (e: KeyboardEvent) => {
    const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
    const prev = rtl ? "ArrowRight" : "ArrowLeft";
    const next = rtl ? "ArrowLeft" : "ArrowRight";
    if (e.key === prev || e.key === next) {
      e.preventDefault();
      const d = e.key === next ? 1 : -1;
      if (e.altKey) onMove(current, Math.max(0, Math.min(frames.length - 1, current + d)));
      else onSelect(Math.max(0, Math.min(frames.length - 1, current + d)));
    } else if (e.key === "Home") onSelect(0);
    else if (e.key === "End") onSelect(frames.length - 1);
  };

  const pointerIndex = (clientX: number) => {
    const items = Array.from(listRef.current?.querySelectorAll<HTMLElement>("[data-i]") ?? []);
    for (const it of items) {
      const r = it.getBoundingClientRect();
      if (clientX < r.left + r.width / 2) return Number(it.dataset.i);
    }
    return items.length - 1;
  };

  return (
    <div className="panel space-y-3 p-3">
      <div className="flex flex-wrap items-center gap-1">
        <span className="me-2 text-xs font-semibold uppercase tracking-[0.08em] text-text-tertiary">
          {L.frames} <span className="font-mono tabular-nums" dir="ltr">{current + 1}/{frames.length}</span>
        </span>
        <IconButton label={L.addFrame} title={`${L.addFrame} (N)`} variant="ghost" size="sm" onClick={onAdd} disabled={playing}>
          <Plus size={16} />
        </IconButton>
        <IconButton label={L.duplicateFrame} variant="ghost" size="sm" onClick={onDuplicate} disabled={playing}>
          <Duplicate size={16} />
        </IconButton>
        <IconButton label={L.moveEarlier} variant="ghost" size="sm" onClick={() => onMove(current, current - 1)} disabled={playing || current === 0}>
          <ArrowLeft size={16} className="rtl:-scale-x-100" />
        </IconButton>
        <IconButton label={L.moveLater} variant="ghost" size="sm" onClick={() => onMove(current, current + 1)} disabled={playing || current === frames.length - 1}>
          <ArrowRight size={16} className="rtl:-scale-x-100" />
        </IconButton>
        <span className="mx-1 h-5 w-px bg-border" aria-hidden="true" />
        <IconButton label={L.holdLess} variant="ghost" size="sm" onClick={() => onHold(-1)} disabled={playing || (cur?.hold ?? 1) <= 1}>
          <Minus size={16} />
        </IconButton>
        <span className="min-w-14 text-center text-xs text-text-secondary" aria-live="polite">
          {fmt(L.holdN, { n: cur?.hold ?? 1 })}
        </span>
        <IconButton label={L.holdMore} variant="ghost" size="sm" onClick={() => onHold(1)} disabled={playing || (cur?.hold ?? 1) >= 24}>
          <Plus size={16} />
        </IconButton>
        <span className="mx-1 h-5 w-px bg-border" aria-hidden="true" />
        <IconButton label={L.deleteFrame} variant="danger" size="sm" onClick={onDelete} disabled={playing || frames.length <= 1}>
          <Trash2 size={16} />
        </IconButton>
      </div>
      <div
        ref={listRef}
        role="listbox"
        aria-label={L.frames}
        aria-orientation="horizontal"
        aria-activedescendant={cur ? `kc-fr-${cur.id}` : undefined}
        tabIndex={0}
        onKeyDown={onKey}
        className="flex gap-2 overflow-x-auto rounded-lg pb-1 focus-visible:shadow-focus focus-visible:outline-none"
      >
        {frames.map((f, i) => {
          const on = i === current;
          return (
            <div
              key={f.id}
              id={`kc-fr-${f.id}`}
              role="option"
              aria-selected={on}
              aria-label={fmt(L.frameN, { n: i + 1 })}
              data-i={i}
              onPointerDown={(e) => {
                if (playing || e.button !== 0) return;
                onSelect(i);
                if (e.pointerType === "touch") return; // touch scrolls the strip; use the arrow buttons to reorder
                (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                setDrag({ from: i, over: i });
              }}
              onPointerMove={(e) => drag && setDrag({ ...drag, over: pointerIndex(e.clientX) })}
              onPointerUp={() => {
                if (drag && drag.over !== drag.from) onMove(drag.from, drag.over);
                setDrag(null);
              }}
              onPointerCancel={() => setDrag(null)}
              className={cn(
                "relative shrink-0 cursor-pointer select-none rounded-lg border-2 p-0.5 transition-colors",
                on ? "border-brand-primary" : "border-transparent hover:border-border-hover",
                drag && drag.over === i && drag.from !== i && "outline outline-2 outline-offset-2 outline-brand-primary/50",
              )}
            >
              <Thumb doc={doc} frame={f} version={versions.get(f.id) ?? 0} />
              <span className="absolute start-1 top-1 rounded bg-black/55 px-1 font-mono text-[10px] leading-4 text-white" dir="ltr">
                {i + 1}
              </span>
              {f.hold > 1 && (
                <span className="absolute bottom-1 end-1 rounded bg-black/55 px-1 font-mono text-[10px] leading-4 text-white" dir="ltr">
                  x{f.hold}
                </span>
              )}
            </div>
          );
        })}
        <button
          type="button"
          onClick={onAdd}
          disabled={playing}
          aria-label={L.addFrame}
          className="grid shrink-0 place-items-center rounded-lg border-2 border-dashed border-border text-text-tertiary transition-colors hover:border-border-hover hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none disabled:opacity-40"
          style={{ width: Math.max(28, Math.round((TH * doc.w) / doc.h)) + 4, height: TH + 4 }}
        >
          <Plus size={18} />
        </button>
      </div>
    </div>
  );
}
