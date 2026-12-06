"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Download, Play } from "@/components/icons";
import { Check, Controls, ErrorText, Presets, Segmented, download, fmt, formatBytes, usePresets, type ToolProps, MoreOptions } from "./kit";
import { CHECKER, ctx2d, newCanvas, tick } from "./_image-2/canvas";
import { ImageListView, useImageList } from "./_image-2/ImageList";
import { ColorField, Grow } from "./_image-2/ui";

export default function GifMaker({ t, c }: ToolProps) {
  const list = useImageList();
  const [width, setWidth] = useState("480");
  const [fit, setFit] = useState<"contain" | "cover">("contain");
  const [bg, setBg] = useState("#ffffff");
  const [delay, setDelay] = useState(500);
  const [loop, setLoop] = useState("0");
  const [loops, setLoops] = useState<number | null>(3);
  const [colors, setColors] = useState("256");
  const [boomerang, setBoomerang] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [out, setOut] = useState<{
    blob: Blob;
    url: string;
    w: number;
    h: number;
  } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const presets = usePresets(
    [
      { id: "chat", label: t.pChat, hint: t.pChatHint, values: { width: "320", delay: 200, colors: "128", boomerang: false } },
      { id: "slideshow", label: t.pSlideshow, hint: t.pSlideshowHint, values: { width: "640", delay: 1500, colors: "256", boomerang: false } },
      { id: "boomerang", label: t.pBoomerang, hint: t.pBoomerangHint, values: { width: "480", delay: 100, boomerang: true } },
    ],
    { width: [width, setWidth], delay: [delay, setDelay], colors: [colors, setColors], boomerang: [boomerang, setBoomerang] },
  );
  const items = list.items;

  useEffect(() => () => void (out && URL.revokeObjectURL(out.url)), [out]);
  // A result made with other frames or settings is stale: drop it.
  useEffect(() => setOut(null), [items, width, fit, bg, delay, loop, loops, colors, boomerang]);

  async function make() {
    if (!items.length) return;
    setBusy(true);
    setErr(null);
    setProgress(0);
    try {
      const { GIFEncoder, quantize, applyPalette } = await import("gifenc");
      const first = items[0];
      const W = width === "0" ? first.w : Math.min(+width, 4096);
      const H = Math.max(1, Math.round((W * first.h) / first.w));
      const seq = boomerang && items.length > 2 ? [...items, ...items.slice(1, -1).reverse()] : items;
      const gif = GIFEncoder();
      const cv = newCanvas(W, H);
      const x = ctx2d(cv);
      x.imageSmoothingQuality = "high";
      const repeat = loop === "0" ? 0 : loop === "once" ? -1 : Math.max(1, loops ?? 1);
      for (let i = 0; i < seq.length; i++) {
        const it = seq[i];
        x.fillStyle = bg;
        x.fillRect(0, 0, W, H);
        const s = fit === "cover" ? Math.max(W / it.w, H / it.h) : Math.min(W / it.w, H / it.h);
        const dw = it.w * s,
          dh = it.h * s;
        x.drawImage(it.img, (W - dw) / 2, (H - dh) / 2, dw, dh);
        const data = x.getImageData(0, 0, W, H).data;
        const palette = quantize(data, +colors);
        gif.writeFrame(applyPalette(data, palette), W, H, {
          palette,
          delay,
          repeat,
        });
        setProgress((i + 1) / seq.length);
        await tick();
      }
      gif.finish();
      const blob = new Blob([gif.bytes() as BlobPart], { type: "image/gif" });
      setOut({ blob, url: URL.createObjectURL(blob), w: W, h: H });
    } catch {
      setErr(c.error);
    }
    setBusy(false);
  }

  return (
    <div className="space-y-4">
      <ImageListView
        list={list}
        c={c}
        sample={{
          label: t.sample,
          kinds: ["photo", "product", "logo", "chart"],
        }}
      />
      {items.length > 0 && (
        <Controls>
          <Presets ctl={presets} c={c} className="basis-full" />
          <Select
            label={t.width}
            value={width}
            onChange={setWidth}
            containerClassName="w-40"
            options={[
              { value: "0", label: t.firstImage },
              ...[240, 320, 480, 640, 800, 1080].map((w) => ({
                value: String(w),
                label: `${w}px`,
              })),
            ]}
          />
          <Grow w="min-w-56">
            <Slider label={t.delay} value={delay} onChange={setDelay} min={20} max={3000} step={10} showValue formatValue={(v) => `${v} ms`} thumbLabel={t.delay} />
          </Grow>
          <Select
            label={t.loop}
            value={loop}
            onChange={setLoop}
            containerClassName="w-40"
            options={[
              { value: "0", label: t.loopForever },
              { value: "once", label: t.loopOnce },
              { value: "n", label: t.loopCount },
            ]}
          />
          {loop === "n" && (
            <div className="w-36">
              <NumberField label={t.repeats} value={loops} onChange={setLoops} min={1} max={100} />
            </div>
          )}
          <MoreOptions c={c} className="w-full">
            <div>
              <span className="label">{t.fit}</span>
              <Segmented
                label={t.fit}
                value={fit}
                onChange={setFit}
                options={[
                  { value: "contain", label: t.fitWhole },
                  { value: "cover", label: t.fill },
                ]}
              />
            </div>
            <ColorField label={t.background} value={bg} onChange={setBg} />
            <Select
              label={t.colors}
              value={colors}
              onChange={setColors}
              containerClassName="w-32"
              options={["256", "128", "64", "32", "16"].map((v) => ({
                value: v,
                label: v,
              }))}
            />
            <Check label={t.boomerang} v={boomerang} set={setBoomerang} />
          </MoreOptions>
        </Controls>
      )}
      {items.length > 0 && (
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary" className="gap-1.5" isLoading={busy} onClick={make}>
            <Play size={15} aria-hidden="true" />
            {t.make}
          </Button>
          {busy && <span className="text-sm text-text-secondary tabular-nums">{Math.round(progress * 100)}%</span>}
          <span className="text-xs text-text-tertiary">
            {fmt(t.frames, {
              n: boomerang && items.length > 2 ? items.length * 2 - 2 : items.length,
            })}
          </span>
        </div>
      )}
      <ErrorText msg={err} />
      {out && (
        <div className="panel space-y-3">
          <div className="grid place-items-center overflow-auto subpanel" style={CHECKER}>
            <img src={out.url} alt={t.result} className="block h-auto max-h-[70vh] max-w-full" />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm text-text-secondary tabular-nums" dir="ltr">
              {out.w}×{out.h} · {formatBytes(out.blob.size)}
            </span>
            <Button variant="primary" className="gap-1.5" onClick={() => download(out.blob, "animation.gif")}>
              <Download size={15} aria-hidden="true" />
              {c.download}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
