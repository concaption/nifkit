"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Check, Disclosure, EditorLayout, ErrorText, InspectorSection, baseName, fmt, type ToolProps } from "./kit";
import { loadPdfLib, pdfBlob } from "./pdf";
import { pdfSample } from "./_pdf/sample";
import { PdfPicker, pickerText, usePdfFile } from "./_pdf-2/file";
import { DataTable, LabeledSegmented, ResultCard, useObjectUrl } from "./_pdf-2/ui";
import { CoverImage, coverArt } from "./_pdf-2/CoverImage";
import { BookletPreview, slotName } from "./_pdf-2/BookletPreview";
import { BACK_ART, BLANK, FOLD_MARK, FRONT_ART, bookletPlan, bookletSides, bookletSpreads, sheetLayout, type BlankPlace } from "./_pdf-2/booklet";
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
  const results = useRef<HTMLDivElement>(null);
  const paper = useMemo(() => (sheet === "auto" ? null : paperById(sheet)), [sheet]);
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
    const { W, H, boxes } = sheetLayout(paper, fv, margin * MM, gutter * MM);
    const art: Record<number, Awaited<ReturnType<typeof doc.embedJpg>>> = {};
    if (part.flat().includes(FRONT_ART) && front) art[FRONT_ART] = await doc.embedJpg(await coverArt(front, boxes[0].w / boxes[0].h, fill === "fill"));
    if (part.flat().includes(BACK_ART) && back) art[BACK_ART] = await doc.embedJpg(await coverArt(back, boxes[0].w / boxes[0].h, fill === "fill"));
    for (const pair of part) {
      const s = doc.addPage([W, H]);
      for (const side of [0, 1] as const) {
        const k = pair[side];
        const b = boxes[side];
        if (k >= 0) await placePage(s, embedded[k], b, side ? "start" : "end");
        else if (art[k]) s.drawImage(art[k], { x: b.x, y: b.y, width: b.w, height: b.h });
      }
      if (marks) for (const y of [0, H - FOLD_MARK]) s.drawLine({ start: { x: W / 2, y }, end: { x: W / 2, y: y + FOLD_MARK }, color: rgb(0.5, 0.5, 0.5), thickness: 0.5 });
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

  // The finished files appear under the editor: bring them into view.
  useEffect(() => {
    if (out) results.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [out]);

  const label = (k: number) => (k < 0 ? slotName(t, k) : String(k + 1));
  const blanks = order.filter((k) => k === BLANK).length;
  const total = pdf.pages + (front ? 1 : 0) + (back ? 1 : 0);
  return (
    <div className="space-y-4">
      <PdfPicker c={c} pdf={pdf} tx={pickerText(t)} sample={pdfSample({ pages: 10 })} />
      {pdf.bytes && (
        <EditorLayout
          inspectorLabel={t.settingsTitle}
          canvas={
            <BookletPreview
              t={t}
              bytes={pdf.bytes}
              spreads={spreads}
              sides={sides}
              rtl={rtl === "rtl"}
              art={{ [FRONT_ART]: frontUrl, [BACK_ART]: backUrl }}
              look={{ paper, margin, gutter, marks, fill: fill === "fill", perStack: oneStack ? 0 : (sigs ?? 0), split: canSplit && split }}
            />
          }
          inspector={
            <>
              <InspectorSection label={t.paperTitle}>
                <div className="space-y-4">
                  <Select
                    label={t.sheet}
                    size="sm"
                    value={sheet}
                    onChange={setSheet}
                    options={[{ value: "auto", label: t.autoSheet }, ...PAPERS.filter((p) => ["a3", "a4", "letter", "tabloid", "legal"].includes(p.id)).map((p) => ({ value: p.id, label: p.name }))]}
                  />
                  <Select
                    label={t.binding}
                    size="sm"
                    value={rtl}
                    onChange={(v) => setRtl(v as "ltr" | "rtl")}
                    options={[
                      { value: "ltr", label: t.leftBinding },
                      { value: "rtl", label: t.rightBinding },
                    ]}
                  />
                </div>
              </InspectorSection>
              <InspectorSection label={t.coverTitle}>
                <div className="space-y-4">
                  {pad > 0 && total > 1 && (
                    <Select
                      label={t.blankPlace}
                      size="sm"
                      value={where}
                      onChange={(v) => setPlace(v as BlankPlace)}
                      options={[
                        ...(back ? [] : [{ value: "end", label: t.placeEnd }]),
                        { value: "beforeLast", label: back ? t.placeBeforeBack : fmt(t.placeKeep, { n: pdf.pages }) },
                        { value: "afterFirst", label: t.placeAfterFirst },
                        { value: "split", label: t.placeSplit },
                        { value: "custom", label: t.placeCustom },
                      ]}
                    />
                  )}
                  {pad > 0 && total > 1 && where === "custom" && <NumberField label={t.afterPage} value={after} onChange={setAfter} min={1} max={pdf.pages} />}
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
                  <div>
                    <Check label={t.insideBlank} v={insideBlank} set={setInsideBlank} />
                    {canSplit && <Check label={t.splitCover} v={split} set={setSplit} />}
                  </div>
                </div>
              </InspectorSection>
              <InspectorSection label={t.spacingTitle}>
                <div className="space-y-4">
                  <Slider label={t.gutter} value={gutter} onChange={setGutter} min={0} max={30} showValue formatValue={(v) => `${v} mm`} thumbLabel={t.gutter} />
                  <Slider label={t.margin} value={margin} onChange={setMargin} min={0} max={20} showValue formatValue={(v) => `${v} mm`} thumbLabel={t.margin} />
                  <Check label={t.foldMarks} v={marks} set={setMarks} />
                  <NumberField label={t.signature} value={sigs} onChange={setSigs} min={0} max={50} hint={t.signatureHint} />
                </div>
              </InspectorSection>
              {/* Always in reach while the settings scroll. */}
              <div className="z-10 -mx-4 -mb-4 space-y-2 border-t border-border bg-surface-card p-4 md:sticky md:-bottom-5 md:-mx-5 md:-mb-5 md:px-5">
                <p className="text-xs text-text-secondary">{fmt(t.summaryAll, { pages: total, sheets: sides.length / 2, blanks })}</p>
                <Button variant="primary" className="w-full" isLoading={busy} onClick={run}>
                  {t.create}
                </Button>
              </div>
            </>
          }
        />
      )}
      <ErrorText msg={err} />
      <div ref={results} className="scroll-mb-6 scroll-mt-20 space-y-4 empty:hidden">
        <ResultCard c={c} blob={cover} filename={`${baseName(pdf.file?.name ?? "pdf")}-cover.pdf`} text={t.coverSheet} />
        <ResultCard c={c} blob={out} filename={`${baseName(pdf.file?.name ?? "pdf")}-${cover ? "inside" : "booklet"}.pdf`} text={fmt(t.sheets, { n: sides.length / 2 - (cover ? 1 : 0) })} />
        {out && <div className="panel text-sm text-text-secondary">{t.howToPrint}</div>}
      </div>
      {sides.length > 0 && sides.length <= 400 && (
        <Disclosure summary={t.orderTitle}>
          <DataTable numeric={[0]} head={[t.sheetCol, t.side, t.leftCol, t.rightCol]} rows={sides.map(([l, r], i) => [Math.floor(i / 2) + 1, i % 2 ? t.back : t.front, label(l), label(r)])} className="max-h-[20rem]" />
        </Disclosure>
      )}
    </div>
  );
}
