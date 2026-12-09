"use client";
// Watermark PDF: text (one big stamp or tiled) or an image/logo (PNG or JPG), at any angle and opacity, on all or some pages.
import { useEffect, useRef, useState } from "react";
import type { PDFDocument } from "pdf-lib";
import { Download, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Slider } from "@/components/ui/Slider";
import { Textarea } from "@/components/ui/Textarea";
import { Check, MoreOptions, Controls, ErrorText, FileDrop, FileResult, Presets, Segmented, baseName, usePresets, type ToolProps } from "./kit";
import { openPdfLib, pageFrame, pdfBlob, tryRanges } from "./_pdf/core";
import { drawImageCentred, textPainter } from "./_pdf/draw";
import { PdfInput, usePdfFile } from "./_pdf/PdfFile";
import { PositionPicker, RangeField, StampLayout, StampPreview, StyleControls, defaultStyle, type Pos, type Style } from "./_pdf/stamp";

type Logo = { name: string; bytes: Uint8Array; png: boolean; ratio: number; url: string };
type Opts = { kind: "text" | "image"; text: string; logo?: Logo | null; scale: number; angle: number; layout: "single" | "tile"; pos: Pos; fit: boolean; style: Style };

/** Image watermark: `scale` is the image width as a share of the page width (single) or of a tile (tiled). */
async function imageMark(doc: PDFDocument, targets: number[], o: Opts, logo: Logo) {
  const img = logo.png ? await doc.embedPng(logo.bytes) : await doc.embedJpg(logo.bytes);
  const pages = doc.getPages();
  for (const i of targets) {
    const page = pages[i];
    const { width: W, height: H } = pageFrame(page);
    const iw = (W * o.scale) / 100,
      ih = iw / logo.ratio;
    const put = (cx: number, cy: number) => drawImageCentred(page, img, { cx, cy, w: iw, h: ih, angle: o.angle, opacity: o.style.opacity });
    if (o.layout === "tile") {
      const stepX = iw * 1.6 + o.style.margin,
        stepY = ih * 2 + o.style.margin;
      let row = 0;
      for (let y = stepY / 2; y < H + stepY; y += stepY, row++) for (let x = row % 2 ? 0 : stepX / 2; x < W + stepX; x += stepX) await put(x, y);
    } else {
      const mx = o.style.margin + iw / 2,
        my = o.style.margin + ih / 2;
      const cx = o.pos[1] === "l" ? mx : o.pos[1] === "r" ? W - mx : W / 2;
      const cy = o.pos[0] === "t" ? my : o.pos[0] === "b" ? H - my : H / 2;
      await put(cx, cy);
    }
  }
}

