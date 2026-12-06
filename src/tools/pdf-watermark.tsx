"use client";
import { useState } from "react";
import type { PDFDocument } from "pdf-lib";
import { Download } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Slider } from "@/components/ui/Slider";
import { Textarea } from "@/components/ui/Textarea";
import { Check, MoreOptions, Controls, ErrorText, Presets, Segmented, baseName, download, usePresets, type ToolProps } from "./kit";
import { openPdfLib, pageFrame, pdfBlob, tryRanges } from "./_pdf/core";
import { textPainter } from "./_pdf/draw";
import { PdfInput, usePdfFile } from "./_pdf/PdfFile";
import { PositionPicker, RangeField, StampLayout, StampPreview, StyleControls, defaultStyle, type Pos, type Style } from "./_pdf/stamp";

type Opts = { text: string; angle: number; layout: "single" | "tile"; pos: Pos; fit: boolean; style: Style };

export async function watermark(doc: PDFDocument, targets: number[], o: Opts) {
  const painter = await textPainter(doc, o.style.family, o.style.bold);
  const pages = doc.getPages();
  const lines = o.text.split("\n").filter(Boolean);
  for (const i of targets) {
    const page = pages[i];
    const { width: W, height: H } = pageFrame(page);
    let size = o.style.size;
    if (o.fit && o.layout === "single") {
      // Size so the longest line spans about 70% of the page along the chosen angle.
      const a = (Math.abs(o.angle) * Math.PI) / 180;
      const span = Math.min(W / Math.max(Math.abs(Math.cos(a)), 0.01), H / Math.max(Math.abs(Math.sin(a)), 0.01));
      const w1 = Math.max(...lines.map((l) => painter.width(l, 100)));
      size = Math.max(6, Math.min(400, (0.7 * span * 100) / w1));
    }
    const lh = size * 1.2;
    const drawBlock = async (cx: number, cy: number) => {
      for (const [k, line] of lines.entries()) {
        const w = painter.width(line, size);
        // Offset each line along the rotated "down" direction from the block centre.
        const off = (k - (lines.length - 1) / 2) * lh;
        const a = (o.angle * Math.PI) / 180;
        const lx = cx + off * Math.sin(a),
          ly = cy + off * Math.cos(a);
        await painter.draw(page, line, { x: lx - w / 2, y: ly - size / 2, size, color: o.style.color, opacity: o.style.opacity, angle: o.angle });
      }
    };
    if (o.layout === "tile") {
      const w = Math.max(...lines.map((l) => painter.width(l, size)));
      const stepX = Math.max(w * 0.8, size * 4) + o.style.margin,
        stepY = lh * lines.length + size * 3 + o.style.margin;
      let row = 0;
      for (let y = stepY / 2; y < H + stepY; y += stepY, row++) for (let x = row % 2 ? 0 : stepX / 2; x < W + stepX; x += stepX) await drawBlock(x, y);
    } else {
      const m = o.style.margin + size;
      const cx = o.pos[1] === "l" ? m + W * 0.2 : o.pos[1] === "r" ? W - m - W * 0.2 : W / 2;
      const cy = o.pos[0] === "t" ? m + H * 0.1 : o.pos[0] === "b" ? H - m - H * 0.1 : H / 2;
      await drawBlock(cx, cy);
    }
  }
}

export default function PdfWatermark({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const [text, setText] = useState("CONFIDENTIAL");
  const [angle, setAngle] = useState(45);
  const [layout, setLayout] = useState<"single" | "tile">("single");
  const [pos, setPos] = useState<Pos>("mc");
  const [fit, setFit] = useState(true);
  const [range, setRange] = useState("");
  const [style, setStyle] = useState<Style>({ ...defaultStyle, size: 48, color: "#d32f2f", opacity: 0.25, bold: true, margin: 24 });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const presets = usePresets(
    [
      { id: "confidential", label: t.pConfidential, hint: t.pConfidentialHint, values: { text: t.wConfidential ?? "CONFIDENTIAL", layout: "single" as const, angle: 45, color: "#d32f2f", opacity: 0.25 } },
      { id: "draft", label: t.pDraft, hint: t.pDraftHint, values: { text: t.wDraft ?? "DRAFT", layout: "single" as const, angle: 45, color: "#6b7280", opacity: 0.2 } },
      { id: "copy", label: t.pCopy, hint: t.pCopyHint, values: { text: t.wCopy ?? "COPY", layout: "tile" as const, angle: 30, color: "#6b7280", opacity: 0.15 } },
      { id: "sample", label: t.pSample, hint: t.pSampleHint, values: { text: t.wSample ?? "SAMPLE", layout: "tile" as const, angle: 30, color: "#d32f2f", opacity: 0.15 } },
    ],
    {
      text: [text, setText],
      layout: [layout, setLayout],
      angle: [angle, setAngle],
      color: [style.color, (v: string) => setStyle((s) => ({ ...s, color: v }))],
      opacity: [style.opacity, (v: number) => setStyle((s) => ({ ...s, opacity: v }))],
    },
  );
  const targets = tryRanges(range, pdf.pages);
  const opts: Opts = { text, angle, layout, pos, fit, style };
  const run = async () => {
    if (!pdf.bytes || !pdf.file || !targets) return;
    setBusy(true);
    setErr("");
    try {
      const doc = await openPdfLib(pdf.bytes);
      await watermark(doc, targets, opts);
      download(pdfBlob(await doc.save({ useObjectStreams: true })), `${baseName(pdf.file.name)}-watermarked.pdf`);
    } catch {
      setErr(t.failed);
    }
    setBusy(false);
  };
  return (
    <div className="space-y-4">
      <Presets ctl={presets} c={c} />
      <PdfInput pdf={pdf} t={t} c={c} />
      {pdf.ready && (
        <>
          <StampLayout
            preview={<StampPreview bytes={pdf.bytes} pageIndex={targets?.[0] ?? -1} label={t.preview} deps={[text, angle, layout, pos, fit, style]} apply={(doc) => watermark(doc, [0], opts)} />}
            action={
              <div className="flex justify-end">
                <Button className="w-full gap-1.5" isLoading={busy} disabled={!targets?.length || !text.trim()} onClick={run}>
                  <Download size={16} aria-hidden="true" />
                  {t.save}
                </Button>
              </div>
            }
          >
            <Controls>
              <div className="min-w-56 flex-1">
                <Textarea label={t.text} className="min-h-10 resize-y" rows={1} dir="auto" value={text} onChange={(e) => setText(e.target.value)} />
              </div>
              <div className="w-full sm:w-auto">
                <Segmented
                  label={t.layout}
                  value={layout}
                  onChange={setLayout}
                  options={[
                    { value: "single", label: t.single },
                    { value: "tile", label: t.tile },
                  ]}
                />
              </div>
              {layout === "single" && <PositionPicker value={pos} onChange={setPos} label={t.position} labels={t} />}
              <div className="w-52">
                <Slider label={t.angle} value={angle} onChange={setAngle} min={-90} max={90} step={5} showValue formatValue={(v) => `${v}°`} thumbLabel={t.angle} />
              </div>
              <MoreOptions c={c} className="w-full">
                <StyleControls style={style} set={setStyle} t={t} hide={fit && layout === "single" ? ["size"] : []} />
                {layout === "single" && <Check label={t.fitPage} v={fit} set={setFit} />}
                <RangeField value={range} onChange={setRange} t={t} ok={!!targets} />
              </MoreOptions>
            </Controls>
          </StampLayout>
          <ErrorText msg={err} />
        </>
      )}
    </div>
  );
}

