"use client";
// Pan and zoom viewport for a diagram of known size: drag the background (mouse, pen or one finger) to pan, pinch or
// Ctrl/Cmd + wheel to zoom at the pointer, plain wheel scrolls the page as usual. Buttons: zoom in, zoom out, fit.
// Keyboard: + / - / 0 (fit) and arrow keys while the viewport has focus. Children that handle their own pointer
// gestures mark themselves with data-nopan.
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState, type ReactNode } from "react";
import { Maximize, ZoomIn, ZoomOut } from "@/components/icons";
import { cn } from "@/lib/utils";
import { CanvasToolbar, ToolbarButton } from "../kit";

export type View = { x: number; y: number; k: number };
export type PanZoomHandle = { fit: () => void; view: View; setView: (v: View) => void };

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export const PanZoom = forwardRef<
  PanZoomHandle,
  {
    /** Content size in px (the diagram's own coordinate space). */
    width: number;
    height: number;
    children: ReactNode;
    labels: { zoomIn: string; zoomOut: string; fit: string; region: string };
    minZoom?: number;
    maxZoom?: number;
    /** Fit again whenever the content size changes (default true). */
    refitOnResize?: boolean;
    /** Padding around the fitted content in px. */
    pad?: number;
    /** Never zoom in past 1 when fitting (default true). */
    fitMax?: number;
    className?: string;
    /** Extra toolbar buttons. */
    tools?: ReactNode;
    onViewChange?: (v: View) => void;
    /** A press that did not move (a tap or click), with the element it started on. */
    onTap?: (target: Element) => void;
  }
