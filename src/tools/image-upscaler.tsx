"use client";
import { useEffect, useRef, useState } from "react";
import { Play } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Check, Controls, ErrorText, FileResult, MoreOptions, Presets, Segmented, fmt, formatBytes, usePresets, type ToolProps } from "./kit";
import { canEncode, closeBitmap, dims, encode, makeCanvas, maxPixels, openBitmap, outName, sampleSmall } from "./_image-3/img";
import { BeforeAfter, ImageDrop, ProgressBar, Stage, useObjectUrl } from "./_image-3/ui";
import type { UpscaleIn, UpscaleOut } from "./_image-3/upscale.worker";

type Mode = "ai" | "lanczos";
type Fmt = "image/png" | "image/jpeg" | "image/webp";
type Model = "x2" | "x4real" | "x4jpeg";

// Swin2SR checkpoints converted to ONNX (Hugging Face). Sizes are the download for each device's precision.
const MODELS: Record<Model, { id: string; scale: 2 | 4; mb: { wasm: number; webgpu: number } }> = {
  x2: { id: "Xenova/swin2SR-classical-sr-x2-64", scale: 2, mb: { wasm: 22, webgpu: 54 } },
  x4real: { id: "Xenova/swin2SR-realworld-sr-x4-64-bsrgan-psnr", scale: 4, mb: { wasm: 21, webgpu: 53 } },
  x4jpeg: { id: "Xenova/swin2SR-compressed-sr-x4-48", scale: 4, mb: { wasm: 22, webgpu: 55 } },
};
const ENGINE_MB = 23;
// AI mode works on tiles; past these sizes the wait gets very long (CPU) or memory runs out (GPU).
const AI_MAX_INPUT = { wasm: 1_000_000, webgpu: 4_000_000 };

type Src = { file: File; url: string; w: number; h: number };

