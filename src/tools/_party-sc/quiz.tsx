"use client";
// Questionnaire pieces for the party-sc quizzes: a Likert scale row, paging with progress, scoring helpers
// and a result-card PNG.
import { useRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/** One statement with an agree/disagree scale (1..points). Buttons in a radiogroup, keyboard friendly. */
export function Likert({ n, text, value, onChange, labels, points }: { n: number; text: ReactNode; value: number | undefined; onChange: (v: number) => void; labels: string[]; points: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const move = (d: number) => {
    const next = Math.max(1, Math.min(points, (value ?? (d > 0 ? 0 : points + 1)) + d));
    onChange(next);
    (ref.current?.querySelectorAll("button")[next - 1] as HTMLButtonElement | undefined)?.focus();
  };
  return (
    <div className={cn("rounded-xl border px-4 py-3 transition-colors", value ? "border-border bg-surface-card" : "border-brand-primary/30 bg-surface-card")}>
      <div className="mb-2.5 text-sm text-text-primary" id={`lk-${n}`} dir="auto">
        <span className="me-2 tabular-nums text-text-tertiary">{n}.</span>
        {text}
      </div>
      <div
        ref={ref}
        role="radiogroup"
        aria-labelledby={`lk-${n}`}
        className="grid gap-1.5"
        style={{ gridTemplateColumns: `repeat(${points}, minmax(0, 1fr))` }}
        onKeyDown={(e) => {
          const rtl = document.documentElement.dir === "rtl";
          if (e.key === "ArrowRight" || e.key === "ArrowDown") (e.preventDefault(), move(e.key === "ArrowRight" && rtl ? -1 : 1));
          if (e.key === "ArrowLeft" || e.key === "ArrowUp") (e.preventDefault(), move(e.key === "ArrowLeft" && rtl ? 1 : -1));
        }}
      >
        {Array.from({ length: points }, (_, i) => {
          const v = i + 1;
          const on = value === v;
          return (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={labels[i] ?? String(v)}
              title={labels[i]}
              tabIndex={on || (!value && i === 0) ? 0 : -1}
              onClick={() => onChange(v)}
              className={cn(
                "flex min-h-9 items-center justify-center rounded-lg border px-1 text-xs transition-colors focus-visible:shadow-focus focus-visible:outline-none touch:min-h-11",
                on ? "border-brand-primary bg-brand-primary text-white" : "border-border bg-surface-section text-text-secondary hover:border-border-hover hover:text-text-primary",
              )}
            >
              <span className="hidden sm:inline">{labels[i]}</span>
              <span className="sm:hidden">{v}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Progress bar for a questionnaire. */
export function Progress({ done, total, label }: { done: number; total: number; label: string }) {
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-xs text-text-secondary">
        <span>{label}</span>
        <span className="tabular-nums">
          {done} / {total}
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-surface-section" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-label={label}>
        <div className="h-full rounded-full bg-brand-primary transition-[width] duration-300" style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
      </div>
    </div>
  );
}

/** Standard normal CDF (Abramowitz-Stegun 7.1.26), for approximate percentiles. */
export function normCdf(z: number) {
  const t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2);
  const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-(z * z) / 2);
  return z >= 0 ? (1 + y) / 2 : (1 - y) / 2;
}

/** Draw a simple result card and return it as a PNG blob (fixed colours: it is an image to share). */
export async function resultPng({ title, big, sub, lines = [], footer }: { title: string; big: string; sub?: string; lines?: string[]; footer?: string }): Promise<Blob | null> {
  const W = 1080,
    H = 1080;
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const g = cv.getContext("2d");
  if (!g) return null;
  const grad = g.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, "#fff7ed");
  grad.addColorStop(1, "#fde68a");
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);
  g.fillStyle = "#ffffff";
  roundRect(g, 70, 70, W - 140, H - 140, 48);
  g.fill();
  const font = "system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.direction = (document.documentElement.dir as CanvasDirection) || "ltr";
  g.fillStyle = "#6b7280";
  g.font = `600 44px ${font}`;
  wrap(g, title, W / 2, 200, W - 240, 54, 2);
  g.fillStyle = "#ea580c";
  g.font = `800 ${big.length > 6 ? 150 : 220}px ${font}`;
  g.fillText(big, W / 2, 440);
  if (sub) {
    g.fillStyle = "#111827";
    g.font = `700 60px ${font}`;
    wrap(g, sub, W / 2, 640, W - 240, 70, 2);
  }
  g.fillStyle = "#374151";
  g.font = `36px ${font}`;
  lines.slice(0, 4).forEach((l, i) => g.fillText(l, W / 2, 790 + i * 50, W - 240));
  if (footer) {
    g.fillStyle = "#9ca3af";
    g.font = `500 32px ${font}`;
    g.fillText(footer, W / 2, H - 120);
  }
  return new Promise((res) => cv.toBlob(res, "image/png"));
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function wrap(g: CanvasRenderingContext2D, text: string, x: number, y: number, max: number, lh: number, maxLines: number) {
  const words = text.split(/\s+/);
  const out: string[] = [];
  let line = "";
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (g.measureText(test).width > max && line) {
      out.push(line);
      line = w;
    } else line = test;
  }
  if (line) out.push(line);
  out.slice(0, maxLines).forEach((l, i) => g.fillText(l, x, y + i * lh - ((Math.min(out.length, maxLines) - 1) * lh) / 2, max));
}

/** Share a PNG with the system share sheet when possible, otherwise download it. */
export async function shareOrDownload(blob: Blob, filename: string, text: string, download: (b: Blob, f: string) => void) {
  const file = new File([blob], filename, { type: "image/png" });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.share && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], text });
      return;
    } catch {
      /* cancelled: fall through to download */
    }
  }
  download(blob, filename);
}

/** Pointer swipe left/right on a card. */
export function useSwipeX(onSwipe: (dir: "left" | "right") => void) {
  const start = useRef<{ x: number; y: number } | null>(null);
  return {
    onPointerDown: (e: React.PointerEvent) => {
      start.current = { x: e.clientX, y: e.clientY };
    },
    onPointerUp: (e: React.PointerEvent) => {
      const s = start.current;
      start.current = null;
      if (!s) return;
      const dx = e.clientX - s.x;
      if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(e.clientY - s.y)) return;
      onSwipe(dx > 0 ? "right" : "left");
    },
    onPointerCancel: () => {
      start.current = null;
    },
  };
}
