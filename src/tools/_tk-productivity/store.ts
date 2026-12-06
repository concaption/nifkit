// Local persistence for the tk-productivity tools. Everything lives in this browser's localStorage under
// "nifkit:tk-<tool>"; nothing is uploaded. Every read and write is wrapped in try/catch, so a private window
// or blocked storage still works for the session (status "off").
"use client";
import { useCallback, useEffect, useRef, useState } from "react";

export type SaveStatus = "idle" | "saved" | "saving" | "off";

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

export function readJson(key: string): unknown {
  try {
    const v = localStorage.getItem(key);
    return v ? JSON.parse(v) : null;
  } catch {
    return null;
  }
}

export function writeJson(key: string, v: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(v));
    return true;
  } catch {
    return false;
  }
}

/**
 * A document saved in localStorage with debounce, an undo history (Ctrl/Cmd+Z outside text fields) and
 * cross-tab sync. `parse` validates stored data (return null to fall back to `initial`).
 * `load`/`save` override the storage (the to-do list uses them to share one list with the Start page).
 */
export function useLocalDoc<T>(
  key: string,
  initial: () => T,
  parse: (v: unknown) => T | null,
  opts: { load?: () => T | null; save?: (v: T) => boolean } = {},
) {
  const [doc, setDocState] = useState<T>(initial);
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState<SaveStatus>("idle");
  const past = useRef<T[]>([]);
  const future = useRef<T[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(doc);
  latest.current = doc;
  const optsRef = useRef(opts);
  optsRef.current = opts;
  const [, bump] = useState(0);

  useEffect(() => {
    const loaded = optsRef.current.load ? optsRef.current.load() : parse(readJson(key));
    if (loaded) setDocState(loaded);
    setReady(true);
    const onStorage = (e: StorageEvent) => {
      if (e.key !== key || e.newValue == null) return;
      try {
        const v = optsRef.current.load ? optsRef.current.load() : parse(JSON.parse(e.newValue));
        if (v) setDocState(v);
      } catch {}
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const persist = useCallback(
    (v: T) => {
      setStatus("saving");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        const ok = optsRef.current.save ? optsRef.current.save(v) : writeJson(key, v);
        setStatus(ok ? "saved" : "off");
      }, 300);
    },
    [key],
  );

  // Flush a pending save when the page is hidden or closed.
  useEffect(() => {
    const flush = () => {
      if (!timer.current) return;
      clearTimeout(timer.current);
      timer.current = null;
      if (optsRef.current.save) optsRef.current.save(latest.current);
      else writeJson(key, latest.current);
    };
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [key]);

  /** Update the document. `history: false` for typing-level changes that should not each be an undo step. */
  const setDoc = useCallback(
    (next: T | ((prev: T) => T), history = true) => {
      const prev = latest.current;
      const v = typeof next === "function" ? (next as (p: T) => T)(prev) : next;
      if (v === prev) return;
      if (history) {
        past.current = [...past.current.slice(-49), prev];
        future.current = [];
      }
      latest.current = v;
      setDocState(v);
      persist(v);
    },
    [persist],
  );

  /** Mark an undo point before a burst of history:false edits (e.g. when a text field gains focus). */
  const checkpoint = useCallback(() => {
    past.current = [...past.current.slice(-49), latest.current];
    future.current = [];
  }, []);

  const undo = useCallback(() => {
    const p = past.current.pop();
    if (p === undefined) return false;
    future.current.push(latest.current);
    latest.current = p;
    setDocState(p);
    persist(p);
    bump((n) => n + 1);
    return true;
  }, [persist]);

  const redo = useCallback(() => {
    const f = future.current.pop();
    if (f === undefined) return false;
    past.current.push(latest.current);
    latest.current = f;
    setDocState(f);
    persist(f);
    bump((n) => n + 1);
    return true;
  }, [persist]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      const k = e.key.toLowerCase();
      if (k === "z" && !e.shiftKey) {
        if (undo()) e.preventDefault();
      } else if ((k === "z" && e.shiftKey) || k === "y") {
        if (redo()) e.preventDefault();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [undo, redo]);

  return { doc, setDoc, ready, status, undo, redo, checkpoint, canUndo: past.current.length > 0, canRedo: future.current.length > 0 };
}

/** A named collection inside a tool (a to-do list, a kanban board, a mind map...). */
export type Named = { id: string; name: string };
export type Collection<B extends Named> = { v: 1; current: string; items: B[] };

export function parseCollection<B extends Named>(v: unknown, item: (x: unknown) => B | null): Collection<B> | null {
  if (!v || typeof v !== "object") return null;
  const o = v as { current?: unknown; items?: unknown };
  if (!Array.isArray(o.items)) return null;
  const items = o.items.map(item).filter((x): x is B => !!x);
  if (!items.length) return null;
  const current = typeof o.current === "string" && items.some((b) => b.id === o.current) ? o.current : items[0].id;
  return { v: 1, current, items };
}

export const str = (v: unknown, max = 2000) => (typeof v === "string" ? v.slice(0, max) : "");
export const num = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) ? v : d);
export const isoDay = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);

export function slugify(s: string, fallback: string) {
  return (
    s
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60) || fallback
  );
}

