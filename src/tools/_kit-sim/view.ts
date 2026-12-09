"use client";
// Sim kit: a 2D camera (pan + zoom) and pointer/touch gestures for painting and dragging on a sim canvas.
//
// Gestures (bound by useSimPointer):
// - one finger / left mouse: the tool's action (paint, erase, drag, launch) through onDown/onMove/onUp
// - two fingers: pinch to zoom and drag to pan (cancels a stroke that had just started)
// - middle or right mouse drag (or panMode): pan;  mouse wheel / trackpad pinch: zoom at the cursor
// Coordinates handed to the tool are canvas CSS pixels; turn them into world units with `view.toWorld`.
import { useEffect, useRef } from "react";

/** World point at the canvas centre plus pixels per world unit. Mutable on purpose (read every frame). */
export class View2D {
  cx = 0;
  cy = 0;
  scale = 1;
  minScale = 0.01;
  maxScale = 256;
  constructor(init?: Partial<Pick<View2D, "cx" | "cy" | "scale" | "minScale" | "maxScale">>) {
    Object.assign(this, init);
  }
  toWorld(sx: number, sy: number, w: number, h: number): [number, number] {
    return [this.cx + (sx - w / 2) / this.scale, this.cy + (sy - h / 2) / this.scale];
  }
  toScreen(x: number, y: number, w: number, h: number): [number, number] {
    return [(x - this.cx) * this.scale + w / 2, (y - this.cy) * this.scale + h / 2];
  }
  /** Zoom by `factor` keeping the world point under (sx, sy) fixed. */
  zoomAt(sx: number, sy: number, factor: number, w: number, h: number) {
    const [wx, wy] = this.toWorld(sx, sy, w, h);
    this.scale = Math.min(this.maxScale, Math.max(this.minScale, this.scale * factor));
    this.cx = wx - (sx - w / 2) / this.scale;
    this.cy = wy - (sy - h / 2) / this.scale;
  }
  panBy(dxPx: number, dyPx: number) {
    this.cx -= dxPx / this.scale;
    this.cy -= dyPx / this.scale;
  }
  /** Fit a world rectangle into a w x h canvas with a margin in pixels. */
  fit(x0: number, y0: number, x1: number, y1: number, w: number, h: number, margin = 16) {
    const bw = Math.max(1e-9, x1 - x0),
      bh = Math.max(1e-9, y1 - y0);
    this.scale = Math.min(this.maxScale, Math.max(this.minScale, Math.min((w - margin * 2) / bw, (h - margin * 2) / bh)));
    this.cx = (x0 + x1) / 2;
    this.cy = (y0 + y1) / 2;
  }
}

export type PointerInfo = { x: number; y: number; id: number; button: number; shift: boolean; alt: boolean; pressure: number; pointerType: string; time: number };

export type SimPointerOptions = {
  onDown?: (p: PointerInfo) => void;
  onMove?: (p: PointerInfo) => void;
  onUp?: (p: PointerInfo, cancelled: boolean) => void;
  /** Hover (no button down), for brush outlines. Called with null when the pointer leaves. */
  onHover?: (p: { x: number; y: number } | null) => void;
  /** When given, wheel, pinch and pan gestures move this camera. */
  view?: View2D | null;
  /** Called after the camera moved. */
  onView?: () => void;
  /** Left-drag pans instead of acting (a "hand" tool). */
  panMode?: boolean;
};

