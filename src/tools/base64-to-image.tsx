"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Download, FileText } from "@/components/icons";
import { fromBase64 } from "./_encode/bytes";
import { Controls, ErrorText, PaneHeader, download, fmt, formatBytes, type ToolProps, useRecordFiles } from "./kit";

type Found = { bytes: Uint8Array; mime: string; ext: string; declared?: string };

/** Image type from the first bytes. */
function sniff(b: Uint8Array): { mime: string; ext: string } | null {
  const h = (i: number) => b[i];
  const ascii = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (h(0) === 0x89 && ascii(1, 4) === "PNG") return { mime: "image/png", ext: "png" };
  if (h(0) === 0xff && h(1) === 0xd8 && h(2) === 0xff) return { mime: "image/jpeg", ext: "jpg" };
  if (ascii(0, 4) === "GIF8") return { mime: "image/gif", ext: "gif" };
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return { mime: "image/webp", ext: "webp" };
  if (ascii(0, 2) === "BM") return { mime: "image/bmp", ext: "bmp" };
  if (h(0) === 0 && h(1) === 0 && h(2) === 1 && h(3) === 0) return { mime: "image/x-icon", ext: "ico" };
  if (ascii(4, 8) === "ftyp" && /avi[fs]/.test(ascii(8, 12))) return { mime: "image/avif", ext: "avif" };
  if (ascii(4, 8) === "ftyp" && /hei[cx]|mif1/.test(ascii(8, 12))) return { mime: "image/heic", ext: "heic" };
  if ((h(0) === 0x49 && h(1) === 0x49 && h(2) === 0x2a) || (h(0) === 0x4d && h(1) === 0x4d && h(3) === 0x2a)) return { mime: "image/tiff", ext: "tiff" };
  const head = new TextDecoder().decode(b.subarray(0, 512)).trimStart();
  if (/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(head)) return { mime: "image/svg+xml", ext: "svg" };
  return null;
}

const EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/jpg": "jpg", "image/gif": "gif", "image/webp": "webp", "image/svg+xml": "svg", "image/bmp": "bmp", "image/x-icon": "ico", "image/vnd.microsoft.icon": "ico", "image/avif": "avif", "image/tiff": "tiff", "image/heic": "heic" };

