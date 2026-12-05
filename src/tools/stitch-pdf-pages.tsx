"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Check, Controls, ErrorText, Segmented, baseName, fmt, type ToolProps } from "./kit";
import { PdfInput, usePdfFile } from "./_pdf/PdfFile";
import { hexToRgb01 } from "./_pdf/core";
import { MM } from "./_pdf-2/util";
import { stitch, type StitchOpts } from "./_pdf-5/core";
import { ColorField, PdfResult, RangeField, useJob, useRange } from "./_pdf-5/ui";

export default function StitchPdfPages({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const [dir, setDir] = useState<StitchOpts["dir"]>("vertical");
  const [groupMode, setGroupMode] = useState<"all" | "every">("all");
  const [group, setGroup] = useState<number | null>(2);
  const [gap, setGap] = useState<number | null>(0);
  const [margin, setMargin] = useState<number | null>(0);
  const [align, setAlign] = useState<StitchOpts["align"]>("center");
  const [sameWidth, setSameWidth] = useState(true);
  const [bg, setBg] = useState("#ffffff");
  const [useBg, setUseBg] = useState(true);
  const range = useRange(pdf.pages);
  const job = useJob<{ bytes: Uint8Array; sizes: { w: number; h: number }[]; tooBig: boolean }>([pdf.bytes, dir, groupMode, group, gap, margin, align, sameWidth, bg, useBg, range.text]);
  const vert = dir === "vertical";

  const run = () =>
    job.run(
      () =>
        stitch(pdf.bytes!, {
          dir,
          group: groupMode === "all" ? 0 : Math.max(1, group ?? 2),
          gap: (gap ?? 0) * MM,
          margin: (margin ?? 0) * MM,
          align,
          sameWidth,
          background: useBg ? hexToRgb01(bg) : null,
          pages: range.all ? null : range.pages,
        }),
      t.failed,
    );
  const mm = (pt: number) => Math.round(pt / MM);

  return (
    <div className="space-y-4">
      <PdfInput pdf={pdf} t={t} c={c} />
      {pdf.ready && (
        <>
          <Controls>
            <Segmented
              showLabel
              label={t.direction}
              value={dir}
              onChange={setDir}
              options={[
                { value: "vertical", label: t.vertical },
                { value: "horizontal", label: t.horizontal },
              ]}
            />
            <Segmented
              showLabel
              label={t.combine}
              value={groupMode}
              onChange={setGroupMode}
              options={[
                { value: "all", label: t.allInOne },
                { value: "every", label: t.inGroups },
              ]}
            />
            {groupMode === "every" && (
              <div className="w-32">
                <NumberField label={t.perSheet} value={group} onChange={setGroup} min={1} max={100} step={1} />
              </div>
            )}
            <div className="w-28">
              <NumberField label={t.gap} value={gap} onChange={setGap} min={0} max={100} step={1} suffix="mm" />
            </div>
            <div className="w-28">
              <NumberField label={t.margin} value={margin} onChange={setMargin} min={0} max={100} step={1} suffix="mm" />
            </div>
            <Segmented
              showLabel
              label={t.align}
              value={align}
              onChange={setAlign}
              options={[
                { value: "start", label: vert ? t.alignLeft : t.alignTop },
                { value: "center", label: t.alignCenter },
                { value: "end", label: vert ? t.alignRight : t.alignBottom },
              ]}
            />
            <RangeField r={range} t={t} total={pdf.pages} />
            <div className="flex w-full flex-wrap items-end gap-x-6 gap-y-3">
              <Check label={vert ? t.sameWidth : t.sameHeight} v={sameWidth} set={setSameWidth} />
              <Check label={t.fillBackground} v={useBg} set={setUseBg} />
              {useBg && <ColorField label={t.background} value={bg} onChange={setBg} />}
            </div>
          </Controls>
          <Button size="lg" isLoading={job.busy} disabled={range.bad} onClick={run}>
            {t.run}
          </Button>
        </>
      )}
      <ErrorText msg={job.err} />
      {job.res?.tooBig && <p className="text-sm text-semantic-warning">{t.tooBig}</p>}
      <PdfResult
        c={c}
        t={t}
        bytes={job.res?.bytes ?? null}
        filename={`${baseName(pdf.file?.name ?? "document")}-stitched.pdf`}
        extra={job.res ? fmt(t.result, { n: job.res.sizes.length, w: mm(job.res.sizes[0].w), h: mm(job.res.sizes[0].h) }) : undefined}
      />
    </div>
  );
}
