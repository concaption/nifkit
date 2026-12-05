"use client";
import { useEffect, useState } from "react";
import { Download } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { ErrorText, Segmented, baseName, download, fmt, type ToolProps } from "./kit";
import { pdfBlob } from "./_pdf/core";
import { pickPages, zipFiles } from "./_pdf/ops";
import { PagePicker } from "./_pdf/PagePicker";
import { usePdfjs, useThumbs } from "./_pdf/pages";
import { PdfInput, usePdfFile } from "./_pdf/PdfFile";

export default function PdfExtract({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const { doc } = usePdfjs(pdf.bytes);
  const thumbs = useThumbs(doc);
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [mode, setMode] = useState<"one" | "each">("one");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => setSel(new Set()), [pdf.version]);
  const run = async () => {
    if (!pdf.bytes || !pdf.file) return;
    setBusy(true);
    setErr("");
    try {
      const idx = [...sel].sort((a, b) => a - b);
      const name = baseName(pdf.file.name);
      if (mode === "one") download(pdfBlob(await pickPages(pdf.bytes, idx)), `${name}-extracted.pdf`);
      else {
        const files = [];
        for (const i of idx) files.push({ name: `${name}-p${i + 1}.pdf`, data: await pickPages(pdf.bytes, [i]) });
        download(files.length === 1 ? pdfBlob(files[0].data) : await zipFiles(files), files.length === 1 ? files[0].name : `${name}-pages.zip`);
      }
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
          <PagePicker total={pdf.pages} thumbs={thumbs} selected={sel} onChange={setSel} t={t} label={t.pagesToExtract} />
          <div className="panel flex flex-wrap items-center justify-between gap-3">
            <Segmented label={t.output} value={mode} onChange={setMode} options={[{ value: "one", label: t.onePdf }, { value: "each", label: t.eachPdf }]} />
            {sel.size ? (
              <Button size="lg" className="gap-1.5" isLoading={busy} onClick={run}>
                <Download size={16} aria-hidden="true" />
                {fmt(t.extract, { n: sel.size })}
              </Button>
            ) : (
              <span className="text-sm text-text-secondary" aria-live="polite">{t.pickHint}</span>
            )}
          </div>
          <ErrorText msg={err} />
        </>
      )}
    </div>
  );
}