/** Every data URI in the text (from HTML, CSS, JSON...), or the whole text as one Base64 string. */
function extract(src: string): { items: Found[]; bad: number } {
  const items: Found[] = [];
  let bad = 0;
  const re = /data:([\w.+-]+\/[\w.+-]+)?((?:;[\w-]+=[^;,"')\s]*)*)(;base64)?,([A-Za-z0-9+/=_%\s-]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    try {
      const data = m[4].replace(/\s+/g, "");
      const bytes = m[3] ? fromBase64(data) : new TextEncoder().encode(decodeURIComponent(data));
      const s = sniff(bytes);
      const declared = m[1]?.toLowerCase();
      const mime = s?.mime ?? declared ?? "";
      if (!mime.startsWith("image/")) {
        bad++;
        continue;
      }
      items.push({ bytes, mime, ext: s?.ext ?? EXT[mime] ?? "img", declared });
    } catch {
      bad++;
    }
  }
  if (!items.length && !bad) {
    const raw = src.trim().replace(/^["'`]|["'`,;]$/g, "");
    if (raw) {
      try {
        const bytes = fromBase64(raw);
        const s = sniff(bytes);
        if (s) items.push({ bytes, ...s });
        else bad++;
      } catch {
        bad++;
      }
    }
  }
  return { items, bad };
}

function ImageCard({ item, index, t, c }: { item: Found; index: number; t: Record<string, string>; c: ToolProps["c"] }) {
  const [url, setUrl] = useState("");
  const [dims, setDims] = useState<{ w: number; h: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const [to, setTo] = useState("image/png");
  const [quality, setQuality] = useState(90);
  const [busy, setBusy] = useState(false);
  const img = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const u = URL.createObjectURL(new Blob([item.bytes as BlobPart], { type: item.mime }));
    setUrl(u);
    setDims(null);
    setFailed(false);
    return () => URL.revokeObjectURL(u);
  }, [item]);
  const name = `image-${index + 1}`;
  async function convert() {
    const el = img.current;
    if (!el || !dims) return;
    setBusy(true);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = dims.w;
      canvas.height = dims.h;
      const ctx = canvas.getContext("2d")!;
      if (to === "image/jpeg") {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, dims.w, dims.h);
      }
      ctx.drawImage(el, 0, 0, dims.w, dims.h);
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, to, quality / 100));
      if (blob) download(blob, `${name}.${EXT[to]}`);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="panel space-y-3">
      <div className="subpanel grid min-h-40 place-items-center overflow-auto">
        {url && !failed && (
          // eslint-disable-next-line @next/next/no-img-element
          <img ref={img} src={url} alt={fmt(t.previewAlt, { n: index + 1 })} className="max-h-96 max-w-full" onLoad={(e) => setDims({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })} onError={() => setFailed(true)} />
        )}
        {failed && <p className="text-sm text-text-tertiary">{t.cannotPreview}</p>}
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm sm:grid-cols-4">
        <div>
          <dt className="text-text-tertiary">{t.format}</dt>
          <dd className="font-medium text-text-primary" dir="ltr">{item.ext.toUpperCase()}</dd>
        </div>
        <div>
          <dt className="text-text-tertiary">{t.dimensions}</dt>
          <dd className="font-medium text-text-primary" dir="ltr">{dims ? `${dims.w} × ${dims.h}` : "-"}</dd>
        </div>
        <div>
          <dt className="text-text-tertiary">{t.fileSize}</dt>
          <dd className="font-medium text-text-primary" dir="ltr">{formatBytes(item.bytes.length)}</dd>
        </div>
        <div>
          <dt className="text-text-tertiary">{t.mime}</dt>
          <dd className="break-all font-mono text-[13px] text-text-primary" dir="ltr">{item.mime}</dd>
        </div>
      </dl>
      {item.declared && item.declared !== item.mime && !(item.declared === "image/jpg" && item.mime === "image/jpeg") && <p className="text-sm text-semantic-warning">{fmt(t.mimeMismatch, { declared: item.declared, real: item.mime })}</p>}
      <div className="flex flex-wrap items-end gap-3">
        <Button type="button" variant="primary" size="sm" className="gap-1.5" onClick={() => download(new Blob([item.bytes as BlobPart], { type: item.mime }), `${name}.${item.ext}`)}>
          <Download size={15} aria-hidden="true" />
          {fmt(t.downloadAs, { ext: item.ext.toUpperCase() })}
        </Button>
        {!failed && (
          <>
            <Select label={t.convertTo} size="sm" containerClassName="w-28" value={to} onChange={setTo} options={[{ value: "image/png", label: "PNG" }, { value: "image/jpeg", label: "JPG" }, { value: "image/webp", label: "WebP" }]} />
            {to !== "image/png" && (
              <div className="w-40">
                <Slider label={t.quality} value={quality} onChange={setQuality} min={10} max={100} showValue />
              </div>
            )}
            <Button type="button" variant="secondary" size="sm" className="gap-1.5" disabled={!dims} isLoading={busy} onClick={convert}>
              <Download size={15} aria-hidden="true" />
              {c.download}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

const SAMPLE =
  "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHdpZHRoPSIxMjAiIGhlaWdodD0iMTIwIiB2aWV3Qm94PSIwIDAgMTIwIDEyMCI+PHJlY3Qgd2lkdGg9IjEyMCIgaGVpZ2h0PSIxMjAiIHJ4PSIyNCIgZmlsbD0iIzRmNDZlNSIvPjxjaXJjbGUgY3g9IjYwIiBjeT0iNjAiIHI9IjI4IiBmaWxsPSIjZmZmIi8+PC9zdmc+";

export default function Base64ToImage({ t, c }: ToolProps) {
  const [input, setInput] = useState(SAMPLE);
  const file = useRef<HTMLInputElement>(null);
  const record = useRecordFiles({ accept: ".txt,.b64,.base64,.html,.css,.json,text/plain", restore: (fs) => void fs[0].text().then(setInput) });
  const { items, bad } = useMemo(() => extract(input), [input]);
  return (
    <div className="space-y-4">
      <div className="min-w-0">
        <PaneHeader label={t.input} htmlFor="b2i-in">
          <Button type="button" size="sm" variant="secondary" className="gap-1.5" onClick={() => file.current?.click()}>
            <FileText size={15} aria-hidden="true" />
            {t.openFile}
          </Button>
          <Button type="button" size="sm" variant="ghost" disabled={!input} onClick={() => setInput("")}>
            {c.clear}
          </Button>
        </PaneHeader>
        <input
          ref={file}
          type="file"
          hidden
          accept=".txt,.b64,.base64,.html,.css,.json,text/plain"
          onChange={async (e) => {
            const f = record(e.target.files)[0];
            if (f) setInput(await f.text());
            e.target.value = "";
          }}
        />
        <textarea id="b2i-in" className="code-field min-h-40 break-all" value={input} onChange={(e) => setInput(e.target.value)} spellCheck={false} dir="ltr" placeholder={t.placeholder} />
        <p className="mt-1 text-xs text-text-tertiary">{t.hint}</p>
      </div>
      {input.trim() && !items.length && <ErrorText msg={t.noImage} />}
      {items.length > 1 && (
        <Controls>
          <p className="text-sm text-text-secondary">{fmt(t.foundMany, { n: items.length })}</p>
        </Controls>
      )}
      {bad > 0 && items.length > 0 && <p className="text-sm text-semantic-warning">{fmt(t.skipped, { n: bad })}</p>}
      <div className="grid gap-4 lg:grid-cols-2">
        {items.slice(0, 50).map((it, i) => (
          <ImageCard key={i} item={it} index={i} t={t} c={c} />
        ))}
      </div>
    </div>
  );
}
