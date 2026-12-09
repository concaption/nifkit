"use client";
// Crop PDF: drag the crop box on the page preview (edges, corners or the whole box) or type margins in mm, detect
// white margins automatically (same for all pages or per page), then apply to all or some pages. Lossless (CropBox).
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
  const stage = useRef<HTMLDivElement>(null);
  const drag = useRef<{ sides: (keyof Sides)[]; x: number; y: number; m: Record<keyof Sides, number> } | null>(null);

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

  // Dragging a handle moves its side(s); dragging inside the box moves the whole box. Margins are kept >= 0 and the
  // crop at least 10 mm wide and tall.
  const startDrag = (sides: (keyof Sides)[]) => (e: React.PointerEvent) => {
    if (busy) return;
    e.preventDefault();
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const c0 = marginsFor(n - 1);
    drag.current = { sides, x: e.clientX, y: e.clientY, m: { top: c0.top / MM, right: c0.right / MM, bottom: c0.bottom / MM, left: c0.left / MM } };
  };
  const onDrag = (e: React.PointerEvent) => {
    const d = drag.current;
    const box = stage.current?.getBoundingClientRect();
    if (!d || !box || !pageSize.w) return;
    const dx = ((e.clientX - d.x) * pageSize.w) / box.width / MM,
      dy = ((e.clientY - d.y) * pageSize.h) / box.height / MM;
    const W = pageSize.w / MM,
      H = pageSize.h / MM,
      min = 10;
    const nm = { ...d.m };
    const move = d.sides.length === 4;
    if (move) {
      const ddx = Math.max(-d.m.left, Math.min(d.m.right, dx)),
        ddy = Math.max(-d.m.top, Math.min(d.m.bottom, dy));
      nm.left += ddx;
      nm.right -= ddx;
      nm.top += ddy;
      nm.bottom -= ddy;
    } else {
      if (d.sides.includes("left")) nm.left = Math.max(0, Math.min(W - d.m.right - min, d.m.left + dx));
      if (d.sides.includes("right")) nm.right = Math.max(0, Math.min(W - d.m.left - min, d.m.right - dx));
      if (d.sides.includes("top")) nm.top = Math.max(0, Math.min(H - d.m.bottom - min, d.m.top + dy));
      if (d.sides.includes("bottom")) nm.bottom = Math.max(0, Math.min(H - d.m.top - min, d.m.bottom - dy));
    }
    setMode("same");
    setM({ top: round(nm.top, 1), right: round(nm.right, 1), bottom: round(nm.bottom, 1), left: round(nm.left, 1) });
  };
  const endDrag = () => (drag.current = null);
  const pct = (v: number, of: number) => `${of ? (v / of) * 100 : 0}%`;
  const HANDLES: { sides: (keyof Sides)[]; x: "l" | "c" | "r"; y: "t" | "c" | "b"; cursor: string }[] = [
    { sides: ["top", "left"], x: "l", y: "t", cursor: "nwse-resize" },
    { sides: ["top"], x: "c", y: "t", cursor: "ns-resize" },
    { sides: ["top", "right"], x: "r", y: "t", cursor: "nesw-resize" },
    { sides: ["left"], x: "l", y: "c", cursor: "ew-resize" },
    { sides: ["right"], x: "r", y: "c", cursor: "ew-resize" },
    { sides: ["bottom", "left"], x: "l", y: "b", cursor: "nesw-resize" },
    { sides: ["bottom"], x: "c", y: "b", cursor: "ns-resize" },
    { sides: ["bottom", "right"], x: "r", y: "b", cursor: "nwse-resize" },
  ];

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
              <div ref={stage} className="relative w-full touch-none select-none" style={{ maxWidth: view.w || undefined, aspectRatio: view.w ? `${view.w} / ${view.h}` : undefined }} onPointerMove={onDrag} onPointerUp={endDrag} onPointerCancel={endDrag}>
                <canvas ref={canvas} className="block h-full w-full" />
                {view.w > 0 && (
                  <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox={`0 0 ${view.w} ${view.h}`} preserveAspectRatio="none" aria-hidden="true">
                    <path d={`M0 0H${view.w}V${view.h}H0Z M${r.x} ${r.y}v${Math.max(0, r.h)}h${Math.max(0, r.w)}v${-Math.max(0, r.h)}Z`} fillRule="evenodd" fill="rgb(0 0 0 / 0.45)" />
                    <rect x={r.x} y={r.y} width={Math.max(0, r.w)} height={Math.max(0, r.h)} fill="none" className="stroke-brand-primary" strokeWidth={2} strokeDasharray="6 4" />
                  </svg>
                )}
                {view.w > 0 && pageSize.w > 0 && (
                  <div
                    className="absolute cursor-move"
                    style={{ left: pct(cur.left, pageSize.w), top: pct(cur.top, pageSize.h), right: pct(cur.right, pageSize.w), bottom: pct(cur.bottom, pageSize.h) }}
                    onPointerDown={startDrag(["top", "right", "bottom", "left"])}
                    aria-hidden="true"
                  >
                    {HANDLES.map((h) => (
                      <span
                        key={h.sides.join("-")}
                        className="absolute grid h-6 w-6 -translate-x-1/2 -translate-y-1/2 place-items-center touch:h-11 touch:w-11"
                        style={{ left: h.x === "l" ? "0%" : h.x === "c" ? "50%" : "100%", top: h.y === "t" ? "0%" : h.y === "c" ? "50%" : "100%", cursor: h.cursor }}
                        onPointerDown={startDrag(h.sides)}
                      >
                        <span className="h-3 w-3 rounded-sm border-2 border-brand-primary bg-surface-card shadow-xs" />
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <p className="mt-2 text-xs text-text-tertiary">{t.dragHint}</p>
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
