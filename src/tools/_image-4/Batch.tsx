"use client";
// Batch list for the image-4 pack. Like the image-2 list, but one input can give several outputs
// (every size inside an .ico, every page of a TIFF), and thumbnails come from the outputs, so formats a
// browser cannot preview (TIFF, HEIC, ICO) still show a picture.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Download, Trash2, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Controls, FileDrop, FileResult, MoreOptions, download, fmt, formatBytes, type Common } from "../kit";
import { CHECKER } from "../_image-2/canvas";

export type Out = { blob: Blob; name: string; dims?: string };
/** Throw this from `process` to show its (already translated) message on the file row. */
export class UserError extends Error {}
type OutUrl = Out & { url: string };
type Item = { id: number; file: File; key?: string; outs?: OutUrl[]; error?: string };

export default function Batch({
  c,
  controls,
  more,
  process,
  deps,
  zipName,
  accept,
  accepts,
  sample,
  errorText,
  skippedText,
}: {
  c: Common;
  controls?: ReactNode;
  more?: ReactNode;
  process: (f: File) => Promise<Out[]>;
  deps: unknown[];
  zipName: string;
  accept: string;
  /** Which dropped files to keep (by type or extension). */
  accepts: (f: File) => boolean;
  sample?: () => Promise<File[]>;
  /** Message for a file that could not be read. */
  errorText?: string;
  /** "{n} files skipped: not a ... file." */
  skippedText?: string;
}) {
  const [items, setItems] = useState<Item[]>([]);
  const [zipping, setZipping] = useState(false);
  const [skipped, setSkipped] = useState(0);
  const nextId = useRef(0);
  const key = JSON.stringify(deps);

  const todo = items.find((i) => i.key !== key);
  const busy = !!todo;
  useEffect(() => {
    if (!todo) return;
    let live = true;
    (async () => {
      let next: Item;
      try {
        const outs = await process(todo.file);
        next = { ...todo, key, outs: outs.map((o) => ({ ...o, url: URL.createObjectURL(o.blob) })), error: undefined };
      } catch (e) {
        next = { ...todo, key, outs: undefined, error: e instanceof UserError ? e.message : "" };
      }
      if (!live) return next.outs?.forEach((o) => URL.revokeObjectURL(o.url));
      setItems((cur) =>
        cur.map((i) => {
          if (i.id !== next.id) return i;
          i.outs?.forEach((o) => URL.revokeObjectURL(o.url));
          return next;
        }),
      );
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todo?.id, key]);

  const itemsRef = useRef(items);
  itemsRef.current = items;
  useEffect(() => () => itemsRef.current.forEach((i) => i.outs?.forEach((o) => URL.revokeObjectURL(o.url))), []);

  const add = (files: File[]) => {
    const ok = files.filter(accepts);
    setSkipped(files.length - ok.length);
    setItems((cur) => [...cur, ...ok.map((file) => ({ id: nextId.current++, file }))]);
  };
  const remove = (id: number) =>
    setItems((cur) =>
      cur.filter((i) => {
        if (i.id === id) i.outs?.forEach((o) => URL.revokeObjectURL(o.url));
        return i.id !== id;
      }),
    );
  const clear = () => {
    items.forEach((i) => i.outs?.forEach((o) => URL.revokeObjectURL(o.url)));
    setItems([]);
    setSkipped(0);
  };

  const outs = items.flatMap((i) => i.outs ?? []);
  const totalIn = items.filter((i) => i.outs).reduce((a, i) => a + i.file.size, 0);
  const totalOut = outs.reduce((a, o) => a + o.blob.size, 0);
  const single = items.length === 1 && !busy && items[0].outs?.length === 1 ? items[0] : null;

  async function downloadAll() {
    if (outs.length === 1) return download(outs[0].blob, outs[0].name);
    setZipping(true);
    try {
      const JSZip = (await import("jszip")).default;
      const zip = new JSZip();
      const used = new Set<string>();
      for (const o of outs) {
        let n = o.name;
        for (let k = 2; used.has(n); k++) n = o.name.replace(/(\.[^.]+)?$/, `-${k}$1`);
        used.add(n);
        zip.file(n, o.blob);
      }
      download(await zip.generateAsync({ type: "blob" }), `${zipName}.zip`);
    } finally {
      setZipping(false);
    }
  }

  return (
    <div className="space-y-4">
      <FileDrop c={c} multiple accept={accept} onFiles={add} compact={items.length > 0} sample={items.length ? undefined : sample} />
      {skipped > 0 && skippedText && (
        <p className="text-xs text-semantic-warning" role="status">
          {fmt(skippedText, { n: skipped })}
        </p>
      )}
      {controls ? (
        <Controls>
          {controls}
          {more && (
            <MoreOptions c={c} className="w-full">
              {more}
            </MoreOptions>
          )}
        </Controls>
      ) : (
        more && <MoreOptions c={c}>{more}</MoreOptions>
      )}
      {single && single.outs && (
        <div className="space-y-3">
          <div className="grid place-items-center rounded-2xl border border-border bg-surface-section p-3">
            <img src={single.outs[0].url} alt="" style={CHECKER} className="block max-h-[55vh] max-w-full rounded-sm object-contain" />
          </div>
          <FileResult
            c={c}
            blob={single.outs[0].blob}
            filename={single.outs[0].name}
            before={single.file.size}
            extra={
              <Button size="sm" variant="ghost" className="gap-1.5" onClick={clear}>
                <Trash2 size={15} aria-hidden="true" />
                {c.clear}
              </Button>
            }
          />
          {single.outs[0].dims && (
            <p className="text-xs text-text-tertiary tabular-nums" dir="ltr">
              {single.outs[0].dims}
            </p>
          )}
        </div>
      )}
      {items.length > 0 && !single && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm text-text-secondary tabular-nums" aria-live="polite" dir="ltr">
              {busy ? c.processing : `${items.length} → ${outs.length} · ${formatBytes(totalIn)} → ${formatBytes(totalOut)}`}
            </span>
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" className="gap-1.5" onClick={clear}>
                <Trash2 size={15} aria-hidden="true" />
                {c.clear}
              </Button>
              <Button size="sm" variant="primary" className="gap-1.5" disabled={busy || !outs.length} isLoading={zipping} onClick={downloadAll}>
                <Download size={15} aria-hidden="true" />
                {outs.length > 1 ? c.downloadAll : c.download}
              </Button>
            </div>
          </div>
          <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface-card shadow-xs">
            {items.map((i) => (
              <li key={i.id} className="p-3">
                <div className="flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-text-primary" dir="auto">
                      {i.file.name}
                    </div>
                    <div className="text-xs text-text-secondary tabular-nums" dir="ltr">
                      {formatBytes(i.file.size)}
                      {i.key !== key && ` · ${c.processing}`}
                      {i.error !== undefined && <span className="text-semantic-error"> · {i.error || errorText || c.error}</span>}
                    </div>
                  </div>
                  <IconButton label={c.remove} variant="danger" size="sm" onClick={() => remove(i.id)}>
                    <X aria-hidden="true" />
                  </IconButton>
                </div>
                {i.outs && (
                  <ul className="mt-2 space-y-2">
                    {i.outs.map((o) => (
                      <li key={o.name} className="flex items-center gap-3 ps-2">
                        <img src={o.url} alt="" style={CHECKER} className="h-12 w-12 shrink-0 rounded-lg border border-border object-contain" />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm text-text-primary" dir="auto">
                            {o.name}
                          </div>
                          <div className="text-xs text-text-secondary tabular-nums" dir="ltr">
                            {formatBytes(o.blob.size)}
                            {o.dims && ` · ${o.dims}`}
                          </div>
                        </div>
                        <IconButton label={c.download} variant="secondary" size="sm" onClick={() => download(o.blob, o.name)}>
                          <Download aria-hidden="true" />
                        </IconButton>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