>(function PanZoom({ width, height, children, labels, minZoom = 0.1, maxZoom = 4, refitOnResize = true, pad = 16, fitMax = 1, className, tools, onViewChange, onTap }, ref) {
  const box = useRef<HTMLDivElement>(null);
  const [view, setViewState] = useState<View>({ x: 0, y: 0, k: 1 });
  const viewRef = useRef(view);
  const setView = useCallback(
    (v: View) => {
      viewRef.current = v;
      setViewState(v);
      onViewChange?.(v);
    },
    [onViewChange],
  );
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const tap = useRef<{ target: Element; x: number; y: number; moved: boolean } | null>(null);
  const gesture = useRef<{ x: number; y: number; view: View; dist?: number; cx?: number; cy?: number } | null>(null);

  const fit = useCallback(() => {
    const el = box.current;
    if (!el || !width || !height) return;
    const bw = el.clientWidth,
      bh = el.clientHeight;
    const k = clamp(Math.min((bw - pad * 2) / width, (bh - pad * 2) / height, fitMax), minZoom, maxZoom);
    setView({ k, x: (bw - width * k) / 2, y: (bh - height * k) / 2 });
  }, [width, height, pad, fitMax, minZoom, maxZoom, setView]);

  useImperativeHandle(ref, () => ({ fit, view: viewRef.current, setView }), [fit, setView]);

  useEffect(() => {
    if (refitOnResize) fit();
    // Refit when the content size changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [width, height]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => refitOnResize && fit());
    ro.observe(el);
    return () => ro.disconnect();
  }, [fit, refitOnResize]);

  const zoomAt = useCallback(
    (factor: number, px?: number, py?: number) => {
      const el = box.current;
      if (!el) return;
      const v = viewRef.current;
      const cx = px ?? el.clientWidth / 2;
      const cy = py ?? el.clientHeight / 2;
      const k = clamp(v.k * factor, minZoom, maxZoom);
      const f = k / v.k;
      setView({ k, x: cx - (cx - v.x) * f, y: cy - (cy - v.y) * f });
    },
    [minZoom, maxZoom, setView],
  );

  // Wheel needs a non-passive listener to stop the page zooming.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomAt(Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  const local = (e: { clientX: number; clientY: number }) => {
    const r = box.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const onDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest("[data-nopan],button,input,textarea,a")) return;
    if (e.button !== 0 && e.pointerType === "mouse") return;
    box.current?.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, local(e));
    tap.current = pointers.current.size === 1 ? { target: e.target as Element, x: e.clientX, y: e.clientY, moved: false } : null;
    const pts = [...pointers.current.values()];
    if (pts.length === 1) gesture.current = { ...pts[0], view: viewRef.current };
    else if (pts.length === 2) {
      const [a, b] = pts;
      gesture.current = { x: 0, y: 0, view: viewRef.current, dist: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
    }
  };
  const onMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, local(e));
    if (tap.current && Math.hypot(e.clientX - tap.current.x, e.clientY - tap.current.y) > 4) tap.current.moved = true;
    const g = gesture.current;
    if (!g) return;
    const pts = [...pointers.current.values()];
    if (pts.length >= 2 && g.dist) {
      const [a, b] = pts;
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      const cx = (a.x + b.x) / 2,
        cy = (a.y + b.y) / 2;
      const k = clamp(g.view.k * (d / g.dist), minZoom, maxZoom);
      const f = k / g.view.k;
      setView({ k, x: cx - (g.cx! - g.view.x) * f, y: cy - (g.cy! - g.view.y) * f });
    } else if (pts.length === 1) {
      const p = pts[0];
      setView({ ...g.view, x: g.view.x + p.x - g.x, y: g.view.y + p.y - g.y });
    }
  };
  const onUp = (e: React.PointerEvent) => {
    const was = pointers.current.has(e.pointerId);
    pointers.current.delete(e.pointerId);
    if (was && e.type === "pointerup" && tap.current && !tap.current.moved && !pointers.current.size) onTap?.(tap.current.target);
    if (!pointers.current.size) tap.current = null;
    const pts = [...pointers.current.values()];
    gesture.current = pts.length === 1 ? { ...pts[0], view: viewRef.current } : null;
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.target !== box.current) return;
    const v = viewRef.current;
    const step = e.shiftKey ? 120 : 40;
    const map: Record<string, () => void> = {
      "+": () => zoomAt(1.25),
      "=": () => zoomAt(1.25),
      "-": () => zoomAt(0.8),
      "0": fit,
      ArrowLeft: () => setView({ ...v, x: v.x + step }),
      ArrowRight: () => setView({ ...v, x: v.x - step }),
      ArrowUp: () => setView({ ...v, y: v.y + step }),
      ArrowDown: () => setView({ ...v, y: v.y - step }),
    };
    const fn = map[e.key];
    if (fn) {
      e.preventDefault();
      fn();
    }
  };

  return (
    <div className={cn("relative h-full w-full", className)}>
      <div
        ref={box}
        role="region"
        aria-label={labels.region}
        tabIndex={0}
        onKeyDown={onKey}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
        className="absolute inset-0 cursor-grab touch-none overflow-hidden rounded-[inherit] outline-none focus-visible:shadow-focus active:cursor-grabbing"
      >
        <div style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`, transformOrigin: "0 0", width, height }} className="absolute start-0 top-0 [direction:ltr]">
          {children}
        </div>
      </div>
      <div className="pointer-events-none absolute inset-x-0 bottom-3 flex justify-center px-3 [&>*]:pointer-events-auto">
        <CanvasToolbar label={labels.region}>
          <ToolbarButton label={labels.zoomOut} shortcut="-" onClick={() => zoomAt(0.8)}>
            <ZoomOut aria-hidden="true" />
          </ToolbarButton>
          <span className="min-w-12 text-center font-mono text-xs tabular-nums text-text-secondary" aria-live="polite">
            {Math.round(view.k * 100)}%
          </span>
          <ToolbarButton label={labels.zoomIn} shortcut="+" onClick={() => zoomAt(1.25)}>
            <ZoomIn aria-hidden="true" />
          </ToolbarButton>
          <ToolbarButton label={labels.fit} shortcut="0" onClick={fit}>
            <Maximize aria-hidden="true" />
          </ToolbarButton>
          {tools}
        </CanvasToolbar>
      </div>
    </div>
  );
});
