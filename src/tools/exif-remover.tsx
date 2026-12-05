"use client";
import { useEffect, useState } from "react";
import { CheckCircle, Download, ShieldCheck, Trash2 } from "@/components/icons";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { baseName, Check, Controls, download, FileDrop, fmt, formatBytes, MoreOptions, type ToolProps } from "./kit";
import { detectFormat, readMeta, strip, type Found } from "./_security/meta";
import { samplePhoto } from "./_security/sample";
import { fileBitmap } from "./kit-image";

type Item = {
  id: number;
  file: File;
  status: "done" | "clean" | "reencoded" | "failed";
  format: string;
  found: string[];
  out?: Blob;
  outName?: string;
  removed: number;
};

const ACCEPT = "image/jpeg,image/png,image/webp,image/tiff,image/heic,image/heif,image/avif,image/gif,.jpg,.jpeg,.png,.webp,.tif,.tiff,.heic,.heif,.avif,.gif";
const MIME: Record<string, string> = { JPEG: "image/jpeg", PNG: "image/png", WebP: "image/webp" };
let nextId = 1;

function foundList(f: Found, gps: boolean) {
  const out: string[] = [];
  if (gps) out.push("GPS");
  if (f.exif) out.push("EXIF");
  if (f.xmp) out.push("XMP");
  if (f.iptc) out.push("IPTC");
  if (f.comment) out.push("Comment");
  if (f.icc) out.push("ICC");
  return out;
}

async function reencode(file: File): Promise<Blob | null> {
  try {
    const bm = await fileBitmap(file, { imageOrientation: "from-image" });
    const cv = document.createElement("canvas");
    cv.width = bm.width;
    cv.height = bm.height;
    cv.getContext("2d")!.drawImage(bm, 0, 0);
    bm.close();
    return await new Promise((r) => cv.toBlob(r, "image/jpeg", 0.92));
  } catch {
    return null;
  }
}

