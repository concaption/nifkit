"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Slider } from "@/components/ui/Slider";
import { Check, Controls, ErrorText, Segmented, baseName, fmt, type ToolProps } from "./kit";
import { PdfInput, usePdfFile } from "./_pdf/PdfFile";
import { usePdfjs, useThumbs } from "./_pdf/pages";
import { samplePdf } from "./_pdf/sample";
import { splitHalves } from "./_pdf-5/core";
import { Note, PdfResult, RangeField, useJob, useRange } from "./_pdf-5/ui";

type Dir = "vertical" | "horizontal";

export default function SplitPdfPagesInHalf({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const { doc } = usePdfjs(pdf.bytes);
  const thumbs = useThumbs(doc, 200);
  const [dir, setDir] = useState<Dir>("vertical");
  const [ratio, setRatio] = useState(50);
  const [reverse, setReverse] = useState(false);
  const [skipFirst, setSkipFirst] = useState(false);
  const [skipLast, setSkipLast] = useState(false);
  const range = useRange(pdf.pages);
  const job = useJob<{ bytes: Uint8Array; split: number; pages: number }>([pdf.bytes, dir, ratio, reverse, skipFirst, skipLast, range.text]);

  const run = () =>
    job.run(async () => splitHalves(pdf.bytes!, { dir, ratio: ratio / 100, reverse, pages: range.all ? null : range.pages, skipFirst, skipLast }), t.failed);

  const first = dir === "vertical" ? (reverse ? t.right : t.left) : reverse ? t.bottom : t.top;
  return (
    <div className="space-y-4">
      <PdfInput pdf={pdf} t={t} c={c} sample={async () => [await samplePdf({ pages: 3, size: [841.89, 595.28], title: "Scanned spreads", file: "spreads.pdf" })]} />
      {pdf.ready && (
        <>
          <Controls>
            <Segmented
              showLabel
              label={t.direction}
              value={dir}
              onChange={setDir}
              options={[
                { value: "vertical", label: t.vertical },
                { value: "horizontal", label: t.horizontal },
              ]}
            />
            <div className="min-w-48 flex-1">
              <Slider label={t.cutAt} value={ratio} onChange={setRatio} min={10} max={90} step={1} showValue formatValue={(v) => `${v}%`} thumbLabel={t.cutAt} />
            </div>
            <RangeField r={range} t={t} total={pdf.pages} label={t.pagesToSplit} />
            <div className="flex w-full flex-wrap gap-x-6 gap-y-2">
              <Check label={dir === "vertical" ? t.rightFirst : t.bottomFirst} v={reverse} set={setReverse} />
              <Check label={t.skipFirst} v={skipFirst} set={setSkipFirst} />
              <Check label={t.skipLast} v={skipLast} set={setSkipLast} />
            </div>
          </Controls>
          <Note>{fmt(t.howOrder, { first })}</Note>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            {Array.from({ length: Math.min(pdf.pages, 6) }, (_, i) => {
              const off = (skipFirst && i === 0) || (skipLast && i === pdf.pages - 1) || (!range.all && !(range.pages ?? []).includes(i));
              return (
                <li key={i} className="flex flex-col items-center gap-1 rounded-xl border border-border bg-surface-section p-2">
                  <div className="relative" dir="ltr">
                    {thumbs[i] ? <img src={thumbs[i]} alt="" className="max-h-40 bg-white shadow-xs" /> : <span className="block h-32 w-24 animate-pulse rounded-sm bg-surface-elevated" />}
                    {thumbs[i] && !off && (
                      <span
                        aria-hidden="true"
                        className="absolute border-brand-primary"
                        style={dir === "vertical" ? { insetBlock: 0, insetInlineStart: `${ratio}%`, borderInlineStartWidth: 2, borderStyle: "dashed" } : { insetInline: 0, top: `${ratio}%`, borderTopWidth: 2, borderStyle: "dashed" }}
                      />
                    )}
                  </div>
                  <span className="text-xs tabular-nums text-text-secondary">{fmt(t.page, { n: i + 1 })}</span>
                </li>
              );
            })}
          </ul>
          <Button size="lg" isLoading={job.busy} disabled={range.bad} onClick={run}>
            {t.run}
          </Button>
        </>
      )}
      <ErrorText msg={job.err} />
      <PdfResult c={c} t={t} bytes={job.res?.bytes ?? null} filename={`${baseName(pdf.file?.name ?? "document")}-split.pdf`} extra={job.res ? fmt(t.result, { split: job.res.split, n: job.res.pages }) : undefined} />
    </div>
  );
}
