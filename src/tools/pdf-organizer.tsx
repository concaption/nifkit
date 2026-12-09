"use client";
// Organize PDF: reorder, rotate, duplicate, delete and insert blank pages on a thumbnail grid, add pages from more
// PDFs, undo any step, then save the whole document or only the selected pages.
import { useEffect, useRef, useState } from "react";
import { Download, FilePlus } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { ErrorText, FileResult, baseName, type ToolProps } from "./kit";
import { pdfBlob } from "./_pdf/core";
import { PdfInput, readPdf, usePdfFile } from "./_pdf/PdfFile";
import { WorkspaceView, useWorkspace } from "./_pdf/workspace";

export default function PdfOrganizer({ t, c }: ToolProps) {
  const ws = useWorkspace();
  const pdf = usePdfFile((bytes, f) => {
    ws.reset();
    ws.addPdf(f.name, bytes);
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [result, setResult] = useState<{ blob: Blob; name: string } | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const addIn = useRef<HTMLInputElement>(null);
  useEffect(() => setResult(null), [ws.pages]);
  useEffect(() => {
    if (result) resultRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [result]);

  const addMore = async (files: FileList | null) => {
    setErr("");
    for (const f of Array.from(files ?? [])) {
      try {
        await ws.addPdf(f.name, (await readPdf(f)).bytes);
      } catch {
        setErr(`${f.name}: ${t.addLocked}`);
      }
    }
  };
  const save = async (onlySelected: boolean) => {
    if (!pdf.file) return;
    setBusy(true);
    setErr("");
    try {
      const list = onlySelected ? ws.pages.filter((p) => ws.sel.sel.has(p.key)) : ws.pages;
      setResult({ blob: pdfBlob(await ws.build(list)), name: `${baseName(pdf.file.name)}-${onlySelected ? "selected" : "organized"}.pdf` });
    } catch {
      setErr(t.failed);
    }
    setBusy(false);
  };
  return (
    <div className="space-y-4">
      <PdfInput pdf={pdf} t={t} c={c} />
      {pdf.ready && ws.pages.length > 0 && (
        <>
          <WorkspaceView ws={ws} t={t} />
          <input
            ref={addIn}
            type="file"
            accept="application/pdf,.pdf"
            multiple
            hidden
            onChange={(e) => {
              addMore(e.target.files);
              e.target.value = "";
            }}
          />
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <Button variant="ghost" className="gap-1.5 sm:me-auto" onClick={() => addIn.current?.click()}>
              <FilePlus size={16} aria-hidden="true" />
              {t.addPdf}
            </Button>
            <Button variant="secondary" disabled={!ws.sel.sel.size || busy} onClick={() => save(true)}>
              {t.saveSelected}
            </Button>
            <Button size="lg" className="gap-1.5" isLoading={busy} onClick={() => save(false)}>
              <Download size={16} aria-hidden="true" />
              {t.save}
            </Button>
          </div>
          <ErrorText msg={err} />
          <div ref={resultRef}>{result && <FileResult c={c} blob={result.blob} filename={result.name} />}</div>
        </>
      )}
    </div>
  );
}
