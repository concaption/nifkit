"use client";
// Live batch pipeline: every image is re-processed as soon as a setting changes.
// Used by image-compressor, image-converter, image-resizer and image-rotate-flip.
// Successor of the shared src/tools/image-batch.tsx with paste, a sample, thumbnails,
// total savings and a ZIP for several files.
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { Download, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Controls, FileResult, MoreOptions, download, fmt, formatBytes, type Common } from "../kit";
import { usePasteImages, useObjectUrl } from "./hooks";
import { imageFiles, zipBlobs } from "./img";
import { BeforeAfter, ImageDrop, Stage, type T } from "./ui";
import { cn } from "@/lib/utils";

type Item = { id: number; file: File; out?: Blob; name?: string; dims?: string; error?: string };
export type LiveResult = { blob: Blob; name: string; dims?: string };

let nextId = 1;

/** One image: a big preview (before/after wipe for lossy changes) and the finished-file card. */
function Single({ t, c, item, busy, compare, onClear }: { t: T; c: Common; item: Item; busy: boolean; compare: boolean; onClear: () => void }) {
  const inUrl = useObjectUrl(item.file);
  const outUrl = useObjectUrl(item.out);
  const img = "block h-auto max-h-[60vh] max-w-full";
  return (
    <div className="space-y-3">
      <Stage className={cn("transition-opacity", busy && "opacity-70")}>
        {outUrl && compare && inUrl ? (
          <BeforeAfter labels={[t.before ?? "", t.after ?? ""]} before={<img src={inUrl} alt="" className={img} />} after={<img src={outUrl} alt={item.name ?? ""} className={img} />} />
        ) : (outUrl || inUrl) ? (
          <img src={outUrl || inUrl} alt={item.name ?? item.file.name} className={img} />
        ) : null}
      </Stage>
      <div className="flex items-center justify-between gap-2 text-[13px] text-text-secondary">
        <span className="min-w-0 truncate tabular-nums" dir="ltr">
          {item.dims}
        </span>
        <IconButton label={c.clear} variant="ghost" size="sm" onClick={onClear}>
          <X aria-hidden="true" />
        </IconButton>
      </div>
      {item.error ? (
        <p role="alert" className="text-sm text-semantic-error">
          {item.error}
        </p>
      ) : (
        <FileResult c={c} blob={item.out} filename={item.name ?? item.file.name} before={item.file.size} />
      )}
    </div>
  );
}

function Thumb({ file }: { file: Blob }) {
  const url = useObjectUrl(file);
  return url ? <img src={url} alt="" className="h-12 w-12 shrink-0 rounded-lg border border-border object-cover" /> : <span className="h-12 w-12 shrink-0 rounded-lg border border-border bg-surface-section" />;
}

export default function LiveBatch({
  t,
  c,
  controls,
  more,
  process,
  deps,
  zipName,
  showSaving = false,
  compare = false,
}: {
  t: T;
  c: Common;
  controls: ReactNode;
  /** Rarely needed options, behind "More options". */
  more?: ReactNode;
  /** With one image, show a before/after wipe (for lossy changes). */
  compare?: boolean;
  process: (f: File) => Promise<LiveResult>;
  deps: unknown[];
  zipName: string;
  /** Show the size change as the headline (compressors). */
  showSaving?: boolean;
}) {
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const [zipping, setZipping] = useState(false);

  const add = useCallback((files: File[]) => {
    const list = imageFiles(files);
    if (list.length) setItems((cur) => [...cur, ...list.map((file) => ({ id: nextId++, file }))]);
  }, []);
  usePasteImages(add);

  const sig = items.map((i) => i.id).join(",");
  useEffect(() => {
    if (!items.length) return;
    let live = true;
    setBusy(true);
    (async () => {
      const next: Item[] = [];
      for (const it of items) {
        try {
          const r = await process(it.file);
          next.push({ ...it, out: r.blob, name: r.name, dims: r.dims, error: undefined });
        } catch (e) {
          next.push({ ...it, out: undefined, error: e instanceof Error && e.message === "unsupported" && t.unsupported ? t.unsupported : (t.badImage ?? c.error) });
        }
        if (!live) return;
      }
      setItems(next);
      setBusy(false);
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, ...deps]);

  const outs = items.filter((i) => i.out);
  const totalIn = items.reduce((a, i) => a + i.file.size, 0);
  const totalOut = outs.reduce((a, i) => a + (i.out?.size ?? 0), 0);
  const pctAll = totalIn && outs.length === items.length ? Math.round((1 - totalOut / totalIn) * 100) : 0;

  const downloadAll = async () => {
    if (outs.length === 1) return download(outs[0].out!, outs[0].name!);
    setZipping(true);
    try {
      download(await zipBlobs(outs.map((i) => ({ name: i.name!, blob: i.out! }))), zipName);
    } finally {
      setZipping(false);
    }
  };

  const one = items.length === 1 ? items[0] : null;
  return (
    <div className="space-y-4">
      <Controls>
        {controls}
        {more && (
          <MoreOptions c={c} className="basis-full">
            {more}
          </MoreOptions>
        )}
      </Controls>
      {!items.length && <ImageDrop c={c} t={t} multiple onFiles={add} sampleCount={1} />}
      {one && <Single t={t} c={c} item={one} busy={busy} compare={compare} onClear={() => setItems([])} />}
      {items.length > 1 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm text-text-secondary tabular-nums" aria-live="polite" dir="ltr">
              {busy ? (
                c.processing
              ) : (
                <>
                  {`${fmt(t.files, { n: items.length })} · `}{formatBytes(totalIn)} → <span className="font-medium text-text-primary">{formatBytes(totalOut)}</span>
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
                {outs.length > 1 ? t.downloadZip : c.download}
              </Button>
            </div>
          </div>
          <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface-card shadow-xs">
            {items.map((i) => {
              const pct = i.out ? Math.round((1 - i.out.size / i.file.size) * 100) : 0;
              return (
                <li key={i.id} className="flex items-center gap-3 p-3">
                  <Thumb file={i.out ?? i.file} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-text-primary">{i.name ?? i.file.name}</div>
                    <div className="text-xs text-text-secondary tabular-nums">
                      {formatBytes(i.file.size)}
                      {i.out && ` → ${formatBytes(i.out.size)}`}
                      {i.out && pct !== 0 && (
                        <span className={pct > 0 ? "text-semantic-success" : "text-semantic-warning"}>
                          {" "}
                          ({pct > 0 ? "-" : "+"}
                          {Math.abs(pct)}%)
                        </span>
                      )}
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
              );
            })}
          </ul>
        </div>
      )}
      {items.length > 0 && <ImageDrop c={c} t={t} multiple onFiles={add} compact />}
    </div>
  );
}