export default function ExifRemover({ t, c }: ToolProps) {
  const [keepOrientation, setKeepOrientation] = useState(true);
  const [keepIcc, setKeepIcc] = useState(true);
  const [allowReencode, setAllowReencode] = useState(true);
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const [zipping, setZipping] = useState(false);
  const [files, setFiles] = useState<File[]>([]);

  const process = async (list: File[], opts = { keepOrientation, keepIcc, allowReencode }) => {
    setBusy(true);
    const out: Item[] = [];
    for (const file of list) {
      const buf = await file.arrayBuffer();
      const meta = readMeta(buf);
      const format = detectFormat(new Uint8Array(buf));
      const found = foundList(meta.found, !!meta.gps || meta.found.gps).filter((x) => !(x === "ICC" && opts.keepIcc));
      const base = { id: nextId++, file, format, found, removed: 0 };
      const res = strip(buf, { keepIcc: opts.keepIcc, keepOrientation: opts.keepOrientation });
      if (res.supported) {
        const ext = file.name.match(/\.[^.]+$/)?.[0] ?? "." + format.toLowerCase();
        out.push({ ...base, status: res.removed ? "done" : "clean", out: new Blob([res.bytes as Uint8Array<ArrayBuffer>], { type: MIME[format] ?? file.type }), outName: baseName(file.name) + "-clean" + ext, removed: res.removed });
      } else if (format === "GIF" || format === "BMP") {
        // These formats carry no EXIF/GPS block; the file is already clean.
        out.push({ ...base, status: "clean", out: file, outName: file.name });
      } else if (opts.allowReencode) {
        const blob = await reencode(file);
        out.push(blob ? { ...base, status: "reencoded", out: blob, outName: baseName(file.name) + "-clean.jpg", removed: Math.max(0, file.size - blob.size) } : { ...base, status: "failed" });
      } else out.push({ ...base, status: "failed" });
      await new Promise((r) => setTimeout(r, 0)); // keep the tab responsive between files
    }
    setBusy(false);
    return out;
  };

  const add = async (list: File[]) => {
    setFiles((f) => [...f, ...list]);
    const res = await process(list);
    setItems((it) => [...it, ...res]);
  };

  // Re-run everything when an option changes.
  useEffect(() => {
    if (!files.length) return;
    let live = true;
    process(files, { keepOrientation, keepIcc, allowReencode }).then((r) => live && setItems(r));
    return () => {
      live = false;
    };
  }, [keepOrientation, keepIcc, allowReencode]); // eslint-disable-line react-hooks/exhaustive-deps

  const remove = (id: number) => {
    const idx = items.findIndex((x) => x.id === id);
    setItems(items.filter((x) => x.id !== id));
    setFiles(files.filter((_, i) => i !== idx));
  };
  const ready = items.filter((x) => x.out);
  const totalRemoved = items.reduce((a, x) => a + x.removed, 0);

  const downloadAll = async () => {
    if (ready.length === 1) return download(ready[0].out!, ready[0].outName!);
    setZipping(true);
    const { default: JSZip } = await import("jszip");
    const zip = new JSZip();
    const used = new Set<string>();
    for (const x of ready) {
      let name = x.outName!;
      for (let k = 2; used.has(name); k++) name = x.outName!.replace(/(\.[^.]+)?$/, `-${k}$1`);
      used.add(name);
      zip.file(name, x.out!);
    }
    download(await zip.generateAsync({ type: "blob" }), "photos-clean.zip");
    setZipping(false);
  };

  const statusBadge = (x: Item) =>
    x.status === "done" ? (
      <Badge variant="success">{fmt(t.removed, { size: formatBytes(x.removed) })}</Badge>
    ) : x.status === "clean" ? (
      <Badge>{t.nothing}</Badge>
    ) : x.status === "reencoded" ? (
      <Badge variant="warning">{t.reencoded}</Badge>
    ) : (
      <Badge variant="error">{t.unsupported}</Badge>
    );

  return (
    <div className="space-y-4">
      <FileDrop accept={ACCEPT} multiple onFiles={add} c={c} hint={t.dropHint} compact={items.length > 0} sample={items.length || busy ? undefined : async () => [await samplePhoto()]} sampleLabel={t.trySample} />
      <Controls>
        <Check label={t.keepOrientation} v={keepOrientation} set={setKeepOrientation} />
        <MoreOptions c={c} className="w-full">
          <Check label={t.keepIcc} v={keepIcc} set={setKeepIcc} />
          <Check label={t.allowReencode} v={allowReencode} set={setAllowReencode} />
        </MoreOptions>
      </Controls>

      {items.length > 0 && (
        <div className="panel space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-sm text-text-secondary">
              <ShieldCheck size={16} aria-hidden="true" className="text-semantic-success" />
              {fmt(items.length === 1 ? (t.summaryOne ?? t.summary) : t.summary, { n: items.length, size: formatBytes(totalRemoved) })}
            </p>
            <div className="flex items-center gap-2">
              <Button type="button" size="sm" variant="ghost" onClick={() => (setItems([]), setFiles([]))}>
                {c.clear}
              </Button>
              <Button type="button" size="sm" variant="primary" className="gap-1.5" disabled={!ready.length || busy} isLoading={zipping} onClick={downloadAll}>
                <Download size={15} aria-hidden="true" />
                {ready.length > 1 ? c.downloadAll : c.download}
              </Button>
            </div>
          </div>
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
            {items.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center gap-3 bg-surface-card px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-text-primary" dir="auto">
                    {x.file.name}
                  </p>
                  <p className="text-xs text-text-tertiary" dir="ltr">
                    {x.format} · {formatBytes(x.file.size)}
                    {x.out && x.out !== x.file ? ` → ${formatBytes(x.out.size)}` : ""}
                  </p>
                  {x.found.length > 0 && (
                    <div className="mt-1 flex flex-wrap gap-1">
                      {x.found.map((f) => (
                        <Badge key={f} variant={f === "GPS" ? "error" : "default"}>
                          {f}
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>
                {statusBadge(x)}
                {x.out && (
                  <IconButton label={c.download} variant="secondary" onClick={() => download(x.out!, x.outName!)}>
                    <Download size={15} aria-hidden="true" />
                  </IconButton>
                )}
                <IconButton label={c.remove} variant="danger" onClick={() => remove(x.id)}>
                  <Trash2 size={15} aria-hidden="true" />
                </IconButton>
              </li>
            ))}
          </ul>
          {busy && <p className="text-sm text-text-secondary">{c.processing}</p>}
        </div>
      )}
      <div className="flex items-start gap-2 text-xs text-text-tertiary">
        <CheckCircle size={14} aria-hidden="true" className="mt-px shrink-0" />
        <p>{t.note}</p>
      </div>
    </div>
  );
}
