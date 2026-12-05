"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Check, Controls, ErrorText, Stat, Stats, baseName, fmt, type ToolProps } from "./kit";
import { PdfInput, usePdfFile } from "./_pdf/PdfFile";
import { samplePdf } from "./_pdf/sample";
import { annotSummary, removeAnnots, type AnnotSummary } from "./_pdf-5/core";
import { Note, PdfResult, RangeField, useJob, useRange } from "./_pdf-5/ui";

export default function RemovePdfAnnotations({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const [sum, setSum] = useState<AnnotSummary | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const range = useRange(pdf.pages);
  const job = useJob<{ bytes: Uint8Array; removed: number; removedByType: Record<string, number> }>([pdf.bytes, picked, range.text]);

  useEffect(() => {
    setSum(null);
    if (!pdf.bytes) return;
    annotSummary(pdf.bytes)
      .then((s) => {
        setSum(s);
        // Everything except form fields by default.
        setPicked(new Set(Object.keys(s.byType).filter((k) => k !== "Widget")));
      })
      .catch(() => setSum({ byType: {}, perPage: [], total: 0 }));
  }, [pdf.bytes]);

  const types = sum ? Object.entries(sum.byType).sort((a, b) => b[1] - a[1]) : [];
  const toggle = (k: string, on: boolean) => {
    const n = new Set(picked);
    if (on) n.add(k);
    else n.delete(k);
    setPicked(n);
  };
  const keepForms = !picked.has("Widget");
  const hasWidgets = !!sum?.byType.Widget;
  const name = (k: string) => t[`type${k}`] ?? k;

  return (
    <div className="space-y-4">
      <PdfInput pdf={pdf} t={t} c={c} sample={async () => [await samplePdf({ pages: 3, comments: true, form: true, title: "Reviewed draft" })]} />
      {pdf.ready && sum && (
        <>
          <Stats>
            <Stat label={t.total} value={sum.total} />
            <Stat label={t.kinds} value={types.length} />
            <Stat label={t.pagesWith} value={sum.perPage.filter(Boolean).length} />
          </Stats>
          {sum.total === 0 ? (
            <Note>{t.none}</Note>
          ) : (
            <>
              <Controls>
                <div className="w-full space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="label mb-0">{t.removeTypes}</span>
                    <Button size="sm" variant="secondary" onClick={() => setPicked(new Set(types.map(([k]) => k).filter((k) => k !== "Widget" || !keepForms)))}>
                      {t.selectAll}
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setPicked(new Set())}>
                      {t.selectNone}
                    </Button>
                  </div>
                  <div className="grid gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
                    {types.map(([k, n]) => (
                      <Check key={k} label={`${name(k)} (${n})`} v={picked.has(k)} set={(on) => toggle(k, on)} />
                    ))}
                  </div>
                </div>
                {hasWidgets && (
                  <div className="w-full">
                    <Check label={t.keepForms} v={keepForms} set={(on) => toggle("Widget", !on)} />
                  </div>
                )}
                <RangeField r={range} t={t} total={pdf.pages} />
              </Controls>
              <Note>{t.popupNote}</Note>
              <Button size="lg" isLoading={job.busy} disabled={!picked.size || range.bad} onClick={() => job.run(() => removeAnnots(pdf.bytes!, { types: [...picked], pages: range.all ? null : range.pages }), t.failed)}>
                {t.run}
              </Button>
            </>
          )}
        </>
      )}
      <ErrorText msg={job.err} />
      <PdfResult
        c={c}
        t={t}
        bytes={job.res?.bytes ?? null}
        before={pdf.file?.size}
        filename={`${baseName(pdf.file?.name ?? "document")}-clean.pdf`}
        extra={job.res ? fmt(t.removed, { n: job.res.removed }) : undefined}
      />
    </div>
  );
}