/** Bind painting/dragging and camera gestures to a canvas. Options are read live, so pass a fresh object each render. */
export function useSimPointer(canvas: React.RefObject<HTMLCanvasElement | null>, opts: SimPointerOptions) {
  const o = useRef(opts);
  o.current = opts;

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const pts = new Map<number, { x: number; y: number }>();
    let acting: number | null = null;
    let panning: number | null = null;
    let pinch: { d: number; mx: number; my: number } | null = null;
    let actStart = 0;

    const local = (e: PointerEvent | WheelEvent) => {
      const r = el.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height };
    };
    const info = (e: PointerEvent, x: number, y: number): PointerInfo => ({ x, y, id: e.pointerId, button: e.button, shift: e.shiftKey, alt: e.altKey, pressure: e.pressure || 0.5, pointerType: e.pointerType, time: e.timeStamp });

    const down = (e: PointerEvent) => {
      const { x, y } = local(e);
      pts.set(e.pointerId, { x, y });
      try {
        el.setPointerCapture(e.pointerId);
      } catch {}
      el.focus({ preventScroll: true });
      const view = o.current.view;
      if (pts.size === 2 && view) {
        // second finger: switch to pinch, cancel a stroke that began a moment ago
        if (acting !== null) {
          o.current.onUp?.(info(e, x, y), performance.now() - actStart < 250);
          acting = null;
        }
        const [a, b] = [...pts.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
        e.preventDefault();
        return;
      }
      if (pts.size > 1) return;
      if (view && (e.button === 1 || e.button === 2 || o.current.panMode)) {
        panning = e.pointerId;
        e.preventDefault();
        return;
      }
      if (e.button !== 0) return;
      acting = e.pointerId;
      actStart = performance.now();
      o.current.onDown?.(info(e, x, y));
      e.preventDefault();
    };

    const move = (e: PointerEvent) => {
      const { x, y, w, h } = local(e);
      const prev = pts.get(e.pointerId);
      if (!prev) {
        o.current.onHover?.({ x, y });
        return;
      }
      const view = o.current.view;
      if (pinch && view && pts.size >= 2) {
        pts.set(e.pointerId, { x, y });
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        const mx = (a.x + b.x) / 2,
          my = (a.y + b.y) / 2;
        view.panBy(mx - pinch.mx, my - pinch.my);
        if (pinch.d > 4) view.zoomAt(mx, my, d / pinch.d, w, h);
        pinch = { d, mx, my };
        o.current.onView?.();
        return;
      }
      if (panning === e.pointerId && view) {
        view.panBy(x - prev.x, y - prev.y);
        pts.set(e.pointerId, { x, y });
        o.current.onView?.();
        return;
      }
      pts.set(e.pointerId, { x, y });
      if (acting === e.pointerId) {
        const r = el.getBoundingClientRect();
        const list = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : [];
        if (list.length > 1) for (const ce of list) o.current.onMove?.(info(ce, ce.clientX - r.left, ce.clientY - r.top));
        else o.current.onMove?.(info(e, x, y));
      }
      o.current.onHover?.({ x, y });
    };

    const up = (e: PointerEvent) => {
      const { x, y } = local(e);
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch = null;
      if (panning === e.pointerId) panning = null;
      if (acting === e.pointerId) {
        acting = null;
        o.current.onUp?.(info(e, x, y), e.type === "pointercancel");
      }
    };
    const leave = () => o.current.onHover?.(null);

    const wheel = (e: WheelEvent) => {
      const view = o.current.view;
      if (!view) return;
      e.preventDefault();
      const { x, y, w, h } = local(e);
      if (e.ctrlKey || e.deltaMode === 1 || Math.abs(e.deltaY) >= Math.abs(e.deltaX)) {
        const k = e.deltaMode === 1 ? 0.05 : 0.0025;
        view.zoomAt(x, y, Math.exp(-e.deltaY * k * (e.ctrlKey ? 4 : 1)), w, h);
      } else view.panBy(-e.deltaX, -e.deltaY);
      o.current.onView?.();
    };
    const ctx = (e: Event) => {
      if (o.current.view) e.preventDefault();
    };

    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("pointerleave", leave);
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("contextmenu", ctx);
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
      el.removeEventListener("pointerleave", leave);
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("contextmenu", ctx);
    };
  }, [canvas]);
}

/** Points along a segment spaced at most `step` apart (for continuous brush strokes). */
export function* along(x0: number, y0: number, x1: number, y1: number, step: number): Generator<[number, number]> {
  const d = Math.hypot(x1 - x0, y1 - y0);
  const n = Math.max(1, Math.ceil(d / Math.max(step, 1e-6)));
  for (let i = 1; i <= n; i++) yield [x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n];
}
