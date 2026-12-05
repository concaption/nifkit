"use client";
// The timeline: a time ruler and the audio waveform drawn on a canvas, cues as blocks you can drag (move)
// or pull by an edge (retime), and the playhead. Ctrl/Cmd + wheel zooms around the pointer.
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { plainText, type Cue } from "./formats";
import type { Clock, Peaks } from "./media";

const RULER = 20;
const EDGE = 7;
const MIN_LEN = 100;

function rgb(name: string, a = 1) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim().split(/\s+/).map(Number);
  return v.length >= 3 && v.every((n) => !isNaN(n)) ? `rgba(${v[0]},${v[1]},${v[2]},${a})` : `rgba(128,128,128,${a})`;
}

function tickStep(zoom: number) {
  for (const s of [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600]) if (s * zoom >= 64) return s;
  return 1200;
}
const label = (sec: number, step: number) => {
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  const ss = step < 1 ? s.toFixed(1).padStart(4, "0") : String(Math.round(s)).padStart(2, "0");
  return `${m}:${ss}`;
};

type Drag = { id: string; mode: "move" | "start" | "end"; x0: number; s0: number; e0: number; moved: boolean };

export const Timeline = memo(function Timeline({
  cues,
  selected,
  overlaps,
  duration,
  peaks,
  zoom,
  setZoom,
  clock,
  playing,
  follow,
  dark,
  onSeek,
  onCueTime,
  onSelect,
  onAddAt,
  labels,
}: {
  cues: Cue[];
  selected: Set<string>;
  overlaps: Set<string>;
  duration: number;
  peaks: Peaks | null;
  zoom: number;
  setZoom: (z: number) => void;
  clock: Clock;
  playing: boolean;
  follow: boolean;
  dark: boolean;
  onSeek: (ms: number) => void;
  onCueTime: (id: string, start: number, end: number, final: boolean) => void;
  onSelect: (id: string, mode: "single" | "toggle" | "range") => void;
  onAddAt: (ms: number) => void;
  labels: { timeline: string; cueBlock: string };
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const [view, setView] = useState({ left: 0, width: 800 });
  const width = Math.max(1, (duration / 1000) * zoom);
  const pendingZoom = useRef<{ t: number; x: number } | null>(null);

  // Track scroll position and size (rAF-throttled).
  useEffect(() => {
    const el = scroller.current!;
    let raf = 0;
    const read = () => {
      raf = 0;
      setView({ left: el.scrollLeft, width: el.clientWidth });
    };
    const on = () => {
      if (!raf) raf = requestAnimationFrame(read);
    };
    read();
    el.addEventListener("scroll", on, { passive: true });
    const ro = new ResizeObserver(on);
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", on);
      ro.disconnect();
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  // Keep the time under the pointer fixed while zooming.
  useLayoutEffect(() => {
    const p = pendingZoom.current;
    if (!p) return;
    pendingZoom.current = null;
    scroller.current!.scrollLeft = (p.t / 1000) * zoom - p.x;
  }, [zoom]);

  // Ruler + waveform.
  useEffect(() => {
    const c = canvas.current!;
    const dpr = window.devicePixelRatio || 1;
    const W = view.width;
    const H = c.parentElement!.clientHeight;
    c.width = Math.round(W * dpr);
    c.height = Math.round(H * dpr);
    c.style.width = `${W}px`;
    c.style.height = `${H}px`;
    const g = c.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const t0 = view.left / zoom;
    // waveform
    if (peaks) {
      const mid = RULER + (H - RULER) / 2;
      const amp = (H - RULER) / 2 - 4;
      g.fillStyle = rgb("--fx-text-tertiary", 0.55);
      for (let x = 0; x < W; x++) {
        const a = Math.floor((t0 + x / zoom) * peaks.perSec);
        const b = Math.max(a + 1, Math.floor((t0 + (x + 1) / zoom) * peaks.perSec));
        if (a >= peaks.min.length) break;
        let lo = 0;
        let hi = 0;
        for (let i = Math.max(0, a); i < Math.min(b, peaks.min.length); i++) {
          if (peaks.min[i] < lo) lo = peaks.min[i];
          if (peaks.max[i] > hi) hi = peaks.max[i];
        }
        const y1 = mid - hi * amp;
        const y2 = mid - lo * amp;
        g.fillRect(x, y1, 1, Math.max(1, y2 - y1));
      }
    }
    // ruler
    g.fillStyle = rgb("--fx-surface-section");
    g.fillRect(0, 0, W, RULER);
    g.fillStyle = rgb("--fx-text-primary", 0.1);
    g.fillRect(0, RULER - 1, W, 1);
    const step = tickStep(zoom);
    const minor = step / 5;
    g.font = "10px ui-monospace, Menlo, Consolas, monospace";
    g.textBaseline = "middle";
    for (let s = Math.floor(t0 / minor) * minor; s < t0 + W / zoom + minor; s += minor) {
      const x = Math.round((s - t0) * zoom) + 0.5;
      const major = Math.abs(s / step - Math.round(s / step)) < 1e-6;
      g.fillStyle = rgb("--fx-text-muted", major ? 0.9 : 0.5);
      g.fillRect(x, major ? 8 : 14, 1, major ? RULER - 8 : RULER - 14);
      if (major && s >= 0) {
        g.fillStyle = rgb("--fx-text-secondary");
        g.fillText(label(s, step), x + 3, 7);
      }
    }
  }, [view, zoom, peaks, duration, dark]);

  // Playhead (moves without React renders) and auto-follow.
  useEffect(() => {
    const move = () => {
      const x = (clock.get() / 1000) * zoom;
      if (head.current) head.current.style.transform = `translateX(${x}px)`;
      const el = scroller.current;
      if (el && playing && follow && (x < el.scrollLeft || x > el.scrollLeft + el.clientWidth - 30)) el.scrollLeft = x - 40;
    };
    move();
    return clock.sub(move);
  }, [clock, zoom, playing, follow]);

  const visible = useMemo(() => {
    const a = (view.left / zoom) * 1000 - 2000;
    const b = ((view.left + view.width) / zoom) * 1000 + 2000;
    return cues.filter((c) => c.end >= a && c.start <= b);
  }, [cues, view, zoom]);

  const timeAt = (clientX: number) => {
    const r = scroller.current!.getBoundingClientRect();
    return Math.max(0, ((clientX - r.left + scroller.current!.scrollLeft) / zoom) * 1000);
  };

  return (
    <div className="relative h-full min-h-0 select-none bg-surface-card" dir="ltr">
      <canvas ref={canvas} className="pointer-events-none absolute start-0 top-0" aria-hidden="true" />
      <div
        ref={scroller}
        role="group"
        aria-label={labels.timeline}
        className="absolute inset-0 overflow-x-auto overflow-y-hidden [scrollbar-width:thin]"
        onWheel={(e) => {
          if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            const r = scroller.current!.getBoundingClientRect();
            pendingZoom.current = { t: timeAt(e.clientX), x: e.clientX - r.left };
            setZoom(Math.max(5, Math.min(1000, zoom * (e.deltaY < 0 ? 1.25 : 0.8))));
          } else if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
            scroller.current!.scrollLeft += e.deltaY;
          }
        }}
      >
        <div
          className="relative h-full cursor-text"
          style={{ width }}
          onPointerDown={(e) => {
            if (e.button !== 0 || e.target !== e.currentTarget) return;
            onSeek(timeAt(e.clientX));
          }}
          onDoubleClick={(e) => e.target === e.currentTarget && onAddAt(timeAt(e.clientX))}
        >
          {visible.map((c) => {
            const left = (c.start / 1000) * zoom;
            const w = Math.max(3, ((c.end - c.start) / 1000) * zoom);
            const sel = selected.has(c.id);
            const bad = overlaps.has(c.id);
            return (
              <div
                key={c.id}
                role="button"
                tabIndex={-1}
                aria-label={labels.cueBlock}
                aria-pressed={sel}
                title={plainText(c.text)}
                className={cn(
                  "absolute bottom-2 top-[26px] overflow-hidden rounded-md border px-1.5 py-1 text-[11px] leading-tight touch-none",
                  sel ? "z-10 border-brand-primary bg-brand-primary/30 text-text-primary shadow-card" : "border-brand-primary/50 bg-brand-primary-light/70 text-text-primary hover:bg-brand-primary/20",
                  bad && "border-semantic-warning",
                )}
                style={{ left, width: w, cursor: "grab" }}
                onPointerDown={(e) => {
                  if (e.button !== 0) return;
                  e.stopPropagation();
                  onSelect(c.id, e.shiftKey ? "range" : e.ctrlKey || e.metaKey ? "toggle" : "single");
                  const r = e.currentTarget.getBoundingClientRect();
                  const off = e.clientX - r.left;
                  const edge = Math.min(EDGE, r.width / 3);
                  drag.current = { id: c.id, mode: off < edge ? "start" : off > r.width - edge ? "end" : "move", x0: e.clientX, s0: c.start, e0: c.end, moved: false };
                  e.currentTarget.setPointerCapture(e.pointerId);
                }}
                onPointerMove={(e) => {
                  const d = drag.current;
                  const r = e.currentTarget.getBoundingClientRect();
                  const off = e.clientX - r.left;
                  const edge = Math.min(EDGE, r.width / 3);
                  e.currentTarget.style.cursor = d ? (d.mode === "move" ? "grabbing" : "ew-resize") : off < edge || off > r.width - edge ? "ew-resize" : "grab";
                  if (!d || d.id !== c.id) return;
                  const dt = Math.round(((e.clientX - d.x0) / zoom) * 1000);
                  if (!d.moved && Math.abs(e.clientX - d.x0) < 3) return;
                  d.moved = true;
                  let s = d.s0;
                  let en = d.e0;
                  if (d.mode === "move") {
                    const shift = Math.max(-d.s0, dt);
                    s += shift;
                    en += shift;
                  } else if (d.mode === "start") s = Math.max(0, Math.min(d.e0 - MIN_LEN, d.s0 + dt));
                  else en = Math.max(d.s0 + MIN_LEN, d.e0 + dt);
                  onCueTime(c.id, s, en, false);
                }}
                onPointerUp={() => {
                  const d = drag.current;
                  drag.current = null;
                  if (d?.moved) onCueTime(d.id, -1, -1, true);
                }}
                onPointerCancel={() => {
                  if (drag.current?.moved) onCueTime(drag.current.id, -1, -1, true);
                  drag.current = null;
                }}
                onDoubleClick={() => onSeek(c.start)}
              >
                <span className="pointer-events-none line-clamp-3 whitespace-pre-line break-words">{plainText(c.text)}</span>
              </div>
            );
          })}
          <div ref={head} className="pointer-events-none absolute inset-y-0 start-0 z-20 w-0.5 bg-semantic-error" aria-hidden="true">
            <span className="absolute -start-1 top-0 h-2 w-2.5 rounded-b-sm bg-semantic-error" />
          </div>
        </div>
      </div>
    </div>
  );
});
