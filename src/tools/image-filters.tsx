"use client";
import { useMemo, useState } from "react";
import { Download } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Slider } from "@/components/ui/Slider";
import { Controls, ErrorText, MoreOptions, type ToolProps } from "./kit";
import { FILM_PRESETS, runSteps, type Step } from "./_image/effects";
import { exportSteps, useLivePreview, usePreviewSource } from "./_image/EffectTool";
import { BeforeAfter, CanvasView, FormatPicker, ImageSlot, Stage, useSingleImage } from "./_image/ui";
import { cn } from "@/lib/utils";

const IDS = Object.keys(FILM_PRESETS);

/** Scale a preset toward neutral by k (0..1). */
function scaled(id: string, k: number): Step[] {
  return (FILM_PRESETS[id] ?? []).map((st) => {
    if (st.id === "adjust") return { id: st.id, v: Object.fromEntries(Object.entries(st.v).map(([key, x]) => [key, Number(x) * k])) };
    return { id: st.id, v: { ...st.v, amount: Number(st.v.amount) * k } };
  });
}

export default function ImageFilters({ t, c }: ToolProps) {
  const img = useSingleImage();
  const [preset, setPreset] = useState(IDS[0]);
  const [k, setK] = useState(100);
  const [type, setType] = useState("keep");
  const [quality, setQuality] = useState(92);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const steps = useMemo(() => scaled(preset, k / 100), [preset, k]);
  const src = usePreviewSource(img.loaded);
  const thumbSrc = usePreviewSource(img.loaded, 120);
  const preview = useLivePreview(src, steps);
  const thumbs = useMemo(() => {
    if (!thumbSrc) return {} as Record<string, ImageData>;
    return Object.fromEntries(IDS.map((id) => [id, runSteps(new ImageData(new Uint8ClampedArray(thumbSrc.data.data), thumbSrc.data.width, thumbSrc.data.height), scaled(id, 1), thumbSrc.s)]));
  }, [thumbSrc]);

  const save = async () => {
    if (!img.loaded) return;
    setBusy(true);
    setErr("");
    try {
      await exportSteps(img.loaded, steps, type, quality, `-${preset}`);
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
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="space-y-2 lg:sticky lg:top-20">
            <Stage>
              {src && preview ? (
                <BeforeAfter labels={[t.original, t.result]} before={<CanvasView source={src.data} label={t.original} />} after={<CanvasView source={preview} label={t.result} />} />
              ) : (
                <CanvasView source={src?.data ?? null} label={t.original} />
              )}
            </Stage>
          </div>
          <div className="space-y-4">
            <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 lg:grid-cols-3">
              {IDS.map((id) => (
                <button
                  key={id}
                  type="button"
                  aria-pressed={preset === id}
                  onClick={() => setPreset(id)}
                  className={cn("overflow-hidden rounded-xl border bg-surface-card text-start shadow-xs transition-colors", preset === id ? "border-brand-primary ring-2 ring-brand-primary/30" : "border-border hover:border-border-hover")}
                >
                  <div className="flex aspect-square items-center justify-center bg-surface-section">{thumbs[id] && <CanvasView source={thumbs[id]} label="" className="max-h-full" />}</div>
                  <span className="block truncate px-2 py-1 text-xs text-text-secondary">{t[`p_${id}`] ?? id}</span>
                </button>
              ))}
            </div>
            <Controls>
              <div className="min-w-56 flex-1">
                <Slider label={t.intensity} thumbLabel={t.intensity} value={k} onChange={setK} min={0} max={150} showValue formatValue={(v) => `${v}%`} />
              </div>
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
      )}
    </div>
  );
}
