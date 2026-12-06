"use client";
// Image helpers (load, render, encode, file names) and the shared live batch list `ImageBatchList`.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Controls, ErrorText, FileDrop, FileResult, MoreOptions, Stage, baseName, download, fileCount, formatBytes, type Common } from "./kit";
import { cn } from "@/lib/utils";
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

type Item = { id: number; file: File; key?: string; out?: Blob; name?: string; dims?: string; error?: string };
export type BatchResult = { blob: Blob; name: string; dims?: string };

const IMAGE_FILE = /\.(avif|bmp|svg|ico|heic|heif|jxl)$/i;
/** Default file filter: anything the browser calls an image, plus formats it often leaves untyped. */
export const isImageFile = (f: File) => f.type.startsWith("image/") || IMAGE_FILE.test(f.name);

function useObjectUrl(blob: Blob | null | undefined) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    if (!blob) return setUrl("");
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return url;
}

function Thumb({ file }: { file: Blob }) {
  const url = useObjectUrl(file);
  return url ? <img src={url} alt="" className="h-12 w-12 shrink-0 rounded-lg border border-border object-cover" /> : <span className="h-12 w-12 shrink-0 rounded-lg border border-border bg-surface-section" />;
}

function Pct({ pct }: { pct: number }) {
  if (!pct) return null;
  return (
    <span className={pct > 0 ? "text-semantic-success" : "text-semantic-warning"}>
      {" "}
      ({pct > 0 ? "-" : "+"}
      {Math.abs(pct)}%)
    </span>
  );
}

/** One image: a big preview (optionally a before/after view) and the finished-file card. */
function Single({ c, item, busy, renderCompare, onClear }: { c: Common; item: Item; busy: boolean; renderCompare?: (before: string, after: string, name: string) => ReactNode; onClear: () => void }) {
  const inUrl = useObjectUrl(item.file);
  const outUrl = useObjectUrl(item.out);
  const img = "block h-auto max-h-[60vh] max-w-full";
  const name = item.name ?? item.file.name;
  return (
    <div className="space-y-3">
      <Stage className={cn("transition-opacity", busy && "opacity-70")}>
        {outUrl && inUrl && renderCompare ? renderCompare(inUrl, outUrl, name) : outUrl || inUrl ? <img src={outUrl || inUrl} alt={name} className={img} /> : null}
      </Stage>
      <div className="flex items-center justify-between gap-2 text-[13px] text-text-secondary">
        <span className="min-w-0 truncate tabular-nums" dir="ltr">
          {item.dims}
        </span>
        <IconButton label={c.clear} variant="ghost" size="sm" onClick={onClear}>
          <X aria-hidden="true" />
        </IconButton>
      </div>
      {item.error ? <ErrorText msg={item.error} className="mt-0" /> : <FileResult c={c} blob={item.out} filename={name} before={item.file.size} />}
    </div>
  );
}

/**
 * The shared live batch list for image tools (2026-12-06; merged from the image pack's LiveBatch and image-2's Batch).
 * Every file is re-processed whenever `deps` change, one stale file at a time, so an edit mid-run restarts cleanly and
 * unchanged files are never redone. One file: a big preview (with `renderCompare`, a before/after view once the
 * result exists) and the finished-file card. Several: totals, Clear, Download all (a ZIP), and a row per file with a
 * thumbnail of the result. The drop zone (kit FileDrop unless `renderDrop` is given) sits under the controls while
 * the list is empty and as a compact "add more" zone under the list after that. Pasted images are added too.
 */
