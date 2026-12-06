"use client";
import { useEffect, useRef, useState } from "react";
import { Minimize2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Check, ErrorText, FileResult, MoreOptions, PresetCards, Presets, baseName, fmt, usePresets, type ToolProps } from "./kit";
import { pdfBlob } from "./_pdf/core";
import { compressPdf, rasterizePdf } from "./_pdf/compress";
import { OptionCards } from "./_pdf/OptionCards";
import { PdfInput, usePdfFile } from "./_pdf/PdfFile";
import { pdfSample } from "./_pdf/sample";

type Level = "lossless" | "balanced" | "strong" | "flatten";
const PRESET: Record<Exclude<Level, "lossless">, { q: number; dim: number; dpi: number }> = {
  balanced: { q: 75, dim: 2000, dpi: 150 },
  strong: { q: 55, dim: 1300, dpi: 110 },
  flatten: { q: 60, dim: 0, dpi: 110 },
};

export default function PdfCompress({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const [level, setLevel] = useState<Level>("balanced");
  const [q, setQ] = useState(75);
  const [dim, setDim] = useState("2000");
  const [dpi, setDpi] = useState("110");
  const [gray, setGray] = useState(false);
  const [progress, setProgress] = useState("");
  const [res, setRes] = useState<{ bytes: Uint8Array; images?: number; replaced?: number } | null>(null);
  const [err, setErr] = useState("");
  const presets = usePresets<{ level: Level; q: number; dim: string; dpi: string; gray: boolean }>(
    [
      { id: "email", label: t.pEmail, hint: t.pEmailHint, values: { level: "strong" as Level, q: 55, dim: "1300", gray: false } },
      { id: "screen", label: t.pScreen, hint: t.pScreenHint, values: { level: "balanced" as Level, q: 70, dim: "1600", gray: false } },
      { id: "print", label: t.pPrint, hint: t.pPrintHint, values: { level: "balanced" as Level, q: 85, dim: "3000", gray: false } },
      { id: "smallest", label: t.pSmallest, hint: t.pSmallestHint, values: { level: "flatten" as Level, q: 50, dpi: "96", gray: true } },
    ],
    { level: [level, setLevel], q: [q, setQ], dim: [dim, setDim], dpi: [dpi, setDpi], gray: [gray, setGray] },
    { onPick: () => setRes(null) },
  );

  const pickLevel = (l: Level) => {
    setLevel(l);
    setRes(null);
    if (l !== "lossless") {
      const p = PRESET[l as Exclude<Level, "lossless">];
      setQ(p.q);
      if (p.dim) setDim(String(p.dim));
      setDpi(String(p.dpi));
    }
  };
  const run = async () => {
    if (!pdf.bytes) return;
    setErr("");
    setRes(null);
    setProgress("0%");
    const prog = (d: number, n: number) => setProgress(`${Math.round((d / Math.max(1, n)) * 100)}%`);
    try {
      if (level === "flatten") setRes({ bytes: await rasterizePdf(pdf.bytes, +dpi, q / 100, gray, prog) });
      else {
        const r = await compressPdf(pdf.bytes, level === "lossless" ? null : { quality: q / 100, maxDim: +dim, grayscale: gray }, prog);
        setRes(r);
      }
    } catch {
      setErr(t.failed);
    }
    setProgress("");
  };
  // Compress with the recommended settings as soon as a file is ready, so the saving is visible at once.
  const runRef = useRef(run);
  runRef.current = run;
  useEffect(() => {
    setRes(null);
    if (pdf.ready) runRef.current();
  }, [pdf.version, pdf.ready]);
  const before = pdf.file?.size ?? 0;
  const after = res?.bytes.length ?? 0;
  const saved = before ? Math.round((1 - after / before) * 100) : 0;
  const blob = res ? pdfBlob(res.bytes) : null;
  return (
    <div className="space-y-4">
      <Presets ctl={presets} c={c} />
      <PdfInput pdf={pdf} t={t} c={c} sample={pdfSample({ photo: true, pages: 3 })} />
      {pdf.ready && (
        <>
          <div className="panel space-y-4">
            <OptionCards
              label={t.level}
              value={level}
              onChange={pickLevel}
              options={[
                { value: "lossless", label: t.lossless, hint: t.losslessHint },
                { value: "balanced", label: t.balanced, hint: t.balancedHint },
                { value: "strong", label: t.strong, hint: t.strongHint },
                { value: "flatten", label: t.flatten, hint: t.flattenHint },
              ]}
            />
            <div className="flex flex-wrap items-start justify-end gap-3">
              {level !== "lossless" && (
                <MoreOptions c={c} className="me-auto">
                  <div className="w-52">
                    <Slider label={t.imageQuality} value={q} onChange={(v) => (setQ(v), setRes(null))} min={20} max={95} showValue formatValue={(v) => `${v}%`} thumbLabel={t.imageQuality} />
                  </div>
                  {(level === "balanced" || level === "strong") && <Select label={t.maxSize} value={dim} onChange={(v) => (setDim(v), setRes(null))} containerClassName="w-40" options={["3000", "2000", "1600", "1300", "1000", "800"].map((v) => ({ value: v, label: `${v} px` }))} />}
                  {level === "flatten" && <Select label={t.resolution} value={dpi} onChange={(v) => (setDpi(v), setRes(null))} containerClassName="w-36" options={["72", "96", "110", "150", "200"].map((v) => ({ value: v, label: `${v} DPI` }))} />}
                  <Check label={t.grayscale} v={gray} set={(v) => (setGray(v), setRes(null))} />
                </MoreOptions>
              )}
              <Button size="lg" variant={res ? "secondary" : "primary"} className="gap-1.5" isLoading={!!progress} onClick={run}>
                {!progress && <Minimize2 size={16} aria-hidden="true" />}
                {progress ? `${c.processing} ${progress}` : t.compress}
              </Button>
            </div>
          </div>
          {level === "flatten" && <p className="text-sm text-semantic-warning">{t.flattenWarn}</p>}
          <ErrorText msg={err} />
          {res && (
            <div className="space-y-2">
              <FileResult
                c={c}
                blob={blob}
                filename={`${baseName(pdf.file!.name)}-compressed.pdf`}
                before={before}
                extra={res.images ? <span className="text-[13px] text-text-secondary">{fmt(t.imagesOptimizedN, { n: res.replaced ?? 0, total: res.images })}</span> : undefined}
              />
              {saved <= 0 && <p className="text-sm text-text-secondary">{t.noGain}</p>}
            </div>
          )}
        </>
      )}
      <PresetCards ctl={presets} c={c} className="pt-4" />
    </div>
  );
}
