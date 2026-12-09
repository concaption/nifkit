"use client";
// Page numbers: position, format (localized "Page n of total", roman, letters, custom), start number, page range,
// skip the cover page, mirrored outer corners for double-sided printing.
import { useEffect, useRef, useState } from "react";
import type { PDFDocument } from "pdf-lib";
import { Download } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Check, MoreOptions, Controls, ErrorText, FileResult, Presets, baseName, usePresets, type ToolProps } from "./kit";
import { openPdfLib, pdfBlob, tryRanges } from "./_pdf/core";
import { PdfInput, usePdfFile } from "./_pdf/PdfFile";
import { PositionPicker, RangeField, StampLayout, StampPreview, StyleControls, defaultStyle, stampPages, type Pos, type Style } from "./_pdf/stamp";

export function roman(n: number) {
  const m: [number, string][] = [[1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"], [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]];
  let s = "";
  for (const [v, r] of m) while (n >= v) (s += r), (n -= v);
  return s;
}
export function letters(n: number) {
  let s = "";
  for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(97 + ((n - 1) % 26)) + s;
  return s;
}

const FORMATS = ["{n}", "{n} / {total}", "Page {n}", "Page {n} of {total}", "- {n} -", "{roman}", "{ROMAN}", "{letter}"];

export default function PdfPageNumbers({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const [pos, setPos] = useState<Pos>("bc");
  const [format, setFormat] = useState(FORMATS[3]);
  const [custom, setCustom] = useState("");
  const [start, setStart] = useState<number | null>(1);
  const [range, setRange] = useState("");
  const [mirror, setMirror] = useState(false);
  const [countAll, setCountAll] = useState(false);
  const [skipCover, setSkipCover] = useState(false);
  const [result, setResult] = useState<Blob | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<Style>({ ...defaultStyle, size: 10 });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const presets = usePresets(
    [
      { id: "report", label: t.pReport, hint: t.pReportHint, values: { pos: "bc" as Pos, format: "Page {n} of {total}", mirror: false } },
      { id: "simple", label: t.pSimple, hint: t.pSimpleHint, values: { pos: "bc" as Pos, format: "{n}", mirror: false } },
      { id: "book", label: t.pBook, hint: t.pBookHint, values: { pos: "br" as Pos, format: "{n}", mirror: true } },
      { id: "roman", label: t.pRoman, hint: t.pRomanHint, values: { pos: "bc" as Pos, format: "{roman}", mirror: false } },
    ],
    { pos: [pos, setPos], format: [format, setFormat], mirror: [mirror, setMirror] },
  );

  // "Skip the cover" drops page 1 from whatever range is set; numbering then starts on page 2 (unless counting all).
  const targets = (() => {
    const r = tryRanges(range, pdf.pages);
    return r && skipCover ? r.filter((i) => i > 0) : r;
  })();
  useEffect(() => setResult(null), [pdf.version, pos, format, custom, start, range, mirror, countAll, skipCover, style]);
  useEffect(() => {
    if (result) resultRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [result]);
  // "Page {n}" and "Page {n} of {total}" are whole-sentence templates per locale (fmtPage, fmtPageOf), so word
  // order follows the language (zh: 第 {n} 页，共 {total} 页). Until a locale has them, the English template is
  // merged in; then the older pageWord / ofWord pair still gives a translated label.
  const wordsTranslated = t.pageWord !== "Page" || t.ofWord !== "of";
  const localize = (f: string) =>
    f === "Page {n}"
      ? t.fmtPage === "Page {n}" && wordsTranslated ? `${t.pageWord} {n}` : (t.fmtPage ?? f)
      : f === "Page {n} of {total}"
        ? t.fmtPageOf === "Page {n} of {total}" && wordsTranslated ? `${t.pageWord} {n} ${t.ofWord} {total}` : (t.fmtPageOf ?? f)
        : f;
  const tpl = format === "custom" ? custom : localize(format);
  const label = (k: number, i: number) => {
    const total = countAll ? pdf.pages : (targets?.length ?? pdf.pages);
    const n = (start ?? 1) + (countAll ? i : k);
    return tpl
      .replaceAll("{n}", String(n))
      .replaceAll("{total}", String(total + (start ?? 1) - 1))
      .replaceAll("{roman}", roman(n))
      .replaceAll("{ROMAN}", roman(n).toUpperCase())
      .replaceAll("{letter}", letters(n));
  };
  const posFor = (i: number): Pos => {
    if (!mirror || pos[1] === "c" || i % 2 === 0) return pos;
    return `${pos[0]}${pos[1] === "l" ? "r" : "l"}` as Pos;
  };
  const apply = async (doc: PDFDocument, idx: number[], origOf: (j: number) => number, kOf: (j: number) => number) => {
    await stampPages(doc, idx, (j, pi) => [{ pos: posFor(origOf(pi)), text: label(kOf(j), origOf(pi)) }], style);
  };
  const run = async () => {
    if (!pdf.bytes || !pdf.file || !targets) return;
    setBusy(true);
    setErr("");
    try {
      const doc = await openPdfLib(pdf.bytes);
      await apply(
        doc,
        targets,
        (pi) => pi,
        (j) => j,
      );
      setResult(pdfBlob(await doc.save({ useObjectStreams: true })));
    } catch {
      setErr(t.failed);
    }
    setBusy(false);
  };
  const first = targets?.[0] ?? -1;
  return (
    <div className="space-y-4">
      <Presets ctl={presets} c={c} />
      <PdfInput pdf={pdf} t={t} c={c} />
      {pdf.ready && (
        <>
          <StampLayout
            preview={<StampPreview
            bytes={pdf.bytes}
            pageIndex={first}
            label={t.preview}
            deps={[pos, tpl, start, mirror, countAll, skipCover, style, range]}
            apply={(doc, orig) =>
              apply(
                doc,
                [0],
                () => orig,
                () => 0,
              )
            }
          />}
            action={
              <div className="flex justify-end">
                <Button className="w-full gap-1.5" isLoading={busy} disabled={!targets?.length || !tpl.trim()} onClick={run}>
                  <Download size={16} aria-hidden="true" />
                  {t.save}
                </Button>
              </div>
            }
          >
            <Controls>
              <PositionPicker value={pos} onChange={setPos} label={t.position} labels={t} allowed={["tl", "tc", "tr", "bl", "bc", "br"]} />
              <Select
                label={t.format}
                value={format}
                onChange={setFormat}
                containerClassName="w-52"
                options={[...FORMATS.map((f) => ({ value: f, label: localize(f) })), { value: "custom", label: t.custom }]}
              />
              {format === "custom" && (
                <div className="min-w-48 flex-1">
                  <label className="label" htmlFor="pn-custom">
                    {t.customFormat}
                  </label>
                  <input id="pn-custom" className="field" dir="auto" value={custom} placeholder="{n} / {total}" onChange={(e) => setCustom(e.target.value)} />
                  <p className="mt-1 text-xs text-text-tertiary">{t.tokensHint}</p>
                </div>
              )}
              <NumberField label={t.startAt} value={start} onChange={setStart} min={0} max={99999} step={1} className="w-28" />
              <RangeField value={range} onChange={setRange} t={t} ok={!!targets} />
              {pdf.pages > 1 && <Check label={t.skipCover} v={skipCover} set={setSkipCover} />}
              <MoreOptions c={c} className="w-full">
                <StyleControls style={style} set={setStyle} t={t} />
                <Check label={t.mirror} v={mirror} set={setMirror} />
                <Check label={t.countAll} v={countAll} set={setCountAll} />
              </MoreOptions>
            </Controls>
          </StampLayout>
          <ErrorText msg={err} />
          <div ref={resultRef}>{result && pdf.file && <FileResult c={c} blob={result} filename={`${baseName(pdf.file.name)}-numbered.pdf`} />}</div>
        </>
      )}
    </div>
  );
}
