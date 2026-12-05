"use client";
import { useState } from "react";
import { Download } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { ErrorText, baseName, download, type ToolProps } from "./kit";
import { pdfBlob } from "./_pdf/core";
import { PdfInput, usePdfFile } from "./_pdf/PdfFile";
import { WorkspaceView, useWorkspace } from "./_pdf/workspace";

export default function PdfOrganizer({ t, c }: ToolProps) {
  const ws = useWorkspace();
  const pdf = usePdfFile((bytes, f) => {
    ws.reset();
    ws.addPdf(f.name, bytes);
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const save = async (onlySelected: boolean) => {
    if (!pdf.file) return;
    setBusy(true);
    setErr("");
    try {
      const list = onlySelected ? ws.pages.filter((p) => ws.sel.sel.has(p.key)) : ws.pages;
      download(pdfBlob(await ws.build(list)), `${baseName(pdf.file.name)}-${onlySelected ? "selected" : "organized"}.pdf`);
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
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="secondary" disabled={!ws.sel.sel.size || busy} onClick={() => save(true)}>
              {t.saveSelected}
            </Button>
            <Button className="gap-1.5" isLoading={busy} onClick={() => save(false)}>
              <Download size={16} aria-hidden="true" />
              {t.save}
            </Button>
          </div>
          <ErrorText msg={err} />
        </>
      )}
    </div>
  );
}
