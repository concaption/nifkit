"use client";
import { useEffect, useState } from "react";
import { Download } from "@/components/icons";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Slider } from "@/components/ui/Slider";
import { ErrorText, baseName, fmt, type ToolProps, useResultCard } from "./kit";
import { openPdfLib, pdfBlob } from "./_pdf/core";
import { pageInk } from "./_pdf/blank";
import { PagePicker } from "./_pdf/PagePicker";
import { usePdfjs, useThumbs } from "./_pdf/pages";
import { pdfSample } from "./_pdf/sample";
import { PdfInput, usePdfFile } from "./_pdf/PdfFile";

export default function PdfDeleteBlank({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const res = useResultCard(c, [pdf.version]);
  const { doc } = usePdfjs(pdf.bytes);
  const thumbs = useThumbs(doc);
  const [ratios, setRatios] = useState<number[]>([]);
  const [threshold, setThreshold] = useState(0.3);
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [scanning, setScanning] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    setRatios([]);
    if (!doc) return;
    let live = true;
    pageInk(doc, (i, n) => setScanning(`${i} / ${n}`), () => live).then((out) => {
      if (live) {
        setRatios(out);
        setScanning("");
      }
    });
    return () => {
      live = false;
    };
  }, [doc]);

  useEffect(() => {
    if (ratios.length) setSel(new Set(ratios.flatMap((r, i) => (r * 100 <= threshold ? [i] : []))));
  }, [ratios, threshold]);

  const keep = pdf.pages - sel.size;
  const run = async () => {
    if (!pdf.bytes || !pdf.file) return;
    setBusy(true);
    setErr("");
    try {
      const d = await openPdfLib(pdf.bytes);
      [...sel].sort((a, b) => b - a).forEach((i) => d.removePage(i));
      res.show(pdfBlob(await d.save({ useObjectStreams: true })), `${baseName(pdf.file.name)}-no-blanks.pdf`);
    } catch {
      setErr(t.failed);
    }
    setBusy(false);
  };
  return (
    <div className="space-y-4">
      <PdfInput pdf={pdf} t={t} c={c} sample={pdfSample({ blank: true, pages: 5 })} />
      {scanning && (
        <p className="text-sm text-text-secondary tabular-nums">
          {t.scanning} {scanning}
        </p>
      )}
      {pdf.ready && ratios.length === pdf.pages && (
        <>
          <div className="panel flex flex-wrap items-end gap-4">
            <div className="min-w-64 flex-1">
              <Slider label={t.sensitivity} value={threshold} onChange={setThreshold} min={0} max={3} step={0.05} showValue formatValue={(v) => fmt(t.inkBelow, { v: v.toFixed(2) })} thumbLabel={t.sensitivity} />
              <p className="mt-1 text-xs text-text-tertiary">{t.sensitivityHint}</p>
            </div>
            <span className="text-sm text-text-secondary tabular-nums">{fmt(t.summary, { del: sel.size, keep })}</span>
            <Button variant="danger" className="gap-1.5" isLoading={busy} disabled={!sel.size || !keep} onClick={run}>
              <Download size={16} aria-hidden="true" />
              {t.delete}
            </Button>
          </div>
          {!sel.size && <p className="text-sm text-text-secondary">{t.noneFound}</p>}
          <PagePicker
            total={pdf.pages}
            thumbs={thumbs}
            selected={sel}
            onChange={setSel}
            t={t}
            label={t.pagesToDelete}
            dimSelected
            badge={(i) => (
              <Badge variant={ratios[i] * 100 <= threshold ? "warning" : "default"}>
                {(ratios[i] * 100).toFixed(ratios[i] < 0.01 ? 2 : 1)}%
              </Badge>
            )}
          />
          <ErrorText msg={err} />
          {res.card}
        </>
      )}
    </div>
  );
}
