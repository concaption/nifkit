"use client";
import { useEffect, useState, type ReactNode } from "react";
import { Controls, FileDrop, baseName, download, formatBytes, type Common } from "./kit";
import { Download, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";

export type OutFmt = "image/jpeg" | "image/png" | "image/webp";
export const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/avif": "avif" };

export async function loadImage(file: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.decoding = "async";
  img.src = url;
  await img.decode();
  return img;
}

export function canvasToBlob(cv: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("encode"))), type, quality));
}

/** Draw a (possibly transformed) image to a canvas and encode it. */
export async function render(file: File, opts: { w?: number; h?: number; type: string; quality?: number; rotate?: number; flipH?: boolean; flipV?: boolean }) {
  const img = await loadImage(file);
  const sw = img.naturalWidth,
    sh = img.naturalHeight;
  const w = Math.max(1, Math.round(opts.w ?? sw)),
    h = Math.max(1, Math.round(opts.h ?? sh));
  const rot = (((opts.rotate ?? 0) % 360) + 360) % 360;
  const swap = rot === 90 || rot === 270;
  const cv = document.createElement("canvas");
  cv.width = swap ? h : w;
  cv.height = swap ? w : h;
  const ctx = cv.getContext("2d")!;
  if (opts.type === "image/jpeg") {
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, cv.width, cv.height);
  }
  ctx.imageSmoothingQuality = "high";
  ctx.translate(cv.width / 2, cv.height / 2);
  ctx.rotate((rot * Math.PI) / 180);
  ctx.scale(opts.flipH ? -1 : 1, opts.flipV ? -1 : 1);
  ctx.drawImage(img, -w / 2, -h / 2, w, h);
  URL.revokeObjectURL(img.src);
  return { blob: await canvasToBlob(cv, opts.type, opts.quality), width: cv.width, height: cv.height };
}

type Item = { file: File; out?: Blob; name?: string; dims?: string; error?: boolean; preview: string };

export default function ImageBatch({
  c,
  controls,
  process,
  deps,
}: {
  c: Common;
  controls: ReactNode;
  process: (f: File) => Promise<{ blob: Blob; name: string; dims?: string }>;
  deps: unknown[];
}) {
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!items.length) return;
    let live = true;
    setBusy(true);
    (async () => {
      const next: Item[] = [];
      for (const it of items) {
        try {
          const r = await process(it.file);
          next.push({ ...it, out: r.blob, name: r.name, dims: r.dims, error: false });
        } catch {
          next.push({ ...it, out: undefined, error: true });
        }
      }
      if (live) {
        setItems(next);
        setBusy(false);
      }
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items.length, ...deps]);

  const add = (files: File[]) => setItems((cur) => [...cur, ...files.filter((f) => f.type.startsWith("image/")).map((file) => ({ file, preview: URL.createObjectURL(file) }))]);
  const totalIn = items.reduce((a, i) => a + i.file.size, 0);
  const totalOut = items.reduce((a, i) => a + (i.out?.size ?? 0), 0);

  return (
    <div className="space-y-4">
      <Controls>{controls}</Controls>
      <FileDrop c={c} multiple accept="image/*" onFiles={add} />
      {items.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm text-text-secondary tabular-nums">
              {busy ? c.processing : `${items.length} · ${formatBytes(totalIn)} → ${formatBytes(totalOut)}`}
            </span>
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" onClick={() => setItems([])}>
                {c.clear}
              </Button>
              <Button size="sm" variant="primary" className="gap-1.5" disabled={busy} onClick={() => items.forEach((i, k) => i.out && setTimeout(() => download(i.out!, i.name!), k * 250))}>
                <Download size={15} aria-hidden="true" />
                {c.downloadAll}
              </Button>
            </div>
          </div>
          <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface-card shadow-xs">
            {items.map((i, k) => {
              const pct = i.out ? Math.round((1 - i.out.size / i.file.size) * 100) : 0;
              return (
                <li key={k} className="flex items-center gap-3 p-3">
                  <img src={i.preview} alt="" className="h-12 w-12 shrink-0 rounded-lg border border-border object-cover" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-text-primary">{i.name ?? i.file.name}</div>
                    <div className="text-xs text-text-secondary tabular-nums">
                      {formatBytes(i.file.size)}
                      {i.out && ` → ${formatBytes(i.out.size)}`}
                      {i.out && pct !== 0 && <span className={pct > 0 ? "text-semantic-success" : "text-semantic-error"}> ({pct > 0 ? "-" : "+"}{Math.abs(pct)}%)</span>}
                      {i.dims && ` · ${i.dims}`}
                      {i.error && <span className="text-semantic-error"> · {c.error}</span>}
                    </div>
                  </div>
                  <IconButton label={c.download} variant="secondary" size="sm" disabled={!i.out} onClick={() => download(i.out!, i.name!)}>
                    <Download aria-hidden="true" />
                  </IconButton>
                  <IconButton label={c.remove} variant="danger" size="sm" onClick={() => setItems(items.filter((_, j) => j !== k))}>
                    <X aria-hidden="true" />
                  </IconButton>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}

export function fileName(f: File, type: string, suffix = "") {
  return `${baseName(f.name)}${suffix}.${EXT[type] ?? "img"}`;
}
