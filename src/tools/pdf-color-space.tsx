"use client";
import { useMemo } from "react";
import { ErrorText, Stat, Stats, fmt, type ToolProps } from "./kit";
import { PdfPicker, pickerText, usePdfFile } from "./_pdf-2/file";
import { pageList } from "./_pdf-2/inspect";
import { AnnotTable, ImageTable, familyLabel } from "./_pdf-2/report";
import { DataTable, KeyValues, Progress, useAnalysis } from "./_pdf-2/ui";

export default function PdfColorSpace({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const { report: r, failed, busy } = useAnalysis(pdf);
  const counts = useMemo(() => {
    const m: Record<string, number> = {};
    for (const i of r?.images ?? []) m[i.family] = (m[i.family] ?? 0) + 1;
    return m;
  }, [r]);
  const rgbImages = (r?.images ?? []).filter((i) => i.family === "rgb" || (i.family === "indexed" && i.colorSpace.includes("RGB")));
  const cmyk = (r?.images ?? []).some((i) => i.family === "cmyk") || (r?.pageColorSpaces ?? []).some((p) => p.family === "cmyk");
  const lowRes = (r?.images ?? []).filter((i) => i.width && i.width < 300 && i.height < 300).length;
  return (
    <div className="space-y-4">
      <PdfPicker c={c} pdf={pdf} tx={pickerText(t)} />
      <Progress text={busy ? c.processing : ""} />
      <ErrorText msg={failed ? t.failed : ""} />
      {r && (
        <>
          <Stats>
            <Stat label={t.images} value={r.images.length} />
            <Stat label={t.fam_rgb} value={counts.rgb ?? 0} />
            <Stat label={t.fam_cmyk} value={counts.cmyk ?? 0} />
            <Stat label={t.fam_gray} value={(counts.gray ?? 0) + (counts.mask ?? 0)} />
            <Stat label={t.fam_spot} value={counts.spot ?? 0} />
            <Stat label={t.fam_indexed} value={counts.indexed ?? 0} />
            <Stat label={t.annotations} value={r.annotations.reduce((s, a) => s + a.count, 0)} />
            <Stat label={t.smallImages} value={lowRes} />
          </Stats>
          <div className="panel space-y-1 text-sm text-text-secondary">
            <p>{cmyk && rgbImages.length ? fmt(t.mixed, { n: rgbImages.length }) : cmyk ? t.printReady : r.images.length ? t.screenReady : t.vectorOnly}</p>
            {r.outputIntents.length > 0 && <p>{fmt(t.intent, { v: r.outputIntents.join("; ") })}</p>}
          </div>
          <h2 className="text-sm font-semibold text-text-primary">{t.imagesTitle}</h2>
          <ImageTable t={t} images={r.images} />
          <h2 className="text-sm font-semibold text-text-primary">{t.pageSpaces}</h2>
          {r.pageColorSpaces.length ? (
            <DataTable
              head={[t.colorSpace, t.kind, t.onPages]}
              rows={r.pageColorSpaces.map((p) => [
                p.label,
                familyLabel(t, p.family),
                <span key="p" dir="ltr">
                  {pageList(p.pages)}
                </span>,
              ])}
            />
          ) : (
            <p className="text-sm text-text-secondary">{t.noPageSpaces}</p>
          )}
          <h2 className="text-sm font-semibold text-text-primary">{t.annotations}</h2>
          <AnnotTable t={t} report={r} />
          {(r.pdfx || r.pdfa) && <KeyValues items={[[t.standards, [r.pdfx, r.pdfa].filter(Boolean).join(", ")]]} />}
        </>
      )}
    </div>
  );
}
