"use client";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Check, ErrorText, MoreOptions, baseName, fmt, type ToolProps } from "./kit";
import { loadPdfLib, pdfBlob } from "./pdf";
import { PdfPicker, pickerText, usePdfFile } from "./_pdf-2/file";
import { DataTable, LabeledSegmented, ResultCard } from "./_pdf-2/ui";
import { MM, PAPERS, embedVisible, paperById, placePage } from "./_pdf-2/util";

/** Sheet sides for saddle-stitched signatures. -1 = blank. Returns [left, right] per side, in print order. */
export function bookletSides(pages: number, sheetsPerSig: number, rtl: boolean) {
  const total = Math.ceil(pages / 4) * 4;
  const sigPages = sheetsPerSig > 0 ? sheetsPerSig * 4 : total;
  const sides: [number, number][] = [];
  for (let start = 0; start < total; start += sigPages) {
    const P = Math.min(sigPages, total - start);
    for (let i = 0; i < P / 4; i++) {
      const front: [number, number] = [P - 1 - 2 * i, 2 * i];
      const back: [number, number] = [2 * i + 1, P - 2 - 2 * i];
      for (const s of [front, back]) {
        const pair = s.map((k) => (start + k < pages ? start + k : -1)) as [number, number];
        sides.push(rtl ? [pair[1], pair[0]] : pair);
      }
    }
  }
  return sides;
}

export default function PdfBooklet({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const [sheet, setSheet] = useState("auto");
  const [rtl, setRtl] = useState<"ltr" | "rtl">("ltr");
  const [sigs, setSigs] = useState<number | null>(0);
  const [gutter, setGutter] = useState(0);
  const [margin, setMargin] = useState(0);
  const [marks, setMarks] = useState(false);
  const [out, setOut] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => setOut(null), [pdf.bytes, sheet, rtl, sigs, gutter, margin, marks]);

  const sides = useMemo(() => (pdf.pages ? bookletSides(pdf.pages, sigs ?? 0, rtl === "rtl") : []), [pdf.pages, sigs, rtl]);

  const run = async () => {
    if (!pdf.bytes) return;
    setBusy(true);
    setErr("");
    try {
      const { PDFDocument, rgb } = await loadPdfLib();
      const src = await PDFDocument.load(pdf.bytes, { updateMetadata: false });
      const doc = await PDFDocument.create();
      const pages = src.getPages();
      const embedded = await embedVisible(doc, pages);
      const first = embedded[0];
      const fv = first.rot % 180 ? { w: first.emb.height, h: first.emb.width } : { w: first.emb.width, h: first.emb.height };
      // Sheet is landscape: two pages side by side.
      const paper = sheet === "auto" ? { w: fv.h, h: fv.w * 2 } : paperById(sheet);
      const W = Math.max(paper.w, paper.h),
        H = Math.min(paper.w, paper.h);
      const m = margin * MM,
        g = (gutter * MM) / 2;
      for (const [l, r] of sides) {
        const s = doc.addPage([W, H]);
        const half = W / 2;
        if (l >= 0) await placePage(s, embedded[l], { x: m, y: m, w: half - m - g, h: H - 2 * m }, "end");
        if (r >= 0) await placePage(s, embedded[r], { x: half + g, y: m, w: half - m - g, h: H - 2 * m }, "start");
        if (marks) (s.drawLine({ start: { x: half, y: 0 }, end: { x: half, y: 12 }, color: rgb(0.5, 0.5, 0.5), thickness: 0.5 }), s.drawLine({ start: { x: half, y: H - 12 }, end: { x: half, y: H }, color: rgb(0.5, 0.5, 0.5), thickness: 0.5 }));
      }
      setOut(pdfBlob(await doc.save()));
    } catch {
      setErr(t.failed);
    } finally {
      setBusy(false);
    }
  };

  const label = (k: number) => (k < 0 ? t.blank : String(k + 1));
  const blanks = sides.length ? Math.ceil(pdf.pages / 4) * 4 - pdf.pages : 0;
  return (
    <div className="space-y-4">
      <PdfPicker c={c} pdf={pdf} tx={pickerText(t)} />
      {pdf.bytes && (
        <>
          <div className="panel space-y-4">
            <div className="flex flex-wrap items-end gap-4">
              <Select
                label={t.sheet}
                value={sheet}
                onChange={setSheet}
                containerClassName="w-full sm:w-72"
                options={[{ value: "auto", label: t.autoSheet }, ...PAPERS.filter((p) => ["a3", "a4", "letter", "tabloid", "legal"].includes(p.id)).map((p) => ({ value: p.id, label: p.name }))]}
              />
              <LabeledSegmented
                label={t.binding}
                value={rtl}
                onChange={setRtl}
                options={[
                  { value: "ltr", label: t.leftBinding },
                  { value: "rtl", label: t.rightBinding },
                ]}
              />
            </div>
            <MoreOptions c={c}>
              <NumberField label={t.signature} value={sigs} onChange={setSigs} min={0} max={50} className="w-full sm:w-56" hint={t.signatureHint} />
              <div className="min-w-48 flex-1">
                <Slider label={t.gutter} value={gutter} onChange={setGutter} min={0} max={30} showValue formatValue={(v) => `${v} mm`} thumbLabel={t.gutter} />
              </div>
              <div className="min-w-48 flex-1">
                <Slider label={t.margin} value={margin} onChange={setMargin} min={0} max={20} showValue formatValue={(v) => `${v} mm`} thumbLabel={t.margin} />
              </div>
              <div className="pt-7">
                <Check label={t.foldMarks} v={marks} set={setMarks} />
              </div>
            </MoreOptions>
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="primary" size="lg" isLoading={busy} onClick={run}>
                {t.create}
              </Button>
            </div>
          </div>
          <p className="text-sm text-text-secondary">{fmt(t.summary, { pages: pdf.pages, sheets: sides.length / 2, blanks })}</p>
        </>
      )}
      <ErrorText msg={err} />
      <ResultCard c={c} blob={out} filename={`${baseName(pdf.file?.name ?? "pdf")}-booklet.pdf`} text={fmt(t.sheets, { n: sides.length / 2 })} />
      {out && <div className="panel text-sm text-text-secondary">{t.howToPrint}</div>}
      {sides.length > 0 && sides.length <= 400 && (
        <DataTable numeric={[0]} head={[t.sheetCol, t.side, t.leftCol, t.rightCol]} rows={sides.map(([l, r], i) => [Math.floor(i / 2) + 1, i % 2 ? t.back : t.front, label(l), label(r)])} className="max-h-80" />
      )}
    </div>
  );
}
