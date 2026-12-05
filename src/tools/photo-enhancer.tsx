"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { RotateCcw, Wand2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Slider } from "@/components/ui/Slider";
import { Check, ErrorText, FileResult, Panel, Segmented, type ToolProps } from "./kit";
import { NEUTRAL, analyze, autoParams, enhance, type Analysis, type Params } from "./_image-3/enhance";
import { canEncode, closeBitmap, dims, encode, makeCanvas, openBitmap, outName, samplePortrait } from "./_image-3/img";
import { BeforeAfter, ImageDrop, ProgressBar, Stage, useObjectUrl } from "./_image-3/ui";

type Fmt = "image/jpeg" | "image/png" | "image/webp";
type Key = Exclude<keyof Params, "auto">;
const PREVIEW = 1400;
// Full-resolution export cap: keeps memory sane (and Safari's canvas limit).
const MAX_PIXELS = 16_000_000;
const SLIDERS: { k: Key; min: number }[] = [
  { k: "exposure", min: -100 },
  { k: "contrast", min: -100 },
  { k: "highlights", min: -100 },
  { k: "shadows", min: -100 },
  { k: "saturation", min: -100 },
  { k: "vibrance", min: -100 },
  { k: "warmth", min: -100 },
  { k: "tint", min: -100 },
  { k: "sharpen", min: 0 },
];

type Src = { file: File; preview: ImageData; previewUrl: string; analysis: Analysis; w: number; h: number };

function readPixels(bmp: CanvasImageSource, w: number, h: number) {
  const cv = makeCanvas(w, h);
  const g = cv.getContext("2d", { willReadFrequently: true })!;
  g.imageSmoothingQuality = "high";
  g.drawImage(bmp, 0, 0, w, h);
  return g.getImageData(0, 0, w, h);
}

