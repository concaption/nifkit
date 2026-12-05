"use client";
// Shared pieces for the arcade-sc canvas games: themed palette, crisp responsive canvas, rAF loop,
// keyboard capture that never steals keys from form fields, best-score storage and the status bar.
import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Pause, Play, RotateCcw } from "@/components/icons";
import { Stat, Stats } from "../kit";

export type Status = "ready" | "playing" | "paused" | "over";

export type Pal = {
  bg: string;
  section: string;
  text: string;
  muted: string;
  border: string;
  brand: string;
  error: string;
  success: string;
  warning: string;
  dark: boolean;
};

function readPal(): Pal {
  const s = getComputedStyle(document.documentElement);
  const v = (n: string, f: string) => {
    const x = s.getPropertyValue(n).trim();
    return x ? `rgb(${x.split(/[\s,]+/).join(" ")})` : f;
  };
  return {
    bg: v("--fx-surface-card", "#fff"),
    section: v("--fx-surface-section", "#f4f4f5"),
    text: v("--fx-text-primary", "#111"),
    muted: v("--fx-text-tertiary", "#888"),
    border: v("--fx-border", "#ddd"),
    brand: v("--fx-brand-primary", "#f97316"),
    error: v("--fx-error", "#dc2626"),
    success: v("--fx-success", "#16a34a"),
    warning: v("--fx-warning", "#d97706"),
    dark: document.documentElement.classList.contains("dark"),
  };
}

/** Theme colours for canvas drawing, refreshed when the theme or palette changes. */
export function usePalette() {
  const ref = useRef<Pal>(null as unknown as Pal);
  if (typeof document !== "undefined" && !ref.current) ref.current = readPal();
  useEffect(() => {
    ref.current = readPal();
    const mo = new MutationObserver(() => (ref.current = readPal()));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-palette", "data-theme", "style"] });
    return () => mo.disconnect();
  }, []);
  return ref;
}

/** Random float in [0, 1) from crypto.getRandomValues. */
export function rand() {
  const a = new Uint32Array(1);
  crypto.getRandomValues(a);
  return a[0] / 4294967296;
}
export const randInt = (n: number) => Math.floor(rand() * n);

/** Best score per game, kept in this browser only. */
export function useBest(key: string): [number, (score: number) => boolean] {
  const [best, setBest] = useState(0);
  useEffect(() => {
    try {
      setBest(Number(localStorage.getItem(`arcade:${key}`)) || 0);
    } catch {
      /* storage blocked */
    }
  }, [key]);
  const submit = useCallback(
    (score: number) => {
      let beat = false;
      setBest((b) => {
        if (score > b) {
          beat = b > 0;
          try {
            localStorage.setItem(`arcade:${key}`, String(score));
          } catch {
            /* storage blocked */
          }
          return score;
        }
        return b;
      });
      return beat;
    },
    [key],
  );
  return [best, submit];
}

/** requestAnimationFrame loop with dt in seconds, clamped so a background tab does not teleport objects. */
export function useLoop(frame: (dt: number) => void) {
  const cb = useRef(frame);
  cb.current = frame;
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      cb.current(dt);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
}

const GAME_KEYS = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " ", "Spacebar"]);

/**
 * Keyboard for games. Ignores keys typed into fields and keys pressed with modifiers. Arrow keys and Space
 * are kept from scrolling the page only while `capture` is true (the game is running).
 */
export function useKeys(handler: (key: string, down: boolean, e: KeyboardEvent) => void, capture: boolean) {
  const h = useRef(handler);
  h.current = handler;
  const cap = useRef(capture);
  cap.current = capture;
  useEffect(() => {
    const on = (down: boolean) => (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el?.closest("input, textarea, select, [contenteditable=true], [role=listbox], [role=combobox]")) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (cap.current && GAME_KEYS.has(e.key)) {
        // Space on a focused button would also click it; let the game have it.
        e.preventDefault();
      }
      h.current(e.key.length === 1 ? e.key.toLowerCase() : e.key, down, e);
    };
    const d = on(true);
    const u = on(false);
    window.addEventListener("keydown", d);
    window.addEventListener("keyup", u);
    return () => {
      window.removeEventListener("keydown", d);
      window.removeEventListener("keyup", u);
    };
  }, []);
}

