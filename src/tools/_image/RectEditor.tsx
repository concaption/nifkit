"use client";
// Rectangle editor over an image: one crop box (shaded outside) or many regions.
// Coordinates are in image pixels; the overlay maps pointer positions through the
// rendered size, so it works at any zoom and on touch screens.
import { useRef, useState, type ReactNode, type PointerEvent as RPointerEvent, type KeyboardEvent } from "react";
import { cn } from "@/lib/utils";

export type Rect = { x: number; y: number; w: number; h: number };
type Handle = "move" | "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

const MIN = 4;
const cl = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function resizeRect(r0: Rect, handle: Handle, dx: number, dy: number, W: number, H: number, aspect: number | null): Rect {
  if (handle === "move") return { ...r0, x: cl(r0.x + dx, 0, W - r0.w), y: cl(r0.y + dy, 0, H - r0.h) };
  let l = r0.x,
    t = r0.y,
    r = r0.x + r0.w,
    b = r0.y + r0.h;
  if (handle.includes("w")) l = cl(l + dx, 0, r - MIN);
  if (handle.includes("e")) r = cl(r + dx, l + MIN, W);
  if (handle.includes("n")) t = cl(t + dy, 0, b - MIN);
  if (handle.includes("s")) b = cl(b + dy, t + MIN, H);
  if (!aspect) return { x: l, y: t, w: r - l, h: b - t };
  let w = r - l,
    h = b - t;
  if (handle === "n" || handle === "s") w = h * aspect;
  else if (handle === "e" || handle === "w") h = w / aspect;
  else if (w / h > aspect) h = w / aspect;
  else w = h * aspect;
  const ax = handle.includes("w") ? r : handle.includes("e") ? l : (l + r) / 2;
  const ay = handle.includes("n") ? b : handle.includes("s") ? t : (t + b) / 2;
  const maxW = handle.includes("w") ? ax : handle.includes("e") ? W - ax : 2 * Math.min(ax, W - ax);
  const maxH = handle.includes("n") ? ay : handle.includes("s") ? H - ay : 2 * Math.min(ay, H - ay);
  const k = Math.min(1, maxW / w, maxH / h);
  w *= k;
  h *= k;
  l = handle.includes("w") ? ax - w : handle.includes("e") ? ax : ax - w / 2;
  t = handle.includes("n") ? ay - h : handle.includes("s") ? ay : ay - h / 2;
  return { x: l, y: t, w, h };
}

/** Largest centred rect with the given aspect inside W x H. */
export function fitAspect(W: number, H: number, aspect: number | null): Rect {
  if (!aspect) return { x: 0, y: 0, w: W, h: H };
  let w = W,
    h = W / aspect;
  if (h > H) {
    h = H;
    w = H * aspect;
  }
  return { x: (W - w) / 2, y: (H - h) / 2, w, h };
}

export const roundRect = (r: Rect): Rect => ({ x: Math.round(r.x), y: Math.round(r.y), w: Math.max(1, Math.round(r.w)), h: Math.max(1, Math.round(r.h)) });

const HANDLES: { h: Handle; cls: string; cur: string }[] = [
  { h: "nw", cls: "-top-1.5 -start-1.5", cur: "nwse-resize" },
  { h: "ne", cls: "-top-1.5 -end-1.5", cur: "nesw-resize" },
  { h: "sw", cls: "-bottom-1.5 -start-1.5", cur: "nesw-resize" },
  { h: "se", cls: "-bottom-1.5 -end-1.5", cur: "nwse-resize" },
  { h: "n", cls: "-top-1.5 start-1/2 -translate-x-1/2", cur: "ns-resize" },
  { h: "s", cls: "-bottom-1.5 start-1/2 -translate-x-1/2", cur: "ns-resize" },
  { h: "w", cls: "top-1/2 -start-1.5 -translate-y-1/2", cur: "ew-resize" },
  { h: "e", cls: "top-1/2 -end-1.5 -translate-y-1/2", cur: "ew-resize" },
];