/** Read a picked file as text. */
export function readFileText(file: File): Promise<string> {
  return file.text();
}

export function todayIso(d = new Date()) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function addDays(iso: string, n: number) {
  const [y, m, d] = iso.split("-").map(Number);
  return todayIso(new Date(y, m - 1, d + n));
}

export function dayDiff(a: string, b: string) {
  const [y1, m1, d1] = a.split("-").map(Number);
  const [y2, m2, d2] = b.split("-").map(Number);
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / 86400000);
}

export function escHtml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Print an HTML document through a hidden iframe (the page itself is not printed). */
export function printHtml(html: string) {
  const f = document.createElement("iframe");
  f.style.position = "fixed";
  f.style.width = "0";
  f.style.height = "0";
  f.style.border = "0";
  f.setAttribute("aria-hidden", "true");
  f.srcdoc = html;
  f.onload = () => {
    f.contentWindow?.focus();
    f.contentWindow?.print();
    setTimeout(() => f.remove(), 60_000);
  };
  document.body.appendChild(f);
}

/** Rasterise an SVG string to a PNG blob at `scale`. */
export async function svgToPng(svg: string, w: number, h: number, scale = 2, bg = "#ffffff"): Promise<Blob> {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const img = new Image();
    img.decoding = "async";
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej(new Error("svg"));
      img.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("png"))), "image/png"));
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** One-page PDF holding a PNG, fitted to A4 (portrait or landscape by aspect). pdf-lib loads on demand. */
export async function pngToPdf(png: Blob, w: number, h: number): Promise<Blob> {
  const { PDFDocument } = await import("pdf-lib");
  const pdf = await PDFDocument.create();
  const landscape = w > h;
  const [pw, ph] = landscape ? [841.89, 595.28] : [595.28, 841.89];
  const page = pdf.addPage([pw, ph]);
  const img = await pdf.embedPng(new Uint8Array(await png.arrayBuffer()));
  const margin = 24;
  const s = Math.min((pw - margin * 2) / w, (ph - margin * 2) / h);
  page.drawImage(img, { x: (pw - w * s) / 2, y: (ph - h * s) / 2, width: w * s, height: h * s });
  const bytes = await pdf.save();
  return new Blob([bytes as BlobPart], { type: "application/pdf" });
}

let measureCtx: CanvasRenderingContext2D | null = null;
export const SVG_FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", Arial, sans-serif';

export function measure(text: string, size: number, weight = 400) {
  if (typeof document === "undefined") return text.length * size * 0.55;
  if (!measureCtx) measureCtx = document.createElement("canvas").getContext("2d");
  if (!measureCtx) return text.length * size * 0.55;
  measureCtx.font = `${weight} ${size}px ${SVG_FONT}`;
  return measureCtx.measureText(text).width;
}

/** Greedy word wrap to `width` px, at most `maxLines` lines (the last one gets an ellipsis if cut). */
export function wrap(text: string, width: number, size: number, maxLines = 99, weight = 400): string[] {
  const out: string[] = [];
  for (const para of text.split(/\r?\n/)) {
    const words = para.split(/(\s+)/).filter((x) => x.length);
    let line = "";
    for (const wd of words) {
      const cand = line + wd;
      if (measure(cand.trimEnd(), size, weight) <= width || !line.trim()) {
        // Hard-break a single word that is wider than the line.
        if (!line.trim() && measure(wd, size, weight) > width) {
          let chunk = "";
          for (const ch of Array.from(wd)) {
            if (measure(chunk + ch, size, weight) > width && chunk) {
              out.push(chunk);
              chunk = ch;
            } else chunk += ch;
          }
          line = chunk;
        } else line = cand;
      } else {
        out.push(line.trimEnd());
        line = wd.trimStart();
      }
    }
    out.push(line.trimEnd());
  }
  if (out.length > maxLines) {
    const cut = out.slice(0, maxLines);
    cut[maxLines - 1] = cut[maxLines - 1].replace(/.?$/, "") + "…";
    return cut;
  }
  return out;
}

export function escXml(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
