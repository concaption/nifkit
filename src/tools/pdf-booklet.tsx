"use client";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Check, ErrorText, MoreOptions, baseName, fmt, type ToolProps } from "./kit";
import { loadPdfLib, pdfBlob } from "./pdf";
import { pdfSample } from "./_pdf/sample";
import { PdfPicker, pickerText, usePdfFile } from "./_pdf-2/file";
import { DataTable, LabeledSegmented, ResultCard, useObjectUrl } from "./_pdf-2/ui";
import { CoverImage, coverArt } from "./_pdf-2/CoverImage";
import { BookletPreview, slotName } from "./_pdf-2/BookletPreview";
import { BACK_ART, BLANK, FRONT_ART, bookletPlan, bookletSides, bookletSpreads, type BlankPlace } from "./_pdf-2/booklet";
import { MM, PAPERS, embedVisible, paperById, placePage } from "./_pdf-2/util";

export default function PdfBooklet({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const [sheet, setSheet] = useState("auto");
  const [rtl, setRtl] = useState<"ltr" | "rtl">("ltr");
  const [place, setPlace] = useState<BlankPlace>("end");
  const [after, setAfter] = useState<number | null>(1);
  const [insideBlank, setInsideBlank] = useState(false);
  const [front, setFront] = useState<File | null>(null);
  const [back, setBack] = useState<File | null>(null);
  const [fill, setFill] = useState<"fill" | "fit">("fill");
  const [split, setSplit] = useState(false);
  const [sigs, setSigs] = useState<number | null>(0);
  const [gutter, setGutter] = useState(0);
  const [margin, setMargin] = useState(0);
  const [marks, setMarks] = useState(false);
  const [out, setOut] = useState<Blob | null>(null);
  const [cover, setCover] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => {
    setOut(null);
    setCover(null);
  }, [pdf.bytes, sheet, rtl, place, after, insideBlank, front, back, fill, split, sigs, gutter, margin, marks]);
  const frontUrl = useObjectUrl(front);
  const backUrl = useObjectUrl(back);

  // With a back cover image nothing can follow it, so "at the end" means just before it.
  const where: BlankPlace = back && place === "end" ? "beforeLast" : place;
  const { order, pad } = useMemo(() => bookletPlan(pdf.pages, { place: where, after: after ?? 1, insideBlank, front: !!front, back: !!back }), [pdf.pages, where, after, insideBlank, front, back]);
  const sides = useMemo(() => bookletSides(order, sigs ?? 0, rtl === "rtl"), [order, sigs, rtl]);
  const spreads = useMemo(() => bookletSpreads(order, rtl === "rtl"), [order, rtl]);

  const oneStack = !sigs || order.length <= sigs * 4;
  const canSplit = oneStack && sides.length > 2;

  const build = async (part: [number, number][]) => {
    const { PDFDocument, rgb } = await loadPdfLib();
    const src = await PDFDocument.load(pdf.bytes!, { updateMetadata: false });
    const doc = await PDFDocument.create();
    const embedded = await embedVisible(doc, src.getPages());
    const first = embedded[0];
    const fv = first.rot % 180 ? { w: first.emb.height, h: first.emb.width } : { w: first.emb.width, h: first.emb.height };
    // Sheet is landscape: two pages side by side.
    const paper = sheet === "auto" ? { w: fv.h, h: fv.w * 2 } : paperById(sheet);
    const W = Math.max(paper.w, paper.h),
      H = Math.min(paper.w, paper.h);
    const m = margin * MM,
      g = (gutter * MM) / 2;
    const half = W / 2;
    const bw = half - m - g,
      bh = H - 2 * m;
    const art: Record<number, Awaited<ReturnType<typeof doc.embedJpg>>> = {};
    if (part.flat().includes(FRONT_ART) && front) art[FRONT_ART] = await doc.embedJpg(await coverArt(front, bw / bh, fill === "fill"));
    if (part.flat().includes(BACK_ART) && back) art[BACK_ART] = await doc.embedJpg(await coverArt(back, bw / bh, fill === "fill"));
    for (const pair of part) {
      const s = doc.addPage([W, H]);
      for (const side of [0, 1] as const) {
        const k = pair[side];
        const x = side ? half + g : m;
        if (k >= 0) await placePage(s, embedded[k], { x, y: m, w: bw, h: bh }, side ? "start" : "end");
        else if (art[k]) s.drawImage(art[k], { x, y: m, width: bw, height: bh });
      }
      if (marks) for (const y of [0, H - 12]) s.drawLine({ start: { x: half, y }, end: { x: half, y: y + 12 }, color: rgb(0.5, 0.5, 0.5), thickness: 0.5 });
    }
    return pdfBlob(await doc.save());
  };

  const run = async () => {
    if (!pdf.bytes) return;
    setBusy(true);
    setErr("");
    try {
      // The cover sheet is only the outermost sheet when the whole booklet is one stack.
      if (canSplit && split) {
        setCover(await build(sides.slice(0, 2)));
        setOut(await build(sides.slice(2)));
      } else setOut(await build(sides));
    } catch {
      setErr(t.failed);
    } finally {
      setBusy(false);
    }
  };

  const label = (k: number) => (k < 0 ? slotName(t, k) : String(k + 1));
  const blanks = order.filter((k) => k === BLANK).length;
  const total = pdf.pages + (front ? 1 : 0) + (back ? 1 : 0);
  return (
    <div className="space-y-4">
      <PdfPicker c={c} pdf={pdf} tx={pickerText(t)} sample={pdfSample({ pages: 10 })} />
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
            <fieldset className="space-y-4 border-t border-border pt-4">
              <legend className="float-start mb-3 w-full text-sm font-semibold text-text-primary">{t.coverTitle}</legend>
              {pad > 0 && total > 1 && (
              <div className="clear-both flex flex-wrap items-end gap-4">
                <Select
                    label={t.blankPlace}
                    value={where}
                    onChange={(v) => setPlace(v as BlankPlace)}
                    containerClassName="w-full sm:w-80"
                    options={[
                      ...(back ? [] : [{ value: "end", label: t.placeEnd }]),
                      { value: "beforeLast", label: back ? t.placeBeforeBack : fmt(t.placeKeep, { n: pdf.pages }) },
                      { value: "afterFirst", label: t.placeAfterFirst },
                      { value: "split", label: t.placeSplit },
                      { value: "custom", label: t.placeCustom },
                    ]}
                  />
                {where === "custom" && <NumberField label={t.afterPage} value={after} onChange={setAfter} min={1} max={pdf.pages} className="w-full sm:w-40" />}
              </div>
              )}
              <div className="clear-both flex flex-wrap gap-4">
                <CoverImage c={c} label={t.frontImage} hint={t.addImage} file={front} url={frontUrl} onChange={setFront} />
                <CoverImage c={c} label={t.backImage} hint={t.addImage} file={back} url={backUrl} onChange={setBack} />
                {(front || back) && (
                  <LabeledSegmented
                    label={t.imageFit}
                    value={fill}
                    onChange={setFill}
                    options={[
                      { value: "fill", label: t.fitFill },
                      { value: "fit", label: t.fitWhole },
                    ]}
                  />
                )}
              </div>
              <div className="flex flex-wrap gap-x-6 gap-y-3">
                <Check label={t.insideBlank} v={insideBlank} set={setInsideBlank} />
                {canSplit && <Check label={t.splitCover} v={split} set={setSplit} />}
              </div>
            </fieldset>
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
          <p className="text-sm text-text-secondary">{fmt(t.summaryAll, { pages: total, sheets: sides.length / 2, blanks })}</p>
          <BookletPreview t={t} bytes={pdf.bytes} spreads={spreads} rtl={rtl === "rtl"} art={{ [FRONT_ART]: frontUrl, [BACK_ART]: backUrl }} fill={fill === "fill"} />
        </>
      )}
      <ErrorText msg={err} />
      <ResultCard c={c} blob={cover} filename={`${baseName(pdf.file?.name ?? "pdf")}-cover.pdf`} text={t.coverSheet} />
      <ResultCard c={c} blob={out} filename={`${baseName(pdf.file?.name ?? "pdf")}-${cover ? "inside" : "booklet"}.pdf`} text={fmt(t.sheets, { n: sides.length / 2 - (cover ? 1 : 0) })} />
      {out && <div className="panel text-sm text-text-secondary">{t.howToPrint}</div>}
      {sides.length > 0 && sides.length <= 400 && (
        <DataTable numeric={[0]} head={[t.sheetCol, t.side, t.leftCol, t.rightCol]} rows={sides.map(([l, r], i) => [Math.floor(i / 2) + 1, i % 2 ? t.back : t.front, label(l), label(r)])} className="max-h-80" />
      )}
    </div>
  );
}
