"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Slider } from "@/components/ui/Slider";
import { Check, Controls, ErrorText, Segmented, baseName, fmt, type ToolProps } from "./kit";
import { PdfInput, usePdfFile } from "./_pdf/PdfFile";
import { PagePicker } from "./_pdf/PagePicker";
import { hexToRgb01 } from "./_pdf/core";
import { usePdfjs, useThumbs } from "./_pdf/pages";
import { rotateCustom, type RotateOpts } from "./_pdf-5/core";
import { ColorField, Note, PdfResult, useJob } from "./_pdf-5/ui";

export default function RotatePdfCustomAngle({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const { doc } = usePdfjs(pdf.bytes);
  const thumbs = useThumbs(doc);
  const [angle, setAngle] = useState(5);
  const [fit, setFit] = useState<RotateOpts["fit"]>("expand");
  const [useBg, setUseBg] = useState(false);
  const [bg, setBg] = useState("#ffffff");
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [per, setPer] = useState<number[]>([]);
  useEffect(() => {
    setPer(Array(pdf.pages).fill(0));
    setSel(new Set());
  }, [pdf.pages, pdf.version]);
  const job = useJob<{ bytes: Uint8Array; done: number }>([pdf.bytes, per, fit, useBg, bg]);

  const apply = (a: number) => {
    const target = sel.size ? sel : new Set(per.map((_, i) => i));
    setPer(per.map((v, i) => (target.has(i) ? a : v)));
  };
  const changed = per.some((v) => v % 360 !== 0);
  const clamp = (v: number) => Math.max(-180, Math.min(180, Math.round(v * 10) / 10));

  return (
    <div className="space-y-4">
      <PdfInput pdf={pdf} t={t} c={c} />
      {pdf.ready && per.length === pdf.pages && (
        <>
          <Controls>
            <div className="min-w-56 flex-1">
              <Slider label={t.angle} value={angle} onChange={(v) => setAngle(clamp(v))} min={-180} max={180} step={0.5} showValue formatValue={(v) => `${v}°`} thumbLabel={t.angle} />
            </div>
            <div className="w-32">
              <NumberField label={t.exact} value={angle} onChange={(v) => setAngle(clamp(v ?? 0))} min={-180} max={180} step={0.1} suffix="°" />
            </div>
            <div className="flex flex-wrap gap-1 pb-0.5" dir="ltr">
              {[-90, -1, -0.5, 0.5, 1, 90].map((d) => (
                <Button key={d} size="sm" variant="secondary" onClick={() => setAngle(clamp(angle + d))}>
                  {d > 0 ? `+${d}` : d}°
                </Button>
              ))}
            </div>
            <Segmented
              showLabel
              label={t.fit}
              value={fit}
              onChange={setFit}
              options={[
                { value: "expand", label: t.expand },
                { value: "shrink", label: t.shrink },
                { value: "crop", label: t.crop },
              ]}
            />
            <div className="flex w-full flex-wrap items-end gap-x-6 gap-y-3">
              <Check label={t.fillCorners} v={useBg} set={setUseBg} />
              {useBg && <ColorField label={t.background} value={bg} onChange={setBg} />}
            </div>
          </Controls>
          <Note>{fit === "expand" ? t.expandInfo : fit === "shrink" ? t.shrinkInfo : t.cropInfo}</Note>
          <PagePicker
            total={pdf.pages}
            thumbs={thumbs}
            selected={sel}
            onChange={setSel}
            t={t}
            rotation={(i) => per[i]}
            badge={(i) => (per[i] ? <span className="rounded-md bg-brand-primary px-1.5 py-0.5 text-[11px] tabular-nums text-brand-on-primary" dir="ltr">{per[i]}°</span> : null)}
            extra={
              <>
                <Button size="sm" variant="secondary" onClick={() => apply(angle)}>
                  {fmt(sel.size ? t.applySelected : t.applyAll, { a: angle })}
                </Button>
                <Button size="sm" variant="ghost" disabled={!changed} onClick={() => setPer(per.map(() => 0))}>
                  {t.reset}
                </Button>
              </>
            }
          />
          <Button size="lg" isLoading={job.busy} disabled={!changed} onClick={() => job.run(() => rotateCustom(pdf.bytes!, { angle: 0, fit, background: useBg ? hexToRgb01(bg) : null, pages: null }, per), t.failed)}>
            {t.run}
          </Button>
        </>
      )}
      <ErrorText msg={job.err} />
      <PdfResult c={c} t={t} bytes={job.res?.bytes ?? null} filename={`${baseName(pdf.file?.name ?? "document")}-rotated.pdf`} extra={job.res ? fmt(t.done, { n: job.res.done }) : undefined} />
    </div>
  );
}
