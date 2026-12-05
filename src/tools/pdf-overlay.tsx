"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Controls, ErrorText, Field, Segmented, baseName, fmt, type ToolProps } from "./kit";
import { PdfInput, usePdfFile } from "./_pdf/PdfFile";
import { samplePdf } from "./_pdf/sample";
import { overlay, type OverlayOpts } from "./_pdf-5/core";
import { Note, PdfResult, RangeField, useJob, useRange } from "./_pdf-5/ui";

/** A one-page letterhead: coloured band at the top and a footer line, made with pdf-lib. */
async function sampleLetterhead() {
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
  const d = await PDFDocument.create();
  const font = await d.embedFont(StandardFonts.HelveticaBold);
  const small = await d.embedFont(StandardFonts.Helvetica);
  const p = d.addPage([595.28, 841.89]);
  p.drawRectangle({ x: 0, y: 781.89, width: 595.28, height: 60, color: rgb(0.13, 0.33, 0.62) });
  p.drawText("Northwind Studio", { x: 40, y: 805, size: 20, font, color: rgb(1, 1, 1) });
  p.drawLine({ start: { x: 40, y: 50 }, end: { x: 555, y: 50 }, thickness: 0.8, color: rgb(0.13, 0.33, 0.62) });
  p.drawText("12 Harbour Road, Bristol  ·  hello@northwind.example  ·  northwind.example", { x: 40, y: 34, size: 8, font: small, color: rgb(0.35, 0.35, 0.35) });
  return new File([(await d.save()) as BlobPart], "letterhead.pdf", { type: "application/pdf" });
}

export default function PdfOverlay({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const stamp = usePdfFile();
  const [where, setWhere] = useState<OverlayOpts["where"]>("under");
  const [pick, setPick] = useState<OverlayOpts["pick"]>("first");
  const [fit, setFit] = useState<OverlayOpts["fit"]>("stretch");
  const [opacity, setOpacity] = useState(100);
  const range = useRange(pdf.pages);
  const job = useJob<{ bytes: Uint8Array; done: number }>([pdf.bytes, stamp.bytes, where, pick, fit, opacity, range.text]);

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Field label={t.document}>
          <PdfInput
            pdf={pdf}
            t={t}
            c={c}
            sample={async () => {
              if (!stamp.file) sampleLetterhead().then((f) => stamp.pick(f));
              return [await samplePdf({ pages: 3, title: "Project letter" })];
            }}
          />
        </Field>
        <Field label={t.stampFile} hint={t.stampHint}>
          <PdfInput pdf={stamp} t={t} c={c} sample={async () => [await sampleLetterhead()]} />
        </Field>
      </div>
      <Controls>
        <Segmented
          showLabel
          label={t.position}
          value={where}
          onChange={setWhere}
          options={[
            { value: "under", label: t.under },
            { value: "over", label: t.over },
          ]}
        />
        <Select
          label={t.whichPage}
          value={pick}
          onChange={(v) => setPick(v as OverlayOpts["pick"])}
          containerClassName="w-64"
          options={[
            { value: "first", label: t.pickFirst },
            { value: "firstRest", label: t.pickFirstRest },
            { value: "cycle", label: t.pickCycle },
            { value: "same", label: t.pickSame },
          ]}
        />
        <Segmented
          showLabel
          label={t.fit}
          value={fit}
          onChange={setFit}
          options={[
            { value: "stretch", label: t.stretch },
            { value: "fit", label: t.fitKeep },
            { value: "original", label: t.original },
          ]}
        />
        <div className="min-w-48 flex-1">
          <Slider label={t.opacity} value={opacity} onChange={setOpacity} min={5} max={100} step={5} showValue formatValue={(v) => `${v}%`} thumbLabel={t.opacity} />
        </div>
        <RangeField r={range} t={t} total={pdf.pages} label={t.applyTo} />
      </Controls>
      {where === "under" && <Note>{t.underNote}</Note>}
      {pdf.ready && stamp.ready && (
        <Button size="lg" isLoading={job.busy} disabled={range.bad} onClick={() => job.run(() => overlay(pdf.bytes!, stamp.bytes!, { where, pick, fit, opacity: opacity / 100, pages: range.all ? null : range.pages }), t.failed)}>
          {t.run}
        </Button>
      )}
      <ErrorText msg={job.err} />
      <PdfResult c={c} t={t} bytes={job.res?.bytes ?? null} filename={`${baseName(pdf.file?.name ?? "document")}-overlay.pdf`} extra={job.res ? fmt(t.done, { n: job.res.done }) : undefined} />
    </div>
  );
}
