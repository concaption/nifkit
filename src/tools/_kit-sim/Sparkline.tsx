"use client";
// Sim kit: a small live line graph (population, energy, counts) drawn on a canvas in theme colours.
import { useEffect, useRef } from "react";
import { css, useSimTheme } from "./theme";

export function Sparkline({ values, label, empty, height = 72, format = (n: number) => n.toLocaleString() }: { values: number[]; label: string; empty?: string; height?: number; format?: (n: number) => string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const th = useSimTheme();
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const w = cv.clientWidth || 280;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(height * dpr);
    const g = cv.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, height);
    if (values.length < 2) return;
    let lo = Infinity,
      hi = -Infinity;
    for (const v of values) {
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    if (hi === lo) {
      hi += 1;
      lo -= 1;
    }
    const pad = 4;
    const X = (i: number) => (i / (values.length - 1)) * w;
    const Y = (v: number) => pad + (1 - (v - lo) / (hi - lo)) * (height - pad * 2);
    g.beginPath();
    values.forEach((v, i) => (i ? g.lineTo(X(i), Y(v)) : g.moveTo(X(i), Y(v))));
    g.strokeStyle = css(th.brand);
    g.lineWidth = 1.5;
    g.lineJoin = "round";
    g.stroke();
    g.lineTo(w, height);
    g.lineTo(0, height);
    g.closePath();
    g.fillStyle = css(th.brand, 0.12);
    g.fill();
  }, [values, th, height]);
  const lastV = values[values.length - 1];
  const min = values.length ? Math.min(...values) : 0,
    max = values.length ? Math.max(...values) : 0;
  return (
    <div className="space-y-1">
      <div className="relative rounded-lg border border-border bg-surface-section">
        <canvas ref={ref} role="img" aria-label={label} className="block w-full" style={{ height }} />
        {values.length < 2 && empty && <p className="absolute inset-0 grid place-items-center px-3 text-center text-xs text-text-tertiary">{empty}</p>}
      </div>
      {values.length > 1 && (
        <div className="flex justify-between text-[11px] tabular-nums text-text-tertiary" dir="ltr">
          <span>{`${format(min)} - ${format(max)}`}</span>
          <span className="font-medium text-text-secondary">{format(lastV)}</span>
        </div>
      )}
    </div>
  );
}