export async function watermark(doc: PDFDocument, targets: number[], o: Opts) {
  if (o.kind === "image") return o.logo ? imageMark(doc, targets, o, o.logo) : undefined;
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
  const [kind, setKind] = useState<"text" | "image">("text");
  const [text, setText] = useState("CONFIDENTIAL");
  const [logo, setLogo] = useState<Logo | null>(null);
  const [scale, setScale] = useState(40);
  const [logoErr, setLogoErr] = useState("");
  const [result, setResult] = useState<Blob | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  useEffect(() => () => {
    if (logo) URL.revokeObjectURL(logo.url);
  }, [logo]);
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
  const opts: Opts = { kind, text, logo, scale, angle, layout, pos, fit, style };
  useEffect(() => setResult(null), [pdf.version, kind, text, logo, scale, angle, layout, pos, fit, style, range]);
  useEffect(() => {
    if (result) resultRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [result]);
  const pickLogo = async (f: File) => {
    setLogoErr("");
    const bytes = new Uint8Array(await f.arrayBuffer());
    const png = bytes[0] === 0x89 && bytes[1] === 0x50;
    const jpg = bytes[0] === 0xff && bytes[1] === 0xd8;
    if (!png && !jpg) return setLogoErr(t.logoType);
    const url = URL.createObjectURL(new Blob([bytes], { type: png ? "image/png" : "image/jpeg" }));
    const im = new Image();
    im.src = url;
    await im.decode().catch(() => undefined);
    setLogo({ name: f.name, bytes, png, ratio: im.naturalWidth && im.naturalHeight ? im.naturalWidth / im.naturalHeight : 1, url });
    setStyle((s) => ({ ...s, opacity: Math.max(s.opacity, 0.3) }));
    if (!logo) setAngle(0); // logos usually sit straight; text marks default to a diagonal
  };
  const ready = kind === "text" ? !!text.trim() : !!logo;
  const run = async () => {
    if (!pdf.bytes || !pdf.file || !targets) return;
    setBusy(true);
    setErr("");
    try {
      const doc = await openPdfLib(pdf.bytes);
      await watermark(doc, targets, opts);
      setResult(pdfBlob(await doc.save({ useObjectStreams: true })));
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
            preview={<StampPreview bytes={pdf.bytes} pageIndex={targets?.[0] ?? -1} label={t.preview} deps={[kind, text, logo, scale, angle, layout, pos, fit, style]} apply={(doc) => watermark(doc, [0], opts)} />}
            action={
              <div className="flex justify-end">
                <Button className="w-full gap-1.5" isLoading={busy} disabled={!targets?.length || !ready} onClick={run}>
                  <Download size={16} aria-hidden="true" />
                  {t.save}
                </Button>
              </div>
            }
          >
            <Controls>
              <div className="w-full">
                <Segmented
                  label={t.kind}
                  value={kind}
                  onChange={setKind}
                  options={[
                    { value: "text", label: t.kindText },
                    { value: "image", label: t.kindImage },
                  ]}
                />
              </div>
              {kind === "text" ? (
                <div className="min-w-56 flex-1">
                  <Textarea label={t.text} className="min-h-10 resize-y" rows={1} dir="auto" value={text} onChange={(e) => setText(e.target.value)} />
                </div>
              ) : logo ? (
                <div className="flex w-full items-center gap-3">
                  <img src={logo.url} alt="" className="h-12 w-16 shrink-0 rounded-lg border border-border bg-[repeating-conic-gradient(#e5e7eb_0_25%,#fff_0_50%)] bg-[length:12px_12px] object-contain p-1" />
                  <span className="min-w-0 flex-1 truncate text-sm text-text-primary">{logo.name}</span>
                  <Button size="sm" variant="ghost" className="h-9 w-9 p-0 touch:h-11 touch:w-11" aria-label={t.removeImage} onClick={() => setLogo(null)}>
                    <X size={16} aria-hidden="true" />
                  </Button>
                </div>
              ) : (
                <div className="w-full space-y-1">
                  <FileDrop c={c} compact accept="image/png,image/jpeg,.png,.jpg,.jpeg" hint={t.logoHint} onFiles={(f) => f[0] && pickLogo(f[0])} />
                  <ErrorText msg={logoErr} />
                </div>
              )}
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
              {kind === "image" && (
                <div className="w-52">
                  <Slider label={t.imageSize} value={scale} onChange={setScale} min={5} max={100} step={1} showValue formatValue={(v) => `${v}%`} thumbLabel={t.imageSize} />
                </div>
              )}
              <div className="w-52">
                <Slider label={t.angle} value={angle} onChange={setAngle} min={-90} max={90} step={5} showValue formatValue={(v) => `${v}°`} thumbLabel={t.angle} />
              </div>
              <MoreOptions c={c} className="w-full">
                <StyleControls style={style} set={setStyle} t={t} hide={kind === "image" ? ["family", "size", "color"] : fit && layout === "single" ? ["size"] : []} />
                {kind === "text" && layout === "single" && <Check label={t.fitPage} v={fit} set={setFit} />}
                <RangeField value={range} onChange={setRange} t={t} ok={!!targets} />
              </MoreOptions>
            </Controls>
          </StampLayout>
          <ErrorText msg={err} />
          <div ref={resultRef}>{result && pdf.file && <FileResult c={c} blob={result} filename={`${baseName(pdf.file.name)}-watermarked.pdf`} />}</div>
        </>
      )}
    </div>
  );
}

