"use client";
// Batch image pipeline with an explicit run button, progress, folder input and ZIP download.
// Used by batch-resize, batch-convert, batch-compress, remove-metadata and image-watermark.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Download, FolderOpen, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Controls, FileDrop, MoreOptions, baseName, download, fmt, formatBytes, type Common, fmtCount } from "../kit";
import { usePasteImages, useObjectUrl } from "./hooks";
import { EXT, imageFiles, yieldUI, zipBlobs } from "./img";
import { IMAGE_ACCEPT, dropHint, samples, type T } from "./ui";

type Item = { file: File; out?: Blob; name?: string; info?: string; error?: string };

export type BatchResult = { blob: Blob; ext?: string; w?: number; h?: number; info?: string };

/** "{name}-{n}" with {name}, {n}, {w}, {h}. */
export function applyPattern(pattern: string, f: File, n: number, w?: number, h?: number) {
  const s = (pattern || "{name}")
    .replace(/\{name\}/g, baseName(f.name))
    .replace(/\{n\}/g, String(n).padStart(2, "0"))
    .replace(/\{w\}/g, w ? String(w) : "")
    .replace(/\{h\}/g, h ? String(h) : "");
  return s.replace(/[\\/:*?"<>|]+/g, "-").trim() || baseName(f.name);
}

function Thumb({ blob }: { blob: Blob }) {
  const url = useObjectUrl(blob.type.startsWith("image/") ? blob : null);
  return url ? <img src={url} alt="" className="h-11 w-11 shrink-0 rounded-lg border border-border object-cover" /> : null;
}

export default function BatchZip({
  t,
  c,
  controls,
  more,
  process,
  pattern: defaultPattern,
  zipName,
  accept = IMAGE_ACCEPT,
  filter = imageFiles,
  showPattern = true,
  onFiles,
  settings,
  autoRun = false,
  sample,
}: {
  t: T;
  c: Common;
  controls?: ReactNode;
  /** Rarely needed options, behind "More options". */
  more?: ReactNode;
  process: (f: File) => Promise<BatchResult>;
  pattern: string;
  zipName: string;
  accept?: string;
  filter?: (f: File[]) => File[];
  showPattern?: boolean;
  /** Told about the current file list (e.g. to preview the first one). */
  onFiles?: (files: File[]) => void;
  /** Current option values; when they change after a run, "Process" becomes the main action again. */
  settings?: unknown;
  /** Process as soon as files arrive or options change (for fast, lossless jobs). */
  autoRun?: boolean;
  /** Files for "Try a sample" (default: three painted photos). */
  sample?: () => Promise<File[]>;
}) {
  const [items, setItems] = useState<Item[]>([]);
  const [done, setDone] = useState(0);
  const [busy, setBusy] = useState(false);
  const [zipping, setZipping] = useState(false);
  const [pattern, setPattern] = useState(defaultPattern);
  const settingsKey = JSON.stringify([settings ?? null, pattern]);
  const [ranWith, setRanWith] = useState("");
  const folder = useRef<HTMLInputElement>(null);

  const add = useCallback(
    (files: File[]) => {
      const list = filter(files);
      if (list.length) setItems((cur) => [...cur.map((i) => ({ file: i.file })), ...list.map((file) => ({ file }))]);
    },
    [filter],
  );
  usePasteImages(add);
  const sig = items.map((i) => `${i.file.name}:${i.file.size}`).join("|");
  useEffect(() => {
    onFiles?.(items.map((i) => i.file));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);

  const run = async () => {
    setRanWith(settingsKey);
    setBusy(true);
    setDone(0);
    const next: Item[] = [];
    for (let k = 0; k < items.length; k++) {
      const it = items[k];
      try {
        const r = await process(it.file);
        const ext = r.ext ?? EXT[r.blob.type] ?? "bin";
        next.push({ file: it.file, out: r.blob, name: `${applyPattern(pattern, it.file, k + 1, r.w, r.h)}.${ext}`, info: r.info ?? (r.w ? `${r.w}×${r.h}` : undefined) });
      } catch (e) {
        next.push({ file: it.file, error: e instanceof Error && e.message === "unsupported" ? t.unsupported : c.error });
      }
      setDone(k + 1);
      setItems([...next, ...items.slice(k + 1)]);
      await yieldUI();
    }
    setBusy(false);
  };

  useEffect(() => {
    if (autoRun && items.length && !busy) run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoRun, sig, settingsKey]);

  const outs = items.filter((i) => i.out);
  // Every file has a result for the current settings: downloading is the next step.
  const fresh = !busy && outs.length > 0 && outs.length + items.filter((i) => i.error).length === items.length && ranWith === settingsKey;
  const totalIn = items.reduce((a, i) => a + i.file.size, 0);
  const totalOut = outs.reduce((a, i) => a + (i.out?.size ?? 0), 0);

  const zip = async () => {
    if (outs.length === 1) return download(outs[0].out!, outs[0].name!);
    setZipping(true);
    try {
      download(await zipBlobs(outs.map((i) => ({ name: i.name!, blob: i.out! }))), zipName);
    } finally {
      setZipping(false);
    }
  };

  const patternField = (
    <div className="w-full sm:w-72">
      <Input label={t.pattern} value={pattern} onChange={(e) => setPattern(e.target.value)} dir="ltr" spellCheck={false} />
      <p className="mt-1 text-xs text-text-tertiary">{t.patternHint}</p>
    </div>
  );
  return (
    <div className="space-y-4">
      {(controls || more) && (
        <Controls>
          {controls}
          {(more || showPattern) && (
            <MoreOptions c={c} className="basis-full">
              {more}
              {showPattern && patternField}
            </MoreOptions>
          )}
        </Controls>
      )}
      <FileDrop c={c} multiple accept={accept} onFiles={add} hint={dropHint(t, c)} compact={items.length > 0} sample={items.length ? undefined : (sample ?? samples(3))} />
      <div className="flex flex-wrap items-center justify-center gap-2">
        <Button size="sm" variant="ghost" className="gap-1.5" onClick={() => folder.current?.click()}>
          <FolderOpen size={15} aria-hidden="true" />
          {t.addFolder}
        </Button>
        <input
          ref={folder}
          type="file"
          hidden
          multiple
          {...({ webkitdirectory: "" } as Record<string, string>)}
          onChange={(e) => {
            if (e.target.files) add(Array.from(e.target.files));
            e.target.value = "";
          }}
        />
      </div>
      {items.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm text-text-secondary tabular-nums" aria-live="polite">
              {busy ? `${c.processing} ${done} / ${items.length}` : `${items.length > 1 ? `${fmtCount({ ...c, filesCount_other: t.files }, "filesCount", items.length)} · ` : ""}${formatBytes(totalIn)}${outs.length ? ` → ${formatBytes(totalOut)}` : ""}`}
            </span>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" disabled={busy} onClick={() => setItems([])}>
                {c.clear}
              </Button>
              <Button size="sm" variant={fresh ? "secondary" : "primary"} isLoading={busy} onClick={run}>
                {fmt(t.run, { n: items.length })}
              </Button>
              <Button size="sm" variant={fresh ? "primary" : "secondary"} className="gap-1.5" disabled={busy || !outs.length} isLoading={zipping} onClick={zip}>
                <Download size={15} aria-hidden="true" />
                {outs.length === 1 ? c.download : t.downloadZip}
              </Button>
            </div>
          </div>
          {busy && (
            <div className="h-1.5 overflow-hidden rounded-full bg-surface-section" role="progressbar" aria-valuemin={0} aria-valuemax={items.length} aria-valuenow={done}>
              <div className="h-full bg-brand-primary transition-[width]" style={{ width: `${(done / items.length) * 100}%` }} />
            </div>
          )}
          {showPattern && !controls && !more && <MoreOptions c={c}>{patternField}</MoreOptions>}
          <ul className="panel divide-y divide-border overflow-hidden p-0">
            {items.map((i, k) => {
              const pct = i.out ? Math.round((1 - i.out.size / i.file.size) * 100) : 0;
              return (
                <li key={k} className="flex items-center gap-3 p-3">
                  <Thumb blob={i.out ?? i.file} />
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
                      {i.info && ` · ${i.info}`}
                      {i.error && <span className="text-semantic-error"> · {i.error}</span>}
                    </div>
                  </div>
                  <IconButton label={c.download} variant="secondary" size="sm" disabled={!i.out} onClick={() => download(i.out!, i.name!)}>
                    <Download aria-hidden="true" />
                  </IconButton>
                  <IconButton label={c.remove} variant="danger" size="sm" disabled={busy} onClick={() => setItems(items.filter((_, j) => j !== k))}>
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
