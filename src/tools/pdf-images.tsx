"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Download } from "@/components/icons";
import { Controls, ErrorText, FileDrop, Stat, Stats, baseName, download, fmt, formatBytes, type ToolProps } from "./kit";
import { pdfjs } from "./pdf";
import { CHECKER, EXT, ctx2d, encode, flatten, newCanvas, tick, type OutType } from "./_image-2/canvas";

type Found = { cv: HTMLCanvasElement; page: number; key: string };
type ImgData = { width: number; height: number; kind?: number; data?: Uint8ClampedArray | Uint8Array; bitmap?: ImageBitmap };

function toCanvasFromPdf(img: ImgData): HTMLCanvasElement | null {
  const { width: w, height: h } = img;
  if (!w || !h) return null;
  const cv = newCanvas(w, h);
  const x = ctx2d(cv);
  if (img.bitmap) {
    x.drawImage(img.bitmap, 0, 0);
    return cv;
  }
  const src = img.data;
  if (!src) return null;
  const out = x.createImageData(w, h);
  const d = out.data;
  if (img.kind === 3) d.set(src.subarray(0, d.length));
  else if (img.kind === 2) {
    for (let p = 0, s = 0; p < d.length; p += 4, s += 3) (d[p] = src[s]), (d[p + 1] = src[s + 1]), (d[p + 2] = src[s + 2]), (d[p + 3] = 255);
  } else if (img.kind === 1) {
    const rowBytes = (w + 7) >> 3;
    for (let y = 0; y < h; y++)
      for (let xx = 0; xx < w; xx++) {
        const bit = (src[y * rowBytes + (xx >> 3)] >> (7 - (xx & 7))) & 1;
        const p = (y * w + xx) * 4;
        d[p] = d[p + 1] = d[p + 2] = bit ? 255 : 0;
        d[p + 3] = 255;
      }
  } else return null;
  x.putImageData(out, 0, 0);
  return cv;
}

function Thumb({ cv }: { cv: HTMLCanvasElement }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const v = ref.current!;
    const s = Math.min(1, 320 / Math.max(cv.width, cv.height));
    v.width = Math.max(1, Math.round(cv.width * s));
    v.height = Math.max(1, Math.round(cv.height * s));
    ctx2d(v).drawImage(cv, 0, 0, v.width, v.height);
  }, [cv]);
  return <canvas ref={ref} className="block h-auto max-h-48 w-full object-contain" style={CHECKER} />;
}

