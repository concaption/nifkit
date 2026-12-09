"use client";
// Extract pages: pick pages (thumbnails or ranges) and save them as one PDF, in page order or the order you picked,
// or as one PDF per page (ZIP).
import { useEffect, useRef, useState } from "react";
import { Download } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Check, DownloadButton, ErrorText, FileResult, Segmented, baseName, download, fmt, type ToolProps } from "./kit";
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
  const [picked, setPicked] = useState(false);
  const [out, setOut] = useState<{ name: string; blob: Blob }[] | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  useEffect(() => setOut(null), [sel, mode, picked, pdf.version]);
  useEffect(() => {
    if (out) resultRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [out]);
  const [err, setErr] = useState("");
  useEffect(() => setSel(new Set()), [pdf.version]);
  const run = async () => {
    if (!pdf.bytes || !pdf.file) return;
    setBusy(true);
    setErr("");
    try {
      // A Set keeps insertion order, so [...sel] is the order the pages were clicked (or typed).
      const idx = picked && mode === "one" ? [...sel] : [...sel].sort((a, b) => a - b);
      const name = baseName(pdf.file.name);
      if (mode === "one") setOut([{ name: `${name}-extracted.pdf`, blob: pdfBlob(await pickPages(pdf.bytes, idx)) }]);
      else {
        const files = [];
        for (const i of idx) files.push({ name: `${name}-p${i + 1}.pdf`, blob: pdfBlob(await pickPages(pdf.bytes, [i])) });
        setOut(files);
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
          <div className="panel sticky bottom-2 z-10 flex flex-col gap-3 shadow-card sm:static sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:shadow-none">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <Segmented label={t.output} value={mode} onChange={setMode} options={[{ value: "one", label: t.onePdf }, { value: "each", label: t.eachPdf }]} />
              {mode === "one" && sel.size > 1 && <Check label={t.pickedOrder} v={picked} set={setPicked} />}
            </div>
            {sel.size ? (
              <Button size="lg" className="w-full gap-1.5 sm:w-auto" isLoading={busy} onClick={run}>
                <Download size={16} aria-hidden="true" />
                {fmt(t.extract, { n: sel.size })}
              </Button>
            ) : (
              <span className="text-sm text-text-secondary" aria-live="polite">{t.pickHint}</span>
            )}
          </div>
          <ErrorText msg={err} />
          <div ref={resultRef}>
            {out?.length === 1 && <FileResult c={c} blob={out[0].blob} filename={out[0].name} />}
            {out && out.length > 1 && (
              <div className="panel space-y-3">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="text-sm text-text-secondary">{fmt(t.filesReady, { n: out.length })}</span>
                  <Button className="ms-auto gap-1.5" onClick={async () => pdf.file && download(await zipFiles(out.map((f) => ({ name: f.name, data: f.blob }))), `${baseName(pdf.file.name)}-pages.zip`)}>
                    <Download size={16} aria-hidden="true" />
                    {t.downloadZip}
                  </Button>
                </div>
                <ul className="divide-y divide-border">
                  {out.map((f) => (
                    <li key={f.name} className="flex items-center gap-3 py-2">
                      <span className="min-w-0 flex-1 truncate text-sm text-text-primary">{f.name}</span>
                      <DownloadButton data={f.blob} filename={f.name} c={c} />
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
