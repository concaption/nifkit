"use client";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, ScanSearch } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Slider } from "@/components/ui/Slider";
import { Controls, ErrorText, MoreOptions, baseName, fmt, type ToolProps } from "./kit";
import { loadPdfLib, parseRanges, pdfBlob } from "./pdf";
import { PdfPicker, pickerText, usePdfFile } from "./_pdf-2/file";
import { LabeledSegmented, Progress, ResultCard } from "./_pdf-2/ui";
import { MM, cropBoxOf, openPdfjs, renderPage, rotationOf, round, transformPage, visualToBoxSides, yieldToUi, type PdfjsDoc, type Sides } from "./_pdf-2/util";

type Mode = "same" | "each";
const ZERO: Sides = { top: 0, right: 0, bottom: 0, left: 0 };

/** Visual white-space margins (in points) of one page. null = blank page. */
async function detect(doc: PdfjsDoc, n: number, threshold: number): Promise<Sides | null> {
  const scale = 1;
  const cv = await renderPage(doc, n, scale);
  const { width: w, height: h } = cv;
  const data = cv.getContext("2d")!.getImageData(0, 0, w, h).data;
  let top = h,
    bottom = -1,
    left = w,
    right = -1;
  for (let y = 0; y < h; y++) {
    const row = y * w * 4;
    for (let x = 0; x < w; x++) {
      const i = row + x * 4;
      if (data[i] < threshold || data[i + 1] < threshold || data[i + 2] < threshold) {
        if (y < top) top = y;
        if (y > bottom) bottom = y;
        if (x < left) left = x;
        if (x > right) right = x;
      }
    }
  }
  cv.width = cv.height = 0;
  if (bottom < 0) return null;
  return { top: top / scale, left: left / scale, bottom: (h - 1 - bottom) / scale, right: (w - 1 - right) / scale };
}