export default function PdfImages({ t, c }: ToolProps) {
  const [file, setFile] = useState<File | null>(null);
  const [found, setFound] = useState<Found[] | null>(null);
  const [pages, setPages] = useState(0);
  const [progress, setProgress] = useState<string | null>(null);
  const [minSize, setMinSize] = useState<number | null>(32);
  const [type, setType] = useState<OutType>("image/png");
  const [zipping, setZipping] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function open(f?: File) {
    if (!f) return;
    setFile(f);
    setFound(null);
    setErr(null);
    try {
      const lib = await pdfjs();
      const doc = await lib.getDocument({ data: new Uint8Array(await f.arrayBuffer()), isEvalSupported: false }).promise;
      setPages(doc.numPages);
      const out: Found[] = [];
      const seen = new Set<string>();
      const ops = lib.OPS as Record<string, number>;
      const wanted = new Set([ops.paintImageXObject, ops.paintInlineImageXObject, ops.paintImageXObjectRepeat]);
      for (let p = 1; p <= doc.numPages; p++) {
        setProgress(fmt(t.scanning, { p, n: doc.numPages }));
        const page = await doc.getPage(p);
        const list = await page.getOperatorList();
        for (let i = 0; i < list.fnArray.length; i++) {
          if (!wanted.has(list.fnArray[i])) continue;
          const arg = list.argsArray[i][0];
          let img: ImgData | null = null;
          let key = "";
          if (typeof arg === "string") {
            key = arg.startsWith("g_") ? arg : `${p}:${arg}`;
            if (seen.has(key)) continue;
            const store = arg.startsWith("g_") ? page.commonObjs : page.objs;
            img = await new Promise<ImgData | null>((res) => {
              const timer = setTimeout(() => res(null), 4000);
              try {
                store.get(arg, (v: ImgData) => (clearTimeout(timer), res(v)));
              } catch {
                clearTimeout(timer);
                res(null);
              }
            });
          } else {
            img = arg as ImgData;
            key = `${p}:inline:${i}`;
          }
          seen.add(key);
          if (!img) continue;
          const cv = toCanvasFromPdf(img);
          if (cv) out.push({ cv, page: p, key });
        }
        page.cleanup();
        await tick();
      }
      await doc.destroy();
      setFound(out);
    } catch (e) {
      setErr(e instanceof Error && /password/i.test(e.message + e.name) ? t.encrypted : t.badPdf);
    }
    setProgress(null);
  }

  const shown = (found ?? []).filter((f) => Math.min(f.cv.width, f.cv.height) >= (minSize ?? 0));
  const base = baseName(file?.name ?? "pdf");
  const name = (f: Found, i: number) => `${base}-p${f.page}-${String(i + 1).padStart(3, "0")}.${EXT[type]}`;
  const enc = (cv: HTMLCanvasElement) => encode(type === "image/jpeg" ? flatten(cv, "#ffffff") : cv, type, 0.92);

  async function all() {
    setZipping(true);
    try {
      const JSZip = (await import("jszip")).default;
      const zip = new JSZip();
      for (let i = 0; i < shown.length; i++) {
        zip.file(name(shown[i], i), await enc(shown[i].cv));
        await tick();
      }
      download(await zip.generateAsync({ type: "blob" }), `${base}-images.zip`);
    } catch {
      setErr(c.error);
    }
    setZipping(false);
  }

  return (
    <div className="space-y-4">
      <FileDrop c={c} accept="application/pdf,.pdf" onFiles={(f) => open(f[0])} compact={!!found} hint={file ? `${file.name} · ${formatBytes(file.size)}` : `${c.orBrowse} · PDF`} />
      {progress && <p className="text-sm text-text-secondary tabular-nums">{progress}</p>}
      <ErrorText msg={err} />
      {found && (
        <>
          <Stats>
            <Stat label={t.pages} value={pages} />
            <Stat label={t.imagesFound} value={found.length} />
            <Stat label={t.shown} value={shown.length} />
          </Stats>
          <Controls>
            <div className="w-44">
              <NumberField label={t.minSize} value={minSize} onChange={setMinSize} min={0} max={4000} suffix="px" />
            </div>
            <Select
              label={t.format}
              value={type}
              onChange={(v) => setType(v as OutType)}
              containerClassName="w-32"
              options={[
                { value: "image/png", label: "PNG" },
                { value: "image/jpeg", label: "JPG" },
                { value: "image/webp", label: "WebP" },
              ]}
            />
            <Button variant="primary" className="ms-auto gap-1.5" isLoading={zipping} disabled={!shown.length} onClick={all}>
              <Download size={15} aria-hidden="true" />
              {`${c.downloadAll} .zip`}
            </Button>
          </Controls>
          {!shown.length && <p className="text-sm text-text-secondary">{t.none}</p>}
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {shown.map((f, i) => (
              <li key={f.key} className="rounded-2xl border border-border bg-surface-card p-2 shadow-xs">
                <Thumb cv={f.cv} />
                <div className="mt-2 flex items-center justify-between gap-2 text-xs text-text-secondary tabular-nums">
                  <span dir="ltr">
                    {fmt(t.pageN, { p: f.page })} · {f.cv.width}×{f.cv.height}
                  </span>
                  <IconButton label={c.download} size="sm" variant="secondary" onClick={async () => download(await enc(f.cv), name(f, i))}>
                    <Download aria-hidden="true" />
                  </IconButton>
                </div>
              </li>
            ))}
          </ul>
          <p className="text-xs text-text-tertiary">{t.limit}</p>
        </>
      )}
    </div>
  );
}
