"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Check, Controls, ErrorText, Segmented, baseName, fmt, type ToolProps } from "./kit";
import { PdfInput, usePdfFile } from "./_pdf/PdfFile";
import { hexToRgb01 } from "./_pdf/core";
import { samplePdf } from "./_pdf/sample";
import { PAPERS, paperName, toPt, round, fromPt } from "./_pdf-2/util";
import { normalize, open, visual, type NormOpts } from "./_pdf-5/core";
import { ColorField, PdfResult, useJob } from "./_pdf-5/ui";

type Unit = "mm" | "in" | "pt";
const IDS = ["a4", "letter", "legal", "a3", "a5", "b5", "tabloid", "executive"];

/** A sample with mixed page sizes: A4, Letter landscape and a small receipt. */
async function mixedSample() {
  const { PDFDocument } = await import("pdf-lib");
  const parts = [await samplePdf({ pages: 2 }), await samplePdf({ pages: 1, size: [792, 612], hue: 30 }), await samplePdf({ pages: 1, size: [300, 520], hue: 120 })];
  const out = await PDFDocument.create();
  for (const f of parts) {
    const d = await PDFDocument.load(new Uint8Array(await f.arrayBuffer()));
    for (const p of await out.copyPages(d, d.getPageIndices())) out.addPage(p);
  }
  return [new File([(await out.save()) as BlobPart], "mixed-sizes.pdf", { type: "application/pdf" })];
}

export default function NormalizePdfPageSize({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const [paper, setPaper] = useState("a4");
  const [unit, setUnit] = useState<Unit>("mm");
  const [cw, setCw] = useState<number | null>(210);
  const [ch, setCh] = useState<number | null>(297);
  const [orient, setOrient] = useState<NormOpts["orient"]>("auto");
  const [mode, setMode] = useState<NormOpts["mode"]>("fit");
  const [margin, setMargin] = useState<number | null>(0);
  const [only, setOnly] = useState(true);
  const [useBg, setUseBg] = useState(false);
  const [bg, setBg] = useState("#ffffff");
  const [sizes, setSizes] = useState<{ label: string; n: number }[]>([]);
  const job = useJob<{ bytes: Uint8Array; changed: number; total: number }>([pdf.bytes, paper, unit, cw, ch, orient, mode, margin, only, useBg, bg]);

  // Summarise the page sizes in the file.
  useEffect(() => {
    setSizes([]);
    if (!pdf.bytes) return;
    open(pdf.bytes).then((d) => {
      const m = new Map<string, number>();
      for (const p of d.getPages()) {
        const v = visual(p);
        const name = paperName(v.W, v.H);
        const label = `${name ? name + " " : ""}${round(fromPt(v.W, "mm"), 0)} × ${round(fromPt(v.H, "mm"), 0)} mm`;
        m.set(label, (m.get(label) ?? 0) + 1);
      }
      setSizes([...m].map(([label, n]) => ({ label, n })));
    });
  }, [pdf.bytes]);

  const size = paper === "custom" ? { w: toPt(cw ?? 1, unit), h: toPt(ch ?? 1, unit) } : (() => {
    const p = PAPERS.find((x) => x.id === paper)!;
    return { w: p.w, h: p.h };
  })();

  const run = () =>
    job.run(() => normalize(pdf.bytes!, { size, orient, mode, margin: toPt(margin ?? 0, "mm"), onlyDifferent: only, background: useBg ? hexToRgb01(bg) : null }), t.failed);

  return (
    <div className="space-y-4">
      <PdfInput pdf={pdf} t={t} c={c} sample={mixedSample} />
      {pdf.ready && (
        <>
          {sizes.length > 0 && (
            <div className="panel space-y-1">
              <p className="text-sm font-medium text-text-primary">{t.currentSizes}</p>
              <ul className="flex flex-wrap gap-2 text-xs text-text-secondary">
                {sizes.map((s) => (
                  <li key={s.label} className="rounded-md border border-border bg-surface-section px-2 py-0.5 tabular-nums" dir="ltr">
                    {s.label} · {fmt(t.pageCount, { n: s.n })}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <Controls>
            <Select label={t.target} value={paper} onChange={setPaper} containerClassName="w-40" options={[...IDS.map((id) => ({ value: id, label: PAPERS.find((p) => p.id === id)!.name })), { value: "custom", label: t.custom }]} />
            {paper === "custom" && (
              <>
                <div className="w-28">
                  <NumberField label={t.width} value={cw} onChange={setCw} min={1} step={unit === "in" ? 0.1 : 1} />
                </div>
                <div className="w-28">
                  <NumberField label={t.height} value={ch} onChange={setCh} min={1} step={unit === "in" ? 0.1 : 1} />
                </div>
                <Segmented showLabel label={t.unit} value={unit} onChange={setUnit} options={(["mm", "in", "pt"] as Unit[]).map((u) => ({ value: u, label: u }))} />
              </>
            )}
            <Segmented
              showLabel
              label={t.orientation}
              value={orient}
              onChange={setOrient}
              options={[
                { value: "auto", label: t.matchPage },
                { value: "portrait", label: t.portrait },
                { value: "landscape", label: t.landscape },
              ]}
            />
            <Segmented
              showLabel
              label={t.scaling}
              value={mode}
              onChange={setMode}
              options={[
                { value: "fit", label: t.fit },
                { value: "fill", label: t.fill },
                { value: "stretch", label: t.stretch },
              ]}
            />
            <div className="w-32">
              <NumberField label={t.margin} value={margin} onChange={setMargin} min={0} max={50} step={1} suffix="mm" />
            </div>
            <div className="flex w-full flex-wrap items-end gap-x-6 gap-y-3">
              <Check label={t.onlyDifferent} v={only} set={setOnly} />
              <Check label={t.fillBackground} v={useBg} set={setUseBg} />
              {useBg && <ColorField label={t.background} value={bg} onChange={setBg} />}
            </div>
          </Controls>
          <p className="text-sm text-text-secondary">{mode === "fit" ? t.fitInfo : mode === "fill" ? t.fillInfo : t.stretchInfo}</p>
          <Button size="lg" isLoading={job.busy} onClick={run}>
            {t.run}
          </Button>
        </>
      )}
      <ErrorText msg={job.err} />
      <PdfResult c={c} t={t} bytes={job.res?.bytes ?? null} filename={`${baseName(pdf.file?.name ?? "document")}-${paper}.pdf`} extra={job.res ? fmt(t.changed, { n: job.res.changed, total: job.res.total }) : undefined} />
    </div>
  );
}
