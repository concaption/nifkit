"use client";
// PDF pages -> images (PNG or WebP), shared by pdf-to-png and pdf-to-webp.
import { useEffect, useRef, useState } from "react";
import { Download } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Slider } from "@/components/ui/Slider";
import { cn } from "@/lib/utils";
import { Check, Controls, ErrorText, MoreOptions, Presets, Segmented, baseName, download, fmt, formatBytes, usePresets, type Common } from "../kit";
import { canvasToBlob } from "../image-batch";
import { parseRanges } from "../pdf";
import { PdfPicker, pickerText, usePdfFile } from "./file";
import { Progress } from "./ui";
import { downloadZip, openPdfjs, renderPage, yieldToUi } from "./util";

type Out = { n: number; blob: Blob; url: string; w: number; h: number };
const MAX_AREA = 16_777_216; // Safari's canvas limit

export function supportsType(type: string) {
  try {
    const cv = document.createElement("canvas");
    cv.width = cv.height = 1;
    return cv.toDataURL(type).startsWith(`data:${type}`);
  } catch {
    return false;
  }
}

export default function PageImages({ t, c, type, ext }: { t: Record<string, string>; c: Common; type: "image/png" | "image/webp"; ext: string }) {
  const pdf = usePdfFile();
  const [dpi, setDpi] = useState("150");
  const [quality, setQuality] = useState(85);
  const [transparent, setTransparent] = useState(false);
  const [range, setRange] = useState("");
  const [outs, setOuts] = useState<Out[]>([]);
  const [progress, setProgress] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [clamped, setClamped] = useState(false);
  const [supported, setSupported] = useState(true);

  useEffect(() => setSupported(supportsType(type)), [type]);
  // Use cases (?preset=print). Settings changes re-render on their own, so a preset just sets them.
  const presets = usePresets(
    [
      { id: "screen", label: t.pScreen, hint: t.pScreenHint, values: { dpi: "150", transparent: false } },
      { id: "print", label: t.pPrint, hint: t.pPrintHint, values: { dpi: "300", transparent: false } },
      { id: "thumbnails", label: t.pThumbs, hint: t.pThumbsHint, values: { dpi: "72", transparent: false } },
      ...(type === "image/png" ? [{ id: "transparent", label: t.pTransparent, hint: t.pTransparentHint, values: { dpi: "300", transparent: true } }] : []),
    ],
    { dpi: [dpi, setDpi], transparent: [transparent, setTransparent] },
  );
  const urls = useRef<string[]>([]);
  const clear = () => {
    urls.current.forEach((u) => URL.revokeObjectURL(u));
    urls.current = [];
    setOuts([]);
  };
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);
  useEffect(clear, [pdf.bytes]);
  // Convert right away, and again (debounced) whenever a setting changes. A newer run supersedes an older one.
  const runRef = useRef<() => void>(() => {});
  const runId = useRef(0);
  useEffect(() => {
    if (!pdf.bytes || !supportsType(type)) return;
    const id = setTimeout(() => runRef.current(), outs.length || busy ? 400 : 0);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdf.bytes, type, dpi, quality, transparent, range]);

  const run = async () => {
    if (!pdf.bytes) return;
    setErr("");
    setClamped(false);
    let list: number[];
    try {
      list = range.trim() ? parseRanges(range, pdf.pages) : Array.from({ length: pdf.pages }, (_, i) => i);
      if (!list.length) throw new Error();
    } catch {
      setErr(t.badRange);
      return;
    }
    const id = ++runId.current;
    setBusy(true);
    clear();
    try {
      const doc = await openPdfjs(pdf.bytes);
      const done: Out[] = [];
      for (let k = 0; k < list.length && id === runId.current; k++) {
        const n = list[k] + 1;
        setProgress(fmt(t.rendering, { n: k + 1, total: list.length }));
        const page = await doc.getPage(n);
        const vp = page.getViewport({ scale: 1 });
        let scale = +dpi / 72;
        if (vp.width * vp.height * scale * scale > MAX_AREA) {
          scale = Math.sqrt(MAX_AREA / (vp.width * vp.height));
          setClamped(true);
        }
        const cv = await renderPage(doc, n, scale, transparent && type === "image/png" ? null : "#ffffff");
        const blob = await canvasToBlob(cv, type, quality / 100);
        const url = URL.createObjectURL(blob);
        urls.current.push(url);
        done.push({ n, blob, url, w: cv.width, h: cv.height });
        cv.width = cv.height = 0;
        if (id !== runId.current) break;
        setOuts([...done]);
        await yieldToUi();
      }
      await doc.destroy();
    } catch {
      if (id === runId.current) setErr(t.failed);
    } finally {
      if (id === runId.current) {
        setBusy(false);
        setProgress("");
      }
    }
  };

  runRef.current = run;
  const fname = (o: Out) => `${baseName(pdf.file?.name ?? "page")}-${String(o.n).padStart(String(pdf.pages).length, "0")}.${ext}`;
  const total = outs.reduce((s, o) => s + o.blob.size, 0);

  return (
    <div className="space-y-4">
      <Presets ctl={presets} c={c} />
      <PdfPicker c={c} pdf={pdf} tx={pickerText(t)} />
      {!supported && <ErrorText msg={t.unsupported} />}
      {pdf.bytes && (
        <Controls>
          <Segmented showLabel label={t.resolution} value={dpi} onChange={setDpi} options={["72", "150", "300", "600"].map((v) => ({ value: v, label: `${v} DPI` }))} />
          {busy && (
            <Button variant="secondary" size="sm" className="mb-1" onClick={() => (runId.current++, setBusy(false), setProgress(""))}>
              {t.stop}
            </Button>
          )}
          <MoreOptions c={c} className="w-full">
            {type === "image/webp" && (
              <div className="min-w-48 flex-1">
                <Slider label={t.quality} value={quality} onChange={setQuality} min={10} max={100} showValue formatValue={(v) => `${v}%`} thumbLabel={t.quality} />
              </div>
            )}
            {type === "image/png" && <Check label={t.transparent} v={transparent} set={setTransparent} />}
            <div className="w-48">
              <Input label={t.pagesRange} value={range} onChange={(e) => setRange(e.target.value)} placeholder={fmt(t.allPages, { n: pdf.pages })} dir="ltr" />
            </div>
          </MoreOptions>
        </Controls>
      )}
      <Progress text={progress} />
      <ErrorText msg={err} />
      {clamped && <p className="text-sm text-text-secondary">{t.clamped}</p>}
      {outs.length > 0 && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm text-text-secondary">{fmt(t.summary, { n: outs.length, size: formatBytes(total) })}</span>
            <Button
              variant="primary"
              size="lg"
              className="gap-1.5"
              disabled={busy}
              onClick={() =>
                outs.length === 1
                  ? download(outs[0].blob, fname(outs[0]))
                  : downloadZip(
                      outs.map((o) => ({ name: fname(o), data: o.blob })),
                      `${baseName(pdf.file?.name ?? "pages")}-${ext}.zip`,
                    )
              }
            >
              <Download size={16} aria-hidden="true" />
              {outs.length === 1 ? c.download : `${c.downloadAll} (ZIP)`}
            </Button>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {outs.map((o) => (
              <button key={o.n} type="button" onClick={() => download(o.blob, fname(o))} className="group overflow-hidden rounded-xl border border-border bg-surface-card text-start shadow-xs transition-colors hover:border-border-hover">
                <img
                  src={o.url}
                  alt={fmt(t.pageAlt, { n: o.n })}
                  className={cn("aspect-[3/4] w-full object-contain", transparent && type === "image/png" ? "bg-[repeating-conic-gradient(#e5e7eb_0_25%,#fff_0_50%)] bg-[length:16px_16px]" : "bg-surface-section")}
                />
                <span className="flex items-center gap-1.5 px-2 py-1.5 text-xs text-text-secondary group-hover:text-text-primary">
                  <span className="min-w-0 flex-1">
                    {fmt(t.pageN, { n: o.n })} ·{" "}
                    <span dir="ltr">
                      {o.w}×{o.h}
                    </span>{" "}
                    · {formatBytes(o.blob.size)}
                  </span>
                  <Download size={14} aria-hidden="true" className="shrink-0" />
                </span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
