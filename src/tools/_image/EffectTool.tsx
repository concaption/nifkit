"use client";
// Single-image effect tool: live preview at reduced size, full-size export in a worker.
// Used by every one-effect tool (grayscale, sepia, ...) and by image-effects (all of them).
import { useEffect, useMemo, useState } from "react";
import { Download, Refresh } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Controls, ErrorText, MoreOptions, download, type Common } from "../kit";
import { EFFECTS, defaults, runSteps, type Step, type Values } from "./effects";
import { encode, fitSize, outName, pixelsToCanvas, readPixels, runStepsAsync, sameType } from "./img";
import { BeforeAfter, CanvasView, FormatPicker, ImageSlot, ParamControls, ScaledNote, Stage, useSingleImage, type Loaded, type T } from "./ui";
import { cn } from "@/lib/utils";

const PREVIEW = 960;
const THUMB = 112;

export function usePreviewSource(loaded: Loaded | null, side = PREVIEW) {
  return useMemo(() => {
    if (!loaded) return null;
    const p = fitSize(loaded.w, loaded.h, side);
    return { data: readPixels(loaded.img, p.w, p.h), s: p.s };
  }, [loaded, side]);
}

/** Recompute a preview from steps, debounced so slider drags stay smooth. */
export function useLivePreview(src: { data: ImageData; s: number } | null, steps: Step[]) {
  const [out, setOut] = useState<ImageData | null>(null);
  const key = JSON.stringify(steps);
  useEffect(() => {
    if (!src) return setOut(null);
    const id = setTimeout(() => {
      const d = new ImageData(new Uint8ClampedArray(src.data.data), src.data.width, src.data.height);
      setOut(runSteps(d, steps, src.s));
    }, 30);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, key]);
  return out;
}

/** Render steps at full size and download. */
export async function exportSteps(loaded: Loaded, steps: Step[], type: string, quality: number, suffix: string) {
  const full = fitSize(loaded.w, loaded.h);
  const d = await runStepsAsync(readPixels(loaded.img, full.w, full.h), steps, full.s);
  const t = type === "keep" ? sameType(loaded.file) : type;
  const blob = await encode(pixelsToCanvas(d), t, quality / 100);
  download(blob, outName(loaded.file, t, suffix));
}

function Thumbs({ src, ids, active, onPick, t }: { src: { data: ImageData; s: number } | null; ids: string[]; active: string; onPick: (id: string) => void; t: T }) {
  const thumbs = useMemo(() => {
    if (!src) return {};
    const out: Record<string, ImageData> = {};
    for (const id of ids) {
      const d = new ImageData(new Uint8ClampedArray(src.data.data), src.data.width, src.data.height);
      out[id] = runSteps(d, [{ id, v: defaults(EFFECTS[id]) }], src.s);
    }
    return out;
  }, [src, ids]);
  return (
    <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 lg:grid-cols-11">
      {ids.map((id) => (
        <button
          key={id}
          type="button"
          aria-pressed={active === id}
          onClick={() => onPick(id)}
          className={cn(
            "overflow-hidden rounded-xl border bg-surface-card text-start shadow-xs transition-colors",
            active === id ? "border-brand-primary ring-2 ring-brand-primary/30" : "border-border hover:border-border-hover",
          )}
        >
          <div className="flex aspect-square items-center justify-center bg-surface-section">{thumbs[id] && <CanvasView source={thumbs[id]} label="" className="max-h-full" />}</div>
          <span className="block truncate px-2 py-1 text-xs text-text-secondary">{t[`fx_${id}`] ?? id}</span>
        </button>
      ))}
    </div>
  );
}

export default function EffectTool({ t, c, effects, suffix }: { t: T; c: Common; effects: string[]; suffix: string }) {
  const img = useSingleImage();
  const [fx, setFx] = useState(effects[0]);
  const [vals, setVals] = useState<Record<string, Values>>(() => Object.fromEntries(effects.map((id) => [id, defaults(EFFECTS[id])])));
  const [type, setType] = useState("keep");
  const [quality, setQuality] = useState(92);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const effect = EFFECTS[fx];
  const steps = useMemo<Step[]>(() => [{ id: fx, v: vals[fx] }], [fx, vals]);
  const src = usePreviewSource(img.loaded);
  const thumbSrc = usePreviewSource(effects.length > 1 ? img.loaded : null, THUMB);
  const preview = useLivePreview(src, steps);
  const full = img.loaded ? fitSize(img.loaded.w, img.loaded.h) : null;

  const set = (k: string, v: number | string | boolean) => setVals((cur) => ({ ...cur, [fx]: { ...cur[fx], [k]: v } }));

  const save = async () => {
    if (!img.loaded) return;
    setBusy(true);
    setErr("");
    try {
      await exportSteps(img.loaded, steps, type, quality, suffix);
    } catch (e) {
      setErr(e instanceof Error && e.message === "unsupported" ? t.unsupported : c.error);
    }
    setBusy(false);
  };

  return (
    <div className="space-y-4">
      <ImageSlot
        c={c}
        t={t}
        {...img}
        extra={
          <Button size="sm" variant="primary" className="gap-1.5 lg:hidden" isLoading={busy} onClick={save}>
            <Download size={15} aria-hidden="true" />
            {c.download}
          </Button>
        }
      />
      {img.loaded && (
        <>
          {effects.length > 1 && <Thumbs src={thumbSrc} ids={effects} active={fx} onPick={setFx} t={t} />}
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
            <div className="space-y-2 lg:sticky lg:top-20">
              <Stage>
                {src && preview ? (
                  <BeforeAfter labels={[t.original, t.result]} before={<CanvasView source={src.data} label={t.original} />} after={<CanvasView source={preview} label={t.result} />} />
                ) : (
                  <CanvasView source={src?.data ?? null} label={t.original} />
                )}
              </Stage>
              {full && img.loaded && <ScaledNote t={t} w={full.w} h={full.h} ow={img.loaded.w} oh={img.loaded.h} />}
            </div>
            <div className="space-y-4">
              <Controls>
                {effects.length > 1 && (
                  <Select label={t.effect} value={fx} onChange={setFx} containerClassName="w-full" searchable options={effects.map((id) => ({ value: id, label: t[`fx_${id}`] ?? id }))} />
                )}
                <ParamControls params={effect.params} values={vals[fx]} set={set} t={t} wide />
                <Button size="sm" variant="ghost" className="gap-1.5" onClick={() => setVals((cur) => ({ ...cur, [fx]: defaults(effect) }))}>
                  <Refresh size={15} aria-hidden="true" />
                  {t.reset}
                </Button>
              </Controls>
              <Controls>
                <Button variant="primary" className="w-full gap-1.5" isLoading={busy} onClick={save}>
                  <Download size={16} aria-hidden="true" />
                  {c.download}
                </Button>
                <MoreOptions c={c} className="basis-full">
                  <FormatPicker t={t} type={type} setType={setType} quality={quality} setQuality={setQuality} keep wide />
                </MoreOptions>
              </Controls>
              <ErrorText msg={err} />
            </div>
          </div>
        </>
      )}
    </div>
  );
}
