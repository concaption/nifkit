"use client";
// Batch image list for the image-2 pack (converters, batch rotate/crop/transform).
// Pack-owned variant of the shared image-batch list: only reprocesses items whose
// settings changed, shows total size saved, revokes previews and zips "Download all".
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Download, Trash2, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Controls, FileDrop, FileResult, MoreOptions, download, formatBytes, type Common } from "../kit";
import { IMG_ACCEPT } from "./ui";

type Item = { id: number; file: File; preview: string; key?: string; out?: Blob; name?: string; dims?: string; error?: boolean };

export default function Batch({
  c,
  controls,
  more,
  process,
  deps,
  zipName,
  accept = IMG_ACCEPT,
  sample,
  sampleLabel,
}: {
  c: Common;
  /** Settings most people want; shown above the list. */
  controls?: ReactNode;
  /** Settings few people change; behind the kit "More options" disclosure. */
  more?: ReactNode;
  process: (f: File) => Promise<{ blob: Blob; name: string; dims?: string }>;
  deps: unknown[];
  zipName: string;
  accept?: string;
  sample?: () => Promise<File[]>;
  sampleLabel?: string;
}) {
  const [items, setItems] = useState<Item[]>([]);
  const [zipping, setZipping] = useState(false);
  const nextId = useRef(0);
  const key = JSON.stringify(deps);

  // Process one stale item per pass (new, or made with other settings); the state
  // update re-runs the effect for the next one, so edits mid-run restart cleanly.
  const todo = items.find((i) => i.key !== key);
  const busy = !!todo;
  useEffect(() => {
    if (!todo) return;
    let live = true;
    (async () => {
      let next: Item;
      try {
        const r = await process(todo.file);
        next = { ...todo, key, out: r.blob, name: r.name, dims: r.dims, error: false };
      } catch {
        next = { ...todo, key, out: undefined, error: true };
      }
      if (live) setItems((cur) => cur.map((i) => (i.id === next.id ? next : i)));
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todo?.id, key]);

  // Revoke previews on unmount.
  const itemsRef = useRef(items);
  itemsRef.current = items;
  useEffect(() => () => itemsRef.current.forEach((i) => URL.revokeObjectURL(i.preview)), []);

  const add = (files: File[]) =>
    setItems((cur) => [
      ...cur,
      ...files.filter((f) => f.type.startsWith("image/") || /\.(avif|bmp|svg|ico)$/i.test(f.name)).map((file) => ({ id: nextId.current++, file, preview: URL.createObjectURL(file) })),
    ]);
  const remove = (id: number) =>
    setItems((cur) =>
      cur.filter((i) => {
        if (i.id === id) URL.revokeObjectURL(i.preview);
        return i.id !== id;
      }),
    );
  const clear = () => {
    items.forEach((i) => URL.revokeObjectURL(i.preview));
    setItems([]);
  };

  const ready = items.filter((i) => i.out);
  const totalIn = ready.reduce((a, i) => a + i.file.size, 0);
  const totalOut = ready.reduce((a, i) => a + (i.out?.size ?? 0), 0);
  const saved = totalIn ? Math.round((1 - totalOut / totalIn) * 100) : 0;
  // One finished image: show it big with the standard result card instead of a one-row list.
  const single = items.length === 1 && !busy && items[0].out ? items[0] : null;
  const [outUrl, setOutUrl] = useState("");
  useEffect(() => {
    if (!single?.out) return setOutUrl("");
    const u = URL.createObjectURL(single.out);
    setOutUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [single?.out]);

  async function downloadAll() {
    if (ready.length === 1) return download(ready[0].out!, ready[0].name!);
    setZipping(true);
    try {
      const JSZip = (await import("jszip")).default;
      const zip = new JSZip();
      const used = new Set<string>();
      for (const i of ready) {
        let n = i.name!;
        for (let k = 2; used.has(n); k++) n = i.name!.replace(/(\.[^.]+)?$/, `-${k}$1`);
        used.add(n);
        zip.file(n, i.out!);
      }
      download(await zip.generateAsync({ type: "blob" }), `${zipName}.zip`);
    } finally {
      setZipping(false);
    }
  }

  return (
    <div className="space-y-4">
      <FileDrop c={c} multiple accept={accept} onFiles={add} compact={items.length > 0} sample={items.length ? undefined : sample} sampleLabel={sampleLabel} />
      {controls ? (
        <Controls>
          {controls}
          {more && <MoreOptions c={c} className="w-full">{more}</MoreOptions>}
        </Controls>
      ) : (
        more && <MoreOptions c={c}>{more}</MoreOptions>
      )}
      {single && (
        <div className="space-y-3">
          <div className="grid place-items-center rounded-2xl border border-border bg-surface-section p-3">
            {outUrl && <img src={outUrl} alt="" className="block max-h-[55vh] max-w-full rounded-sm object-contain" />}
          </div>
          <FileResult
            c={c}
            blob={single.out}
            filename={single.name!}
            before={single.file.size}
            extra={
              <Button size="sm" variant="ghost" className="gap-1.5" onClick={clear}>
                <Trash2 size={15} aria-hidden="true" />
                {c.clear}
              </Button>
            }
          />
          {single.dims && (
            <p className="text-xs text-text-tertiary tabular-nums" dir="ltr">
              {single.dims}
            </p>
          )}
        </div>
      )}
      {items.length > 0 && !single && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm text-text-secondary tabular-nums" aria-live="polite" dir="ltr">
              {busy ? (
                c.processing
              ) : (
                <>
                  {items.length} · {formatBytes(totalIn)} → {formatBytes(totalOut)}
                  {saved !== 0 && <span className={saved > 0 ? "text-semantic-success" : "text-semantic-error"}> ({saved > 0 ? "-" : "+"}{Math.abs(saved)}%)</span>}
                </>
              )}
            </span>
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" className="gap-1.5" onClick={clear}>
                <Trash2 size={15} aria-hidden="true" />
                {c.clear}
              </Button>
              <Button size="sm" variant="primary" className="gap-1.5" disabled={busy || !ready.length} isLoading={zipping} onClick={downloadAll}>
                <Download size={15} aria-hidden="true" />
                {ready.length > 1 ? c.downloadAll : c.download}
              </Button>
            </div>
          </div>
          <ul className="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface-card shadow-xs">
            {items.map((i) => {
              const pct = i.out ? Math.round((1 - i.out.size / i.file.size) * 100) : 0;
              return (
                <li key={i.id} className="flex items-center gap-3 p-3">
                  <img src={i.preview} alt="" className="h-12 w-12 shrink-0 rounded-lg border border-border object-cover" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium text-text-primary">{i.name ?? i.file.name}</div>
                    <div className="text-xs text-text-secondary tabular-nums" dir="ltr">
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
                  <IconButton label={c.remove} variant="danger" size="sm" onClick={() => remove(i.id)}>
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
