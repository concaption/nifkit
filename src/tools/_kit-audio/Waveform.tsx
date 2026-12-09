"use client";
// Waveform strip with time markers (beat grid, cue points), a playhead and click/drag/keyboard seeking. Draws from a
// precomputed peak envelope, so it stays fast for hour-long files.
import { useEffect, useRef, type KeyboardEvent, type PointerEvent } from "react";
import { tokenColors, useCanvasSize } from "./ui";

export type WaveformProps = {
  peaks: Float32Array;
  duration: number;
  /** Marker times in seconds (beats). */
  markers?: number[];
  /** Every n-th marker (from `strongFrom`) is drawn stronger (bars). */
  strongEvery?: number;
  strongFrom?: number;
  /** Playhead in seconds, or null. */
  position?: number | null;
  onSeek?: (seconds: number) => void;
  label: string;
  height?: number;
};

export function Waveform({ peaks, duration, markers = [], strongEvery = 4, strongFrom = 0, position = null, onSeek, label, height = 120 }: WaveformProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const size = useCanvasSize(ref, height);

  useEffect(() => {
    const cv = ref.current;
    if (!cv || !size.w) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const { w, h, dpr } = size;
    const [wave, mark, strong, head] = tokenColors(cv, ["text-text-tertiary", "text-brand-primary", "text-brand-primary-strong", "text-text-primary"]);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const mid = h / 2;
    ctx.fillStyle = wave;
    ctx.globalAlpha = 0.55;
    for (let x = 0; x < w; x++) {
      const a = Math.floor((x / w) * peaks.length);
      const b = Math.max(a + 1, Math.floor(((x + 1) / w) * peaks.length));
      let m = 0;
      for (let i = a; i < b; i++) m = Math.max(m, peaks[i]);
      const y = Math.max(0.5, m * (mid - 4));
      ctx.fillRect(x, mid - y, 1, y * 2);
    }
    ctx.globalAlpha = 1;
    if (duration > 0) {
      // Thin out markers when they would be closer than 3 px.
      const px = markers.length > 1 ? ((markers[1] - markers[0]) / duration) * w : 99;
      const thin = px < 3 ? Math.ceil(3 / Math.max(0.1, px)) : 1;
      markers.forEach((t, i) => {
        const isStrong = strongEvery > 0 && (i - strongFrom) % strongEvery === 0;
        if (!isStrong && i % thin) return;
        const x = Math.round((t / duration) * w) + 0.5;
        ctx.strokeStyle = isStrong ? strong : mark;
        ctx.globalAlpha = isStrong ? 0.95 : 0.45;
        ctx.lineWidth = isStrong ? 1.5 : 1;
        ctx.beginPath();
        ctx.moveTo(x, isStrong ? 0 : h * 0.15);
        ctx.lineTo(x, isStrong ? h : h * 0.85);
        ctx.stroke();
      });
      ctx.globalAlpha = 1;
      if (position != null) {
        const x = Math.round((position / duration) * w) + 0.5;
        ctx.strokeStyle = head;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
    }
  }, [size, peaks, duration, markers, strongEvery, strongFrom, position]);

  const seekAt = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!onSeek || !duration) return;
    const r = e.currentTarget.getBoundingClientRect();
    onSeek(Math.max(0, Math.min(duration, ((e.clientX - r.left) / r.width) * duration)));
  };
  const onKey = (e: KeyboardEvent<HTMLCanvasElement>) => {
    if (!onSeek || !duration) return;
    const p = position ?? 0;
    const step = e.shiftKey ? 10 : 2;
    if (e.key === "ArrowRight") onSeek(Math.min(duration, p + step));
    else if (e.key === "ArrowLeft") onSeek(Math.max(0, p - step));
    else if (e.key === "Home") onSeek(0);
    else return;
    e.preventDefault();
  };

  return (
    <canvas
      ref={ref}
      dir="ltr"
      role={onSeek ? "slider" : "img"}
      tabIndex={onSeek ? 0 : undefined}
      aria-label={label}
      aria-valuemin={onSeek ? 0 : undefined}
      aria-valuemax={onSeek ? Math.round(duration) : undefined}
      aria-valuenow={onSeek ? Math.round(position ?? 0) : undefined}
      onPointerDown={(e) => {
        if (!onSeek) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        seekAt(e);
      }}
      onPointerMove={(e) => e.buttons && seekAt(e)}
      onKeyDown={onKey}
      className="block w-full cursor-pointer touch-none rounded-xl border border-border bg-surface-section focus-visible:shadow-focus focus-visible:outline-none"
      style={{ height }}
    />
  );
}
