"use client";
import { useEffect, useState } from "react";
import { Download } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { ErrorText, baseName, download, fmt, type ToolProps } from "./kit";
import { openPdfLib, pdfBlob } from "./_pdf/core";
import { PagePicker } from "./_pdf/PagePicker";
import { usePdfjs, useThumbs } from "./_pdf/pages";
import { PdfInput, usePdfFile } from "./_pdf/PdfFile";

export default function DeletePdfPages({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const { doc } = usePdfjs(pdf.bytes);
  const thumbs = useThumbs(doc);
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => setSel(new Set()), [pdf.version]);
  const keep = Array.from({ length: pdf.pages }, (_, i) => i).filter((i) => !sel.has(i));
  const run = async () => {
    if (!pdf.bytes || !pdf.file) return;
    setBusy(true);
    setErr("");
    try {
      const d = await openPdfLib(pdf.bytes);
      [...sel].sort((a, b) => b - a).forEach((i) => d.removePage(i));
      download(pdfBlob(await d.save({ useObjectStreams: true })), `${baseName(pdf.file.name)}-edited.pdf`);
    } catch {
      setErr(t.failed);
    }
    setBusy(false);
  };
  return (
    <div className="space-y-4">
      <PdfInput pdf={pdf} t={t} c={c} />
      {pdf.ready && (
        <>
          <PagePicker total={pdf.pages} thumbs={thumbs} selected={sel} onChange={setSel} t={t} label={t.pagesToDelete} dimSelected />
          <div className="panel flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm text-text-secondary tabular-nums" aria-live="polite">{sel.size ? fmt(t.summary, { del: sel.size, keep: keep.length }) : t.pickHint}</span>
            <Button variant="danger" className="gap-1.5" isLoading={busy} disabled={!sel.size || !keep.length} onClick={run}>
              <Download size={16} aria-hidden="true" />
              {t.delete}
            </Button>
          </div>
          {sel.size > 0 && !keep.length && <ErrorText msg={t.keepOne} />}
          <ErrorText msg={err} />
        </>
      )}
    </div>
  );
}
