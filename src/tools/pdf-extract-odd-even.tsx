"use client";
import { useEffect, useState } from "react";
import { Check, Controls, ErrorText, baseName, fmt, type ToolProps } from "./kit";
import { loadPdfLib, pdfBlob } from "./pdf";
import { PdfPicker, pickerText, usePdfFile } from "./_pdf-2/file";
import { LabeledSegmented, ResultCard } from "./_pdf-2/ui";

type Mode = "odd" | "even" | "both";
type Out = { blob: Blob; name: string; count: number };

export default function PdfExtractOddEven({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const [mode, setMode] = useState<Mode>("odd");
  const [reverse, setReverse] = useState(false);
  const [outs, setOuts] = useState<Out[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  // Cheap: rebuild the result whenever the file or a setting changes.
  useEffect(() => {
    setOuts([]);
    if (pdf.bytes) run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdf.bytes, mode, reverse]);

  async function run() {
    if (!pdf.bytes) return;
    setBusy(true);
    setErr("");
    try {
      const { PDFDocument } = await loadPdfLib();
      const src = await PDFDocument.load(pdf.bytes, { updateMetadata: false });
      const all = src.getPageIndices();
      const make = async (parity: 0 | 1, label: string): Promise<Out | null> => {
        let idx = all.filter((i) => i % 2 === parity); // index 0 = page 1 (odd)
        if (!idx.length) return null;
        if (reverse) idx = idx.reverse();
        const out = await PDFDocument.create();
        for (const p of await out.copyPages(src, idx)) out.addPage(p);
        return { blob: pdfBlob(await out.save()), name: `${baseName(pdf.file!.name)}-${label}.pdf`, count: idx.length };
      };
      const list = mode === "both" ? [await make(0, "odd"), await make(1, "even")] : [await make(mode === "odd" ? 0 : 1, mode)];
      const ok = list.filter((x): x is Out => !!x);
      if (!ok.length) setErr(t.noEven);
      setOuts(ok);
    } catch {
      setErr(t.failed);
    } finally {
      setBusy(false);
    }
  }

  const odd = Math.ceil(pdf.pages / 2),
    even = Math.floor(pdf.pages / 2);
  return (
    <div className="space-y-4">
      <PdfPicker c={c} pdf={pdf} tx={pickerText(t)} />
      {pdf.bytes && (
        <Controls>
          <LabeledSegmented
            label={t.which}
            value={mode}
            onChange={setMode}
            options={[
              { value: "odd", label: `${t.odd} (${odd})` },
              { value: "even", label: `${t.even} (${even})` },
              { value: "both", label: t.both },
            ]}
          />
          <Check label={t.reverse} v={reverse} set={setReverse} />
        </Controls>
      )}
      {pdf.bytes && <p className="text-sm text-text-secondary">{t.tip}</p>}
      <ErrorText msg={err} />
      {pdf.bytes && (
        <div aria-live="polite" aria-busy={busy} className="min-h-[4.5rem] space-y-4">
          {outs.map((o) => (
            <ResultCard key={o.name} c={c} blob={o.blob} filename={o.name} text={fmt(t.pagesCount, { n: o.count })} />
          ))}
        </div>
      )}
    </div>
  );
}
