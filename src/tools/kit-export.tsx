"use client";
// Export and colour-source parts for generators (design-kit, 2026-12-06): ExportPanel and ColoursFromPhoto.
// Re-exported from ./kit. Saves through kit download() and copies through copyText(), so Settings > Downloads and
// the analytics events apply.
import { useEffect, useRef, useState } from "react";
import { Check as CheckIcon, Copy, Download, ImagePlus, Video } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { CodeBlock } from "@/components/ui/CodeBlock";
import { currentTool, track } from "@/lib/analytics";
import { cn } from "@/lib/utils";
import { copyText, download, ErrorText, fmt, type Common } from "./kit";
import { ChipGrid, PairedNumber } from "./kit-inspector";

export type ExportFormat = "png" | "jpg" | "webp" | "svg";
export type ExportCode = { id: string; label: string; code: string; filename?: string };

const MIME: Record<Exclude<ExportFormat, "svg">, string> = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" };
const FMT_LABEL: Record<ExportFormat, string> = { png: "PNG", jpg: "JPG", webp: "WebP", svg: "SVG" };
const MAX_SIDE = 16384;

function toBlob(cv: HTMLCanvasElement, type: string, q?: number): Promise<Blob> {
  return new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("encode"))), type, q));
}

async function svgCanvas(svg: string, w: number, h: number): Promise<HTMLCanvasElement> {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.decoding = "async";
    await new Promise<void>((res, rej) => {
      img.onload = () => res();
      img.onerror = () => rej(new Error("svg"));
      img.src = url;
    });
    const cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    cv.getContext("2d")!.drawImage(img, 0, 0, w, h);
    return cv;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function pickVideoType(): { mime: string; ext: string } | null {
  if (typeof MediaRecorder === "undefined") return null;
  for (const [mime, ext] of [
    ["video/mp4;codecs=avc1", "mp4"],
    ["video/webm;codecs=vp9", "webm"],
    ["video/webm;codecs=vp8", "webm"],
    ["video/webm", "webm"],
    ["video/mp4", "mp4"],
  ] as const)
    if (MediaRecorder.isTypeSupported(mime)) return { mime, ext };
  return null;
}

/**
 * The export block of a generator: size (W/H with ratio lock, when `onSizeChange` is given), scale chips (1x-4x),
 * format buttons (PNG, JPG, WebP, SVG), Copy image, code buttons (Copy CSS / Copy code) with a "See code" view, and an
 * optional video export (3 / 6 / 10 s via MediaRecorder, MP4 where the browser records it, else WebM).
 *
 * - `raster(w, h)` draws the output at the final pixel size (base size x scale) and returns a canvas. Without it,
 *   `svg(w, h)` is rasterised.
 * - `svg(w, h)` adds the SVG button (exported at the base size; it is resolution independent).
 * - `video.frame(ctx, t, w, h)` draws frame `t` (seconds) of an animation; the panel records it in real time.
 * - Wrap it in an InspectorSection ("Export") yourself; strings come from `c`.
 */
export function ExportPanel({
  c,
  name,
  size,
  onSizeChange,
  scales = [1, 2, 3, 4],
  defaultScale = 1,
  formats,
  raster,
  svg,
  jpgBackground = "#ffffff",
  code,
  video,
  className,
}: {
  c: Common;
  /** File name without extension ("gradient" -> "gradient-1600x900@2x.png"). */
  name: string;
  /** Base output size in px. */
  size: readonly [number, number];
  onSizeChange?: (v: [number, number]) => void;
  scales?: number[];
  defaultScale?: number;
  /** Buttons to show (default PNG, JPG, WebP, plus SVG when `svg` is given). */
  formats?: ExportFormat[];
  raster?: (w: number, h: number) => HTMLCanvasElement | Promise<HTMLCanvasElement>;
  svg?: (w: number, h: number) => string;
  /** Fill behind transparent pixels for JPG. */
  jpgBackground?: string;
  /** Code outputs; each gets a "Copy" button labelled with its `label`, and all show under "See code". */
  code?: ExportCode[];
  video?: { frame: (ctx: CanvasRenderingContext2D, t: number, w: number, h: number) => void; durations?: number[]; fps?: number };
  className?: string;
}) {
  const [w, h] = size;
  const [scale, setScale] = useState(scales.includes(defaultScale) ? defaultScale : scales[0]);
  const [locked, setLocked] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [showCode, setShowCode] = useState(false);
  const [codeTab, setCodeTab] = useState(code?.[0]?.id ?? "");
  const [dur, setDur] = useState(video?.durations?.[0] ?? 6);
  const [rec, setRec] = useState<number | null>(null);
  const [canVideo, setCanVideo] = useState(false);
  const stop = useRef(false);
  useEffect(() => setCanVideo(!!pickVideoType() && typeof HTMLCanvasElement.prototype.captureStream === "function"), []);
  useEffect(() => () => void (stop.current = true), []);
  const list = formats ?? (["png", "jpg", "webp", ...(svg ? ["svg"] : [])] as ExportFormat[]);
  const fw = Math.min(MAX_SIDE, Math.round(w * scale));
  const fh = Math.min(MAX_SIDE, Math.round(h * scale));
  const flash = (id: string) => {
    setDone(id);
    window.setTimeout(() => setDone((d) => (d === id ? null : d)), 1400);
  };

  const canvasAt = async (cw: number, ch: number) => (raster ? raster(cw, ch) : svgCanvas(svg!(w, h), cw, ch));

  const save = async (f: ExportFormat) => {
    setErr(null);
    if (f === "svg") {
      if (svg) download(svg(w, h), `${name}-${w}x${h}.svg`, "image/svg+xml");
      return;
    }
    setBusy(f);
    try {
      let cv = await canvasAt(fw, fh);
      if (f === "jpg") {
        const bg = document.createElement("canvas");
        bg.width = cv.width;
        bg.height = cv.height;
        const ctx = bg.getContext("2d")!;
        ctx.fillStyle = jpgBackground;
        ctx.fillRect(0, 0, bg.width, bg.height);
        ctx.drawImage(cv, 0, 0);
        cv = bg;
      }
      const blob = await toBlob(cv, MIME[f], f === "png" ? undefined : 0.92);
      download(blob, `${name}-${w}x${h}${scale !== 1 ? `@${scale}x` : ""}.${f}`);
    } catch {
      setErr(c.error);
    } finally {
      setBusy(null);
    }
  };

  const copyImage = async () => {
    setErr(null);
    setBusy("copy");
    try {
      const blob = canvasAt(fw, fh).then((cv) => toBlob(cv, "image/png"));
      // Safari wants the ClipboardItem created synchronously in the click, with a promise inside.
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      track("Result Copied", { tool: currentTool() });
      flash("copy");
    } catch {
      setErr(c.copyImageFailed ?? c.error);
    } finally {
      setBusy(null);
    }
  };

  const record = async () => {
    const vt = pickVideoType();
    if (!vt || !video) return;
    setErr(null);
    stop.current = false;
    // Video at the base size, long side capped at 1920 and even dimensions (encoders need them).
    const k = Math.min(1, 1920 / Math.max(w, h));
    const vw = Math.max(2, Math.round((w * k) / 2) * 2);
    const vh = Math.max(2, Math.round((h * k) / 2) * 2);
    const cv = document.createElement("canvas");
    cv.width = vw;
    cv.height = vh;
    const ctx = cv.getContext("2d")!;
    video.frame(ctx, 0, vw, vh);
    const stream = cv.captureStream(video.fps ?? 30);
    const chunks: Blob[] = [];
    const mr = new MediaRecorder(stream, { mimeType: vt.mime, videoBitsPerSecond: 8_000_000 });
    mr.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const finished = new Promise<void>((res) => (mr.onstop = () => res()));
    mr.start(250);
    const t0 = performance.now();
    setRec(0);
    await new Promise<void>((res) => {
      const tick = () => {
        const t = (performance.now() - t0) / 1000;
        if (stop.current || t >= dur) return res();
        video.frame(ctx, t, vw, vh);
        setRec(Math.min(1, t / dur));
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    mr.stop();
    await finished;
    stream.getTracks().forEach((tr) => tr.stop());
    setRec(null);
    if (!stop.current && chunks.length) download(new Blob(chunks, { type: vt.mime.split(";")[0] }), `${name}-${dur}s.${vt.ext}`);
  };

  const cur = code?.find((x) => x.id === codeTab) ?? code?.[0];
  return (
    <div className={cn("space-y-2", className)}>
      {onSizeChange && (
        <PairedNumber value={[w, h]} onChange={onSizeChange} labels={[c.width ?? "W", c.height ?? "H"]} min={8} max={8192} locked={locked} onLockedChange={setLocked} lockLabel={c.lockRatio} />
      )}
      {scales.length > 1 && (
        <ChipGrid
          label={c.scale ?? "Scale"}
          value={scale}
          onChange={setScale}
          columns={Math.min(6, Math.max(2, scales.length)) as 2 | 3 | 4 | 5 | 6}
          options={scales.map((s) => ({ value: s, label: `${s}×`, dir: "ltr" as const }))}
        />
      )}
      <p className="text-xs text-text-tertiary" aria-live="polite">
        <span dir="ltr" className="font-mono tabular-nums">
          {fw} × {fh} px
        </span>
      </p>
      <div className="grid grid-cols-2 gap-1.5 min-[360px]:grid-cols-4">
        {list.map((f, i) => (
          <Button key={f} variant={i === 0 ? "primary" : "secondary"} className="h-10 w-full gap-1.5 px-2 touch:h-11" isLoading={busy === f} disabled={!!busy && busy !== f} onClick={() => save(f)}>
            {i === 0 && <Download size={15} aria-hidden="true" />}
            {FMT_LABEL[f]}
          </Button>
        ))}
      </div>
      <div className="flex flex-wrap gap-1.5">
        <Button variant="secondary" size="sm" className="min-w-[calc(50%-3px)] flex-1 gap-1.5 whitespace-nowrap" isLoading={busy === "copy"} onClick={copyImage}>
          {done === "copy" ? <CheckIcon size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
          {done === "copy" ? c.copied : (c.copyImage ?? c.copy)}
        </Button>
        {code?.map((x) => (
          <Button
            key={x.id}
            variant="secondary"
            size="sm"
            className="min-w-[calc(50%-3px)] flex-1 gap-1.5 whitespace-nowrap"
            onClick={async () => {
              await copyText(x.code);
              flash(x.id);
            }}
          >
            {done === x.id ? <CheckIcon size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
            {done === x.id ? c.copied : fmt(c.copyX ?? "Copy {x}", { x: x.label })}
          </Button>
        ))}
      </div>
      {!!code?.length && (
        <div>
          <button type="button" aria-expanded={showCode} onClick={() => setShowCode(!showCode)} className="rounded-md px-1 py-1 text-xs text-text-tertiary hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none">
            {showCode ? (c.hideCode ?? "Hide code") : (c.seeCode ?? "See code")}
          </button>
          {showCode && cur && (
            <div className="mt-1.5 space-y-1.5">
              {code.length > 1 && (
                <ChipGrid label={c.seeCode ?? "Code"} size="compact" value={cur.id} onChange={setCodeTab} columns={Math.min(5, Math.max(2, code.length)) as 2 | 3 | 4 | 5} options={code.map((x) => ({ value: x.id, label: x.label, dir: "ltr" as const }))} />
              )}
              <CodeBlock code={cur.code} label={cur.label} maxHeight="16rem" />
              {cur.filename && (
                <Button variant="ghost" size="sm" className="gap-1.5" onClick={() => download(cur.code, cur.filename!)}>
                  <Download size={15} aria-hidden="true" />
                  {cur.filename}
                </Button>
              )}
            </div>
          )}
        </div>
      )}
      {video && canVideo && (
        <div className="space-y-1.5 pt-2">
          <ChipGrid
            label={c.videoLength ?? "Video length"}
            showLabel
            size="compact"
            value={dur}
            onChange={setDur}
            columns={Math.min(5, Math.max(2, (video.durations ?? [3, 6, 10]).length)) as 2 | 3 | 4 | 5}
            options={(video.durations ?? [3, 6, 10]).map((s) => ({ value: s, label: `${s} s`, dir: "ltr" as const }))}
          />
          <Button variant="secondary" size="sm" className="w-full gap-1.5" disabled={rec != null} onClick={record}>
            <Video size={15} aria-hidden="true" />
            {rec != null ? fmt(c.recording ?? "Recording {n}%", { n: Math.round(rec * 100) }) : (c.exportVideo ?? "Save video")}
          </Button>
        </div>
      )}
      <ErrorText msg={err} className="mt-0" />
    </div>
  );
}

/**
 * "Colors from a photo": a button that opens an image, extracts its dominant colours (k-means, the image-palette
 * logic, loaded on demand) and hands them to `onColors` as "#rrggbb" strings, most common first. Shows the photo and
 * the colours it found. Nothing leaves the device.
 */
export function ColoursFromPhoto({ c, onColors, count = 5, className }: { c: Common; onColors: (colors: string[]) => void; count?: number; className?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [found, setFound] = useState<{ url: string; colors: string[] } | null>(null);
  useEffect(() => () => void (found && URL.revokeObjectURL(found.url)), [found]);
  const take = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setErr(null);
    try {
      const [{ imageData }, { dominantColors, hex }] = await Promise.all([import("./_design/ui"), import("./_design/color")]);
      const { data } = await imageData(file, 200);
      const cols = dominantColors(data.data, count, 7).map((x) => hex({ ...x.color, a: 1 }));
      if (!cols.length) throw new Error("empty");
      setFound({ url: URL.createObjectURL(file), colors: cols });
      onColors(cols);
    } catch {
      setErr(c.error);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className={cn("space-y-2", className)}>
      <Button variant="secondary" className="h-10 w-full gap-1.5 touch:h-11" isLoading={busy} onClick={() => input.current?.click()}>
        <ImagePlus size={15} aria-hidden="true" />
        {c.choosePhoto ?? "Choose a photo"}
      </Button>
      <input
        ref={input}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          take(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {found && (
        <div className="flex items-center gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={found.url} alt="" className="h-9 w-9 shrink-0 rounded-lg border border-border object-cover" />
          <div className="flex min-w-0 flex-1 overflow-hidden rounded-lg border border-border" role="list" aria-label={c.colorsFromPhoto}>
            {found.colors.map((col) => (
              <span key={col} role="listitem" aria-label={col} title={col} className="h-9 flex-1" style={{ background: col }} />
            ))}
          </div>
        </div>
      )}
      <ErrorText msg={err} className="mt-0" />
    </div>
  );
}
