"use client";
import { useEffect, useRef, useState } from "react";
import { Download } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Check, Controls, ErrorText, Stat, Stats, baseName, download, fmt, formatBytes, type ToolProps } from "./kit";
import { PdfInput, usePdfFile } from "./_pdf/PdfFile";
import { openPdfjs } from "./_pdf/core";
import { samplePdf } from "./_pdf/sample";
import { downloadZip } from "./_pdf-2/util";
import { listImages, type RawImage } from "./_pdf-5/core";
import { Note } from "./_pdf-5/ui";

type Item = { id: string; page: number; pages: number[]; w: number; h: number; blob: Blob; ext: string; url: string | null; how: "original" | "lossless" | "decoded"; note?: string };
type JsImg = { width: number; height: number; kind?: number; data?: Uint8ClampedArray | Uint8Array; bitmap?: ImageBitmap };

const pngOf = (cv: HTMLCanvasElement) => new Promise<Blob>((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("png"))), "image/png"));

function pixelsToCanvas(px: Uint8Array, w: number, h: number, ch: 1 | 3 | 4) {
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const ctx = cv.getContext("2d")!;
  const img = ctx.createImageData(w, h);
  const d = img.data;
  for (let p = 0, s = 0; p < d.length; p += 4, s += ch) {
    if (ch === 1) d[p] = d[p + 1] = d[p + 2] = px[s];
    else (d[p] = px[s]), (d[p + 1] = px[s + 1]), (d[p + 2] = px[s + 2]);
    d[p + 3] = ch === 4 ? px[s + 3] : 255;
  }
  ctx.putImageData(img, 0, 0);
  return cv;
}

function jsToCanvas(img: JsImg): HTMLCanvasElement | null {
  const { width: w, height: h } = img;
  if (!w || !h) return null;
  if (img.bitmap) {
    const cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    cv.getContext("2d")!.drawImage(img.bitmap, 0, 0);
    return cv;
  }
  const src = img.data;
  if (!src) return null;
  if (img.kind === 3) return pixelsToCanvas(src as Uint8Array, w, h, 4);
  if (img.kind === 2) return pixelsToCanvas(src as Uint8Array, w, h, 3);
  if (img.kind === 1) {
    const row = (w + 7) >> 3;
    const g = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) g[y * w + x] = (src[y * row + (x >> 3)] >> (7 - (x & 7))) & 1 ? 255 : 0;
    return pixelsToCanvas(g, w, h, 1);
  }
  return null;
}

/** pdf.js pass: decoded images (with masks applied) for one page. */
async function pdfjsImages(doc: Awaited<ReturnType<typeof openPdfjs>>, n: number) {
  const lib = await import("pdfjs-dist");
  const page = await doc.getPage(n);
  const list = await page.getOperatorList();
  const ops = lib.OPS as Record<string, number>;
  const wanted = new Set([ops.paintImageXObject, ops.paintInlineImageXObject, ops.paintImageXObjectRepeat]);
  const out: { cv: HTMLCanvasElement; w: number; h: number }[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < list.fnArray.length; i++) {
    if (!wanted.has(list.fnArray[i])) continue;
    const arg = list.argsArray[i][0];
    let img: JsImg | null = null;
    if (typeof arg === "string") {
      if (seen.has(arg)) continue;
      seen.add(arg);
      const store = arg.startsWith("g_") ? page.commonObjs : page.objs;
      img = await new Promise<JsImg | null>((res) => {
        const timer = setTimeout(() => res(null), 4000);
        try {
          store.get(arg, (v: JsImg) => (clearTimeout(timer), res(v)));
        } catch {
          clearTimeout(timer);
          res(null);
        }
      });
    } else img = arg as JsImg;
    const cv = img && jsToCanvas(img);
    if (cv) out.push({ cv, w: cv.width, h: cv.height });
  }
  page.cleanup();
  return out;
}