export default function PdfCrop({ t, c }: ToolProps) {
  const pdf = usePdfFile();
  const [doc, setDoc] = useState<PdfjsDoc | null>(null);
  const [n, setN] = useState(1);
  const [m, setM] = useState<Record<keyof Sides, number | null>>({ top: 0, right: 0, bottom: 0, left: 0 });
  const [mode, setMode] = useState<Mode>("same");
  const [auto, setAuto] = useState<(Sides | null)[] | null>(null);
  const [padding, setPadding] = useState(3);
  const [range, setRange] = useState("");
  const [pageSize, setPageSize] = useState({ w: 0, h: 0 });
  const [progress, setProgress] = useState("");
  const [out, setOut] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const canvas = useRef<HTMLCanvasElement>(null);
  const [view, setView] = useState({ w: 0, h: 0, s: 1 });

  useEffect(() => {
    setDoc(null);
    setAuto(null);
    setN(1);
    setM({ top: 0, right: 0, bottom: 0, left: 0 });
    if (!pdf.bytes) return;
    let d: PdfjsDoc | null = null;
    openPdfjs(pdf.bytes)
      .then((x) => setDoc((d = x)))
      .catch(() => setErr(t.failed));
    return () => {
      d?.destroy();
    };
  }, [pdf.bytes, t]);
  useEffect(() => setOut(null), [pdf.bytes, m, mode, auto, padding, range]);

  // Preview of the current page.
  useEffect(() => {
    if (!doc) return;
    let live = true;
    (async () => {
      const page = await doc.getPage(n);
      const vp = page.getViewport({ scale: 1 });
      setPageSize({ w: vp.width, h: vp.height });
      const s = Math.min(560 / vp.width, 560 / vp.height);
      const cv = await renderPage(doc, n, s * (window.devicePixelRatio || 1));
      if (!live || !canvas.current) return;
      const el = canvas.current;
      el.width = cv.width;
      el.height = cv.height;
      el.getContext("2d")!.drawImage(cv, 0, 0);
      setView({ w: vp.width * s, h: vp.height * s, s });
    })().catch(() => null);
    return () => {
      live = false;
    };
  }, [doc, n]);

  const pt = (v: number | null) => (v ?? 0) * MM;
  const manual: Sides = { top: pt(m.top), right: pt(m.right), bottom: pt(m.bottom), left: pt(m.left) };
  const pad = padding * MM;
  const autoFor = (k: number): Sides => {
    const a = auto?.[k];
    if (!a) return ZERO;
    return { top: Math.max(0, a.top - pad), right: Math.max(0, a.right - pad), bottom: Math.max(0, a.bottom - pad), left: Math.max(0, a.left - pad) };
  };
  const marginsFor = (k: number) => (mode === "each" && auto ? autoFor(k) : manual);
  const cur = marginsFor(n - 1);

  const runDetect = async () => {
    if (!doc) return;
    setBusy(true);
    const list: (Sides | null)[] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      setProgress(fmt(t.scanning, { n: i, total: doc.numPages }));
      list.push(await detect(doc, i, 245));
      await yieldToUi();
    }
    setProgress("");
    setBusy(false);
    setAuto(list);
    // "Same for all": the smallest margin on each side keeps every page's content.
    const found = list.filter((x): x is Sides => !!x);
    if (found.length) {
      const min = (k: keyof Sides) => Math.max(0, Math.min(...found.map((f) => f[k])) - padding * MM) / MM;
      setM({ top: round(min("top"), 1), right: round(min("right"), 1), bottom: round(min("bottom"), 1), left: round(min("left"), 1) });
    }
  };

  const run = async () => {
    if (!pdf.bytes) return;
    setErr("");
    let pages: number[] | null = null;
    try {
      if (range.trim()) pages = parseRanges(range, pdf.pages);
    } catch {
      setErr(t.badRange);
      return;
    }
    setBusy(true);
    try {
      const { PDFDocument } = await loadPdfLib();
      const d = await PDFDocument.load(pdf.bytes, { updateMetadata: false });
      const all = d.getPages();
      for (let i = 0; i < all.length; i++) {
        if (pages && !pages.includes(i)) continue;
        const page = all[i];
        const cb = cropBoxOf(page);
        const sd = visualToBoxSides(rotationOf(page), marginsFor(i));
        const w = cb.w - sd.left - sd.right,
          h = cb.h - sd.top - sd.bottom;
        if (w < 5 || h < 5) throw new Error("too big");
        await transformPage(d, page, 1, 0, 0, { x: cb.x + sd.left, y: cb.y + sd.bottom, w, h });
      }
      setOut(pdfBlob(await d.save()));
    } catch (e) {
      setErr(e instanceof Error && e.message === "too big" ? t.tooBig : t.failed);
    } finally {
      setBusy(false);
    }
  };

  const k = view.s;
  const r = { x: cur.left * k, y: cur.top * k, w: view.w - (cur.left + cur.right) * k, h: view.h - (cur.top + cur.bottom) * k };
  const sides: [keyof Sides, string][] = [
    ["top", t.top],
    ["bottom", t.bottom],
    ["left", t.left],
    ["right", t.right],
  ];
  return (
    <div className="space-y-4">
      <PdfPicker c={c} pdf={pdf} tx={pickerText(t)} />
      {doc && (
        <>
          <Controls>
            <Button variant="secondary" className="gap-1.5" isLoading={busy && !!progress} onClick={runDetect}>
              <ScanSearch size={16} aria-hidden="true" />
              {t.detect}
            </Button>
            <MoreOptions c={c} className="w-full">
              <div className="w-48">
                <Slider label={t.padding} value={padding} onChange={setPadding} min={0} max={20} showValue formatValue={(v) => `${v} mm`} thumbLabel={t.padding} />
              </div>
              <LabeledSegmented
                label={t.mode}
                value={mode}
                onChange={setMode}
                options={[
                  { value: "same", label: t.same },
                  { value: "each", label: t.each },
                ]}
              />
            </MoreOptions>
          </Controls>
          <Progress text={progress} />
          {mode === "each" && !auto && <p className="text-sm text-text-secondary">{t.eachNeedsDetect}</p>}
          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,20rem)]">
            <div className="panel flex min-w-0 flex-col items-center">
              <div className="relative w-full" style={{ maxWidth: view.w || undefined, aspectRatio: view.w ? `${view.w} / ${view.h}` : undefined }}>
                <canvas ref={canvas} className="block h-full w-full" />
                {view.w > 0 && (
                  <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox={`0 0 ${view.w} ${view.h}`} preserveAspectRatio="none" aria-hidden="true">
                    <path d={`M0 0H${view.w}V${view.h}H0Z M${r.x} ${r.y}v${Math.max(0, r.h)}h${Math.max(0, r.w)}v${-Math.max(0, r.h)}Z`} fillRule="evenodd" fill="rgb(0 0 0 / 0.45)" />
                    <rect x={r.x} y={r.y} width={Math.max(0, r.w)} height={Math.max(0, r.h)} fill="none" className="stroke-brand-primary" strokeWidth={2} strokeDasharray="6 4" />
                  </svg>
                )}
              </div>
              <div className="mt-3 flex items-center gap-2 text-sm text-text-secondary">
                <IconButton variant="secondary" label={t.prevPage} onClick={() => setN(Math.max(1, n - 1))} disabled={n <= 1}>
                  <ChevronLeft size={16} aria-hidden="true" />
                </IconButton>
                <span dir="ltr">
                  {n} / {doc.numPages}
                </span>
                <IconButton variant="secondary" label={t.nextPage} onClick={() => setN(Math.min(doc.numPages, n + 1))} disabled={n >= doc.numPages}>
                  <ChevronRight size={16} aria-hidden="true" />
                </IconButton>
              </div>
            </div>
            <div className="panel space-y-3">
              <h2 className="text-sm font-semibold text-text-primary">{t.trim}</h2>
              <div className="grid grid-cols-2 gap-3">
                {sides.map(([key, label]) => (
                  <NumberField key={key} label={label} value={m[key]} onChange={(v) => (setM({ ...m, [key]: v }), setMode("same"))} min={0} max={1000} step={1} suffix="mm" />
                ))}
              </div>
              <p className="text-xs text-text-tertiary" dir="auto">
                {fmt(t.result, { w: round(Math.max(0, pageSize.w - cur.left - cur.right) / MM, 0), h: round(Math.max(0, pageSize.h - cur.top - cur.bottom) / MM, 0) })}
              </p>
              <Input label={t.pagesRange} value={range} onChange={(e) => setRange(e.target.value)} placeholder={t.allPages} dir="ltr" />
              <Button variant="primary" className="w-full" isLoading={busy && !progress} onClick={run}>
                {t.crop}
              </Button>
            </div>
          </div>
        </>
      )}
      <ErrorText msg={err} />
      <ResultCard c={c} blob={out} filename={`${baseName(pdf.file?.name ?? "pdf")}-cropped.pdf`} />
      {out && <p className="text-xs text-text-tertiary">{t.note}</p>}
    </div>
  );
}
