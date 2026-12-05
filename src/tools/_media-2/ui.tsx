"use client";
// Small UI pieces for the media-2 pack.
import { useRef } from "react";
import { cn } from "@/lib/utils";

/** Vertical slider (role=slider, keyboard and pointer), for EQ bands. Values grow upwards. */
export function VSlider({ value, onChange, min, max, step = 0.5, label, valueText, height = 160 }: { value: number; onChange: (v: number) => void; min: number; max: number; step?: number; label: string; valueText: string; height?: number }) {
  const track = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const frac = (value - min) / (max - min);
  const snap = (v: number) => Math.min(max, Math.max(min, Math.round(v / step) * step));
  const at = (clientY: number) => {
    const r = track.current?.getBoundingClientRect();
    if (!r) return;
    onChange(snap(max - ((clientY - r.top) / r.height) * (max - min)));
  };
  return (
    <div
      ref={track}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-orientation="vertical"
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={valueText}
      className="group relative mx-auto w-8 cursor-pointer touch-none rounded-full outline-none focus-visible:shadow-focus"
      style={{ height }}
      onPointerDown={(e) => {
        dragging.current = true;
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        at(e.clientY);
      }}
      onPointerMove={(e) => dragging.current && at(e.clientY)}
      onPointerUp={() => (dragging.current = false)}
      onPointerCancel={() => (dragging.current = false)}
      onDoubleClick={() => onChange(snap((min + max) / 2))}
      onKeyDown={(e) => {
        const big = (max - min) / 10;
        const d = e.key === "ArrowUp" || e.key === "ArrowRight" ? step : e.key === "ArrowDown" || e.key === "ArrowLeft" ? -step : e.key === "PageUp" ? big : e.key === "PageDown" ? -big : 0;
        if (e.key === "Home") onChange(min);
        else if (e.key === "End") onChange(max);
        else if (d) onChange(snap(value + d));
        else return;
        e.preventDefault();
      }}
    >
      <div className="absolute inset-y-0 start-1/2 w-1.5 -translate-x-1/2 rounded-full bg-surface-section rtl:translate-x-1/2" />
      <div className="absolute start-1/2 h-px w-4 -translate-x-1/2 bg-border-hover rtl:translate-x-1/2" style={{ top: "50%" }} />
      <div
        className="absolute start-1/2 w-1.5 -translate-x-1/2 rounded-full bg-brand-primary rtl:translate-x-1/2"
        style={{ top: `${Math.min(50, (1 - frac) * 100)}%`, bottom: `${Math.min(50, frac * 100)}%` }}
      />
      <div
        className={cn("absolute start-1/2 h-4 w-6 -translate-x-1/2 -translate-y-1/2 rounded-md border border-border bg-surface-card shadow-xs transition-shadow group-hover:shadow-card rtl:translate-x-1/2")}
        style={{ top: `${(1 - frac) * 100}%` }}
      />
    </div>
  );
}
