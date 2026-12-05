"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Slider } from "@/components/ui/Slider";
import { Check, Controls, ErrorText, Segmented, baseName, fmt, type ToolProps } from "./kit";
import { PdfInput, usePdfFile } from "./_pdf/PdfFile";
import { samplePdf } from "./_pdf/sample";
import { invertVector } from "./_pdf-5/core";
import { pixel, rasterize } from "./_pdf-5/raster";
import { Note, PdfResult, RangeField, useJob, useRange } from "./_pdf-5/ui";

type Mode = "vector" | "image";

export default function InvertPdfColors({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const [mode, setMode] = useState<Mode>("vector");
  const [softness, setSoftness] = useState(10);
  const [keepHue, setKeepHue] = useState(true);
  const [dpi, setDpi] = useState("150");
  const [progress, setProgress] = useState("");
  const range = useRange(pdf.pages);
  const job = useJob<Uint8Array>([pdf.bytes, mode, softness, keepHue, dpi, range.text]);

  const run = () =>
    job.run(async () => {
      try {
        const pages = range.all ? null : range.pages;
        if (mode === "vector") return (await invertVector(pdf.bytes!, { strength: 1 - softness / 100, keepHue, pages })).bytes;
        return await rasterize(pdf.bytes!, {
          dpi: +dpi,
          quality: 0.85,
          fn: pixel.invert(Math.round((softness / 100) * 255), keepHue),
          only: pages ? new Set(pages) : null,
          onProgress: (n, total) => setProgress(fmt(t.progress, { n, total })),
        });
      } finally {
        setProgress("");
      }
    }, t.failed);

  return (
    <div className="space-y-4">
      <PdfInput pdf={pdf} t={t} c={c} sample={async () => [await samplePdf({ pages: 3, photo: true, title: "Reading notes" })]} />
      {pdf.ready && (
        <>
          <Controls>
            <Segmented
              showLabel
              label={t.method}
              value={mode}
              onChange={setMode}
              options={[
                { value: "vector", label: t.vector },
                { value: "image", label: t.image },
              ]}
            />
            <div className="min-w-48 flex-1">
              <Slider label={t.softness} value={softness} onChange={setSoftness} min={0} max={40} step={1} showValue formatValue={(v) => `${v}%`} thumbLabel={t.softness} />
            </div>
            {mode === "image" && <Segmented showLabel label={t.resolution} value={dpi} onChange={setDpi} options={["100", "150", "200", "300"].map((v) => ({ value: v, label: `${v} DPI` }))} />}
            <RangeField r={range} t={t} total={pdf.pages} />
            <div className="w-full">
              <Check label={t.keepHue} v={keepHue} set={setKeepHue} />
            </div>
          </Controls>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm text-text-secondary">{t.swatch}</span>
            <span className="inline-flex overflow-hidden rounded-lg border border-border text-xs" dir="ltr">
              <span className="px-3 py-1.5" style={{ background: `rgb(${Array(3).fill(Math.round((softness / 100) * 255)).join(",")})`, color: `rgb(${Array(3).fill(255 - Math.round((softness / 100) * 255)).join(",")})` }}>
                Aa
              </span>
            </span>
          </div>
          <Note>{mode === "vector" ? t.vectorInfo : t.imageInfo}</Note>
          <Button size="lg" isLoading={job.busy} disabled={range.bad} onClick={run}>
            {t.run}
          </Button>
          {progress && (
            <p className="text-sm text-text-secondary" aria-live="polite">
              {progress}
            </p>
          )}
        </>
      )}
      <ErrorText msg={job.err} />
      <PdfResult c={c} t={t} bytes={job.res} filename={`${baseName(pdf.file?.name ?? "document")}-dark.pdf`} />
    </div>
  );
}
