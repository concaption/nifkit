"use client";
// Tuner displays: cents needle (SVG), strobe (canvas) and a cents-over-time history graph (canvas). Theme colours are
// read from the design tokens at draw time, so dark mode and the colour themes just work.
import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { tokenColors, useReducedMotion, useCanvasSize } from "./ui";

/** Semicircular gauge from -50 to +50 cents with a green in-tune zone. */
export function TunerNeedle({ cents, tolerance, label }: { cents: number | null; tolerance: number; label: string }) {
  const c = cents == null ? 0 : Math.max(-50, Math.min(50, cents));
  const angle = (c / 50) * 60; // degrees either side of vertical
  const zone = (Math.min(tolerance, 50) / 50) * 60;
  const arc = (a0: number, a1: number, r: number) => {
    const p = (a: number) => [150 + r * Math.sin((a * Math.PI) / 180), 150 - r * Math.cos((a * Math.PI) / 180)];
    const [x0, y0] = p(a0);
    const [x1, y1] = p(a1);
    return `M ${x0} ${y0} A ${r} ${r} 0 0 1 ${x1} ${y1}`;
  };
  const inTune = cents != null && Math.abs(cents) <= tolerance;
  return (
    <div className="mx-auto w-full max-w-md" dir="ltr">
      <svg viewBox="0 0 300 170" className="w-full" role="meter" aria-label={label} aria-valuemin={-50} aria-valuemax={50} aria-valuenow={cents == null ? undefined : Math.round(cents)}>
        <path d={arc(-60, 60, 120)} className="stroke-border" strokeWidth={10} fill="none" strokeLinecap="round" />
        <path d={arc(-zone, zone, 120)} className="stroke-semantic-success" strokeWidth={10} fill="none" strokeLinecap="round" opacity={0.85} />
        {[-50, -40, -30, -20, -10, 0, 10, 20, 30, 40, 50].map((v) => {
          const a = (v / 50) * 60;
          const r0 = v % 50 === 0 || v === 0 ? 96 : 102;
          const s = Math.sin((a * Math.PI) / 180);
          const co = Math.cos((a * Math.PI) / 180);
          return <line key={v} x1={150 + r0 * s} y1={150 - r0 * co} x2={150 + 108 * s} y2={150 - 108 * co} className="stroke-text-tertiary" strokeWidth={v === 0 ? 2.5 : 1.5} strokeLinecap="round" />;
        })}
        <text x={34} y={166} className="fill-text-tertiary text-[12px]" textAnchor="middle">
          -50
        </text>
        <text x={266} y={166} className="fill-text-tertiary text-[12px]" textAnchor="middle">
          +50
        </text>
        <g
          style={{ transform: `rotate(${angle}deg)`, transformOrigin: "150px 150px" }}
          className={cn("transition-transform duration-150 ease-out motion-reduce:transition-none", cents == null && "opacity-30")}
        >
          <line x1={150} y1={150} x2={150} y2={40} className={inTune ? "stroke-semantic-success" : "stroke-text-primary"} strokeWidth={4} strokeLinecap="round" />
        </g>
        <circle cx={150} cy={150} r={8} className={inTune ? "fill-semantic-success" : "fill-text-primary"} />
      </svg>
    </div>
  );
}

/**
 * Strobe: bands drift at a speed proportional to the error (right = sharp, left = flat) and stand still when in
 * tune. Three bands at 1x, 2x and 4x sensitivity, like a mechanical strobe disc. With reduced motion the bands are
 * replaced by a static offset bar (the drift itself is the information, so it is shown as a position instead).
 */
export function Strobe({ cents, tolerance, label }: { cents: number | null; tolerance: number; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const size = useCanvasSize(ref, 96);
  const reduce = useReducedMotion();
  const state = useRef({ cents, phase: 0, last: 0 });
  state.current.cents = cents;

  useEffect(() => {
    const cv = ref.current;
    if (!cv || !size.w) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    let raf = 0;
    const draw = (now: number) => {
      const st = state.current;
      const dt = st.last ? Math.min(100, now - st.last) : 16;
      st.last = now;
      const col = tokenColors(cv, ["text-text-primary", "text-semantic-success", "bg-surface-section", "text-text-tertiary"]);
      const { w, h, dpr } = size;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = col[2];
      ctx.fillRect(0, 0, w, h);
      const c = st.cents;
      const on = c != null && Math.abs(c) <= tolerance;
      if (reduce) {
        // Static: a marker at the offset.
        ctx.fillStyle = col[3];
        ctx.fillRect(w / 2 - 1, 8, 2, h - 16);
        if (c != null) {
          const x = w / 2 + (Math.max(-50, Math.min(50, c)) / 50) * (w / 2 - 12);
          ctx.fillStyle = on ? col[1] : col[0];
          ctx.fillRect(x - 6, 12, 12, h - 24);
        }
      } else {
        if (c != null) st.phase += Math.max(-60, Math.min(60, c)) * dt * 0.004;
        const band = h / 3;
        for (let b = 0; b < 3; b++) {
          const mult = [1, 2, 4][b];
          const period = 28;
          const off = (((st.phase * mult) % period) + period) % period;
          ctx.fillStyle = c == null ? col[3] : on ? col[1] : col[0];
          ctx.globalAlpha = c == null ? 0.25 : 0.9 - b * 0.15;
          for (let x = -period + off; x < w; x += period) ctx.fillRect(x, b * band + 4, period / 2, band - 8);
        }
        ctx.globalAlpha = 1;
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [size, reduce, tolerance]);

  return (
    <div className="mx-auto w-full max-w-md overflow-hidden rounded-xl border border-border" dir="ltr">
      <canvas ref={ref} role="img" aria-label={label} className="block h-24 w-full" />
    </div>
  );
}

/** Cents over the last 10 seconds: a steady line inside the band means a steady note. */
export function CentsHistory({ points, tick, tolerance, label }: { points: { t: number; c: number | null }[]; tick: number; tolerance: number; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const size = useCanvasSize(ref, 88);
  useEffect(() => {
    const cv = ref.current;
    if (!cv || !size.w) return;
    const ctx = cv.getContext("2d");
    if (!ctx) return;
    const { w, h, dpr } = size;
    const col = tokenColors(cv, ["text-brand-primary", "text-semantic-success", "text-text-tertiary", "border-border"]);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const y = (c: number) => h / 2 - (Math.max(-50, Math.min(50, c)) / 50) * (h / 2 - 4);
    ctx.fillStyle = col[1];
    ctx.globalAlpha = 0.15;
    ctx.fillRect(0, y(tolerance), w, y(-tolerance) - y(tolerance));
    ctx.globalAlpha = 1;
    ctx.strokeStyle = col[2];
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 4]);
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();
    ctx.setLineDash([]);
    const now = points.length ? points[points.length - 1].t : 0;
    ctx.strokeStyle = col[0];
    ctx.lineWidth = 2;
    ctx.lineJoin = "round";
    ctx.beginPath();
    let pen = false;
    for (const p of points) {
      const x = w - ((now - p.t) / 10000) * w;
      if (p.c == null) {
        pen = false;
        continue;
      }
      if (!pen) ctx.moveTo(x, y(p.c));
      else ctx.lineTo(x, y(p.c));
      pen = true;
    }
    ctx.stroke();
  }, [tick, size, tolerance, points]);
  return <canvas ref={ref} role="img" aria-label={label} className="block h-[88px] w-full" dir="ltr" />;
}
