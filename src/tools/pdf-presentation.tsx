"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Fullscreen, FullscreenExit, Timer } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Kbd } from "@/components/ui/Kbd";
import { NumberField } from "@/components/ui/NumberField";
import { cn } from "@/lib/utils";
import { Controls, ErrorText, fmt, type ToolProps } from "./kit";
import { PdfPicker, pickerText, usePdfFile } from "./_pdf-2/file";
import { openPdfjs, type PdfjsDoc } from "./_pdf-2/util";

type Blank = "" | "black" | "white";
const THUMB_LIMIT = 300;

export default function PdfPresentation({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const [doc, setDoc] = useState<PdfjsDoc | null>(null);
  const [n, setN] = useState(1);
  const [full, setFull] = useState(false);
  const [blank, setBlank] = useState<Blank>("");
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [thumbs, setThumbs] = useState<string[]>([]);
  const [err, setErr] = useState("");
  const [start, setStart] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const task = useRef<{ cancel: () => void } | null>(null);
  const touchX = useRef<number | null>(null);
  const total = doc?.numPages ?? 0;

  useEffect(() => {
    setDoc(null);
    setThumbs([]);
    setN(1);
    setErr("");
    if (!pdf.bytes) return;
    let live = true;
    let opened: PdfjsDoc | null = null;
    openPdfjs(pdf.bytes)
      .then((d) => {
        opened = d;
        if (live) setDoc(d);
        else d.destroy();
      })
      .catch(() => live && setErr(t.failed));
    return () => {
      live = false;
      opened?.destroy();
    };
  }, [pdf.bytes, t]);

  // Thumbnails, rendered in the background.
  useEffect(() => {
    if (!doc) return;
    let live = true;
    (async () => {
      const list: string[] = [];
      for (let i = 1; i <= Math.min(doc.numPages, THUMB_LIMIT) && live; i++) {
        try {
          const page = await doc.getPage(i);
          const vp = page.getViewport({ scale: 1 });
          const v = page.getViewport({ scale: 140 / vp.width });
          const cv = document.createElement("canvas");
          cv.width = Math.floor(v.width);
          cv.height = Math.floor(v.height);
          const ctx = cv.getContext("2d")!;
          ctx.fillStyle = "#fff";
          ctx.fillRect(0, 0, cv.width, cv.height);
          await page.render({ canvasContext: ctx, viewport: v }).promise;
          list.push(cv.toDataURL("image/jpeg", 0.7));
        } catch {
          list.push("");
        }
        if (live && (i % 4 === 0 || i === doc.numPages)) setThumbs([...list]);
        await new Promise((r) => setTimeout(r, 0));
      }
    })();
    return () => {
      live = false;
    };
  }, [doc]);

  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [doc]);

  // Render the current page to fit the stage.
  useEffect(() => {
    if (!doc || !size.w || !size.h || !canvas.current) return;
    let live = true;
    (async () => {
      const page = await doc.getPage(n);
      if (!live) return;
      const vp1 = page.getViewport({ scale: 1 });
      const fit = Math.min(size.w / vp1.width, size.h / vp1.height);
      const dpr = window.devicePixelRatio || 1;
      const vp = page.getViewport({ scale: fit * dpr });
      const off = document.createElement("canvas");
      off.width = Math.floor(vp.width);
      off.height = Math.floor(vp.height);
      const ctx = off.getContext("2d")!;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, off.width, off.height);
      task.current?.cancel();
      const rt = page.render({ canvasContext: ctx, viewport: vp });
      task.current = rt;
      try {
        await rt.promise;
      } catch {
        return; // cancelled
      }
      const cv = canvas.current;
      if (!live || !cv) return;
      cv.width = off.width;
      cv.height = off.height;
      cv.style.width = `${off.width / dpr}px`;
      cv.style.height = `${off.height / dpr}px`;
      cv.getContext("2d")!.drawImage(off, 0, 0);
      // Warm up the next page.
      if (n < doc.numPages) doc.getPage(n + 1).catch(() => null);
    })();
    return () => {
      live = false;
    };
  }, [doc, n, size]);

  const go = useCallback((to: number) => {
    setBlank("");
    setN((cur) => Math.min(Math.max(1, to === Infinity ? cur : to), total || 1));
  }, [total]);
  const next = useCallback(() => {
    setBlank("");
    setN((cur) => Math.min(cur + 1, total || 1));
  }, [total]);
  const prev = useCallback(() => {
    setBlank("");
    setN((cur) => Math.max(cur - 1, 1));
  }, []);

  const toggleFull = useCallback(async () => {
    if (!full) {
      setFull(true);
      setStart((s) => s ?? Date.now());
      try {
        await document.documentElement.requestFullscreen?.();
      } catch {
        /* CSS fallback (iOS Safari) */
      }
    } else {
      setFull(false);
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => null);
    }
  }, [full]);

  useEffect(() => {
    const onFs = () => !document.fullscreenElement && setFull(false);
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  useEffect(() => {
    if (start === null) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [start]);

  useEffect(() => {
    if (!doc) return;
    let typed = "";
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key;
      if (/^\d$/.test(k)) {
        typed += k;
        return;
      }
      if (k === "Enter" && typed) {
        go(+typed);
        typed = "";
        e.preventDefault();
        return;
      }
      typed = "";
      if (["ArrowRight", "ArrowDown", "PageDown", " ", "Enter", "n", "N"].includes(k)) next();
      else if (["ArrowLeft", "ArrowUp", "PageUp", "Backspace", "p", "P"].includes(k)) prev();
      else if (k === "Home") go(1);
      else if (k === "End") go(total);
      else if (k === "f" || k === "F") toggleFull();
      else if (k === "b" || k === "B" || k === ".") setBlank((b) => (b === "black" ? "" : "black"));
      else if (k === "w" || k === "W" || k === ",") setBlank((b) => (b === "white" ? "" : "white"));
      else if (k === "Escape" && full) toggleFull();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [doc, next, prev, go, total, full, toggleFull]);

  const elapsed = start === null ? 0 : Math.floor((now - start) / 1000);
  const clock = `${String(Math.floor(elapsed / 60)).padStart(2, "0")}:${String(elapsed % 60).padStart(2, "0")}`;

  return (
    <div className="space-y-4">
      <PdfPicker c={c} pdf={pdf} tx={pickerText(t)} />
      <ErrorText msg={err} />
      {doc && (
        <>
          <Controls>
            <div className="flex items-center gap-2">
              <IconButton variant="secondary" label={t.previous} onClick={prev} disabled={n <= 1}>
                <ChevronLeft size={18} aria-hidden="true" />
              </IconButton>
              <NumberField label={t.slide} value={n} onChange={(v) => v && go(v)} min={1} max={total} className="w-36" />
              <span className="pt-6 text-sm text-text-secondary">/ {total}</span>
              <IconButton variant="secondary" label={t.next} onClick={next} disabled={n >= total}>
                <ChevronRight size={18} aria-hidden="true" />
              </IconButton>
            </div>
            <Button variant="primary" className="gap-1.5" onClick={toggleFull}>
              <Fullscreen size={16} aria-hidden="true" />
              {t.present}
            </Button>
            <Button variant="secondary" className="gap-1.5" onClick={() => (setStart(start === null ? Date.now() : null), setNow(Date.now()))}>
              <Timer size={16} aria-hidden="true" />
              {start === null ? t.startTimer : clock}
            </Button>
          </Controls>
          <div
            className={cn(full ? "fixed inset-0 z-[100] bg-black" : "relative overflow-hidden rounded-2xl border border-border bg-surface-section")}
            onTouchStart={(e) => (touchX.current = e.touches[0].clientX)}
            onTouchEnd={(e) => {
              if (touchX.current === null) return;
              const dx = e.changedTouches[0].clientX - touchX.current;
              touchX.current = null;
              if (Math.abs(dx) > 40) (dx < 0 ? next : prev)();
            }}
          >
            <div
              ref={stage}
              role="region"
              aria-roledescription={t.slide}
              aria-label={fmt(t.slideOf, { n, total })}
              className={cn("relative grid cursor-pointer select-none place-items-center", full ? "h-full w-full" : "aspect-video w-full p-4")}
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                const startSide = getComputedStyle(e.currentTarget).direction === "rtl" ? e.clientX > r.left + r.width * 0.67 : e.clientX < r.left + r.width / 3;
                (startSide ? prev : next)();
              }}
            >
              <canvas ref={canvas} className="shadow-elevated" />
              {blank && <div className={cn("absolute inset-0", blank === "black" ? "bg-black" : "bg-white")} />}
            </div>
            {full && (
              <div className="absolute bottom-3 end-3 flex items-center gap-2 rounded-xl bg-black/60 px-3 py-1.5 text-sm text-white">
                <span dir="ltr">
                  {n} / {total}
                </span>
                {start !== null && <span dir="ltr">· {clock}</span>}
                <button type="button" aria-label={t.exit} title={t.exit} className="ms-1 rounded-lg p-1 hover:bg-white/20" onClick={toggleFull}>
                  <FullscreenExit size={16} aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
          <div className="flex gap-2 overflow-x-auto pb-2" aria-label={t.thumbnails}>
            {Array.from({ length: Math.min(total, THUMB_LIMIT) }, (_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => go(i + 1)}
                aria-label={fmt(t.slideOf, { n: i + 1, total })}
                aria-current={n === i + 1 ? "true" : undefined}
                className={cn("w-24 shrink-0 overflow-hidden rounded-lg border-2 bg-surface-card", n === i + 1 ? "border-brand-primary" : "border-border hover:border-border-hover")}
              >
                {thumbs[i] ? <img src={thumbs[i]} alt="" className="w-full" /> : <div className="aspect-[3/4] animate-pulse bg-surface-section" />}
                <span className="block text-center text-xs text-text-secondary">{i + 1}</span>
              </button>
            ))}
          </div>
          <div className="panel flex flex-wrap gap-x-6 gap-y-2 text-sm text-text-secondary">
            <span>
              <Kbd>→</Kbd> <Kbd>Space</Kbd> {t.keyNext}
            </span>
            <span>
              <Kbd>←</Kbd> {t.keyPrev}
            </span>
            <span>
              <Kbd>F</Kbd> {t.keyFull}
            </span>
            <span>
              <Kbd>B</Kbd> / <Kbd>W</Kbd> {t.keyBlank}
            </span>
            <span>
              <Kbd>12</Kbd> <Kbd>Enter</Kbd> {t.keyGoto}
            </span>
            <span>
              <Kbd>Home</Kbd> / <Kbd>End</Kbd> {t.keyEnds}
            </span>
          </div>
        </>
      )}
    </div>
  );
}
