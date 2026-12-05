"use client";
// Page thumbnails and a selectable, drag-to-reorder page grid shared by the page tools.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Check } from "@/components/icons";
import { cn } from "@/lib/utils";
import { canvasBlob, nextFrame, openPdfjs, renderPageWidth, type PdfjsDoc } from "./core";

/** Open bytes with pdf.js; re-opens when bytes change. */
export function usePdfjs(bytes: Uint8Array | null) {
  const [doc, setDoc] = useState<PdfjsDoc | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    if (!bytes) return setDoc(null);
    let live = true;
    let d: PdfjsDoc | null = null;
    setErr(false);
    openPdfjs(bytes)
      .then((x) => {
        d = x;
        if (live) setDoc(x);
        else x.destroy();
      })
      .catch(() => live && setErr(true));
    return () => {
      live = false;
      setDoc(null);
      d?.destroy();
    };
  }, [bytes]);
  return { doc, err };
}

/** Render small thumbnails of every page in order, progressively. Returns object URLs (index = page - 1). */
export function useThumbs(doc: PdfjsDoc | null, width = 180) {
  const [thumbs, setThumbs] = useState<string[]>([]);
  useEffect(() => {
    if (!doc) return setThumbs([]);
    let live = true;
    const urls: string[] = [];
    (async () => {
      for (let i = 1; i <= doc.numPages && live; i++) {
        try {
          const cv = await renderPageWidth(doc, i, width * (globalThis.devicePixelRatio > 1 ? 1.5 : 1));
          const url = URL.createObjectURL(await canvasBlob(cv, "image/jpeg", 0.75));
          urls[i - 1] = url;
          if (live) setThumbs([...urls]);
        } catch {
          urls[i - 1] = "";
        }
        await nextFrame();
      }
    })();
    return () => {
      live = false;
      setTimeout(() => urls.forEach((u) => u && URL.revokeObjectURL(u)), 1000);
    };
  }, [doc, width]);
  return thumbs;
}

/** Click/shift-click selection over a list of keys. */
export function useSelection() {
  const [sel, setSel] = useState<Set<string>>(new Set());
  const anchor = useRef<string | null>(null);
  const toggle = (key: string, keys: string[], shift = false) => {
    setSel((cur) => {
      const n = new Set(cur);
      if (shift && anchor.current && keys.includes(anchor.current)) {
        const a = keys.indexOf(anchor.current),
          b = keys.indexOf(key);
        for (let i = Math.min(a, b); i <= Math.max(a, b); i++) n.add(keys[i]);
      } else if (n.has(key)) n.delete(key);
      else n.add(key);
      return n;
    });
    anchor.current = key;
  };
  return { sel, setSel, toggle, clear: () => setSel(new Set()), all: (keys: string[]) => setSel(new Set(keys)) };
}

export type GridItem = { key: string; thumb?: string; label: ReactNode; rotation?: number; dim?: boolean; badge?: ReactNode; blank?: boolean; aspect?: number };

export function PageGrid({
  items,
  selected,
  onToggle,
  onReorder,
  actions,
  selectLabel,
  size = "md",
}: {
  items: GridItem[];
  selected?: Set<string>;
  onToggle?: (key: string, shift: boolean) => void;
  onReorder?: (from: number, to: number) => void;
  actions?: (item: GridItem, index: number) => ReactNode;
  selectLabel?: (item: GridItem) => string;
  size?: "sm" | "md";
}) {
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  return (
    <ul className={cn("grid gap-3", size === "sm" ? "grid-cols-3 sm:grid-cols-5 lg:grid-cols-8" : "grid-cols-2 sm:grid-cols-4 lg:grid-cols-6")}>
      {items.map((it, i) => {
        const on = selected?.has(it.key);
        const r = it.rotation ?? 0;
        return (
          <li
            key={it.key}
            draggable={!!onReorder}
            onDragStart={(e) => {
              setDrag(i);
              e.dataTransfer.effectAllowed = "move";
              e.dataTransfer.setData("text/plain", String(i));
            }}
            onDragOver={(e) => {
              if (drag === null) return;
              e.preventDefault();
              setOver(i);
            }}
            onDragLeave={() => setOver((o) => (o === i ? null : o))}
            onDrop={(e) => {
              e.preventDefault();
              if (drag !== null && drag !== i) onReorder?.(drag, i);
              setDrag(null);
              setOver(null);
            }}
            onDragEnd={() => {
              setDrag(null);
              setOver(null);
            }}
            className={cn(
              "group relative flex min-w-0 flex-col overflow-hidden rounded-xl border bg-surface-card shadow-xs transition-[border-color,box-shadow,opacity] duration-150",
              on ? "border-brand-primary shadow-[0_0_0_2px_rgb(var(--fx-brand-primary)/0.25)]" : "border-border hover:border-border-hover",
              over === i && drag !== i && "border-brand-primary",
              drag === i && "opacity-40",
              onReorder && "cursor-grab active:cursor-grabbing",
            )}
          >
            <button
              type="button"
              disabled={!onToggle}
              aria-pressed={onToggle ? !!on : undefined}
              aria-label={selectLabel?.(it)}
              onClick={(e) => onToggle?.(it.key, e.shiftKey)}
              className="relative grid aspect-[3/4] w-full place-items-center overflow-hidden bg-surface-section p-2 disabled:cursor-default"
            >
              {it.blank ? (
                <span className="block h-[85%] w-[70%] rounded-sm border border-border bg-white" />
              ) : it.thumb ? (
                <img src={it.thumb} alt="" draggable={false} className={cn("max-h-full max-w-full bg-white shadow-xs transition-transform duration-200", it.dim && "opacity-30")} style={{ transform: `rotate(${r}deg)`, maxHeight: r % 180 ? "75%" : undefined }} />
              ) : (
                <span className="block h-[85%] w-[70%] animate-pulse rounded-sm bg-surface-elevated" />
              )}
              {on && (
                <span className="absolute end-2 top-2 grid h-5 w-5 place-items-center rounded-full bg-brand-primary text-brand-on-primary">
                  <Check size={13} aria-hidden="true" />
                </span>
              )}
              {it.badge && <span className="absolute start-2 top-2">{it.badge}</span>}
              {actions && it.label && <span className="absolute bottom-1.5 start-1.5 max-w-[calc(100%-0.75rem)] truncate rounded-md border border-border bg-surface-card/90 px-1.5 py-0.5 text-[11px] tabular-nums text-text-secondary shadow-xs">{it.label}</span>}
            </button>
            <div className={cn("flex min-h-9 items-center gap-1 border-t border-border px-1 py-1", actions ? "justify-center" : "justify-between px-2")}>
              {!actions && <span className="truncate text-xs tabular-nums text-text-secondary">{it.label}</span>}
              {actions && <span className="flex flex-wrap items-center justify-center">{actions(it, i)}</span>}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function move<T>(arr: T[], from: number, to: number) {
  const n = [...arr];
  const [x] = n.splice(from, 1);
  n.splice(to, 0, x);
  return n;
}
