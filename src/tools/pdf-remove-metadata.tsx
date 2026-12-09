"use client";
import { useEffect, useState } from "react";
import { Download } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Check, ErrorText, Stat, Stats, baseName, fmt, formatBytes, type ToolProps, useResultCard } from "./kit";
import { loadPdfLib, openPdfLib, pdfBlob } from "./_pdf/core";
import { parsePdfDate, readInfo, readXmp, stripMetadata, type StripReport } from "./_pdf/meta";
import { PdfInput, usePdfFile } from "./_pdf/PdfFile";

export default function PdfRemoveMetadata({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const res = useResultCard(c, [pdf.version]);
  const [info, setInfo] = useState<Record<string, string>>({});
  const [xmp, setXmp] = useState(0);
  const [keepTitle, setKeepTitle] = useState(false);
  const [newId, setNewId] = useState(true);
  const [result, setResult] = useState<{ report: StripReport; size: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    setResult(null);
    if (!pdf.bytes) return;
    (async () => {
      const doc = await openPdfLib(pdf.bytes!);
      setInfo(await readInfo(doc));
      setXmp((await readXmp(doc)).length);
    })().catch(() => setErr(t.failed));
  }, [pdf.bytes, t.failed]);

  const run = async () => {
    if (!pdf.bytes || !pdf.file) return;
    setBusy(true);
    setErr("");
    try {
      const { PDFDocument, PDFArray, PDFHexString } = await loadPdfLib();
      const doc = await PDFDocument.load(pdf.bytes, { ignoreEncryption: true, updateMetadata: false });
      const report = await stripMetadata(doc, { keepTitle });
      if (newId) {
        // A fresh random document ID so the file can't be matched to its source by ID.
        const rnd = () => PDFHexString.of(Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join(""));
        const arr = PDFArray.withContext(doc.context);
        const id = rnd();
        arr.push(id);
        arr.push(id);
        doc.context.trailerInfo.ID = arr;
      }
      const bytes = await doc.save({ useObjectStreams: true, updateFieldAppearances: false });
      setResult({ report, size: bytes.length });
      res.show(pdfBlob(bytes), `${baseName(pdf.file.name)}-clean.pdf`);
    } catch {
      setErr(t.failed);
    }
    setBusy(false);
  };
  const entries = Object.entries(info).filter(([, v]) => v);
  return (
    <div className="space-y-4">
      <PdfInput pdf={pdf} t={t} c={c} />
      {pdf.ready && (
        <>
          <div className="panel space-y-3">
            <p className="text-sm font-medium text-text-primary">{t.found}</p>
            {entries.length || xmp ? (
              <dl className="grid gap-x-4 gap-y-1.5 text-sm sm:grid-cols-[10rem_1fr]">
                {entries.map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt className="text-text-tertiary">{t[`f${k}`] ?? k}</dt>
                    <dd className="break-all text-text-primary" dir="auto">
                      {(k === "CreationDate" || k === "ModDate") && parsePdfDate(v) ? parsePdfDate(v)!.toLocaleString() : v}
                    </dd>
                  </div>
                ))}
                {xmp > 0 && (
                  <div className="contents">
                    <dt className="text-text-tertiary">XMP</dt>
                    <dd className="text-text-primary">{fmt(t.xmpPacket, { size: formatBytes(xmp) })}</dd>
                  </div>
                )}
              </dl>
            ) : (
              <Badge variant="success">{t.noneFound}</Badge>
            )}
          </div>
          <div className="panel flex flex-wrap items-center gap-4">
            <Check label={t.keepTitle} v={keepTitle} set={setKeepTitle} />
            <Check label={t.newId} v={newId} set={setNewId} />
            <Button className="ms-auto gap-1.5" isLoading={busy} onClick={run}>
              <Download size={16} aria-hidden="true" />
              {t.strip}
            </Button>
          </div>
          {result && (
            <Stats>
              <Stat label={t.infoRemoved} value={result.report.info.length} />
              <Stat label={t.xmpRemoved} value={result.report.xmp + result.report.objectMetadata} />
              <Stat label={t.pieceInfo} value={result.report.pieceInfo} />
              <Stat label={t.newSize} value={formatBytes(result.size)} />
            </Stats>
          )}
          <p className="text-xs text-text-tertiary">{t.note}</p>
        </>
      )}
      <ErrorText msg={err} />
      {res.card}
    </div>
  );
}