/** Size a canvas for its logical size at device pixel ratio and return a context scaled to logical units. */
export function prep(canvas: HTMLCanvasElement | null, w: number, h: number) {
  if (!canvas) return null;
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  const pw = Math.round(w * dpr);
  const ph = Math.round(h * dpr);
  if (canvas.width !== pw || canvas.height !== ph) {
    canvas.width = pw;
    canvas.height = ph;
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

export type PointerInfo = { type: "down" | "move" | "up"; x: number; y: number; id: number };

/** Responsive game canvas. Pointer coordinates are reported in logical units. */
export function GameCanvas({ canvasRef, w, h, label, onPointer, maxWidth = 480, children }: { canvasRef: RefObject<HTMLCanvasElement | null>; w: number; h: number; label: string; onPointer?: (p: PointerInfo) => void; maxWidth?: number; children?: ReactNode }) {
  const map = (e: React.PointerEvent<HTMLCanvasElement>, type: PointerInfo["type"]) => {
    if (!onPointer) return;
    const r = e.currentTarget.getBoundingClientRect();
    onPointer({ type, x: ((e.clientX - r.left) / r.width) * w, y: ((e.clientY - r.top) / r.height) * h, id: e.pointerId });
  };
  return (
    <div className="relative mx-auto w-full" style={{ maxWidth }} dir="ltr">
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={label}
        tabIndex={0}
        className="block h-auto w-full touch-none select-none rounded-2xl border border-border bg-surface-card shadow-card outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
        style={{ aspectRatio: `${w} / ${h}` }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture?.(e.pointerId);
          map(e, "down");
        }}
        onPointerMove={(e) => map(e, "move")}
        onPointerUp={(e) => map(e, "up")}
        onPointerCancel={(e) => map(e, "up")}
      />
      {children}
    </div>
  );
}

/** Title + hint text centred over the canvas, on a translucent card. */
export function overlay(ctx: CanvasRenderingContext2D, w: number, h: number, pal: Pal, title: string, sub?: string) {
  ctx.save();
  ctx.globalAlpha = 0.86;
  ctx.fillStyle = pal.bg;
  ctx.fillRect(0, 0, w, h);
  ctx.globalAlpha = 1;
  ctx.fillStyle = pal.text;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `700 ${Math.round(Math.min(w, h) / 11)}px system-ui, sans-serif`;
  ctx.fillText(title, w / 2, h / 2 - (sub ? 16 : 0), w - 24);
  if (sub) {
    ctx.fillStyle = pal.muted;
    ctx.font = `500 ${Math.round(Math.min(w, h) / 26)}px system-ui, sans-serif`;
    wrap(ctx, sub, w / 2, h / 2 + 22, w - 40, Math.round(Math.min(w, h) / 20));
  }
  ctx.restore();
}

function wrap(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, max: number, lh: number) {
  const words = text.split(" ");
  let line = "";
  let yy = y;
  for (const wd of words) {
    const test = line ? `${line} ${wd}` : wd;
    if (ctx.measureText(test).width > max && line) {
      ctx.fillText(line, x, yy);
      line = wd;
      yy += lh;
    } else line = test;
  }
  if (line) ctx.fillText(line, x, yy);
}

/** Overlay for the current status, using the shared game strings. */
export function statusOverlay(ctx: CanvasRenderingContext2D, w: number, h: number, pal: Pal, status: Status, t: Record<string, string>, extra?: { title?: string; sub?: string }) {
  if (status === "playing") return;
  if (status === "ready") overlay(ctx, w, h, pal, extra?.title ?? t.title ?? "", extra?.sub ?? t.pressStart);
  else if (status === "paused") overlay(ctx, w, h, pal, t.paused, t.pressResume);
  else overlay(ctx, w, h, pal, extra?.title ?? t.gameOver, extra?.sub ?? t.pressRestart);
}

/** Start / pause / restart buttons and the score cards. */
export function GameBar({ t, status, onStart, onPause, onRestart, stats, children }: { t: Record<string, string>; status: Status; onStart: () => void; onPause: () => void; onRestart: () => void; stats: { label: string; value: ReactNode }[]; children?: ReactNode }) {
  return (
    <div className="space-y-3">
      <Stats className="grid-cols-3 sm:grid-cols-3 lg:grid-cols-3">
        {stats.map((s) => (
          <Stat key={s.label} label={s.label} value={s.value} />
        ))}
      </Stats>
      <div className="flex flex-wrap items-center gap-2">
        {status === "ready" || status === "over" ? (
          <Button onClick={onStart} size="sm">
            <Play className="h-4 w-4" aria-hidden="true" />
            {status === "over" ? t.playAgain : t.start}
          </Button>
        ) : (
          <Button onClick={onPause} variant="secondary" size="sm">
            {status === "paused" ? <Play className="h-4 w-4" aria-hidden="true" /> : <Pause className="h-4 w-4" aria-hidden="true" />}
            {status === "paused" ? t.resume : t.pause}
          </Button>
        )}
        {status !== "ready" && (
          <Button onClick={onRestart} variant="ghost" size="sm">
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            {t.restart}
          </Button>
        )}
        {children}
      </div>
    </div>
  );
}

/** On-screen arrow pad for touch screens. Calls back on press and release so held moves work. */
export function TouchPad({ t, onKey, action, actionLabel, up = true }: { t: Record<string, string>; onKey: (key: string, down: boolean) => void; action?: string; actionLabel?: string; up?: boolean }) {
  const btn = (key: string, label: string, icon: ReactNode, cls: string) => (
    <IconButton
      label={label}
      variant="secondary"
      className={`h-14 w-14 touch-none select-none ${cls}`}
      onPointerDown={(e) => {
        e.preventDefault();
        onKey(key, true);
      }}
      onPointerUp={() => onKey(key, false)}
      onPointerLeave={() => onKey(key, false)}
      onPointerCancel={() => onKey(key, false)}
      onContextMenu={(e) => e.preventDefault()}
    >
      {icon}
    </IconButton>
  );
  return (
    <div className="flex items-center justify-center gap-6 sm:hidden" dir="ltr">
      <div className="grid grid-cols-3 grid-rows-2 gap-1">
        {up ? btn("ArrowUp", t.up, <ArrowUp className="h-5 w-5" />, "col-start-2") : <span className="col-start-2" />}
        {btn("ArrowLeft", t.left, <ArrowLeft className="h-5 w-5" />, "col-start-1 row-start-2")}
        {btn("ArrowDown", t.down, <ArrowDown className="h-5 w-5" />, "col-start-2 row-start-2")}
        {btn("ArrowRight", t.right, <ArrowRight className="h-5 w-5" />, "col-start-3 row-start-2")}
      </div>
      {action && (
        <Button
          variant="secondary"
          className="h-14 min-w-20 touch-none select-none"
          onPointerDown={(e) => {
            e.preventDefault();
            onKey(action, true);
          }}
          onPointerUp={() => onKey(action, false)}
          onPointerLeave={() => onKey(action, false)}
          onContextMenu={(e) => e.preventDefault()}
        >
          {actionLabel}
        </Button>
      )}
    </div>
  );
}

/** Keyboard help line under the game. */
export function Help({ children }: { children: ReactNode }) {
  return <p className="text-center text-sm text-text-secondary">{children}</p>;
}

/** Status state with a ref mirror for the loop. */
export function useStatus() {
  const [status, setStatusState] = useState<Status>("ready");
  const ref = useRef<Status>("ready");
  const set = useCallback((s: Status) => {
    ref.current = s;
    setStatusState(s);
  }, []);
  return [status, set, ref] as const;
}

/** Rounded rectangle path helper. */
export function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** Fixed game colours (pieces, bubbles, balls). Chosen to read on light and dark cards. */
export const HUES = ["#ef4444", "#f59e0b", "#22c55e", "#3b82f6", "#a855f7", "#06b6d4", "#ec4899"];
