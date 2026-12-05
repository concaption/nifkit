"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { IconButton } from "@/components/ui/IconButton";
import { Kbd } from "@/components/ui/Kbd";
import { ChevronLeft, ChevronRight, Fullscreen, FullscreenExit, RotateCw, Trash2, ZoomIn, ZoomOut, ArrowLeftRight, ArrowUpDown, Download } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { sampleFile } from "./_image-2/sample";
import { IMG_ACCEPT } from "./_image-2/ui";
import { FileDrop, download, fmt, formatBytes, type ToolProps } from "./kit";
import { CHECKER } from "./_image-2/canvas";
import { cn } from "@/lib/utils";

type Item = { id: number; file: File; url: string; w: number; h: number };
let seq = 0;

export default function ImageViewer({ t, c }: ToolProps) {
  const [items, setItems] = useState<Item[]>([]);
  const [idx, setIdx] = useState(0);
  const [zoom, setZoom] = useState<number | null>(null); // null = fit
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [rot, setRot] = useState(0);
  const [flip, setFlip] = useState({ h: false, v: false });
  const [full, setFull] = useState(false);
  const [fit, setFitScale] = useState(1);
  const stage = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const live = useRef(items);
  live.current = items;
  const cur = items[idx];

  useEffect(() => () => live.current.forEach((i) => URL.revokeObjectURL(i.url)), []);

  async function add(files: File[]) {
    const next: Item[] = [];
    for (const file of files.filter((f) => f.type.startsWith("image/") || /\.(avif|svg|bmp|ico)$/i.test(f.name))) {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.src = url;
      try {
        await img.decode();
        next.push({ id: ++seq, file, url, w: img.naturalWidth || 512, h: img.naturalHeight || 512 });
      } catch {
        URL.revokeObjectURL(url);
      }
    }
    setItems((cur) => {
      if (!cur.length) setIdx(0);
      return [...cur, ...next];
    });
  }

  const reset = () => (setZoom(null), setPan({ x: 0, y: 0 }), setRot(0), setFlip({ h: false, v: false }));
  const go = useCallback((d: number) => {
    setIdx((i) => (live.current.length ? (i + d + live.current.length) % live.current.length : 0));
    setZoom(null);
    setPan({ x: 0, y: 0 });
    setRot(0);
    setFlip({ h: false, v: false });
  }, []);

  // Fit scale follows the stage size and rotation.
  useEffect(() => {
    if (!cur || !stage.current) return;
    const el = stage.current;
    const calc = () => {
      const sw = rot % 180 ? cur.h : cur.w,
        sh = rot % 180 ? cur.w : cur.h;
      setFitScale(Math.min(1, (el.clientWidth - 32) / sw, (el.clientHeight - 32) / sh));
    };
    calc();
    const ro = new ResizeObserver(calc);
    ro.observe(el);
    return () => ro.disconnect();
  }, [cur, rot, full]);

  const scale = zoom ?? fit;
  const zoomBy = useCallback((k: number) => setZoom((z) => Math.min(32, Math.max(0.05, (z ?? fit) * k))), [fit]);

  const remove = () => {
    if (!cur) return;
    URL.revokeObjectURL(cur.url);
    setItems((all) => all.filter((_, i) => i !== idx));
    setIdx((i) => Math.max(0, Math.min(i, items.length - 2)));
    reset();
  };

  const toggleFull = useCallback(async () => {
    const el = stage.current?.parentElement;
    if (!el) return;
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await el.requestFullscreen();
    } catch {
      /* not allowed (iOS Safari): fall back silently */
    }
  }, []);

  useEffect(() => {
    const on = () => setFull(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);

  useEffect(() => {
    if (!items.length) return;
    const key = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key;
      if (k === "ArrowRight" || k === "PageDown" || k === " ") go(1);
      else if (k === "ArrowLeft" || k === "PageUp") go(-1);
      else if (k === "+" || k === "=") zoomBy(1.25);
      else if (k === "-" || k === "_") zoomBy(0.8);
      else if (k === "0") (setZoom(null), setPan({ x: 0, y: 0 }));
      else if (k === "1") setZoom(1);
      else if (k === "r" || k === "R") setRot((r) => (r + (e.shiftKey ? 270 : 90)) % 360);
      else if (k === "h" || k === "H") setFlip((f) => ({ ...f, h: !f.h }));
      else if (k === "v" || k === "V") setFlip((f) => ({ ...f, v: !f.v }));
      else if (k === "f" || k === "F") toggleFull();
      else if (k === "Home") (setIdx(0), reset());
      else if (k === "End") (setIdx(live.current.length - 1), reset());
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [items.length, go, zoomBy, toggleFull]);

  // Wheel zoom (non-passive so the page does not scroll).
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      zoomBy(e.deltaY < 0 ? 1.12 : 1 / 1.12);
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [zoomBy, cur]);

  if (!items.length)
    return (
      <div className="space-y-3">
        <FileDrop c={c} multiple accept={IMG_ACCEPT} onFiles={add} hint={t.dropHint} sample={async () => Promise.all((["photo", "product", "screen", "chart"] as const).map(sampleFile))} sampleLabel={t.sample} />
      </div>
    );

  const tool = (label: string, icon: React.ReactNode, onClick: () => void, active?: boolean, disabled?: boolean) => (
    <IconButton label={label} size="sm" variant="ghost" onClick={onClick} active={active} disabled={disabled}>
      {icon}
    </IconButton>
  );

  return (
    <div className="space-y-3">
      <div className={cn("overflow-hidden rounded-2xl border border-border bg-surface-card shadow-card", full && "flex h-full flex-col rounded-none")}>
        <div className="flex flex-wrap items-center gap-1 border-b border-border px-2 py-1.5">
          {tool(t.prev, <ChevronLeft aria-hidden="true" />, () => go(-1), false, items.length < 2)}
          <span className="px-1 text-sm text-text-secondary tabular-nums">
            {idx + 1} / {items.length}
          </span>
          {tool(t.next, <ChevronRight aria-hidden="true" />, () => go(1), false, items.length < 2)}
          <span className="mx-1 h-5 w-px bg-border" />
          {tool(t.zoomOut, <ZoomOut aria-hidden="true" />, () => zoomBy(0.8))}
          <button type="button" className="min-w-14 rounded-lg px-1.5 py-1 text-sm text-text-secondary tabular-nums hover:bg-surface-section" onClick={() => (zoom === null ? setZoom(1) : (setZoom(null), setPan({ x: 0, y: 0 })))} title={t.fitToggle}>
            {Math.round(scale * 100)}%
          </button>
          {tool(t.zoomIn, <ZoomIn aria-hidden="true" />, () => zoomBy(1.25))}
          <span className="mx-1 h-5 w-px bg-border" />
          {tool(t.rotate, <RotateCw aria-hidden="true" />, () => setRot((r) => (r + 90) % 360))}
          {tool(t.flipH, <ArrowLeftRight aria-hidden="true" />, () => setFlip((f) => ({ ...f, h: !f.h })), flip.h)}
          {tool(t.flipV, <ArrowUpDown aria-hidden="true" />, () => setFlip((f) => ({ ...f, v: !f.v })), flip.v)}
          <span className="ms-auto" />
          {tool(c.download, <Download aria-hidden="true" />, () => download(cur.file, cur.file.name))}
          {tool(c.remove, <Trash2 aria-hidden="true" />, remove)}
          {tool(full ? t.exitFullscreen : t.fullscreen, full ? <FullscreenExit aria-hidden="true" /> : <Fullscreen aria-hidden="true" />, toggleFull)}
        </div>
        <div
          ref={stage}
          className={cn("relative grid touch-none select-none place-items-center overflow-hidden bg-surface-section", full ? "flex-1" : "h-[65vh] min-h-80")}
          style={{ cursor: drag.current ? "grabbing" : "grab" }}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y };
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (d) setPan({ x: d.px + e.clientX - d.x, y: d.py + e.clientY - d.y });
          }}
          onPointerUp={() => (drag.current = null)}
          onDoubleClick={() => (zoom === null ? setZoom(Math.max(1, fit * 2)) : (setZoom(null), setPan({ x: 0, y: 0 })))}
        >
          <img
            src={cur.url}
            alt={cur.file.name}
            draggable={false}
            className="max-w-none shadow-card"
            style={{
              ...CHECKER,
              width: cur.w,
              height: cur.h,
              transform: `translate(${pan.x}px, ${pan.y}px) rotate(${rot}deg) scale(${scale * (flip.h ? -1 : 1)}, ${scale * (flip.v ? -1 : 1)})`,
              imageRendering: scale > 3 ? "pixelated" : "auto",
              position: "absolute",
              left: "50%",
              top: "50%",
              marginLeft: -cur.w / 2,
              marginTop: -cur.h / 2,
            }}
          />
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border px-3 py-2 text-xs text-text-secondary">
          <span className="truncate font-medium text-text-primary">{cur.file.name}</span>
          <span className="tabular-nums" dir="ltr">
            {cur.w}×{cur.h}
          </span>
          <span className="tabular-nums">{formatBytes(cur.file.size)}</span>
          <span>{(cur.file.type || "image").replace("image/", "").toUpperCase()}</span>
        </div>
      </div>
      {items.length > 1 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {items.map((it, i) => (
            <button
              key={it.id}
              type="button"
              aria-label={fmt(t.showImage, { n: i + 1 })}
              aria-current={i === idx}
              onClick={() => (setIdx(i), reset())}
              className={cn("h-16 w-16 shrink-0 overflow-hidden rounded-lg border-2", i === idx ? "border-brand-primary" : "border-transparent opacity-70 hover:opacity-100")}
            >
              <img src={it.url} alt="" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}
      <FileDrop c={c} multiple accept={IMG_ACCEPT} onFiles={add} compact hint={t.addMore} />
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-text-tertiary">
        <span>
          <Kbd>←</Kbd> <Kbd>→</Kbd> {t.keyNav}
        </span>
        <span>
          <Kbd>+</Kbd> <Kbd>-</Kbd> {t.keyZoom}
        </span>
        <span>
          <Kbd>0</Kbd> {t.keyFit} · <Kbd>1</Kbd> 100%
        </span>
        <span>
          <Kbd>R</Kbd> {t.rotate} · <Kbd>H</Kbd> <Kbd>V</Kbd> {t.keyFlip}
        </span>
        <span>
          <Kbd>F</Kbd> {t.fullscreen}
        </span>
      </p>
    </div>
  );
}