export function ImageBatchList({
  c,
  controls,
  more,
  process,
  deps,
  zipName,
  showSaving = false,
  renderCompare,
  accept = "image/*",
  filter = isImageFile,
  sample,
  sampleLabel,
  renderDrop,
  errorText,
  downloadAllLabel,
}: {
  c: Common;
  /** Settings most people want; shown above the list. */
  controls?: ReactNode;
  /** Settings few people change; behind the kit "More options" disclosure. */
  more?: ReactNode;
  process: (f: File) => Promise<BatchResult>;
  /** Settings the result depends on; any change re-processes every file. */
  deps: unknown[];
  /** ZIP file name for "Download all"; ".zip" is added when missing. */
  zipName: string;
  /** Show the total size change as a headline percentage (compressors, converters). */
  showSaving?: boolean;
  /** One finished image: draw a before/after view from the two object URLs. */
  renderCompare?: (before: string, after: string, name: string) => ReactNode;
  accept?: string;
  /** Which dropped or pasted files to keep. Defaults to images. */
  filter?: (f: File) => boolean;
  sample?: () => File[] | Promise<File[]>;
  sampleLabel?: string;
  /** Custom drop zone (a pack's own sample menu). `compact` is true once the list has files. */
  renderDrop?: (add: (files: File[]) => void, compact: boolean) => ReactNode;
  /** Message for a file that failed; defaults to `c.error`. */
  errorText?: (e: unknown) => string;
  /** Label of the ZIP button when there are several results; defaults to `c.downloadAll`. */
  downloadAllLabel?: string;
}) {
  const [items, setItems] = useState<Item[]>([]);
  const [zipping, setZipping] = useState(false);
  const nextId = useRef(0);
  const key = JSON.stringify(deps);

  const add = useCallback(
    (files: File[]) => {
      const list = files.filter(filter);
      if (list.length) setItems((cur) => [...cur, ...list.map((file) => ({ id: nextId.current++, file }))]);
    },
    [filter],
  );

  // Paste images from the clipboard when no kit FileDrop on the page took the paste (e.g. a custom drop zone).
  useEffect(() => {
    const h = (e: ClipboardEvent) => {
      if (e.defaultPrevented) return;
      const el = e.target as HTMLElement | null;
      if (el?.closest("input, textarea, [contenteditable=true]")) return;
      const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith("image/"));
      if (!files.length) return;
      e.preventDefault();
      add(files.map((f, i) => (f.name && f.name !== "image.png" ? f : new File([f], `pasted-${Date.now()}${i ? "-" + i : ""}.${f.type.split("/")[1] || "png"}`, { type: f.type }))));
    };
    window.addEventListener("paste", h);
    return () => window.removeEventListener("paste", h);
  }, [add]);

  // Process one stale item per pass (new, or made with other settings); the state update re-runs the effect for the
  // next one, so edits mid-run restart cleanly.
  const todo = items.find((i) => i.key !== key);
  const busy = !!todo;
  const run = useRef({ process, errorText });
  run.current = { process, errorText };
  useEffect(() => {
    if (!todo) return;
    let live = true;
    (async () => {
      let next: Item;
      try {
        const r = await run.current.process(todo.file);
        next = { ...todo, key, out: r.blob, name: r.name, dims: r.dims, error: undefined };
      } catch (e) {
        next = { ...todo, key, out: undefined, name: undefined, dims: undefined, error: run.current.errorText?.(e) ?? c.error };
      }
      if (live) setItems((cur) => cur.map((i) => (i.id === next.id ? next : i)));
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todo?.id, key]);

  const outs = items.filter((i) => i.out);
  const totalIn = items.reduce((a, i) => a + i.file.size, 0);
  const totalOut = outs.reduce((a, i) => a + (i.out?.size ?? 0), 0);
  const pctAll = totalIn && outs.length === items.length ? Math.round((1 - totalOut / totalIn) * 100) : 0;

  const downloadAll = async () => {
    if (outs.length === 1) return download(outs[0].out!, outs[0].name!);
    setZipping(true);
    try {
      const JSZip = (await import("jszip")).default;
      const zip = new JSZip();
      const used = new Set<string>();
      for (const i of outs) {
        let n = i.name!;
        for (let k = 2; used.has(n); k++) n = i.name!.replace(/(\.[^.]+)?$/, `-${k}$1`);
        used.add(n);
        zip.file(n, i.out!);
      }
      download(await zip.generateAsync({ type: "blob" }), /\.zip$/i.test(zipName) ? zipName : `${zipName}.zip`);
    } finally {
      setZipping(false);
    }
  };

  const drop = (compact: boolean) => (renderDrop ? renderDrop(add, compact) : <FileDrop c={c} multiple accept={accept} onFiles={add} compact={compact} sample={compact ? undefined : sample} sampleLabel={sampleLabel} />);
  const one = items.length === 1 ? items[0] : null;
  return (
    <div className="space-y-4">
      {controls ? (
        <Controls>
          {controls}
          {more && (
            <MoreOptions c={c} className="basis-full">
              {more}
            </MoreOptions>
          )}
        </Controls>
      ) : (
        more && <MoreOptions c={c}>{more}</MoreOptions>
      )}
      {!items.length && drop(false)}
      {one && <Single c={c} item={one} busy={busy} renderCompare={renderCompare} onClear={() => setItems([])} />}
      {items.length > 1 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm text-text-secondary tabular-nums" aria-live="polite" dir="ltr">
              {busy ? (
                c.processing
              ) : (
                <>
                  {`${fileCount(c, items.length)} · `}
                  {formatBytes(totalIn)} → <span className="font-medium text-text-primary">{formatBytes(totalOut)}</span>
                  {showSaving && pctAll !== 0 && (
                    <span className={cn("ms-1 font-semibold", pctAll > 0 ? "text-semantic-success" : "text-semantic-warning")}>
                      ({pctAll > 0 ? "-" : "+"}
                      {Math.abs(pctAll)}%)
                    </span>
                  )}
                </>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => setItems([])}>
                {c.clear}
              </Button>
              <Button size="sm" variant="primary" className="gap-1.5" disabled={busy || !outs.length} isLoading={zipping} onClick={downloadAll}>
                <Download size={15} aria-hidden="true" />
                {outs.length > 1 ? (downloadAllLabel ?? c.downloadAll) : c.download}
              </Button>
            </div>
          </div>
          <ul className="panel divide-y divide-border overflow-hidden p-0">
            {items.map((i) => (
              <li key={i.id} className="flex items-center gap-3 p-3">
                <Thumb file={i.out ?? i.file} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-text-primary" dir="auto">
                    {i.name ?? i.file.name}
                  </div>
                  <div className="text-xs text-text-secondary tabular-nums" dir="ltr">
                    {formatBytes(i.file.size)}
                    {i.out && ` → ${formatBytes(i.out.size)}`}
                    {i.out && <Pct pct={Math.round((1 - i.out.size / i.file.size) * 100)} />}
                    {i.dims && ` · ${i.dims}`}
                    {i.error && <span className="text-semantic-error"> · {i.error}</span>}
                  </div>
                </div>
                <IconButton label={c.download} variant="secondary" size="sm" disabled={!i.out} onClick={() => download(i.out!, i.name!)}>
                  <Download aria-hidden="true" />
                </IconButton>
                <IconButton label={c.remove} variant="ghost" size="sm" onClick={() => setItems((cur) => cur.filter((x) => x.id !== i.id))}>
                  <X aria-hidden="true" />
                </IconButton>
              </li>
            ))}
          </ul>
        </div>
      )}
      {items.length > 0 && drop(true)}
    </div>
  );
}

export function fileName(f: File, type: string, suffix = "") {
  return `${baseName(f.name)}${suffix}.${EXT[type] ?? "img"}`;
}
