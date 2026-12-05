"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Slider } from "@/components/ui/Slider";
import { Select } from "@/components/ui/Select";
import { ArrowDown, ArrowUp, Camera, Download, FileText, RotateCw, ScanSearch, Trash2, VideoOff } from "@/components/icons";
import { Controls, ErrorText, FileDrop, Segmented, download, fmt, type ToolProps } from "./kit";
import { loadPdfLib, pdfBlob } from "./pdf";
import { fileToCanvas, useCamera } from "./_vision-sc/source";
import { detect, filter, outSize, rotate, warp, type Filter, type Img, type Quad } from "./_vision-sc/scan";
import { cn } from "@/lib/utils";

type Page = { id: number; name: string; src: HTMLCanvasElement; url: string; data: Img; quad: Quad; filter: Filter; strength: number; rot: number };
let nextId = 1;

function imgOf(cv: HTMLCanvasElement): Img {
  const d = cv.getContext("2d")!.getImageData(0, 0, cv.width, cv.height);
  return { data: d.data, width: d.width, height: d.height };
}
function defaultQuad(w: number, h: number): Quad {
  const m = 0.06;
  return [
    { x: w * m, y: h * m },
    { x: w * (1 - m), y: h * m },
    { x: w * (1 - m), y: h * (1 - m) },
    { x: w * m, y: h * (1 - m) },
  ];
}
/** Detect on a ~420 px copy, then scale the corners back up. */
function autoQuad(cv: HTMLCanvasElement): Quad | null {
  const s = Math.min(1, 420 / Math.max(cv.width, cv.height));
  const small = document.createElement("canvas");
  small.width = Math.max(1, Math.round(cv.width * s));
  small.height = Math.max(1, Math.round(cv.height * s));
  small.getContext("2d")!.drawImage(cv, 0, 0, small.width, small.height);
  const q = detect(imgOf(small));
  return q ? (q.map((p) => ({ x: p.x / s, y: p.y / s })) as Quad) : null;
}
/** Render a page to a canvas at up to `max` px. */
function render(p: Page, max: number): HTMLCanvasElement {
  const { w, h } = outSize(p.quad, max);
  let img = warp(p.data, p.quad, w, h);
  img = filter(img, p.filter, p.strength);
  img = rotate(img, p.rot);
  const cv = document.createElement("canvas");
  cv.width = img.width;
  cv.height = img.height;
  cv.getContext("2d")!.putImageData(new ImageData(img.data as unknown as Uint8ClampedArray<ArrayBuffer>, img.width, img.height), 0, 0);
  return cv;
}

/** A made-up photo of a page on a desk, for the sample. */
function sampleFile(): Promise<File[]> {
  const cv = document.createElement("canvas");
  cv.width = 1200;
  cv.height = 900;
  const g = cv.getContext("2d")!;
  const grad = g.createLinearGradient(0, 0, 1200, 900);
  grad.addColorStop(0, "#5b4636");
  grad.addColorStop(1, "#3b2c22");
  g.fillStyle = grad;
  g.fillRect(0, 0, 1200, 900);
  g.save();
  g.translate(600, 450);
  g.rotate(-0.12);
  g.transform(1, 0.04, -0.06, 1, 0, 0);
  g.fillStyle = "#f4f1ea";
  g.shadowColor = "rgba(0,0,0,0.45)";
  g.shadowBlur = 30;
  g.fillRect(-300, -390, 600, 780);
  g.shadowBlur = 0;
  g.fillStyle = "#1f2937";
  g.font = "700 34px Georgia, serif";
  g.fillText("Meeting notes", -250, -320);
  g.font = "20px Georgia, serif";
  const lines = ["1. Ship the scanner tool this week", "2. Test on phones in low light", "3. Export to a multi-page PDF", "4. Keep everything in the browser", "", "Budget review moved to Thursday.", "Bring the printed agenda and the", "signed copies of the contract.", "", "Next meeting: 10:30, room 4B"];
  lines.forEach((l, i) => g.fillText(l, -250, -250 + i * 40));
  g.strokeStyle = "#9ca3af";
  for (let i = 0; i < 4; i++) {
    g.beginPath();
    g.moveTo(-250, 190 + i * 40);
    g.lineTo(250, 190 + i * 40);
    g.stroke();
  }
  g.restore();
  return new Promise((res) => cv.toBlob((b) => res([new File([b!], "desk-photo.jpg", { type: "image/jpeg" })]), "image/jpeg", 0.9));
}

