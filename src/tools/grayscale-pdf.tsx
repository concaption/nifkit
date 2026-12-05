"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Slider } from "@/components/ui/Slider";
import { Controls, ErrorText, Segmented, Stat, Stats, baseName, fmt, type ToolProps } from "./kit";
import { PdfInput, usePdfFile } from "./_pdf/PdfFile";
import { samplePdf } from "./_pdf/sample";
import { open, save } from "./_pdf-5/core";
import { grayscaleVector, type GrayStats } from "./_pdf-5/content";
import { decodeJpeg, pixel, rasterize } from "./_pdf-5/raster";
import { Note, PdfResult, useJob } from "./_pdf-5/ui";

type Mode = "vector" | "image";

export default function GrayscalePdf({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const [mode, setMode] = useState<Mode>("vector");
  const [dpi, setDpi] = useState("150");
  const [quality, setQuality] = useState(85);
  const [progress, setProgress] = useState("");
  const job = useJob<{ bytes: Uint8Array; stats?: GrayStats }>([pdf.bytes, mode, dpi, quality]);

  const run = () =>
    job.run(async () => {
      try {
        if (mode === "vector") {
          const doc = await open(pdf.bytes!);
          const stats = await grayscaleVector(doc, decodeJpeg, (n, total) => setProgress(fmt(t.progress, { n, total })));
          return { bytes: await save(doc), stats };
        }
        const bytes = await rasterize(pdf.bytes!, { dpi: +dpi, quality: quality / 100, fn: pixel.gray, onProgress: (n, total) => setProgress(fmt(t.progress, { n, total })) });
        return { bytes };
      } finally {
        setProgress("");
      }
    }, t.failed);

  const s = job.res?.stats;
  const left = s ? s.leftImages + s.leftInline + s.leftShadings + s.leftPatterns + s.leftSpot : 0;
  return (
    <div className="space-y-4">
      <PdfInput pdf={pdf} t={t} c={c} sample={async () => [await samplePdf({ pages: 3, photo: true, title: "Colour brochure" })]} />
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
            {mode === "image" && (
              <>
                <Segmented showLabel label={t.resolution} value={dpi} onChange={setDpi} options={["100", "150", "200", "300"].map((v) => ({ value: v, label: `${v} DPI` }))} />
                <div className="min-w-48 flex-1">
                  <Slider label={t.quality} value={quality} onChange={setQuality} min={40} max={100} step={5} showValue formatValue={(v) => `${v}%`} thumbLabel={t.quality} />
                </div>
              </>
            )}
          </Controls>
          <Note>{mode === "vector" ? t.vectorInfo : t.imageInfo}</Note>
          <Button size="lg" isLoading={job.busy} onClick={run}>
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
      {s && (
        <div className="space-y-2">
          <Stats>
            <Stat label={t.colourOps} value={s.ops} />
            <Stat label={t.imagesConverted} value={s.images + s.indexed} />
            <Stat label={t.leftInColour} value={left} />
          </Stats>
          {left > 0 ? (
            <Note tone="warning">
              {fmt(t.leftDetail, { images: s.leftImages + s.leftInline, shadings: s.leftShadings, patterns: s.leftPatterns, spot: s.leftSpot })} {t.useImage}
            </Note>
          ) : (
            <Note>{t.allConverted}</Note>
          )}
        </div>
      )}
      <PdfResult c={c} t={t} bytes={job.res?.bytes ?? null} before={pdf.file?.size} filename={`${baseName(pdf.file?.name ?? "document")}-grayscale.pdf`} />
    </div>
  );
}