export default function ExtractPdfImages({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const [items, setItems] = useState<Item[]>([]);
  const [skipped, setSkipped] = useState(0);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState("");
  const [err, setErr] = useState("");
  const [minSide, setMinSide] = useState<number | null>(32);
  const [preferPng, setPreferPng] = useState(false);
  const urls = useRef<string[]>([]);
  const runId = useRef(0);

  const clear = () => {
    urls.current.forEach((u) => URL.revokeObjectURL(u));
    urls.current = [];
    setItems([]);
    setSkipped(0);
  };
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  useEffect(() => {
    clear();
    if (!pdf.bytes) return;
    const id = ++runId.current;
    (async () => {
      setBusy(true);
      setErr("");
      try {
        const { images } = await listImages(pdf.bytes!);
        const done: Item[] = [];
        const push = (it: Omit<Item, "url">) => {
          const url = it.ext === "jp2" ? null : URL.createObjectURL(it.blob);
          if (url) urls.current.push(url);
          done.push({ ...it, url });
        };
        const later: RawImage[] = [];
        for (let k = 0; k < images.length; k++) {
          if (id !== runId.current) return;
          const im = images[k];
          setProgress(fmt(t.reading, { n: k + 1, total: images.length }));
          if (im.raw && im.ext && !(preferPng && im.ext === "jpg")) {
            push({ id: im.key, page: im.pages[0], pages: im.pages, w: im.w, h: im.h, blob: new Blob([im.raw as BlobPart], { type: im.ext === "jpg" ? "image/jpeg" : "image/jp2" }), ext: im.ext, how: "original", note: im.smask ? t.maskNote : undefined });
          } else if (im.pixels && im.channels && !im.smask) {
            push({ id: im.key, page: im.pages[0], pages: im.pages, w: im.w, h: im.h, blob: await pngOf(pixelsToCanvas(im.pixels, im.w, im.h, im.channels)), ext: "png", how: "lossless" });
          } else later.push(im);
          if (k % 5 === 4) await new Promise((r) => setTimeout(r, 0));
        }
        // Everything else (CMYK, indexed, 1-bit, masked, JBIG2, CCITT...): let pdf.js decode it.
        let miss = 0;
        if (later.length) {
          const doc = await openPdfjs(pdf.bytes!);
          const byPage = new Map<number, RawImage[]>();
          for (const im of later) byPage.set(im.pages[0], [...(byPage.get(im.pages[0]) ?? []), im]);
          let p = 0;
          for (const [n, list] of byPage) {
            if (id !== runId.current) return;
            setProgress(fmt(t.decoding, { n: ++p, total: byPage.size }));
            const decoded = await pdfjsImages(doc, n);
            for (const im of list) {
              const j = decoded.findIndex((d) => d.w === im.w && d.h === im.h);
              if (j < 0) {
                miss++;
                continue;
              }
              const [d] = decoded.splice(j, 1);
              push({ id: im.key, page: n, pages: im.pages, w: im.w, h: im.h, blob: await pngOf(d.cv), ext: "png", how: "decoded", note: `${im.cs || im.filter}` });
            }
          }
          await doc.destroy();
        }
        if (id !== runId.current) return;
        done.sort((a, b) => a.page - b.page);
        setItems(done);
        setSkipped(miss);
      } catch {
        if (id === runId.current) setErr(t.failed);
      } finally {
        if (id === runId.current) {
          setBusy(false);
          setProgress("");
        }
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdf.bytes, preferPng]);

  const shown = items.filter((i) => Math.min(i.w, i.h) >= (minSide ?? 0));
  const base = baseName(pdf.file?.name ?? "pdf");
  const name = (it: Item, k: number) => `${base}-p${it.page}-${String(k + 1).padStart(3, "0")}.${it.ext}`;
  const total = shown.reduce((s, i) => s + i.blob.size, 0);
  const howLabel = { original: t.original, lossless: t.lossless, decoded: t.decoded };

  return (
    <div className="space-y-4">
      <PdfInput pdf={pdf} t={t} c={c} sample={async () => [await samplePdf({ pages: 3, photo: true, title: "Photo report" })]} />
      {pdf.ready && (
        <Controls>
          <div className="w-40">
            <NumberField label={t.minSide} value={minSide} onChange={setMinSide} min={0} max={4000} step={8} suffix="px" />
          </div>
          <Check label={t.preferPng} v={preferPng} set={setPreferPng} />
        </Controls>
      )}
      {progress && (
        <p className="text-sm text-text-secondary" aria-live="polite">
          {progress}
        </p>
      )}
      <ErrorText msg={err} />
      {pdf.ready && !busy && !err && (
        <>
          <Stats>
            <Stat label={t.found} value={items.length} />
            <Stat label={t.shown} value={shown.length} />
            <Stat label={t.size} value={formatBytes(total)} />
          </Stats>
          {items.length === 0 && <Note>{t.none}</Note>}
          {skipped > 0 && <Note tone="warning">{fmt(t.skipped, { n: skipped })}</Note>}
          <Note>{t.howInfo}</Note>
        </>
      )}
      {shown.length > 0 && (
        <>
          <div className="flex justify-end">
            <Button
              size="lg"
              className="gap-1.5"
              onClick={() => (shown.length === 1 ? download(shown[0].blob, name(shown[0], 0)) : downloadZip(shown.map((it, k) => ({ name: name(it, k), data: it.blob })), `${base}-images.zip`))}
            >
              <Download size={16} aria-hidden="true" />
              {shown.length === 1 ? c.download : `${c.downloadAll} (ZIP)`}
            </Button>
          </div>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {shown.map((it, k) => (
              <li key={it.id}>
                <button type="button" onClick={() => download(it.blob, name(it, k))} className="group flex w-full flex-col overflow-hidden rounded-xl border border-border bg-surface-card text-start shadow-xs transition-colors hover:border-border-hover">
                  <span className="grid aspect-square w-full place-items-center bg-[repeating-conic-gradient(#e5e7eb_0_25%,#fff_0_50%)] bg-[length:16px_16px]">
                    {it.url ? <img src={it.url} alt={fmt(t.imageAlt, { n: k + 1, page: it.page })} className="max-h-full max-w-full object-contain" /> : <span className="text-xs font-medium text-text-secondary">JPEG 2000</span>}
                  </span>
                  <span className="flex items-start gap-1.5 px-2 py-1.5 text-xs text-text-secondary group-hover:text-text-primary">
                    <span className="min-w-0 flex-1">
                      <span className="block">
                        {fmt(t.pageN, { n: it.pages.join(", ") })} · <span dir="ltr">{it.w}×{it.h}</span>
                      </span>
                      <span className="block">
                        {it.ext.toUpperCase()} · {formatBytes(it.blob.size)} · {howLabel[it.how]}
                      </span>
                      {it.note && <span className="block text-text-tertiary">{it.note}</span>}
                    </span>
                    <Download size={14} aria-hidden="true" className="mt-0.5 shrink-0" />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
