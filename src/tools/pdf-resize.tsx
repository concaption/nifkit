"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Controls, ErrorText, baseName, fmt, type ToolProps } from "./kit";
import { loadPdfLib, pdfBlob } from "./pdf";
import { PdfPicker, pickerText, usePdfFile } from "./_pdf-2/file";
import { LabeledSegmented, ResultCard } from "./_pdf-2/ui";
import { MM, PAPERS, cropBoxOf, paperById, round, rotationOf, transformPage } from "./_pdf-2/util";

type Orient = "match" | "portrait" | "landscape";
type Mode = "fit" | "none";

export default function PdfResize({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const [paper, setPaper] = useState("a4");
  const [cw, setCw] = useState<number | null>(210);
  const [ch, setCh] = useState<number | null>(297);
  const [orient, setOrient] = useState<Orient>("match");
  const [mode, setMode] = useState<Mode>("fit");
  const [out, setOut] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => setOut(null), [pdf.bytes, paper, cw, ch, orient, mode]);

  const target = paper === "custom" ? { w: (cw ?? 210) * MM, h: (ch ?? 297) * MM } : paperById(paper);

  const run = async () => {
    if (!pdf.bytes) return;
    setBusy(true);
    setErr("");
    try {
      const { PDFDocument } = await loadPdfLib();
      const doc = await PDFDocument.load(pdf.bytes, { updateMetadata: false });
      for (const page of doc.getPages()) {
        const cb = cropBoxOf(page);
        const rot = rotationOf(page);
        const vis = rot % 180 ? { w: cb.h, h: cb.w } : { w: cb.w, h: cb.h };
        const short = Math.min(target.w, target.h),
          long = Math.max(target.w, target.h);
        const land = orient === "landscape" || (orient === "match" && vis.w > vis.h);
        const T = land ? { w: long, h: short } : { w: short, h: long };
        const Tu = rot % 180 ? { w: T.h, h: T.w } : T; // target in unrotated page space
        const s = mode === "fit" ? Math.min(Tu.w / cb.w, Tu.h / cb.h) : 1;
        const dx = (Tu.w - s * cb.w) / 2 - s * cb.x,
          dy = (Tu.h - s * cb.h) / 2 - s * cb.y;
        await transformPage(doc, page, s, dx, dy, { x: 0, y: 0, w: Tu.w, h: Tu.h }, cb);
      }
      setOut(pdfBlob(await doc.save()));
    } catch {
      setErr(t.failed);
    } finally {
      setBusy(false);
    }
  };

  const label = paper === "custom" ? `${cw} × ${ch} mm` : `${paperById(paper).name} (${round(target.w / MM, 0)} × ${round(target.h / MM, 0)} mm)`;
  return (
    <div className="space-y-4">
      <PdfPicker c={c} pdf={pdf} tx={pickerText(t)} />
      {pdf.bytes && (
        <>
          <Controls>
            <Select label={t.size} value={paper} onChange={setPaper} containerClassName="w-56" options={[...PAPERS.map((p) => ({ value: p.id, label: `${p.name} (${round(p.w / MM, 0)} × ${round(p.h / MM, 0)} mm)` })), { value: "custom", label: t.custom }]} />
            {paper === "custom" && (
              <>
                <NumberField label={t.width} value={cw} onChange={setCw} min={10} max={5000} suffix="mm" className="w-36" />
                <NumberField label={t.height} value={ch} onChange={setCh} min={10} max={5000} suffix="mm" className="w-36" />
              </>
            )}
            <Select
              label={t.orientation}
              value={orient}
              onChange={(v) => setOrient(v as Orient)}
              containerClassName="w-60"
              options={[
                { value: "match", label: t.match },
                { value: "portrait", label: t.portrait },
                { value: "landscape", label: t.landscape },
              ]}
            />
            <LabeledSegmented
              label={t.content}
              value={mode}
              onChange={setMode}
              options={[
                { value: "fit", label: t.fit },
                { value: "none", label: t.noScale },
              ]}
            />
            <Button variant="primary" isLoading={busy} onClick={run}>
              {t.resize}
            </Button>
          </Controls>
          <p className="text-sm text-text-secondary">{fmt(mode === "fit" ? t.fitInfo : t.noScaleInfo, { size: label })}</p>
        </>
      )}
      <ErrorText msg={err} />
      <ResultCard c={c} blob={out} filename={`${baseName(pdf.file?.name ?? "pdf")}-${paper}.pdf`} />
    </div>
  );
}
