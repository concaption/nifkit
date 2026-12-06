"use client";
import { useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Slider } from "@/components/ui/Slider";
import { Check, PresetCards, Presets, Segmented, usePresets, type ToolProps } from "./kit";
import { fileName, render } from "./image-batch";
import LiveBatch from "./_image/LiveBatch";
import { fileBitmap } from "./kit-image";

export default function ImageResizer({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"px" | "pct">("px");
  const [w, setW] = useState<number | null>(1200);
  const [h, setH] = useState<number | null>(null);
  const [pct, setPct] = useState(50);
  const [lock, setLock] = useState(true);
  const presets = usePresets(
    [
      { id: "email", label: t.pEmail, hint: t.pEmailHint, values: { mode: "px", w: 1600, h: null, lock: true } },
      { id: "instagram", label: t.pInstagram, hint: t.pInstagramHint, values: { mode: "px", w: 1080, h: null, lock: true } },
      { id: "story", label: t.pStory, hint: t.pStoryHint, values: { mode: "px", w: 1080, h: 1920, lock: true } },
      { id: "youtube", label: t.pYoutube, hint: t.pYoutubeHint, values: { mode: "px", w: 1280, h: 720, lock: true } },
      { id: "half", label: t.pHalf, hint: t.pHalfHint, values: { mode: "pct", pct: 50 } },
    ],
    { mode: [mode, setMode], w: [w, setW], h: [h, setH], pct: [pct, setPct], lock: [lock, setLock] },
  );
  return (
    <div className="space-y-8">
    <LiveBatch
      t={t}
      c={c}
      zipName="resized-images.zip"
      deps={[mode, w, h, pct, lock]}
      controls={
        <>
          <Presets ctl={presets} c={c} className="basis-full" />
          <Segmented label={t.resizeBy} value={mode} onChange={setMode} options={[{ value: "px", label: t.pixels }, { value: "pct", label: t.percent }]} />
          {mode === "px" ? (
            <>
              <div className="grid min-w-64 flex-1 grid-cols-2 gap-3">
                <NumberField label={t.width} value={w} onChange={setW} min={1} max={20000} allowEmpty placeholder={t.auto} suffix="px" />
                <NumberField label={t.height} value={h} onChange={setH} min={1} max={20000} allowEmpty placeholder={t.auto} suffix="px" />
              </div>
              <Check label={t.keepRatio} v={lock} set={setLock} />
            </>
          ) : (
            <div className="min-w-48 flex-1">
              <Slider label={t.percent} thumbLabel={t.percent} value={pct} onChange={setPct} min={5} max={200} showValue formatValue={(v) => `${v}%`} />
            </div>
          )}
        </>
      }
      process={async (f) => {
        const b = await fileBitmap(f);
        const ratio = b.width / b.height;
        let W: number, H: number;
        if (mode === "pct") [W, H] = [(b.width * pct) / 100, (b.height * pct) / 100];
        else if (lock || !w || !h) {
          if (w && h) {
            const s = Math.min(w / b.width, h / b.height);
            [W, H] = [b.width * s, b.height * s];
          } else if (w) [W, H] = [w, w / ratio];
          else if (h) [W, H] = [h * ratio, h];
          else [W, H] = [b.width, b.height];
        } else [W, H] = [w, h];
        b.close();
        const type = f.type === "image/png" || f.type === "image/webp" ? f.type : "image/jpeg";
        const r = await render(f, { w: W, h: H, type, quality: 0.92 });
        return { blob: r.blob, name: fileName(f, type, `-${r.width}x${r.height}`), dims: `${r.width}×${r.height}` };
      }}
    />
    <PresetCards ctl={presets} c={c} />
    </div>
  );
}
