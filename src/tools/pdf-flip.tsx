"use client";
import { useState } from "react";
import { Download } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { ErrorText, baseName, download, fmt, type ToolProps } from "./kit";
import { loadPdfLib, openPdfLib, pdfBlob, tryRanges } from "./_pdf/core";
import { OptionCards } from "./_pdf/OptionCards";
import { PdfInput, usePdfFile } from "./_pdf/PdfFile";
import { RangeField, StampLayout, StampPreview } from "./_pdf/stamp";
import { flipPages, type FlipMode } from "./_hyp-gap/flip";

/** A small "F" drawn as the mode would mirror it, so the choice reads at a glance. */
function Glyph({ mode }: { mode: FlipMode }) {
  const sx = mode === "h" || mode === "both" ? -1 : 1;
  const sy = mode === "v" || mode === "both" ? -1 : 1;
  return (
    <span aria-hidden="true" className="inline-grid h-7 w-6 place-items-center rounded-sm border border-border bg-surface-card font-serif text-base font-bold text-text-primary" style={{ transform: `scale(${sx}, ${sy})` }}>
      F
    </span>
  );
}

export default function PdfFlip({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const [mode, setMode] = useState<FlipMode>("h");
  const [range, setRange] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const targets = tryRanges(range, pdf.pages);

  const run = async () => {
    if (!pdf.bytes || !pdf.file || !targets?.length) return;
    setBusy(true);
    setErr("");
    try {
      const lib = await loadPdfLib();
      const doc = await openPdfLib(pdf.bytes);
      flipPages(lib, doc, targets, mode);
      const suffix = mode === "h" ? "mirrored" : mode === "v" ? "flipped" : "flipped-both";
      download(pdfBlob(await doc.save({ useObjectStreams: true })), `${baseName(pdf.file.name)}-${suffix}.pdf`);
    } catch {
      setErr(t.failed);
    }
    setBusy(false);
  };

  return (
    <div className="space-y-4">
      <PdfInput pdf={pdf} t={t} c={c} />
      {pdf.ready && (
        <>
          <StampLayout
            preview={
              <StampPreview
                bytes={pdf.bytes}
                pageIndex={targets?.[0] ?? -1}
                label={targets?.length ? fmt(t.previewOf, { n: targets[0] + 1 }) : t.preview}
                deps={[mode]}
                apply={async (doc) => {
                  flipPages(await loadPdfLib(), doc, [0], mode);
                }}
              />
            }
            action={
              <div className="space-y-2">
                <Button className="w-full gap-1.5" isLoading={busy} disabled={!targets?.length} onClick={run}>
                  <Download size={16} aria-hidden="true" />
                  {t.save}
                </Button>
                {targets && (
                  <p className="text-center text-xs text-text-tertiary tabular-nums" aria-live="polite">
                    {fmt(t.willFlip, { n: targets.length, total: pdf.pages })}
                  </p>
                )}
              </div>
            }
          >
            <div className="panel space-y-4">
              <p className="text-sm font-medium text-text-primary">{t.direction}</p>
              <OptionCards
                className="lg:grid-cols-3"
                label={t.direction}
                value={mode}
                onChange={setMode}
                options={[
                  { value: "h", label: <span className="inline-flex items-center gap-2"><Glyph mode="h" />{t.horizontal}</span>, hint: t.horizontalHint },
                  { value: "v", label: <span className="inline-flex items-center gap-2"><Glyph mode="v" />{t.vertical}</span>, hint: t.verticalHint },
                  { value: "both", label: <span className="inline-flex items-center gap-2"><Glyph mode="both" />{t.both}</span>, hint: t.bothHint },
                ]}
              />
              <RangeField value={range} onChange={setRange} t={t} ok={!!targets} />
              <p className="text-xs text-text-tertiary">{t.note}</p>
            </div>
          </StampLayout>
          <ErrorText msg={err} />
        </>
      )}
    </div>
  );
}
