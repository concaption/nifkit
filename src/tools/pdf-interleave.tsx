"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Check, Controls, ErrorText, Field, baseName, fmt, type ToolProps } from "./kit";
import { loadPdfLib, pdfBlob } from "./pdf";
import { PdfPicker, pickerText, usePdfFile } from "./_pdf-2/file";
import { samplePdf } from "./_pdf/sample";
import { LabeledSegmented, ResultCard } from "./_pdf-2/ui";

type Mode = "two" | "one";

/** Order of [source, index] pairs: front 1, back 1, front 2, back 2... */
export function interleaveOrder(fronts: number, backs: number, reverseBacks: boolean): [0 | 1, number][] {
  const out: [0 | 1, number][] = [];
  const b = Array.from({ length: backs }, (_, i) => i);
  if (reverseBacks) b.reverse();
  for (let i = 0; i < Math.max(fronts, backs); i++) {
    if (i < fronts) out.push([0, i]);
    if (i < backs) out.push([1, b[i]]);
  }
  return out;
}

export default function PdfInterleave({ t, c }: ToolProps) {
  const fronts = usePdfFile();
  const backs = usePdfFile();
  const [mode, setMode] = useState<Mode>("two");
  const [reverse, setReverse] = useState(true);
  const [out, setOut] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => setOut(null), [fronts.bytes, backs.bytes, mode, reverse]);

  const ready = mode === "two" ? !!fronts.bytes && !!backs.bytes : !!fronts.bytes;
  const mismatch = mode === "two" ? fronts.pages && backs.pages && fronts.pages !== backs.pages : fronts.pages % 2 === 1;

  const run = async () => {
    setBusy(true);
    setErr("");
    try {
      const { PDFDocument } = await loadPdfLib();
      const a = await PDFDocument.load(fronts.bytes!, { updateMetadata: false });
      const b = mode === "two" ? await PDFDocument.load(backs.bytes!, { updateMetadata: false }) : a;
      let order: [0 | 1, number][];
      if (mode === "two") order = interleaveOrder(a.getPageCount(), b.getPageCount(), reverse);
      else {
        // One file: the first half are fronts, the second half backs.
        const half = Math.ceil(a.getPageCount() / 2);
        order = interleaveOrder(half, a.getPageCount() - half, reverse).map(([s, i]) => [0, s === 0 ? i : half + i]);
      }
      const doc = await PDFDocument.create();
      const fromA = await doc.copyPages(a, order.filter(([s]) => s === 0).map(([, i]) => i));
      const fromB = mode === "two" ? await doc.copyPages(b, order.filter(([s]) => s === 1).map(([, i]) => i)) : [];
      let ia = 0,
        ib = 0;
      for (const [s] of order) doc.addPage(s === 0 ? fromA[ia++] : fromB[ib++]);
      setOut(pdfBlob(await doc.save()));
    } catch {
      setErr(t.failed);
    } finally {
      setBusy(false);
    }
  };

  const total = mode === "two" ? fronts.pages + backs.pages : fronts.pages;
  return (
    <div className="space-y-4">
      <Controls>
        <LabeledSegmented
          label={t.mode}
          value={mode}
          onChange={setMode}
          options={[
            { value: "two", label: t.twoFiles },
            { value: "one", label: t.oneFile },
          ]}
        />
        <Check label={t.reverse} v={reverse} set={setReverse} />
      </Controls>
      <div className={mode === "two" ? "grid gap-4 lg:grid-cols-2" : ""}>
        <Field label={mode === "two" ? t.frontsLabel : t.oneLabel}>
          <PdfPicker
            c={c}
            pdf={fronts}
            tx={pickerText(t)}
            sample={async () => {
              if (mode === "one") return [await samplePdf({ pages: 6, labels: [1, 3, 5, 6, 4, 2], file: "scan.pdf" })];
              if (!backs.file) samplePdf({ pages: 3, labels: reverse ? [6, 4, 2] : [2, 4, 6], file: "backs.pdf" }).then((f) => backs.pick(f));
              return [await samplePdf({ pages: 3, labels: [1, 3, 5], file: "fronts.pdf" })];
            }}
          />
        </Field>
        {mode === "two" && (
          <Field label={t.backsLabel}>
            <PdfPicker c={c} pdf={backs} tx={pickerText(t)} sample={async () => [await samplePdf({ pages: 3, labels: reverse ? [6, 4, 2] : [2, 4, 6], file: "backs.pdf" })]} />
          </Field>
        )}
      </div>
      <p className="text-sm text-text-secondary">{mode === "two" ? t.howTwo : t.howOne}</p>
      {ready && mismatch ? <p className="text-sm text-semantic-warning">{mode === "two" ? fmt(t.mismatch, { a: fronts.pages, b: backs.pages }) : t.oddCount}</p> : null}
      {ready && (
        <Button variant="primary" size="lg" isLoading={busy} onClick={run}>
          {t.merge}
        </Button>
      )}
      <ErrorText msg={err} />
      <ResultCard c={c} blob={out} filename={`${baseName(fronts.file?.name ?? "scan")}-merged.pdf`} text={fmt(t.pagesCount, { n: total })} />
    </div>
  );
}
