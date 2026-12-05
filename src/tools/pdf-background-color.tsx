"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Controls, ErrorText, Segmented, baseName, fmt, type ToolProps } from "./kit";
import { PdfInput, usePdfFile } from "./_pdf/PdfFile";
import { hexToRgb01 } from "./_pdf/core";
import { backgroundColor, type BgOpts } from "./_pdf-5/core";
import { ColorField, Note, PdfResult, RangeField, useJob, useRange } from "./_pdf-5/ui";

const PRESETS = ["#fdf6e3", "#fff8dc", "#eef6ee", "#e8f1fb", "#f3eefc", "#fdecec", "#f2f2f2", "#ffe9a8"];

export default function PdfBackgroundColor({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const [color, setColor] = useState(PRESETS[0]);
  const [mode, setMode] = useState<BgOpts["mode"]>("behind");
  const range = useRange(pdf.pages);
  const job = useJob<{ bytes: Uint8Array; done: number }>([pdf.bytes, color, mode, range.text]);

  return (
    <div className="space-y-4">
      <PdfInput pdf={pdf} t={t} c={c} />
      {pdf.ready && (
        <>
          <Controls>
            <ColorField label={t.color} value={color} onChange={setColor} />
            <div className="flex flex-col">
              <span className="label">{t.presets}</span>
              <div className="flex flex-wrap gap-1.5">
                {PRESETS.map((p) => (
                  <button key={p} type="button" aria-label={p} title={p} onClick={() => setColor(p)} className={`h-8 w-8 rounded-lg border ${color === p ? "border-brand-primary ring-2 ring-brand-primary/30" : "border-border"}`} style={{ background: p }} />
                ))}
              </div>
            </div>
            <Segmented
              showLabel
              label={t.method}
              value={mode}
              onChange={setMode}
              options={[
                { value: "behind", label: t.behind },
                { value: "tint", label: t.tint },
              ]}
            />
            <RangeField r={range} t={t} total={pdf.pages} />
          </Controls>
          <Note>{mode === "behind" ? t.behindInfo : t.tintInfo}</Note>
          <Button size="lg" isLoading={job.busy} disabled={range.bad} onClick={() => job.run(() => backgroundColor(pdf.bytes!, { color: hexToRgb01(color), mode, pages: range.all ? null : range.pages }), t.failed)}>
            {t.run}
          </Button>
        </>
      )}
      <ErrorText msg={job.err} />
      <PdfResult c={c} t={t} bytes={job.res?.bytes ?? null} filename={`${baseName(pdf.file?.name ?? "document")}-background.pdf`} extra={job.res ? fmt(t.done, { n: job.res.done }) : undefined} />
    </div>
  );
}
