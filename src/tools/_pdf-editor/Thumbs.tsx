"use client";
// Left panel: page thumbnails with edit counts, drag to reorder, and page actions.
import { useEffect, useRef, useState } from "react";
import { FilePlus, Import, RotateCcw, RotateCw, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { cn } from "@/lib/utils";
import { fmt } from "../kit";
import { shownSize, type PageRef } from "./model";
import type { Source } from "./textlayer";

const cache = new Map<string, string>();
const queue: (() => Promise<void>)[] = [];
let running = false;
async function pump() {
  if (running) return;
  running = true;
  while (queue.length) await queue.shift()!();
  running = false;
}

export function clearThumbs() {
  for (const u of cache.values()) URL.revokeObjectURL(u);
  cache.clear();
}

function Thumb({ page, src }: { page: PageRef; src?: Source }) {
  const k = `${src?.name ?? ""}:${page.src}:${page.n}`;
  const [url, setUrl] = useState(cache.get(k) ?? "");
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (page.src < 0 || !src || cache.has(k)) return setUrl(cache.get(k) ?? "");
    let live = true;
    const io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io.disconnect();
      queue.push(async () => {
        if (!live || cache.has(k)) return live ? setUrl(cache.get(k) ?? "") : undefined;
        try {
          const p = await src.js.getPage(page.n + 1);
          const vp = p.getViewport({ scale: 220 / Math.max(page.w, page.h) });
          const cv = document.createElement("canvas");
          cv.width = Math.ceil(vp.width);
          cv.height = Math.ceil(vp.height);
          const c = cv.getContext("2d")!;
          c.fillStyle = "#fff";
          c.fillRect(0, 0, cv.width, cv.height);
          await p.render({ canvasContext: c, viewport: vp }).promise;
          const blob = await new Promise<Blob | null>((r) => cv.toBlob(r, "image/jpeg", 0.8));
          if (blob) cache.set(k, URL.createObjectURL(blob));
          if (live) setUrl(cache.get(k) ?? "");
        } catch {
          /* ignore */
        }
      });
      pump();
    });
    if (ref.current) io.observe(ref.current);
    return () => {
      live = false;
      io.disconnect();
    };
  }, [k, page, src]);
  const s = shownSize(page);
  const box = 120;
  const sc = box / Math.max(s.w, s.h);
  const iw = page.w * sc,
    ih = page.h * sc;
  return (
    <div ref={ref} className="relative mx-auto overflow-hidden bg-white shadow-xs ring-1 ring-black/10" style={{ width: s.w * sc, height: s.h * sc }}>
      {url && <img src={url} alt="" draggable={false} className="absolute max-w-none" style={{ width: iw, height: ih, left: (s.w * sc - iw) / 2, top: (s.h * sc - ih) / 2, transform: page.rot ? `rotate(${page.rot}deg)` : undefined }} />}
    </div>
  );
}

export function Thumbs({ t, pages, sources, current, edits, onPick, onMove, onRotate, onDelete, onBlank, onAddPdf }: { t: Record<string, string>; pages: PageRef[]; sources: Source[]; current: number; edits: Map<string, number>; onPick: (i: number) => void; onMove: (from: number, to: number) => void; onRotate: (d: number) => void; onDelete: () => void; onBlank: () => void; onAddPdf: () => void }) {
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    list.current?.querySelector(`[data-thumb="${current}"]`)?.scrollIntoView({ block: "nearest" });
  }, [current]);
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-1 border-b border-border px-3 py-2">
        <span className="flex-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-text-tertiary tabular-nums">{fmt(t.pagesN, { n: pages.length })}</span>
        <IconButton size="sm" label={t.rotateLeft} onClick={() => onRotate(-90)}>
          <RotateCcw aria-hidden="true" />
        </IconButton>
        <IconButton size="sm" label={t.rotateRight} onClick={() => onRotate(90)}>
          <RotateCw aria-hidden="true" />
        </IconButton>
        <IconButton size="sm" variant="danger" label={t.deletePage} disabled={pages.length < 2} onClick={onDelete}>
          <Trash2 aria-hidden="true" />
        </IconButton>
      </div>
      <div ref={list} role="listbox" aria-label={t.pages} className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
        {pages.map((p, i) => {
          const n = edits.get(p.id) ?? 0;
          return (
            <div
              key={p.id}
              data-thumb={i}
              role="option"
              aria-selected={i === current}
              tabIndex={i === current ? 0 : -1}
              draggable
              onDragStart={(e) => {
                setDrag(i);
                e.dataTransfer.effectAllowed = "move";
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setOver(i);
              }}
              onDragLeave={() => setOver((o) => (o === i ? null : o))}
              onDrop={(e) => {
                e.preventDefault();
                if (drag !== null && drag !== i) onMove(drag, i);
                setDrag(null);
                setOver(null);
              }}
              onDragEnd={() => (setDrag(null), setOver(null))}
              onClick={() => onPick(i)}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown" && i < pages.length - 1) (e.preventDefault(), e.altKey ? onMove(i, i + 1) : onPick(i + 1));
                if (e.key === "ArrowUp" && i > 0) (e.preventDefault(), e.altKey ? onMove(i, i - 1) : onPick(i - 1));
              }}
              className={cn("cursor-pointer rounded-xl border-2 p-2 transition-colors focus-visible:shadow-focus focus-visible:outline-none", i === current ? "border-brand-primary bg-brand-primary-light" : "border-transparent hover:bg-surface-section", over === i && drag !== i && "border-dashed border-brand-primary", drag === i && "opacity-40")}
            >
              <Thumb page={p} src={p.src >= 0 ? sources[p.src] : undefined} />
              <div className="mt-1.5 flex items-center justify-center gap-1.5 text-xs text-text-secondary">
                <span className="font-semibold tabular-nums text-text-primary">{i + 1}</span>
                {n > 0 && <span className="rounded-md border border-border bg-surface-card px-1.5 text-[11px]">{fmt(n === 1 ? t.oneEdit : t.nEdits, { n })}</span>}
              </div>
            </div>
          );
        })}
      </div>
      <div className="space-y-2 border-t border-border p-3">
        <Button size="sm" variant="secondary" className="w-full min-w-0 gap-1.5 px-2" title={t.insertBlank} onClick={onBlank}>
          <FilePlus size={15} aria-hidden="true" />
          <span className="min-w-0 truncate">{t.insertBlank}</span>
        </Button>
        <Button size="sm" variant="secondary" className="w-full min-w-0 gap-1.5 px-2" title={t.addFromPdf} onClick={onAddPdf}>
          <Import size={15} aria-hidden="true" />
          <span className="min-w-0 truncate">{t.addFromPdf}</span>
        </Button>
      </div>
    </div>
  );
}
