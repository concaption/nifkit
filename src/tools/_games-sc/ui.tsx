"use client";
// Small shared pieces for the games-sc pack: saved stats, a game clock, a status banner and print helper.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

const PREFIX = "nifkit:games:";

/** Read a saved value; falls back when storage is blocked or the value is missing/corrupt. */
export function load<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (raw == null) return fallback;
    const v = JSON.parse(raw);
    return v ?? fallback;
  } catch {
    return fallback;
  }
}

export function save(key: string, value: unknown) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* private mode or storage full: the game still works, it just does not remember */
  }
}

/** useState that persists to localStorage (read after mount so static export never mismatches). */
export function useSaved<T>(key: string, initial: T): [T, (v: T | ((p: T) => T)) => void] {
  const [v, setV] = useState<T>(initial);
  const loaded = useRef(false);
  useEffect(() => {
    setV(load(key, initial));
    loaded.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const set = (nv: T | ((p: T) => T)) =>
    setV((p) => {
      const next = typeof nv === "function" ? (nv as (p: T) => T)(p) : nv;
      if (loaded.current) save(key, next);
      return next;
    });
  return [v, set];
}

/** Seconds elapsed while `running`; resets when `resetKey` changes. */
export function useClock(running: boolean, resetKey: unknown, from = 0): number {
  const [secs, setSecs] = useState(0);
  const start = useRef<number | null>(null);
  const base = useRef(0);
  // `from` seeds the clock when `resetKey` changes (a restored game carries on from its saved time).
  const fromRef = useRef(from);
  fromRef.current = from;
  useEffect(() => {
    setSecs(fromRef.current);
    base.current = fromRef.current;
    start.current = null;
  }, [resetKey]);
  useEffect(() => {
    if (!running) {
      if (start.current != null) base.current += (Date.now() - start.current) / 1000;
      start.current = null;
      return;
    }
    start.current = Date.now();
    const id = setInterval(() => setSecs(Math.floor(base.current + (Date.now() - (start.current ?? Date.now())) / 1000)), 250);
    return () => clearInterval(id);
  }, [running, resetKey]);
  return secs;
}

/** 75 -> "1:15", 3725 -> "1:02:05". */
export function clock(s: number): string {
  s = Math.max(0, Math.floor(s));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** Result banner (win / loss / info), announced to screen readers. */
export function Banner({ tone = "info", children, className }: { tone?: "win" | "lose" | "info"; children: ReactNode; className?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "rounded-xl border px-4 py-3 text-sm font-medium",
        tone === "win" && "border-semantic-success/30 bg-semantic-success-muted text-semantic-success-muted-foreground",
        tone === "lose" && "border-semantic-error/30 bg-semantic-error-muted text-semantic-error-muted-foreground",
        tone === "info" && "border-border bg-surface-section text-text-primary",
        className,
      )}
    >
      {children}
    </div>
  );
}

/** Print an HTML document through a hidden iframe (no popup). */
export function printHtml(title: string, body: string, css = "") {
  const f = document.createElement("iframe");
  f.setAttribute("aria-hidden", "true");
  f.style.cssText = "position:fixed;inset-inline-end:0;bottom:0;width:0;height:0;border:0;";
  document.body.appendChild(f);
  const doc = f.contentDocument!;
  doc.open();
  doc.write(
    `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>body{font-family:system-ui,sans-serif;color:#000;background:#fff;margin:24px}h1{font-size:20px}h2{font-size:16px;margin-top:20px}${css}@media print{.pb{page-break-before:always}}</style></head><body>${body}</body></html>`,
  );
  doc.close();
  setTimeout(() => {
    f.contentWindow?.focus();
    f.contentWindow?.print();
    setTimeout(() => f.remove(), 1000);
  }, 100);
}

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);
}

/** Detect a swipe on an element and report a direction. */
export function useSwipe(onSwipe: (dir: "up" | "down" | "left" | "right") => void) {
  const start = useRef<{ x: number; y: number } | null>(null);
  return {
    onPointerDown: (e: React.PointerEvent) => {
      if (e.pointerType === "mouse") return;
      start.current = { x: e.clientX, y: e.clientY };
    },
    onPointerUp: (e: React.PointerEvent) => {
      const s = start.current;
      start.current = null;
      if (!s) return;
      const dx = e.clientX - s.x;
      const dy = e.clientY - s.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
      if (Math.abs(dx) > Math.abs(dy)) onSwipe(dx > 0 ? "right" : "left");
      else onSwipe(dy > 0 ? "down" : "up");
    },
    onPointerCancel: () => {
      start.current = null;
    },
  };
}