export default function ImageUpscaler({ t, c }: ToolProps) {
  const [src, setSrc] = useState<Src | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>("ai");
  const [scale, setScale] = useState<"2" | "4">("2");
  const [x4, setX4] = useState<"x4real" | "x4jpeg">("x4real");
  const [gpuOk, setGpuOk] = useState(false);
  const [useGpu, setUseGpu] = useState(true);
  const [sharpen, setSharpen] = useState(30);
  const [type, setType] = useState<Fmt>("image/png");
  const [webp, setWebp] = useState(true);
  const [prog, setProg] = useState<{ phase: "download" | "run"; value: number } | null>(null);
  const [out, setOut] = useState<{ blob: Blob; name: string; w: number; h: number } | null>(null);
  const worker = useRef<Worker | null>(null);
  const jobId = useRef(0);
  const runStart = useRef<{ at: number; from: number } | null>(null);
  const presets = usePresets(
    [
      { id: "photo", label: t.pPhoto, hint: t.pPhotoHint, values: { mode: "ai", scale: "4", x4: "x4real" } },
      { id: "jpeg", label: t.pJpeg, hint: t.pJpegHint, values: { mode: "ai", scale: "4", x4: "x4jpeg" } },
      { id: "quick", label: t.pQuick, hint: t.pQuickHint, values: { mode: "lanczos", scale: "2" } },
    ],
    { mode: [mode, setMode], scale: [scale, setScale], x4: [x4, setX4] },
  );

  useEffect(() => {
    canEncode("image/webp").then(setWebp);
    const gpu = (navigator as Navigator & { gpu?: { requestAdapter: () => Promise<unknown> } }).gpu;
    gpu
      ?.requestAdapter()
      .then((a) => setGpuOk(!!a))
      .catch(() => setGpuOk(false));
    return () => worker.current?.terminate();
  }, []);
  useEffect(() => () => void (src && URL.revokeObjectURL(src.url)), [src]);
  useEffect(() => setOut(null), [src, mode, scale, x4, useGpu, sharpen, type]);
  const outUrl = useObjectUrl(out?.blob);

  async function load(files: File[]) {
    const f = files[0];
    if (!f) return;
    setErr(null);
    try {
      const bmp = await openBitmap(f);
      const { w, h } = dims(bmp);
      closeBitmap(bmp);
      setSrc({ file: f, url: URL.createObjectURL(f), w, h });
      if (w * h > AI_MAX_INPUT.webgpu) setMode("lanczos");
    } catch {
      setErr(t.badImage);
    }
  }

  const s = +scale as 2 | 4;
  const model = s === 2 ? MODELS.x2 : MODELS[x4];
  const device: "webgpu" | "wasm" = gpuOk && useGpu ? "webgpu" : "wasm";
  const tooBig = src ? src.w * s * src.h * s > maxPixels() : false;
  const aiTooBig = src ? mode === "ai" && src.w * src.h > AI_MAX_INPUT[device] : false;

  function cancel() {
    worker.current?.terminate();
    worker.current = null;
    setProg(null);
  }

  async function run() {
    if (!src || tooBig || aiTooBig) return;
    setErr(null);
    setOut(null);
    setProg({ phase: mode === "ai" ? "download" : "run", value: 0 });
    runStart.current = null;
    const bmp = await openBitmap(src.file);
    const cv = makeCanvas(src.w, src.h);
    const g = cv.getContext("2d", { willReadFrequently: true })!;
    g.drawImage(bmp, 0, 0);
    closeBitmap(bmp);
    const px = g.getImageData(0, 0, src.w, src.h);
    worker.current ??= new Worker(new URL("./_image-3/upscale.worker.ts", import.meta.url));
    const w = worker.current;
    const id = ++jobId.current;
    const file = src.file;
    w.onmessage = async (e: MessageEvent<UpscaleOut>) => {
      const m = e.data;
      if (m.id !== jobId.current) return;
      if (m.type === "progress") {
        if (m.phase === "run" && !runStart.current) runStart.current = { at: performance.now(), from: m.value };
        setProg({ phase: m.phase, value: m.value });
      }
      else if (m.type === "error") {
        setProg(null);
        setErr(`${t.failed} ${m.message}`.trim());
      } else {
        const res = makeCanvas(m.w, m.h);
        res.getContext("2d")!.putImageData(new ImageData(new Uint8ClampedArray(m.rgba), m.w, m.h), 0, 0);
        try {
          const blob = await encode(res, type, 0.95);
          setOut({ blob, name: outName(file.name, type, `-${s}x`), w: m.w, h: m.h });
        } catch {
          setErr(c.error);
        }
        setProg(null);
      }
    };
    w.onerror = () => {
      setProg(null);
      setErr(t.failed);
    };
    const msg: UpscaleIn = { id, mode, scale: s, model: model.id, device, w: src.w, h: src.h, rgba: px.data.buffer as ArrayBuffer, sharpen: sharpen / 100 };
    w.postMessage(msg, [msg.rgba]);
  }

  if (!src)
    return (
      <div className="space-y-2">
        <ImageDrop c={c} t={t} onFiles={load} sample={async () => [await sampleSmall()]} />
        <ErrorText msg={err} />
      </div>
    );

  const busy = prog != null;
  const img = "block h-auto max-h-[65vh] max-w-full";
  let progLabel = prog?.phase === "download" ? fmt(t.downloading, { p: Math.round(prog.value * 100) }) : fmt(t.upscaling, { p: Math.round((prog?.value ?? 0) * 100) });
  // Time left, from the pace so far (AI mode only; Lanczos finishes in seconds).
  const rs = runStart.current;
  if (mode === "ai" && prog?.phase === "run" && rs && prog.value > rs.from + 0.02) {
    const left = ((performance.now() - rs.at) / (prog.value - rs.from)) * (1 - prog.value) / 1000;
    progLabel += " · " + fmt(left > 90 ? t.minLeft : t.secLeft, { n: left > 90 ? Math.round(left / 60) : Math.max(1, Math.round(left)) });
  }

  return (
    <div className="space-y-4">
      <Controls>
        <Presets ctl={presets} c={c} className="basis-full" />
        <Segmented
          label={t.method}
          showLabel
          value={mode}
          onChange={setMode}
          options={[
            { value: "ai", label: t.methodAi },
            { value: "lanczos", label: t.methodFast },
          ]}
        />
        <Segmented
          label={t.scale}
          showLabel
          value={scale}
          onChange={setScale}
          options={[
            { value: "2", label: "2×" },
            { value: "4", label: "4×" },
          ]}
        />
        {mode === "ai" && s === 4 && (
          <Select
            label={t.model}
            value={x4}
            onChange={(v) => setX4(v as "x4real" | "x4jpeg")}
            containerClassName="w-56"
            options={[
              { value: "x4real", label: t.modelReal },
              { value: "x4jpeg", label: t.modelJpeg },
            ]}
          />
        )}
        {mode === "lanczos" && (
          <div className="min-w-52 flex-1">
            <Slider label={t.sharpen} value={sharpen} onChange={setSharpen} min={0} max={100} showValue thumbLabel={t.sharpen} />
          </div>
        )}
        <MoreOptions c={c} className="basis-full">
          <Segmented label={t.format} showLabel value={type} onChange={setType} options={[{ value: "image/png", label: "PNG" }, { value: "image/jpeg", label: "JPG" }, ...(webp ? [{ value: "image/webp" as Fmt, label: "WebP" }] : [])]} />
          {mode === "ai" && gpuOk && <Check label={t.useGpu} v={useGpu} set={setUseGpu} />}
        </MoreOptions>
      </Controls>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-text-secondary">
        <span className="min-w-0 truncate" dir="auto">
          {src.file.name}
          <span className="ms-2 tabular-nums" dir="ltr">
            {formatBytes(src.file.size)} · {src.w}×{src.h} → {src.w * s}×{src.h * s}
          </span>
        </span>
        <Button size="sm" variant="secondary" onClick={() => setSrc(null)} disabled={busy}>
          {c.change}
        </Button>
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary" className="gap-1.5" isLoading={busy} disabled={tooBig || aiTooBig} onClick={run}>
            <Play size={15} aria-hidden="true" />
            {fmt(t.upscale, { s })}
          </Button>
          {busy && (
            <Button variant="ghost" onClick={cancel}>
              {t.cancel}
            </Button>
          )}
        </div>
        {busy && <ProgressBar value={prog!.value} label={progLabel} />}
        {mode === "ai" && !busy && <p className="text-xs text-text-tertiary">{fmt(t.aiNote, { engine: ENGINE_MB, model: model.mb[device], device: device === "webgpu" ? t.gpu : t.cpu })}</p>}
        {mode === "lanczos" && <p className="text-xs text-text-tertiary">{t.fastNote}</p>}
        {tooBig && <ErrorText msg={fmt(t.tooBig, { mp: Math.round(maxPixels() / 1e6) })} />}
        {aiTooBig && <ErrorText msg={fmt(t.aiTooBig, { mp: AI_MAX_INPUT[device] / 1e6 })} />}
        <ErrorText msg={err} />
      </div>

      <Stage>
        {outUrl ? (
          <BeforeAfter labels={[t.before, fmt(t.after, { s })]} before={<img src={src.url} alt="" className={img} style={{ imageRendering: "auto" }} />} after={<img src={outUrl} alt={out?.name ?? ""} className={img} />} />
        ) : (
          <img src={src.url} alt={src.file.name} className={img} />
        )}
      </Stage>
      {out && <FileResult c={c} blob={out.blob} filename={out.name} extra={<span className="text-[13px] text-text-secondary tabular-nums" dir="ltr">{`${out.w}×${out.h}`}</span>} />}
    </div>
  );
}