export default function PhotoEnhancer({ t, c }: ToolProps) {
  const [src, setSrc] = useState<Src | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [p, setP] = useState<Params>(NEUTRAL);
  const [after, setAfter] = useState<Blob | null>(null);
  const [type, setType] = useState<Fmt>("image/jpeg");
  const [webp, setWebp] = useState(true);
  const [out, setOut] = useState<{ blob: Blob; name: string } | null>(null);
  const [prog, setProg] = useState<number | null>(null);
  const job = useRef(0);
  useEffect(() => {
    canEncode("image/webp").then(setWebp);
  }, []);
  useEffect(() => () => void (src && URL.revokeObjectURL(src.previewUrl)), [src]);

  async function load(files: File[]) {
    const f = files[0];
    if (!f) return;
    setErr(null);
    try {
      const bmp = await openBitmap(f);
      const { w, h } = dims(bmp);
      const s = Math.min(1, PREVIEW / Math.max(w, h));
      const pw = Math.round(w * s),
        ph = Math.round(h * s);
      const preview = readPixels(bmp, pw, ph);
      closeBitmap(bmp);
      const cv = makeCanvas(pw, ph);
      cv.getContext("2d")!.putImageData(preview, 0, 0);
      const blob = await encode(cv, "image/png");
      const analysis = analyze(preview);
      setSrc({ file: f, preview, previewUrl: URL.createObjectURL(blob), analysis, w, h });
      setP(autoParams(analysis));
      setOut(null);
      setType(f.type === "image/png" ? "image/png" : f.type === "image/webp" ? "image/webp" : "image/jpeg");
    } catch {
      setErr(t.badImage);
    }
  }

  // Live preview on the downscaled copy.
  useEffect(() => {
    if (!src) return;
    const id = ++job.current;
    const timer = setTimeout(async () => {
      const res = await enhance(src.preview, p, src.analysis, undefined, false);
      if (id !== job.current) return;
      const cv = makeCanvas(res.width, res.height);
      cv.getContext("2d")!.putImageData(res, 0, 0);
      cv.toBlob((b) => id === job.current && b && setAfter(b), "image/png");
    }, 60);
    return () => clearTimeout(timer);
  }, [src, p]);
  useEffect(() => setOut(null), [p, type]);
  const afterUrl = useObjectUrl(after);

  async function save() {
    if (!src) return;
    setProg(0);
    try {
      const bmp = await openBitmap(src.file);
      const k = Math.min(1, Math.sqrt(MAX_PIXELS / (src.w * src.h)));
      const full = readPixels(bmp, Math.round(src.w * k), Math.round(src.h * k));
      closeBitmap(bmp);
      const res = await enhance(full, p, src.analysis, setProg);
      const cv = makeCanvas(res.width, res.height);
      cv.getContext("2d")!.putImageData(res, 0, 0);
      const blob = await encode(cv, type, 0.92);
      setOut({ blob, name: outName(src.file.name, type, "-enhanced") });
    } catch {
      setErr(c.error);
    }
    setProg(null);
  }

  const set = (k: Key, v: number) => setP((cur) => ({ ...cur, [k]: v }));
  const isAuto = useMemo(() => {
    if (!src) return false;
    const a = autoParams(src.analysis);
    return (Object.keys(a) as (keyof Params)[]).every((k) => a[k] === p[k]);
  }, [src, p]);
  const img = "block h-auto max-h-[65vh] max-w-full";

  if (!src)
    return (
      <div className="space-y-2">
        <ImageDrop c={c} t={t} onFiles={load} sample={async () => [await samplePortrait(true)]} />
        <ErrorText msg={err} />
      </div>
    );

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div className="min-w-0 space-y-3 lg:sticky lg:top-20">
        <Stage>
          {afterUrl ? (
            <BeforeAfter labels={[t.before, t.after]} before={<img src={src.previewUrl} alt="" className={img} />} after={<img src={afterUrl} alt={t.after} className={img} />} />
          ) : (
            <img src={src.previewUrl} alt={src.file.name} className={img} />
          )}
        </Stage>
        <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-text-secondary">
          <span className="min-w-0 truncate" dir="auto">
            {src.file.name}
            <span className="ms-2 tabular-nums" dir="ltr">
              {src.w}×{src.h}
            </span>
          </span>
          <Button size="sm" variant="secondary" onClick={() => setSrc(null)}>
            {c.change}
          </Button>
        </div>
      </div>
      <div className="min-w-0 space-y-4">
        <Panel className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <Button variant={isAuto ? "primary" : "secondary"} className="gap-1.5" onClick={() => setP(autoParams(src.analysis))}>
              <Wand2 size={15} aria-hidden="true" />
              {t.autoEnhance}
            </Button>
            <Button variant="ghost" className="gap-1.5" onClick={() => setP(NEUTRAL)}>
              <RotateCcw size={15} aria-hidden="true" />
              {t.reset}
            </Button>
          </div>
          <Check label={t.autoLevels} v={p.auto} set={(v) => setP((cur) => ({ ...cur, auto: v }))} />
          <div className="grid gap-x-5 gap-y-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
            {SLIDERS.map(({ k, min }) => (
              <Slider key={k} label={t[k]} value={p[k]} onChange={(v) => set(k, v)} min={min} max={100} showValue formatValue={(v) => (v > 0 && min < 0 ? `+${v}` : String(v))} thumbLabel={t[k]} />
            ))}
          </div>
        </Panel>
        <Panel className="space-y-3">
          <div className="flex flex-wrap items-end gap-3">
            <Segmented
              label={t.format}
              showLabel
              value={type}
              onChange={setType}
              options={[{ value: "image/jpeg", label: "JPG" }, { value: "image/png", label: "PNG" }, ...(webp ? [{ value: "image/webp" as Fmt, label: "WebP" }] : [])]}
            />
            <Button variant="primary" isLoading={prog != null} onClick={save}>
              {t.saveFull}
            </Button>
          </div>
          {prog != null && <ProgressBar value={prog} label={c.processing} />}
          <p className="text-xs text-text-tertiary">{t.previewNote}</p>
          {src.w * src.h > MAX_PIXELS && <p className="text-xs text-text-tertiary">{t.bigNote}</p>}
        </Panel>
        {out && <FileResult c={c} blob={out.blob} filename={out.name} before={src.file.size} />}
        <ErrorText msg={err} />
      </div>
    </div>
  );
}
