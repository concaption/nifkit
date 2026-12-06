"use client";
import { useEffect, useRef, useState } from "react";
import { Download } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Slider } from "@/components/ui/Slider";
import { Controls, ErrorText, MoreOptions, Presets, Segmented, baseName, download, fmt, formatBytes, usePresets, type ToolProps } from "./kit";
import { canvasBlob, nextFrame, openPdfjs, renderPage, tryRanges } from "./_pdf/core";
import { zipFiles } from "./_pdf/ops";
import { PdfInput, usePdfFile } from "./_pdf/PdfFile";

type Page = { n: number; url: string; blob: Blob };

export default function PdfToJpg({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const [scale, setScale] = useState("2");
  const [type, setType] = useState("image/jpeg");
  const [q, setQ] = useState(90);
  const [range, setRange] = useState("");
  const [pages, setPages] = useState<Page[]>([]);
  const [progress, setProgress] = useState("");
  const [err, setErr] = useState("");
  const urls = useRef<string[]>([]);
  const clear = () => {
    urls.current.forEach((u) => URL.revokeObjectURL(u));
    urls.current = [];
    setPages([]);
  };
  useEffect(() => clear, []);
  const presets = usePresets(
    [
      { id: "screen", label: t.pScreen, hint: t.pScreenHint, values: { type: "image/jpeg", scale: "2", q: 85 } },
      { id: "print", label: t.pPrint, hint: t.pPrintHint, values: { type: "image/jpeg", scale: "4", q: 95 } },
      { id: "thumbnails", label: t.pThumbs, hint: t.pThumbsHint, values: { type: "image/jpeg", scale: "1", q: 75 } },
    ],
    { type: [type, setType], scale: [scale, setScale], q: [q, setQ] },
    { onPick: () => clear() },
  );
  useEffect(clear, [pdf.version]);

  const idx = tryRanges(range, pdf.pages);
  const run = async () => {
    if (!pdf.bytes || !idx) return;
    clear();
    setErr("");
    try {
      const doc = await openPdfjs(pdf.bytes);
      const out: Page[] = [];
      for (const [k, i] of idx.entries()) {
        setProgress(`${k + 1} / ${idx.length}`);
        const cv = await renderPage(doc, i + 1, +scale);
        const blob = await canvasBlob(cv, type, q / 100);
        const url = URL.createObjectURL(blob);
        urls.current.push(url);
        out.push({ n: i + 1, blob, url });
        setPages([...out]);
        await nextFrame();
      }
      doc.destroy();
    } catch {
      setErr(t.failed);
    }
    setProgress("");
  };
  // Convert with the defaults as soon as the file is ready.
  const runRef = useRef(run);
  runRef.current = run;
  useEffect(() => {
    if (pdf.ready) runRef.current();
  }, [pdf.version, pdf.ready]);
  const ext = type === "image/png" ? "png" : type === "image/webp" ? "webp" : "jpg";
  const nameOf = (p: Page) => `${baseName(pdf.file?.name ?? "page")}-${p.n}.${ext}`;
  const all = async () => {
    if (pages.length === 1) return download(pages[0].blob, nameOf(pages[0]));
    download(await zipFiles(pages.map((p) => ({ name: nameOf(p), data: p.blob }))), `${baseName(pdf.file?.name ?? "pages")}-images.zip`);
  };
  return (
    <div className="space-y-4">
      <Presets ctl={presets} c={c} />
      <PdfInput pdf={pdf} t={t} c={c} />
      {pdf.ready && (
        <Controls>
          <Segmented showLabel label={t.format} value={type} onChange={(v) => (setType(v), clear())} options={[{ value: "image/jpeg", label: "JPG" }, { value: "image/png", label: "PNG" }, { value: "image/webp", label: "WebP" }]} />
          <Segmented showLabel label={t.quality} value={scale} onChange={(v) => (setScale(v), clear())} options={[1, 2, 3, 4].map((s) => ({ value: String(s), label: `${72 * s} DPI` }))} />
          <Button size="lg" variant={pages.length ? "secondary" : "primary"} className="ms-auto" isLoading={!!progress} disabled={!idx} onClick={run}>
            {t.convert}
          </Button>
          <MoreOptions c={c} className="w-full">
            {type !== "image/png" && (
              <div className="w-56">
                <Slider label={t.imageQuality} value={q} onChange={(v) => (setQ(v), clear())} min={40} max={100} showValue formatValue={(v) => `${v}%`} thumbLabel={t.imageQuality} />
              </div>
            )}
            <div className="w-44">
              <Input label={t.pagesLabel} placeholder={t.allPages} dir="ltr" className="font-mono" value={range} onChange={(e) => (setRange(e.target.value), clear())} error={idx ? undefined : t.badRange} />
            </div>
          </MoreOptions>
        </Controls>
      )}
      {progress && (
        <p className="text-sm text-text-secondary tabular-nums">
          {c.processing} {progress}
        </p>
      )}
      <ErrorText msg={err} />
      {pages.length > 0 && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm text-text-secondary tabular-nums" aria-live="polite">
              {fmt(t.imagesReady, { n: pages.length })} · {formatBytes(pages.reduce((a, p) => a + p.blob.size, 0))}
            </span>
            <Button size="lg" className="gap-1.5" disabled={!!progress} onClick={all}>
              <Download size={16} aria-hidden="true" />
              {pages.length > 1 ? t.downloadZip : c.download}
            </Button>
          </div>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {pages.map((p) => (
              <li key={p.n}>
                <button type="button" onClick={() => download(p.blob, nameOf(p))} className="group w-full overflow-hidden rounded-xl border border-border bg-surface-card text-start shadow-xs transition-colors hover:border-brand-primary">
                  <span className="grid aspect-[3/4] place-items-center bg-surface-section p-2">
                    <img src={p.url} alt="" className="max-h-full max-w-full bg-white object-contain" />
                  </span>
                  <span className="flex items-center justify-between gap-2 border-t border-border px-2 py-1.5 text-xs text-text-secondary group-hover:text-brand-primary">
                    <span className="tabular-nums">{fmt(t.page, { n: p.n })}</span>
                    <span className="inline-flex items-center gap-1">
                      <Download size={13} aria-hidden="true" />
                      {formatBytes(p.blob.size)}
                    </span>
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
