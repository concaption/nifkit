"use client";
import { useEffect, useState } from "react";
import { Download } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { download, formatBytes, type Common } from "../kit";
import { IMAGE_EXT, looksText, mimeOf, type ArcEntry } from "./archive";
import { HexView } from "./HexView";

const TEXT_LIMIT = 1024 * 1024;

/** Preview one archive entry: text, image, or hex. */
export function ArchivePreview({ entry, c, labels }: { entry: ArcEntry; c: Common; labels: { prev: string; next: string; goto: string; range: string; truncated: string; failed: string } }) {
  const [blob, setBlob] = useState<Blob | null>(null);
  const [text, setText] = useState<string | null>(null);
  const [img, setImg] = useState<string | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    let live = true;
    let url = "";
    setBlob(null);
    setText(null);
    setImg(null);
    setErr(false);
    entry
      .read()
      .then((data) => {
        if (!live) return;
        const b = new Blob([data], { type: mimeOf(entry.path) });
        setBlob(b);
        if (IMAGE_EXT.test(entry.path)) {
          url = URL.createObjectURL(b);
          setImg(url);
        } else if (looksText(entry.path, data.subarray(0, 4096))) setText(new TextDecoder().decode(data.subarray(0, TEXT_LIMIT)));
      })
      .catch(() => live && setErr(true));
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [entry]);
  const name = entry.path.split("/").pop() || "file";
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold text-text-primary" dir="auto">
            {entry.path}
          </div>
          {blob && <div className="text-xs text-text-tertiary tabular-nums">{formatBytes(blob.size)}</div>}
        </div>
        <Button size="sm" variant="secondary" className="gap-1.5" disabled={!blob} onClick={() => blob && download(blob, name)}>
          <Download size={15} aria-hidden="true" />
          {c.download}
        </Button>
      </div>
      {err && <p className="text-sm text-semantic-error">{labels.failed}</p>}
      {!blob && !err && (
        <div className="grid h-32 place-items-center">
          <Spinner label={c.processing} />
        </div>
      )}
      {img && (
        <div className="grid place-items-center rounded-xl border border-border bg-surface-section p-3">
          <img src={img} alt={name} className="max-h-96 max-w-full object-contain" />
        </div>
      )}
      {text !== null && (
        <>
          <pre className="max-h-[28rem] overflow-auto whitespace-pre-wrap break-words rounded-xl border border-border bg-surface-section p-3 font-mono text-[12px] leading-5 text-text-primary" dir="auto">
            {text}
          </pre>
          {blob && blob.size > TEXT_LIMIT && <p className="text-xs text-text-tertiary">{labels.truncated}</p>}
        </>
      )}
      {blob && !img && text === null && <HexView file={blob} rows={16} labels={labels} />}
    </div>
  );
}

/** Split a path into safe segments (no "..", ".", empty or absolute parts) for writing to disk. */
export function safeSegments(path: string) {
  return path
    .replace(/\\/g, "/")
    .split("/")
    .filter((s) => s && s !== "." && s !== "..")
    .map((s) => s.replace(/[<>:"|?*\u0000-\u001f]/g, "_"));
}
