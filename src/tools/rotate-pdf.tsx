"use client";
// Rotate PDF: turn every page, the selected pages or single pages by 90 degrees, or make every page portrait or
// landscape in one go (for scans that came out sideways). Rotation is lossless (page /Rotate only).
import { useEffect, useRef, useState } from "react";
import { Download, Monitor, RotateCcw, RotateCw, Smartphone } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { ErrorText, FileResult, baseName, type ToolProps } from "./kit";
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
  const [sizes, setSizes] = useState<{ w: number; h: number }[]>([]);
  const [result, setResult] = useState<Blob | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  // Page sizes as shown (with the PDF's own rotation), for "all portrait" / "all landscape".
  useEffect(() => {
    setSizes([]);
    if (!doc) return;
    let live = true;
    (async () => {
      const out: { w: number; h: number }[] = [];
      for (let i = 1; i <= doc.numPages; i++) {
        const vp = (await doc.getPage(i)).getViewport({ scale: 1 });
        out.push({ w: vp.width, h: vp.height });
      }
      if (live) setSizes(out);
    })().catch(() => undefined);
    return () => {
      live = false;
    };
  }, [doc]);
  useEffect(() => setResult(null), [rot]);
  useEffect(() => {
    if (result) resultRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [result]);
  /** Turn the pages whose shown orientation is wrong by 90 degrees (square pages stay). */
  const orient = (want: "portrait" | "landscape") =>
    setRot(
      rot.map((r, i) => {
        const z = sizes[i];
        if (!z || z.w === z.h) return r;
        const landscape = (z.w > z.h) !== (r % 180 !== 0);
        return (want === "landscape") === landscape ? r : normRot(r + 90);
      }),
    );
  const mixed = sizes.length > 1 && sizes.some((z) => z.w > z.h) && sizes.some((z) => z.w < z.h);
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
      setResult(pdfBlob(await d.save({ useObjectStreams: true })));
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
                {sizes.length === pdf.pages && (
                  <>
                    <Button size="sm" variant={mixed ? "secondary" : "ghost"} className="gap-1.5" onClick={() => orient("portrait")} title={t.allPortraitHint}>
                      <Smartphone size={15} aria-hidden="true" />
                      {t.allPortrait}
                    </Button>
                    <Button size="sm" variant={mixed ? "secondary" : "ghost"} className="gap-1.5" onClick={() => orient("landscape")} title={t.allLandscapeHint}>
                      <Monitor size={15} aria-hidden="true" />
                      {t.allLandscape}
                    </Button>
                  </>
                )}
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
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-end">
            {changed && <span className="text-sm text-text-secondary sm:me-auto tabular-nums" aria-live="polite">{t.turnedCount.replace("{n}", String(rot.filter(Boolean).length))}</span>}
            <Button variant="ghost" disabled={!changed} onClick={() => setRot(rot.map(() => 0))}>
              {t.resetRotation}
            </Button>
            <Button size="lg" className="w-full gap-1.5 sm:w-auto" isLoading={busy} disabled={!changed} onClick={run}>
              <Download size={16} aria-hidden="true" />
              {t.rotate}
            </Button>
          </div>
          <ErrorText msg={err} />
          <div ref={resultRef}>{result && pdf.file && <FileResult c={c} blob={result} filename={`${baseName(pdf.file.name)}-rotated.pdf`} />}</div>
        </>
      )}
    </div>
  );
}
