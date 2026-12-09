"use client";
// Delete PDF Pages: pick pages on thumbnails (or by range) and either delete them or keep only them. "Select blank
// pages" finds empty pages with the same detector as pdf-delete-blank. Lossless: pdf-lib removes the page objects.
import { useEffect, useRef, useState } from "react";
import { Cut, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Segmented } from "@/components/ui/Segmented";
import { ErrorText, FileResult, baseName, fmt, type ToolProps } from "./kit";
import { openPdfLib, pdfBlob } from "./_pdf/core";
import { pageInk } from "./_pdf/blank";
import { PagePicker } from "./_pdf/PagePicker";
import { usePdfjs, useThumbs } from "./_pdf/pages";
import { PdfInput, usePdfFile } from "./_pdf/PdfFile";

type Mode = "delete" | "keep";

export default function DeletePdfPages({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const { doc } = usePdfjs(pdf.bytes);
  const thumbs = useThumbs(doc);
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [mode, setMode] = useState<Mode>("delete");
  const [busy, setBusy] = useState(false);
  const [scan, setScan] = useState("");
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const [result, setResult] = useState<Blob | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const ink = useRef<number[] | null>(null);
  useEffect(() => {
    setSel(new Set());
    ink.current = null;
    setNote("");
  }, [pdf.version]);
  useEffect(() => setResult(null), [sel, mode]);
  useEffect(() => {
    if (result) resultRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [result]);

  const all = Array.from({ length: pdf.pages }, (_, i) => i);
  const removed = mode === "delete" ? all.filter((i) => sel.has(i)) : all.filter((i) => !sel.has(i));
  const kept = pdf.pages - removed.length;

  const selectBlank = async () => {
    if (!doc) return;
    setNote("");
    if (!ink.current) {
      ink.current = await pageInk(doc, (i, n) => setScan(`${i} / ${n}`));
      setScan("");
    }
    const blank = ink.current.flatMap((r, i) => (r * 100 <= 0.3 ? [i] : []));
    if (!blank.length) return setNote(t.noBlank);
    setMode("delete");
    setSel(new Set(blank));
    setNote(fmt(t.blankFound, { n: blank.length }));
  };

  const run = async () => {
    if (!pdf.bytes || !pdf.file) return;
    setBusy(true);
    setErr("");
    try {
      const d = await openPdfLib(pdf.bytes);
      [...removed].sort((a, b) => b - a).forEach((i) => d.removePage(i));
      setResult(pdfBlob(await d.save({ useObjectStreams: true })));
    } catch {
      setErr(t.failed);
    }
    setBusy(false);
  };

  return (
    <div className="space-y-4">
      <PdfInput pdf={pdf} t={t} c={c} />
      {pdf.ready && pdf.file && (
        <>
          <Segmented<Mode>
            label={t.mode}
            value={mode}
            onChange={setMode}
            options={[
              { value: "delete", label: t.modeDelete },
              { value: "keep", label: t.modeKeep },
            ]}
          />
          <PagePicker
            total={pdf.pages}
            thumbs={thumbs}
            selected={sel}
            onChange={setSel}
            t={t}
            label={mode === "delete" ? t.pagesToDelete : t.pagesToKeep}
            dimSelected={mode === "delete"}
            extra={
              pdf.pages > 1 && (
                <Button size="sm" variant="ghost" isLoading={!!scan} onClick={selectBlank}>
                  {scan ? fmt(t.scanning, { p: scan }) : t.selectBlank}
                </Button>
              )
            }
          />
          {note && (
            <p className="text-sm text-text-secondary" role="status">
              {note}
            </p>
          )}
          <div className="panel sticky bottom-2 z-10 flex flex-col gap-3 shadow-card sm:static sm:flex-row sm:items-center sm:justify-between sm:shadow-none">
            <span className="text-sm text-text-secondary tabular-nums" aria-live="polite">
              {sel.size ? fmt(t.summary, { del: removed.length, keep: kept }) : mode === "delete" ? t.pickHint : t.pickHintKeep}
            </span>
            <Button
              size="lg"
              variant={mode === "delete" ? "danger" : "primary"}
              className="w-full gap-1.5 sm:w-auto"
              isLoading={busy}
              disabled={!sel.size || !removed.length || !kept}
              onClick={run}
            >
              {mode === "delete" ? <Trash2 size={16} aria-hidden="true" /> : <Cut size={16} aria-hidden="true" />}
              {mode === "delete" ? t.delete : t.keepAction}
            </Button>
          </div>
          {sel.size > 0 && !kept && <ErrorText msg={t.keepOne} />}
          <ErrorText msg={err} />
          <div ref={resultRef}>{result && <FileResult c={c} blob={result} filename={`${baseName(pdf.file.name)}-edited.pdf`} before={pdf.file.size} />}</div>
        </>
      )}
    </div>
  );
}