export default function DocumentScanner({ t, c }: ToolProps) {
  const [pages, setPages] = useState<Page[]>([]);
  const [sel, setSel] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pageSize, setPageSize] = useState("fit");
  const [quality, setQuality] = useState(85);
  const [camMode, setCamMode] = useState(false);
  const cam = useCamera();
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<number | null>(null);
  const page = pages[sel];

  const add = async (files: File[]) => {
    setErr(null);
    const added: Page[] = [];
    for (const f of files) {
      try {
        const cv = await fileToCanvas(f, 2400);
        added.push(makePage(cv, f.name));
      } catch {
        setErr(fmt(t.readError, { name: f.name }));
      }
    }
    if (added.length) {
      setSel(pages.length);
      setPages((ps) => [...ps, ...added]);
    }
  };
  const makePage = (cv: HTMLCanvasElement, name: string): Page => ({ id: nextId++, name, src: cv, url: cv.toDataURL("image/jpeg", 0.8), data: imgOf(cv), quad: autoQuad(cv) ?? defaultQuad(cv.width, cv.height), filter: "enhance", strength: 50, rot: 0 });
  const update = (patch: Partial<Page>) => setPages((ps) => ps.map((p, i) => (i === sel ? { ...p, ...patch } : p)));

  // Live preview of the selected page (smaller render, debounced).
  useEffect(() => {
    if (!page) return setPreview(null);
    const id = setTimeout(() => {
      const cv = render(page, 1100);
      setPreview(cv.toDataURL("image/jpeg", 0.85));
    }, 60);
    return () => clearTimeout(id);
  }, [page]);

  const capture = () => {
    const v = cam.video.current;
    if (!v || !v.videoWidth) return;
    const cv = document.createElement("canvas");
    cv.width = v.videoWidth;
    cv.height = v.videoHeight;
    cv.getContext("2d")!.drawImage(v, 0, 0);
    const p = makePage(cv, `capture-${pages.length + 1}.jpg`);
    setSel(pages.length);
    setPages((ps) => [...ps, p]);
  };
  // Show the live camera inside a visible video element while capturing.
  const liveRef = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (liveRef.current && cam.on && cam.video.current) liveRef.current.srcObject = cam.video.current.srcObject;
  }, [cam.on, cam.video, camMode]);

  const toPt = (e: React.PointerEvent) => {
    const s = svg.current!;
    const r = s.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * page.src.width, y: ((e.clientY - r.top) / r.height) * page.src.height };
  };
  const moveCorner = (i: number, x: number, y: number) => {
    const q = page.quad.map((p) => ({ ...p })) as Quad;
    q[i] = { x: Math.max(0, Math.min(page.src.width, x)), y: Math.max(0, Math.min(page.src.height, y)) };
    update({ quad: q });
  };
  const nudge = (i: number, e: React.KeyboardEvent) => {
    const step = (e.shiftKey ? 0.02 : 0.004) * Math.max(page.src.width, page.src.height);
    const d: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (!d[e.key]) return;
    e.preventDefault();
    moveCorner(i, page.quad[i].x + d[e.key][0], page.quad[i].y + d[e.key][1]);
  };

  const move = (i: number, dir: -1 | 1) => {
    const j = i + dir;
    if (j < 0 || j >= pages.length) return;
    setPages((ps) => {
      const n = [...ps];
      [n[i], n[j]] = [n[j], n[i]];
      return n;
    });
    setSel(j);
  };
  const remove = (i: number) => {
    setPages((ps) => ps.filter((_, k) => k !== i));
    setSel((s) => Math.max(0, Math.min(s, pages.length - 2)));
  };

  const exportPdf = async () => {
    setBusy(true);
    setErr(null);
    try {
      const { PDFDocument } = await loadPdfLib();
      const doc = await PDFDocument.create();
      for (const p of pages) {
        await new Promise((r) => setTimeout(r));
        const cv = render(p, 2600);
        const blob = await new Promise<Blob>((res) => cv.toBlob((b) => res(b!), "image/jpeg", quality / 100));
        const jpg = await doc.embedJpg(new Uint8Array(await blob.arrayBuffer()));
        let pw: number;
        let ph: number;
        if (pageSize === "fit") {
          // 200 dpi: pixels -> points.
          pw = (cv.width * 72) / 200;
          ph = (cv.height * 72) / 200;
        } else {
          [pw, ph] = pageSize === "a4" ? [595.28, 841.89] : [612, 792];
          if (cv.width > cv.height) [pw, ph] = [ph, pw];
        }
        const pg = doc.addPage([pw, ph]);
        const s = Math.min(pw / cv.width, ph / cv.height);
        const w = cv.width * s;
        const h = cv.height * s;
        pg.drawImage(jpg, { x: (pw - w) / 2, y: (ph - h) / 2, width: w, height: h });
      }
      download(pdfBlob(await doc.save()), "scan.pdf", "application/pdf");
    } catch (e) {
      setErr(`${t.exportError} ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  };
  const exportImage = () => {
    if (!page) return;
    const cv = render(page, 2600);
    cv.toBlob((b) => b && download(b, `${page.name.replace(/\.[^.]+$/, "")}-scan.jpg`, "image/jpeg"), "image/jpeg", quality / 100);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Segmented
          label={t.source}
          value={camMode ? "camera" : "photo"}
          onChange={(v) => {
            setCamMode(v === "camera");
            if (v === "photo") cam.stop();
          }}
          options={[
            { value: "photo", label: t.photos },
            { value: "camera", label: t.camera },
          ]}
        />
        {camMode &&
          (cam.on ? (
            <>
              <Button size="sm" onClick={capture}>
                <Camera className="h-4 w-4" aria-hidden="true" />
                {t.capture}
              </Button>
              <Button size="sm" variant="ghost" onClick={cam.stop}>
                <VideoOff className="h-4 w-4" aria-hidden="true" />
                {t.stopCamera}
              </Button>
            </>
          ) : (
            <Button size="sm" onClick={() => cam.start("environment")}>
              <Camera className="h-4 w-4" aria-hidden="true" />
              {t.startCamera}
            </Button>
          ))}
      </div>
      {camMode ? (
        <>
          {cam.on && <video ref={liveRef} autoPlay playsInline muted className="mx-auto block max-h-[50vh] w-full rounded-2xl border border-border bg-surface-section object-contain" aria-label={t.cameraView} />}
          <ErrorText msg={cam.error ? `${t.cameraError} (${cam.error})` : null} />
          <video ref={cam.video} className="hidden" playsInline muted aria-hidden="true" />
        </>
      ) : (
        <FileDrop accept="image/*" multiple c={c} compact={pages.length > 0} onFiles={add} sample={sampleFile} sampleLabel={t.sample} hint={t.dropHint} />
      )}
      <ErrorText msg={err} />

      {page && (
        <>
          <div className="flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label={t.pages}>
            {pages.map((p, i) => (
              <button key={p.id} type="button" role="tab" aria-selected={i === sel} onClick={() => setSel(i)} className={cn("shrink-0 rounded-lg border px-3 py-1.5 text-sm", i === sel ? "border-brand-primary bg-brand-primary-light text-text-primary" : "border-border bg-surface-card text-text-secondary hover:border-border-hover")}>
                {fmt(t.pageN, { n: i + 1 })}
              </button>
            ))}
          </div>
          <Controls>
            <Segmented
              label={t.filter}
              showLabel
              value={page.filter}
              onChange={(v) => update({ filter: v })}
              options={[
                { value: "enhance", label: t.enhance },
                { value: "bw", label: t.bw },
                { value: "gray", label: t.gray },
                { value: "original", label: t.original },
              ]}
            />
            {page.filter !== "original" && <Slider label={page.filter === "bw" ? t.inkThreshold : t.contrast} value={page.strength} onChange={(v) => update({ strength: v })} min={0} max={100} showValue className="min-w-40 flex-1" />}
          </Controls>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-medium text-text-primary">{t.adjustCorners}</span>
                <div className="flex flex-wrap gap-1.5">
                  <Button size="sm" variant="secondary" onClick={() => update({ quad: autoQuad(page.src) ?? defaultQuad(page.src.width, page.src.height) })}>
                    <ScanSearch className="h-4 w-4" aria-hidden="true" />
                    {t.autoDetect}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => update({ quad: [{ x: 0, y: 0 }, { x: page.src.width, y: 0 }, { x: page.src.width, y: page.src.height }, { x: 0, y: page.src.height }] })}>
                    {t.fullImage}
                  </Button>
                </div>
              </div>
              <div className="relative overflow-hidden rounded-2xl border border-border bg-surface-section" dir="ltr">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={page.url} alt="" className="block h-auto w-full select-none" draggable={false} />
                <svg
                  ref={svg}
                  viewBox={`0 0 ${page.src.width} ${page.src.height}`}
                  className="absolute inset-0 h-full w-full touch-none"
                  onPointerMove={(e) => drag.current !== null && moveCorner(drag.current, toPt(e).x, toPt(e).y)}
                  onPointerUp={() => (drag.current = null)}
                  onPointerLeave={() => (drag.current = null)}
                >
                  <polygon points={page.quad.map((p) => `${p.x},${p.y}`).join(" ")} fill="rgba(59,130,246,0.15)" stroke="#3b82f6" strokeWidth={Math.max(page.src.width, page.src.height) / 300} />
                  {page.quad.map((p, i) => (
                    <circle
                      key={i}
                      cx={p.x}
                      cy={p.y}
                      r={Math.max(page.src.width, page.src.height) / 45}
                      fill="#fff"
                      stroke="#3b82f6"
                      strokeWidth={Math.max(page.src.width, page.src.height) / 200}
                      tabIndex={0}
                      role="slider"
                      aria-label={t[["cornerTL", "cornerTR", "cornerBR", "cornerBL"][i]]}
                      aria-valuetext={`${Math.round(p.x)}, ${Math.round(p.y)}`}
                      className="cursor-grab outline-none focus:stroke-[#f97316]"
                      onPointerDown={(e) => {
                        (e.target as Element).setPointerCapture?.(e.pointerId);
                        drag.current = i;
                      }}
                      onKeyDown={(e) => nudge(i, e)}
                    />
                  ))}
                </svg>
              </div>
              <p className="text-xs text-text-tertiary">{t.cornerHelp}</p>
            </div>
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-medium text-text-primary">{t.result}</span>
                <div className="flex gap-1">
                  <IconButton label={t.rotate} variant="secondary" size="sm" onClick={() => update({ rot: (page.rot + 1) % 4 })}>
                    <RotateCw className="h-4 w-4" />
                  </IconButton>
                  <IconButton label={c.moveUp} variant="secondary" size="sm" onClick={() => move(sel, -1)} disabled={sel === 0}>
                    <ArrowUp className="h-4 w-4" />
                  </IconButton>
                  <IconButton label={c.moveDown} variant="secondary" size="sm" onClick={() => move(sel, 1)} disabled={sel === pages.length - 1}>
                    <ArrowDown className="h-4 w-4" />
                  </IconButton>
                  <IconButton label={c.remove} variant="danger" size="sm" onClick={() => remove(sel)}>
                    <Trash2 className="h-4 w-4" />
                  </IconButton>
                </div>
              </div>
              <div className="flex min-h-48 items-center justify-center overflow-hidden rounded-2xl border border-border bg-surface-section p-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {preview && <img src={preview} alt={t.result} className="block max-h-[60vh] h-auto max-w-full shadow-card" />}
              </div>
            </div>
          </div>
          <Controls>
            <Select label={t.pdfPage} value={pageSize} onChange={setPageSize} options={[{ value: "fit", label: t.fitImage }, { value: "a4", label: "A4" }, { value: "letter", label: "US Letter" }]} containerClassName="min-w-40" />
            <Slider label={t.jpegQuality} value={quality} onChange={setQuality} min={50} max={95} showValue formatValue={(v) => `${v}%`} className="min-w-40 flex-1" />
          </Controls>
          <div className="flex flex-wrap gap-2">
            <Button onClick={exportPdf} isLoading={busy}>
              <FileText className="h-4 w-4" aria-hidden="true" />
              {fmt(t.downloadPdf, { n: pages.length })}
            </Button>
            <Button variant="secondary" onClick={exportImage}>
              <Download className="h-4 w-4" aria-hidden="true" />
              {t.downloadPage}
            </Button>
          </div>
        </>
      )}
      <p className="text-sm text-text-secondary">{t.tips}</p>
    </div>
  );
}
