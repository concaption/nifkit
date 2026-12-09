"use client";
// PDF to JPG: every page (or the chosen ones) as JPG, PNG or WebP at 72-300 DPI. Converts as soon as a file
// loads and again whenever an option changes (short pause, newest run wins), so there is no Convert step.
// Click an image to download it, or download all as a ZIP.
import { useEffect, useRef, useState } from "react";
import { Download, ListChecks } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Slider } from "@/components/ui/Slider";
import { Controls, ErrorText, MoreOptions, Presets, Segmented, baseName, download, fmt, formatBytes, usePresets, type ToolProps } from "./kit";
import { canvasBlob, nextFrame, openPdfjs, renderPage, tryRanges } from "./_pdf/core";
import { zipFiles } from "./_pdf/ops";
import { PdfInput, usePdfFile } from "./_pdf/PdfFile";
import { PickPagesModal } from "./_pdf/PickPagesModal";

type Page = { n: number; url: string; blob: Blob; w: number; h: number };
const DPIS = ["72", "150", "200", "300"];

export default function PdfToJpg({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const [dpi, setDpi] = useState("150");
  const [type, setType] = useState("image/jpeg");
  const [q, setQ] = useState(90);
  const [range, setRange] = useState("");
  const [picking, setPicking] = useState(false);
  const [pages, setPages] = useState<Page[]>([]);
  const [progress, setProgress] = useState("");
  const [err, setErr] = useState("");
  const urls = useRef<string[]>([]);
  const runId = useRef(0);
  const drop = () => {
    urls.current.forEach((u) => URL.revokeObjectURL(u));
    urls.current = [];
  };
  useEffect(() => drop, []);
  const presets = usePresets(
    [
      { id: "screen", label: t.pScreen, hint: t.pScreenHint, values: { type: "image/jpeg", dpi: "150", q: 85 } },
      { id: "print", label: t.pPrint, hint: t.pPrintHint, values: { type: "image/jpeg", dpi: "300", q: 95 } },
      { id: "thumbnails", label: t.pThumbs, hint: t.pThumbsHint, values: { type: "image/jpeg", dpi: "72", q: 75 } },
    ],
    { type: [type, setType], dpi: [dpi, setDpi], q: [q, setQ] },
  );
  useEffect(() => setRange(""), [pdf.version]);

  const idx = tryRanges(range, pdf.pages);
  const key = `${pdf.version}|${pdf.ready}|${dpi}|${type}|${q}|${range}`;
  // Re-render whenever the file or an option changes; a newer run stops an older one between pages.
  useEffect(() => {
    if (!pdf.ready || !pdf.bytes || !idx) return;
    const id = ++runId.current;
    const bytes = pdf.bytes;
    const list = idx;
    const timer = setTimeout(async () => {
      setErr("");
      try {
        const doc = await openPdfjs(bytes);
        const out: Page[] = [];
        const made: string[] = [];
        for (const [k, i] of list.entries()) {
          if (id !== runId.current) break;
          setProgress(`${k + 1} / ${list.length}`);
          const cv = await renderPage(doc, i + 1, +dpi / 72);
          const blob = await canvasBlob(cv, type, q / 100);
          const url = URL.createObjectURL(blob);
          made.push(url);
          out.push({ n: i + 1, blob, url, w: cv.width, h: cv.height });
          if (id === runId.current && (k === 0 || k === list.length - 1 || k % 4 === 3)) {
            // Swap in the new images as they arrive; older ones stay until replaced.
            setPages((old) => [...out, ...old.filter((p) => !out.some((o) => o.n === p.n) && list.includes(p.n - 1))]);
          }
          await nextFrame();
        }
        doc.destroy();
        if (id === runId.current) {
          drop();
          urls.current = made;
          setPages(out);
          setProgress("");
        } else made.forEach((u) => URL.revokeObjectURL(u));
      } catch {
        if (id === runId.current) {
          setErr(t.failed);
          setProgress("");
        }
      }
    }, 250);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => {
    if (!pdf.ready) {
      runId.current++;
      drop();
      setPages([]);
      setProgress("");
    }
  }, [pdf.ready]);

  const ext = type === "image/png" ? "png" : type === "image/webp" ? "webp" : "jpg";
  const nameOf = (p: Page) => `${baseName(pdf.file?.name ?? "page")}-${p.n}.${ext}`;
  const sorted = [...pages].sort((a, b) => a.n - b.n);
  const all = async () => {
    if (sorted.length === 1) return download(sorted[0].blob, nameOf(sorted[0]));
    download(await zipFiles(sorted.map((p) => ({ name: nameOf(p), data: p.blob }))), `${baseName(pdf.file?.name ?? "pages")}-images.zip`);
  };
  const pickedLabel = range && idx ? fmt(t.pagesPicked, { n: idx.length, total: pdf.pages }) : t.allPages;

  return (
    <div className="space-y-4">
      <Presets ctl={presets} c={c} />
      <PdfInput pdf={pdf} t={t} c={c} />
      {pdf.ready && (
        <Controls>
          <Segmented showLabel label={t.format} value={type} onChange={setType} options={[{ value: "image/jpeg", label: "JPG" }, { value: "image/png", label: "PNG" }, { value: "image/webp", label: "WebP" }]} />
          <Segmented showLabel label={t.quality} value={dpi} onChange={setDpi} options={DPIS.map((d) => ({ value: d, label: `${d} DPI` }))} />
          {pdf.pages > 1 && (
            <div className="min-w-0">
              <span className="label">{t.pagesLabel}</span>
              <Button type="button" variant="secondary" className="h-[42px] gap-1.5" onClick={() => setPicking(true)}>
                <ListChecks size={16} aria-hidden="true" />
                {pickedLabel}
              </Button>
            </div>
          )}
          {type !== "image/png" && (
            <MoreOptions c={c} className="w-full">
              <div className="w-56">
                <Slider label={t.imageQuality} value={q} onChange={setQ} min={40} max={100} showValue formatValue={(v) => `${v}%`} thumbLabel={t.imageQuality} />
              </div>
            </MoreOptions>
          )}
        </Controls>
      )}
      <ErrorText msg={err} />
      {pdf.ready && (pages.length > 0 || progress) && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm text-text-secondary tabular-nums" aria-live="polite">
              {progress ? `${c.processing} ${progress}` : `${fmt(t.imagesReady, { n: sorted.length })} · ${formatBytes(sorted.reduce((a, p) => a + p.blob.size, 0))}`}
            </span>
            <Button size="lg" className="w-full gap-1.5 sm:w-auto" disabled={!!progress || !sorted.length} onClick={all}>
              <Download size={16} aria-hidden="true" />
              {sorted.length > 1 ? fmt(t.downloadN, { n: sorted.length }) : c.download}
            </Button>
          </div>
          <ul className={progress ? "grid grid-cols-2 gap-3 opacity-70 transition-opacity sm:grid-cols-3 lg:grid-cols-5" : "grid grid-cols-2 gap-3 transition-opacity sm:grid-cols-3 lg:grid-cols-5"}>
            {sorted.map((p) => (
              <li key={p.n}>
                <button type="button" onClick={() => download(p.blob, nameOf(p))} title={fmt(t.downloadPage, { n: p.n })} className="group w-full overflow-hidden rounded-xl border border-border bg-surface-card text-start shadow-xs transition-colors hover:border-brand-primary">
                  <span className="grid aspect-[3/4] place-items-center bg-surface-section p-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={p.url} alt={fmt(t.page, { n: p.n })} className="max-h-full max-w-full bg-white object-contain" />
                  </span>
                  <span className="flex items-center justify-between gap-2 border-t border-border px-2 py-1.5 text-xs text-text-secondary group-hover:text-brand-primary">
                    <span className="tabular-nums">{fmt(t.page, { n: p.n })}</span>
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Download size={13} aria-hidden="true" />
                      {formatBytes(p.blob.size)}
                    </span>
                  </span>
                  <span className="block px-2 pb-1.5 text-[11px] tabular-nums text-text-tertiary" dir="ltr">
                    {p.w} × {p.h} px
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {picking && pdf.bytes && <PickPagesModal bytes={pdf.bytes} total={pdf.pages} range={range} t={t} onClose={() => setPicking(false)} onSave={setRange} />}
    </div>
  );
}
