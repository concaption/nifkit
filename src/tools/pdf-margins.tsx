"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Check, Controls, ErrorText, baseName, type ToolProps } from "./kit";
import { loadPdfLib, pdfBlob } from "./pdf";
import { PdfPicker, pickerText, usePdfFile } from "./_pdf-2/file";
import { LabeledSegmented, ResultCard } from "./_pdf-2/ui";
import { cropBoxOf, rotationOf, toPt, transformPage, visualToBoxSides, type Sides } from "./_pdf-2/util";

type Unit = "mm" | "in" | "pt";
type Mode = "grow" | "shrink";
type Which = "all" | "odd" | "even";

export default function PdfMargins({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const [unit, setUnit] = useState<Unit>("mm");
  const [m, setM] = useState<Record<keyof Sides, number | null>>({ top: 10, right: 10, bottom: 10, left: 10 });
  const [linked, setLinked] = useState(true);
  const [mode, setMode] = useState<Mode>("grow");
  const [which, setWhich] = useState<Which>("all");
  const [mirror, setMirror] = useState(false);
  const [out, setOut] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => setOut(null), [pdf.bytes, unit, m, mode, which, mirror]);

  const setSide = (k: keyof Sides, v: number | null) => setM(linked ? { top: v, right: v, bottom: v, left: v } : { ...m, [k]: v });

  const run = async () => {
    if (!pdf.bytes) return;
    setBusy(true);
    setErr("");
    try {
      const { PDFDocument } = await loadPdfLib();
      const doc = await PDFDocument.load(pdf.bytes, { updateMetadata: false });
      const pt = (k: keyof Sides) => toPt(m[k] ?? 0, unit);
      const base: Sides = { top: pt("top"), right: pt("right"), bottom: pt("bottom"), left: pt("left") };
      const pages = doc.getPages();
      for (let i = 0; i < pages.length; i++) {
        const odd = i % 2 === 0;
        if ((which === "odd" && !odd) || (which === "even" && odd)) continue;
        // Mirrored: left/right swap on even (left-hand) pages so the inner margin stays inside.
        const vis = mirror && !odd ? { ...base, left: base.right, right: base.left } : base;
        const page = pages[i];
        const cb = cropBoxOf(page);
        const sd = visualToBoxSides(rotationOf(page), vis);
        if (mode === "grow") {
          await transformPage(doc, page, 1, 0, 0, { x: cb.x - sd.left, y: cb.y - sd.bottom, w: cb.w + sd.left + sd.right, h: cb.h + sd.top + sd.bottom }, cb);
        } else {
          const iw = cb.w - sd.left - sd.right,
            ih = cb.h - sd.top - sd.bottom;
          if (iw <= 10 || ih <= 10) throw new Error("too big");
          const s = Math.min(iw / cb.w, ih / cb.h);
          const dx = cb.x + sd.left + (iw - s * cb.w) / 2 - s * cb.x;
          const dy = cb.y + sd.bottom + (ih - s * cb.h) / 2 - s * cb.y;
          await transformPage(doc, page, s, dx, dy, cb, cb);
        }
      }
      setOut(pdfBlob(await doc.save()));
    } catch (e) {
      setErr(e instanceof Error && e.message === "too big" ? t.tooBig : t.failed);
    } finally {
      setBusy(false);
    }
  };

  const sides: [keyof Sides, string][] = [
    ["top", t.top],
    ["bottom", t.bottom],
    ["left", mirror ? t.inner : t.left],
    ["right", mirror ? t.outer : t.right],
  ];
  return (
    <div className="space-y-4">
      <PdfPicker c={c} pdf={pdf} tx={pickerText(t)} />
      {pdf.bytes && (
        <>
          <Controls>
            {sides.map(([k, label]) => (
              <NumberField key={k} label={label} value={m[k]} onChange={(v) => setSide(k, v)} min={0} max={unit === "pt" ? 2000 : unit === "mm" ? 700 : 28} step={unit === "in" ? 0.1 : 1} suffix={unit} className="w-36" />
            ))}
            <LabeledSegmented
              label={t.unit}
              value={unit}
              onChange={setUnit}
              options={[
                { value: "mm", label: "mm" },
                { value: "in", label: "in" },
                { value: "pt", label: "pt" },
              ]}
            />
            <Check label={t.linked} v={linked} set={setLinked} />
          </Controls>
          <Controls>
            <LabeledSegmented
              label={t.mode}
              value={mode}
              onChange={setMode}
              options={[
                { value: "grow", label: t.grow },
                { value: "shrink", label: t.shrink },
              ]}
            />
            <Select
              label={t.apply}
              value={which}
              onChange={(v) => setWhich(v as Which)}
              containerClassName="w-44"
              options={[
                { value: "all", label: t.all },
                { value: "odd", label: t.odd },
                { value: "even", label: t.even },
              ]}
            />
            <Check label={t.mirror} v={mirror} set={setMirror} />
            <Button variant="primary" size="lg" isLoading={busy} onClick={run}>
              {t.add}
            </Button>
          </Controls>
          <p className="text-sm text-text-secondary">{mode === "grow" ? t.growInfo : t.shrinkInfo}</p>
        </>
      )}
      <ErrorText msg={err} />
      <ResultCard c={c} blob={out} filename={`${baseName(pdf.file?.name ?? "pdf")}-margins.pdf`} />
    </div>
  );
}