export default function RectEditor({
  W,
  H,
  rects,
  onChange,
  selected,
  onSelect,
  aspect = null,
  mode,
  children,
  label,
  rectClass,
}: {
  W: number;
  H: number;
  rects: Rect[];
  onChange: (r: Rect[]) => void;
  selected: number;
  onSelect: (i: number) => void;
  aspect?: number | null;
  /** crop: one box, shaded outside, drag outside starts a new box. regions: drag on empty space adds a box. */
  mode: "crop" | "regions";
  children: ReactNode;
  label: string;
  rectClass?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ handle: Handle | "new"; i: number; p0: { x: number; y: number }; r0: Rect; prev?: Rect } | null>(null);
  const [, force] = useState(0);

  const toImg = (e: { clientX: number; clientY: number }) => {
    const b = box.current!.getBoundingClientRect();
    return { x: cl(((e.clientX - b.left) / b.width) * W, 0, W), y: cl(((e.clientY - b.top) / b.height) * H, 0, H) };
  };

  const start = (e: RPointerEvent, handle: Handle | "new", i: number) => {
    e.stopPropagation();
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const p0 = toImg(e);
    if (handle === "new") {
      const r0 = { x: p0.x, y: p0.y, w: 0, h: 0 };
      if (mode === "regions") {
        onChange([...rects, r0]);
        i = rects.length;
      } else i = 0;
      onSelect(i);
      drag.current = { handle, i, p0, r0, prev: rects[0] };
    } else {
      onSelect(i);
      drag.current = { handle, i, p0, r0: rects[i] };
    }
    force((n) => n + 1);
  };

  const move = (e: RPointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const p = toImg(e);
    let r: Rect;
    if (d.handle === "new") {
      const dx = p.x - d.p0.x,
        dy = p.y - d.p0.y;
      const handle = ((dy < 0 ? "n" : "s") + (dx < 0 ? "w" : "e")) as Handle;
      const seed = { x: d.p0.x, y: d.p0.y, w: 0.001, h: 0.001 };
      r = resizeRect({ ...seed, x: dx < 0 ? d.p0.x - 0.001 : d.p0.x, y: dy < 0 ? d.p0.y - 0.001 : d.p0.y }, handle, dx, dy, W, H, aspect);
    } else r = resizeRect(d.r0, d.handle, p.x - d.p0.x, p.y - d.p0.y, W, H, aspect);
    const next = rects.slice();
    if (mode === "regions" && d.handle === "new" && next.length <= d.i) next.push(r);
    else next[d.i] = r;
    onChange(next);
  };

  const end = () => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    const r = rects[d.i];
    // A click without a drag: drop the empty box.
    if (d.handle === "new" && r && (r.w < MIN || r.h < MIN)) {
      if (mode === "regions") {
        onChange(rects.filter((_, j) => j !== d.i));
        onSelect(-1);
      } else onChange([d.prev ?? fitAspect(W, H, aspect)]);
    }
    force((n) => n + 1);
  };

  const key = (e: KeyboardEvent, i: number) => {
    const step = e.shiftKey ? 10 : 1;
    const delta: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (delta[e.key]) {
      e.preventDefault();
      const next = rects.slice();
      next[i] = resizeRect(rects[i], "move", delta[e.key][0], delta[e.key][1], W, H, null);
      onChange(next);
    } else if ((e.key === "Delete" || e.key === "Backspace") && mode === "regions") {
      e.preventDefault();
      onChange(rects.filter((_, j) => j !== i));
      onSelect(-1);
    }
  };

  const pct = (r: Rect) => ({ left: `${(r.x / W) * 100}%`, top: `${(r.y / H) * 100}%`, width: `${(r.w / W) * 100}%`, height: `${(r.h / H) * 100}%` });

  return (
    <div dir="ltr" className="relative inline-block max-w-full select-none">
      {children}
      <div ref={box} className="absolute inset-0 cursor-crosshair touch-none" onPointerDown={(e) => start(e, "new", -1)} onPointerMove={move} onPointerUp={end} onPointerCancel={end} aria-label={label}>
        {rects.map((r, i) => (
          <div
            key={i}
            role="button"
            tabIndex={0}
            aria-label={`${label} ${i + 1}: ${Math.round(r.w)}×${Math.round(r.h)}`}
            aria-pressed={i === selected}
            onKeyDown={(e) => key(e, i)}
            onPointerDown={(e) => start(e, "move", i)}
            onPointerMove={move}
            onPointerUp={end}
            onPointerCancel={end}
            className={cn(
              "absolute cursor-move outline-none focus-visible:ring-2 focus-visible:ring-brand-primary",
              mode === "crop" ? "border border-white shadow-[0_0_0_9999px_rgb(0_0_0/0.5)]" : cn("border-2", i === selected ? "border-brand-primary" : "border-white/90 shadow-[0_0_0_1px_rgb(0_0_0/0.4)]"),
              rectClass,
            )}
            style={pct(r)}
          >
            {mode === "crop" && (
              <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
                {Array.from({ length: 9 }).map((_, k) => (
                  <div key={k} className="border border-white/25" />
                ))}
              </div>
            )}
            {i === selected &&
              HANDLES.map((hd) => (
                <span
                  key={hd.h}
                  onPointerDown={(e) => start(e, hd.h, i)}
                  onPointerMove={move}
                  onPointerUp={end}
                  onPointerCancel={end}
                  className={cn("absolute h-3 w-3 rounded-sm border border-black/40 bg-white before:absolute before:-inset-2 before:content-[''] touch:h-5 touch:w-5 touch:before:-inset-3", hd.cls)}
                  style={{ cursor: hd.cur }}
                />
              ))}
          </div>
        ))}
      </div>
    </div>
  );
}
