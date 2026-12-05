"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Check, Controls, ErrorText, Segmented, Stat, Stats, baseName, fmt, type ToolProps } from "./kit";
import { PdfInput, usePdfFile } from "./_pdf/PdfFile";
import { usePdfjs, useThumbs } from "./_pdf/pages";
import { PAPERS, MM } from "./_pdf-2/util";
import { poster, posterPlan, type PosterOpts } from "./_pdf-5/core";
import { PdfResult, useJob } from "./_pdf-5/ui";

const PAPER_IDS = ["a4", "letter", "a3", "legal", "tabloid", "a5"];

export default function PdfPoster({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const { doc } = usePdfjs(pdf.bytes);
  const thumbs = useThumbs(doc, 240);
  const [page, setPage] = useState<number | null>(1);
  const [paper, setPaper] = useState("a4");
  const [orient, setOrient] = useState<"portrait" | "landscape">("portrait");
  const [mode, setMode] = useState<"grid" | "scale">("grid");
  const [cols, setCols] = useState<number | null>(2);
  const [rows, setRows] = useState<number | null>(2);
  const [scale, setScale] = useState<number | null>(200);
  const [overlap, setOverlap] = useState<number | null>(10);
  const [margin, setMargin] = useState<number | null>(10);
  const [marks, setMarks] = useState(true);
  const [labels, setLabels] = useState(true);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const pg = Math.min(Math.max(1, page ?? 1), Math.max(1, pdf.pages));

  useEffect(() => {
    setSize(null);
    if (!doc) return;
    let live = true;
    doc.getPage(pg).then((p) => {
      const vp = p.getViewport({ scale: 1 });
      if (live) setSize({ w: vp.width, h: vp.height });
    });
    return () => {
      live = false;
    };
  }, [doc, pg]);

  const pp = PAPERS.find((p) => p.id === paper) ?? PAPERS[4];
  const paperSize = orient === "portrait" ? { w: pp.w, h: pp.h } : { w: pp.h, h: pp.w };
  const opts: PosterOpts = { page: pg - 1, paper: paperSize, margin: (margin ?? 0) * MM, overlap: (overlap ?? 0) * MM, mode, cols: cols ?? 1, rows: rows ?? 1, scale: (scale ?? 100) / 100, marks, labels };
  const plan = size ? posterPlan(size.w, size.h, opts) : null;
  const tooMany = !!plan && plan.cols * plan.rows > 400;
  const job = useJob<Uint8Array>([pdf.bytes, pg, paper, orient, mode, cols, rows, scale, overlap, margin, marks, labels]);
  const cm = (pt: number) => (pt / MM / 10).toFixed(1);

  return (
    <div className="space-y-4">
      <PdfInput pdf={pdf} t={t} c={c} />
      {pdf.ready && (
        <>
          <Controls>
            {pdf.pages > 1 && (
              <div className="w-28">
                <NumberField label={t.page1} value={page} onChange={setPage} min={1} max={pdf.pages} step={1} />
              </div>
            )}
            <Select label={t.paper} value={paper} onChange={setPaper} options={PAPER_IDS.map((id) => ({ value: id, label: PAPERS.find((p) => p.id === id)!.name }))} containerClassName="w-36" />
            <Segmented
              showLabel
              label={t.orientation}
              value={orient}
              onChange={setOrient}
              options={[
                { value: "portrait", label: t.portrait },
                { value: "landscape", label: t.landscape },
              ]}
            />
            <Segmented
              showLabel
              label={t.sizeBy}
              value={mode}
              onChange={setMode}
              options={[
                { value: "grid", label: t.bySheets },
                { value: "scale", label: t.byScale },
              ]}
            />
            {mode === "grid" ? (
              <>
                <div className="w-28">
                  <NumberField label={t.cols} value={cols} onChange={setCols} min={1} max={20} step={1} />
                </div>
                <div className="w-28">
                  <NumberField label={t.rows} value={rows} onChange={setRows} min={1} max={20} step={1} />
                </div>
              </>
            ) : (
              <div className="w-32">
                <NumberField label={t.scale} value={scale} onChange={setScale} min={10} max={2000} step={10} suffix="%" />
              </div>
            )}
            <div className="w-32">
              <NumberField label={t.overlap} value={overlap} onChange={setOverlap} min={0} max={50} step={1} suffix="mm" />
            </div>
            <div className="w-32">
              <NumberField label={t.margin} value={margin} onChange={setMargin} min={0} max={30} step={1} suffix="mm" />
            </div>
            <div className="flex w-full flex-wrap gap-x-6 gap-y-2">
              <Check label={t.marks} v={marks} set={setMarks} />
              <Check label={t.labels} v={labels} set={setLabels} />
            </div>
          </Controls>
          {plan && (
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_16rem]">
              <Stats>
                <Stat label={t.sheets} value={`${plan.cols} × ${plan.rows} = ${plan.cols * plan.rows}`} />
                <Stat label={t.posterSize} value={<span dir="ltr">{`${cm(plan.DW)} × ${cm(plan.DH)} cm`}</span>} />
                <Stat label={t.enlargement} value={`${Math.round(plan.s * 100)}%`} />
              </Stats>
              <div className="relative mx-auto w-full max-w-64" dir="ltr" style={{ aspectRatio: `${plan.EW} / ${plan.EH}` }}>
                {thumbs[pg - 1] && (
                  <img
                    src={thumbs[pg - 1]}
                    alt=""
                    className="absolute bg-white shadow-xs"
                    style={{ left: `${((plan.EW - plan.DW) / 2 / plan.EW) * 100}%`, top: `${((plan.EH - plan.DH) / 2 / plan.EH) * 100}%`, width: `${(plan.DW / plan.EW) * 100}%`, height: `${(plan.DH / plan.EH) * 100}%` }}
                  />
                )}
                {Array.from({ length: plan.cols * plan.rows }, (_, k) => {
                  const cc = k % plan.cols,
                    r = Math.floor(k / plan.cols);
                  return (
                    <span
                      key={k}
                      aria-hidden="true"
                      className="absolute grid place-items-center border border-dashed border-brand-primary text-[10px] font-medium text-brand-primary"
                      style={{ left: `${((cc * (plan.pw - plan.ov)) / plan.EW) * 100}%`, top: `${((r * (plan.ph - plan.ov)) / plan.EH) * 100}%`, width: `${(plan.pw / plan.EW) * 100}%`, height: `${(plan.ph / plan.EH) * 100}%` }}
                    >
                      {plan.cols * plan.rows <= 64 && `${String.fromCharCode(65 + (r % 26))}${cc + 1}`}
                    </span>
                  );
                })}
              </div>
            </div>
          )}
          {tooMany && <ErrorText msg={t.tooMany} />}
          <Button size="lg" isLoading={job.busy} disabled={!plan || tooMany} onClick={() => job.run(async () => (await poster(pdf.bytes!, opts)).bytes, t.failed)}>
            {t.run}
          </Button>
          <p className="text-sm text-text-secondary">{t.printTip}</p>
        </>
      )}
      <ErrorText msg={job.err} />
      <PdfResult c={c} t={t} bytes={job.res} filename={`${baseName(pdf.file?.name ?? "document")}-poster.pdf`} extra={plan ? fmt(t.pageCount, { n: plan.cols * plan.rows }) : undefined} />
    </div>
  );
}
