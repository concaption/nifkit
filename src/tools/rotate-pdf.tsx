"use client";
import { useEffect, useState } from "react";
import { Download, RotateCcw, RotateCw } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { ErrorText, baseName, download, type ToolProps } from "./kit";
import { loadPdfLib, normRot, openPdfLib, pdfBlob } from "./_pdf/core";
import { PagePicker } from "./_pdf/PagePicker";
import { usePdfjs, useThumbs } from "./_pdf/pages";
import { PdfInput, usePdfFile } from "./_pdf/PdfFile";

export default function RotatePdf({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const { doc } = usePdfjs(pdf.bytes);
  const thumbs = useThumbs(doc);
  const [rot, setRot] = useState<number[]>([]);
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => {
    setRot(Array(pdf.pages).fill(0));
    setSel(new Set());
  }, [pdf.pages, pdf.version]);
  const turn = (by: number, only?: number[]) => {
    const set = new Set(only ?? (sel.size ? [...sel] : rot.map((_, i) => i)));
    setRot(rot.map((r, i) => (set.has(i) ? normRot(r + by) : r)));
  };
  const run = async () => {
    if (!pdf.bytes || !pdf.file) return;
    setBusy(true);
    setErr("");
    try {
      const { degrees } = await loadPdfLib();
      const d = await openPdfLib(pdf.bytes);
      d.getPages().forEach((p, i) => rot[i] && p.setRotation(degrees(normRot(p.getRotation().angle + rot[i]))));
      download(pdfBlob(await d.save({ useObjectStreams: true })), `${baseName(pdf.file.name)}-rotated.pdf`);
    } catch {
      setErr(t.failed);
    }
    setBusy(false);
  };
  const changed = rot.some(Boolean);
  return (
    <div className="space-y-4">
      <PdfInput pdf={pdf} t={t} c={c} />
      {pdf.ready && rot.length === pdf.pages && (
        <>
          <PagePicker
            total={pdf.pages}
            thumbs={thumbs}
            selected={sel}
            onChange={setSel}
            t={t}
            rotation={(i) => rot[i]}
            extra={
              <>
                <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => turn(-90)}>
                  <RotateCcw size={15} aria-hidden="true" />
                  {sel.size ? t.rotateSelectedLeft : t.rotateAllLeft}
                </Button>
                <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => turn(90)}>
                  <RotateCw size={15} aria-hidden="true" />
                  {sel.size ? t.rotateSelectedRight : t.rotateAllRight}
                </Button>
              </>
            }
            actions={(_, i) => (
              <>
                <IconButton label={t.rotateLeft} size="sm" onClick={() => turn(-90, [i])}>
                  <RotateCcw aria-hidden="true" />
                </IconButton>
                <IconButton label={t.rotateRight} size="sm" onClick={() => turn(90, [i])}>
                  <RotateCw aria-hidden="true" />
                </IconButton>
              </>
            )}
          />
          <div className="flex justify-end gap-2">
            <Button variant="ghost" disabled={!changed} onClick={() => setRot(rot.map(() => 0))}>
              {t.resetRotation}
            </Button>
            <Button size="lg" className="gap-1.5" isLoading={busy} disabled={!changed} onClick={run}>
              <Download size={16} aria-hidden="true" />
              {t.rotate}
            </Button>
          </div>
          <ErrorText msg={err} />
        </>
      )}
    </div>
  );
}
