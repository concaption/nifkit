"use client";
// Single-image editor shell: pick one image, tweak controls, live preview on a
// downscaled copy, full-resolution render on download. Used by most image-2 tools.
// `editor` (2026-12-06, design-adopt): opt-in inspector layout (EditorLayout + FileDrop surface + the shared image
// Export section); the tool then passes InspectorSections as `controls` and its own toolbar (undo, redo, reset).
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { Slider } from "@/components/ui/Slider";
import { ClipboardCopy, Download, Eye, ImagePlus } from "@/components/icons";
import { Controls, EditorLayout, ErrorText, FileDrop, InspectorSection, baseName, download, formatBytes, type Common, useRecordFiles } from "../kit";
import { ImageExport } from "../_image/editor";
import { sampleFile, type SampleKind } from "./sample";
import { Chips, IMG_ACCEPT } from "./ui";
import { CHECKER, EXT, EncodeError, ctx2d, encode, flatten, loadImg, toCanvas, type OutType } from "./canvas";

export type Src = { cv: HTMLCanvasElement; w: number; h: number; k: number };
export type PointerInfo = { type: "down" | "move" | "up"; x: number; y: number; fx: number; fy: number };

export default function Studio({
  t,
  c,
  controls,
  below,
  draw,
  deps,
  suffix,
  formats = ["image/png", "image/jpeg", "image/webp"],
  defaultFormat = "image/png",
  onLoad,
  onPointer,
  cursor,
  previewMax = 1400,
  checker = true,
  sample = "photo",
  editor,
}: {
  t: Record<string, string>;
  c: Common;
  controls?: ReactNode;
  below?: ReactNode;
  draw: (src: Src) => HTMLCanvasElement;
  deps: unknown[];
  suffix: string;
  formats?: OutType[];
  defaultFormat?: OutType | "keep";
  onLoad?: (full: Src, file: File) => void;
  onPointer?: (p: PointerInfo) => void;
  cursor?: string;
  previewMax?: number;
  checker?: boolean;
  /** Which built-in sample "Try a sample image" opens (needs t.sample). */
  sample?: SampleKind;
  /** Inspector layout: `controls` are InspectorSections; `toolbar` floats on the canvas once a file is open. */
  editor?: { toolbar?: ReactNode; label?: string; title?: string };
}) {
  const [file, setFile] = useState<File | null>(null);
  const [full, setFull] = useState<Src | null>(null);
  const [prev, setPrev] = useState<Src | null>(null);
  const [type, setType] = useState<string>(defaultFormat);
  const [q, setQ] = useState(92);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [outDims, setOutDims] = useState<[number, number] | null>(null);
  const view = useRef<HTMLCanvasElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  // FileDrop restores after a reload; the Change button only records.
  const record = useRecordFiles();
  const dragging = useRef(false);
  // While the compare button is held, the preview shows the untouched image.
  const [peek, setPeek] = useState(false);

  async function open(f: File | undefined) {
    if (!f) return;
    setErr(null);
    try {
      const img = await loadImg(f);
      const fc = toCanvas(img);
      const pc = toCanvas(img, previewMax);
      const fs = { cv: fc, w: fc.width, h: fc.height, k: 1 };
      setFile(f);
      setFull(fs);
      setPrev({ cv: pc, w: pc.width, h: pc.height, k: pc.width / fc.width });
      onLoad?.(fs, f);
    } catch {
      setErr(c.error);
    }
  }

  // Live preview, lightly debounced so sliders stay smooth.
  useEffect(() => {
    if (!prev) return;
    const id = setTimeout(() => {
      try {
        const out = peek ? prev.cv : draw(prev);
        const v = view.current;
        if (!v) return;
        v.width = out.width;
        v.height = out.height;
        const x = ctx2d(v);
        x.clearRect(0, 0, v.width, v.height);
        x.drawImage(out, 0, 0);
        if (!peek) setOutDims([Math.round(out.width / prev.k), Math.round(out.height / prev.k)]);
        setErr(null);
      } catch (e) {
        setErr(e instanceof Error && e.message ? e.message : c.error);
      }
    }, 40);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prev, peek, ...deps]);

  const outType = (type === "keep" ? (file && ["image/png", "image/jpeg", "image/webp"].includes(file.type) ? file.type : "image/png") : type) as OutType;

  async function renderFull() {
    const out = draw(full!);
    return encode(outType === "image/jpeg" ? flatten(out, "#ffffff") : out, outType, q / 100);
  }

  async function save() {
    if (!full || !file) return;
    setBusy(true);
    setErr(null);
    await new Promise((r) => setTimeout(r, 20));
    try {
      download(await renderFull(), `${baseName(file.name)}-${suffix}.${EXT[outType]}`);
    } catch (e) {
      setErr(e instanceof EncodeError ? t.noEncode : c.error);
    }
    setBusy(false);
  }

  async function copyImg() {
    if (!full) return;
    setErr(null);
    try {
      const blob = await encode(draw(full), "image/png");
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
    } catch {
      setErr(t.noClipboard);
    }
  }

  function pointer(e: React.PointerEvent<HTMLCanvasElement>, kind: PointerInfo["type"]) {
    if (!onPointer || !prev || !outDims || peek) return;
    if (kind === "down") {
      dragging.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    } else if (kind === "move" && !dragging.current) return;
    else if (kind === "up") dragging.current = false;
    const r = e.currentTarget.getBoundingClientRect();
    const fx = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    const fy = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    onPointer({ type: kind, fx, fy, x: fx * outDims[0], y: fy * outDims[1] });
  }

  const fmtOptions = [
    ...(defaultFormat === "keep" ? [{ value: "keep", label: t.keepFormat }] : []),
    ...formats.map((f) => ({ value: f, label: EXT[f].toUpperCase() })),
  ];

  if (editor) {
    const canvas = !file ? (
      <div className="flex h-full w-full flex-col">
        <div className="min-h-0 flex-1">
          <FileDrop variant="surface" c={c} accept={IMG_ACCEPT} onFiles={(f) => open(f[0])} title={editor.title} sample={t.sample ? async () => [await sampleFile(sample)] : undefined} sampleLabel={t.sample} />
        </div>
        <ErrorText msg={err} className="mt-2 text-center" />
      </div>
    ) : (
      <canvas
        ref={view}
        className="block h-auto max-h-full w-auto max-w-full touch-none rounded-sm object-contain shadow-card"
        style={{ ...(checker ? CHECKER : {}), cursor: onPointer ? cursor ?? "crosshair" : undefined }}
        onPointerDown={(e) => pointer(e, "down")}
        onPointerMove={(e) => pointer(e, "move")}
        onPointerUp={(e) => pointer(e, "up")}
        aria-label={t.preview}
        role="img"
      />
    );
    const inspector = (
      <>
        {file && full && (
          <InspectorSection label={c.input ?? t.preview} collapsible={false}>
            <div className="flex items-center gap-3">
              <div className="min-w-0 flex-1 text-sm">
                <p className="truncate font-medium text-text-primary" dir="auto" title={file.name}>
                  {file.name}
                </p>
                <p className="font-mono text-xs text-text-tertiary tabular-nums" dir="ltr">
                  {full.w}×{full.h} · {formatBytes(file.size)}
                  {outDims && ` → ${outDims[0]}×${outDims[1]}`}
                </p>
              </div>
              <Button size="sm" variant="secondary" onClick={() => picker.current?.click()}>
                {c.change}
              </Button>
              <input ref={picker} type="file" accept={IMG_ACCEPT} hidden onChange={(e) => (open(record(e.target.files)[0]), (e.target.value = ""))} />
            </div>
            {below}
          </InspectorSection>
        )}
        {controls}
        <ImageExport
          c={c}
          t={{ ...t, unsupported: t.noEncode ?? c.error }}
          type={type}
          setType={setType}
          quality={q}
          setQuality={setQ}
          keep={defaultFormat === "keep"}
          disabled={!file}
          onDownload={async () => {
            if (!full || !file) return;
            await new Promise((r) => setTimeout(r, 20));
            try {
              download(await renderFull(), `${baseName(file.name)}-${suffix}.${EXT[outType]}`);
            } catch (e) {
              throw e instanceof EncodeError ? new Error("unsupported") : e;
            }
          }}
          png={full ? () => encode(draw(full), "image/png") : undefined}
          note={file && err ? <ErrorText msg={err} className="mt-0" /> : undefined}
        />
      </>
    );
    return <EditorLayout canvas={canvas} inspector={inspector} dots={!file} toolbar={file ? editor.toolbar : undefined} inspectorLabel={editor.label} />;
  }

  return (
    <div className="space-y-4">
      {!file ? (
        <FileDrop
          c={c}
          accept={IMG_ACCEPT}
          onFiles={(f) => open(f[0])}
          sample={t.sample ? async () => [await sampleFile(sample)] : undefined}
          sampleLabel={t.sample}
        />
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="panel space-y-3 lg:sticky lg:top-20">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0 text-sm">
                <div className="truncate font-medium text-text-primary">{file.name}</div>
                <div className="text-xs text-text-secondary tabular-nums" dir="ltr">
                  {full!.w}×{full!.h} · {formatBytes(file.size)}
                  {outDims && ` → ${outDims[0]}×${outDims[1]}`}
                </div>
              </div>
              <div className="flex gap-2">
              {t.compare && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="gap-1.5 select-none"
                  aria-pressed={peek}
                  onPointerDown={() => setPeek(true)}
                  onPointerUp={() => setPeek(false)}
                  onPointerLeave={() => setPeek(false)}
                  onKeyDown={(e) => (e.key === " " || e.key === "Enter") && setPeek(true)}
                  onKeyUp={() => setPeek(false)}
                  onBlur={() => setPeek(false)}
                >
                  <Eye size={15} aria-hidden="true" />
                  {t.compare}
                </Button>
              )}
              <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => picker.current?.click()}>
                <ImagePlus size={15} aria-hidden="true" />
                {c.change}
              </Button>
              </div>
              <input ref={picker} type="file" accept={IMG_ACCEPT} hidden onChange={(e) => (open(record(e.target.files)[0]), (e.target.value = ""))} />
            </div>
            <div className="grid place-items-center overflow-auto subpanel">
              <canvas
                ref={view}
                className="block h-auto max-h-[65vh] max-w-full touch-none rounded-sm object-contain"
                style={{ ...(checker ? CHECKER : {}), cursor: onPointer ? cursor ?? "crosshair" : undefined }}
                onPointerDown={(e) => pointer(e, "down")}
                onPointerMove={(e) => pointer(e, "move")}
                onPointerUp={(e) => pointer(e, "up")}
                aria-label={t.preview}
                role="img"
              />
            </div>
            {below}
          </div>
          <div className="space-y-4">
            {controls && <Controls>{controls}</Controls>}
            <Controls>
              <div className="flex w-full flex-wrap gap-2">
                <Button variant="primary" className="flex-1 gap-1.5" isLoading={busy} onClick={save}>
                  <Download size={15} aria-hidden="true" />
                  {c.download} <span dir="ltr">{EXT[outType].toUpperCase()}</span>
                </Button>
                {typeof ClipboardItem !== "undefined" && (
                  <Button variant="secondary" className="gap-1.5" onClick={copyImg}>
                    <ClipboardCopy size={15} aria-hidden="true" />
                    {t.copyImage}
                  </Button>
                )}
              </div>
              {fmtOptions.length > 1 && (
                <>
                  <Chips label={t.format} value={type} onChange={setType} options={fmtOptions} className="w-full" />
                  {(outType === "image/jpeg" || outType === "image/webp") && (
                    <div className="w-full">
                      <Slider label={t.quality} value={q} onChange={setQ} min={10} max={100} showValue formatValue={(v) => `${v}%`} thumbLabel={t.quality} />
                    </div>
                  )}
                </>
              )}
            </Controls>
          </div>
        </div>
      )}
      <ErrorText msg={err} />
    </div>
  );
}

