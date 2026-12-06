"use client";
import { useEffect, useState } from "react";
import { Download, Refresh } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Controls, ErrorText, MoreOptions, Presets, download, usePresets, type ToolProps } from "./kit";
import RectEditor, { fitAspect, roundRect, type Rect } from "./_image/RectEditor";
import { encode, makeCanvas, outName, sameType } from "./_image/img";
import { useObjectUrl } from "./_image/hooks";
import { Chips, FormatPicker, ImageSlot, Stage, useSingleImage } from "./_image/ui";

const RATIOS = ["free", "original", "1:1", "4:3", "3:4", "16:9", "9:16", "3:2", "2:3", "4:5", "5:4", "21:9", "custom"];

export default function ImageCrop({ t, c }: ToolProps) {
  const img = useSingleImage();
  const url = useObjectUrl(img.loaded?.file);
  const [ratio, setRatio] = useState("free");
  const [cw, setCw] = useState<number | null>(16);
  const [ch, setCh] = useState<number | null>(9);
  const [rect, setRect] = useState<Rect>({ x: 0, y: 0, w: 1, h: 1 });
  const [outW, setOutW] = useState<number | null>(null);
  const [type, setType] = useState("keep");
  const [quality, setQuality] = useState(92);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const presets = usePresets(
    [
      { id: "instagram", label: t.pInstagram, hint: t.pInstagramHint, values: { ratio: "1:1", outW: 1080 } },
      { id: "instagram-portrait", label: t.pPortrait, hint: t.pPortraitHint, values: { ratio: "4:5", outW: 1080 } },
      { id: "story", label: t.pStory, hint: t.pStoryHint, values: { ratio: "9:16", outW: 1080 } },
      { id: "youtube", label: t.pYoutube, hint: t.pYoutubeHint, values: { ratio: "16:9", outW: 1280 } },
      { id: "profile", label: t.pProfile, hint: t.pProfileHint, values: { ratio: "1:1", outW: 400 } },
    ],
    { ratio: [ratio, setRatio], outW: [outW, setOutW] },
  );
  const W = img.loaded?.w ?? 1,
    H = img.loaded?.h ?? 1;

  const aspect = ratio === "free" ? null : ratio === "original" ? W / H : ratio === "custom" ? (cw && ch ? cw / ch : null) : (() => {
    const [a, b] = ratio.split(":").map(Number);
    return a / b;
  })();

  // New image or new ratio: start from the largest box that fits.
  useEffect(() => {
    if (img.loaded) setRect(fitAspect(img.loaded.w, img.loaded.h, aspect));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [img.loaded, ratio, cw, ch]);

  const r = roundRect(rect);
  const setField = (k: keyof Rect, v: number | null) => {
    if (v === null) return;
    const n = { ...r, [k]: v };
    if (aspect && k === "w") n.h = Math.round(v / aspect);
    if (aspect && k === "h") n.w = Math.round(v * aspect);
    n.w = Math.min(n.w, W);
    n.h = Math.min(n.h, H);
    n.x = Math.min(Math.max(0, n.x), W - n.w);
    n.y = Math.min(Math.max(0, n.y), H - n.h);
    setRect(n);
  };

  const save = async () => {
    if (!img.loaded) return;
    setBusy(true);
    setErr("");
    try {
      const ow = outW && outW > 0 ? outW : r.w;
      const oh = Math.max(1, Math.round((ow / r.w) * r.h));
      const cv = makeCanvas(ow, oh);
      const g = cv.getContext("2d")!;
      g.imageSmoothingQuality = "high";
      g.drawImage(img.loaded.img, r.x, r.y, r.w, r.h, 0, 0, ow, oh);
      const tp = type === "keep" ? sameType(img.loaded.file) : type;
      download(await encode(cv, tp, quality / 100), outName(img.loaded.file, tp, `-crop-${ow}x${oh}`));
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
            {t.cropDownload}
          </Button>
        }
      />
      {img.loaded && (
        <>
          <div className="space-y-2">
            <Presets ctl={presets} c={c} />
            <Chips label={t.ratio} value={ratio} onChange={setRatio} options={RATIOS.map((x) => ({ value: x, label: t[`r_${x}`] ?? x }))} />
            {ratio === "custom" && (
              <div className="flex flex-wrap gap-3">
                <NumberField label={t.ratioW} value={cw} onChange={setCw} min={1} max={10000} className="w-32" />
                <NumberField label={t.ratioH} value={ch} onChange={setCh} min={1} max={10000} className="w-32" />
              </div>
            )}
          </div>
          <Stage>
            <RectEditor W={W} H={H} rects={[rect]} onChange={(rs) => rs[0] && setRect(rs[0])} selected={0} onSelect={() => {}} aspect={aspect} mode="crop" label={t.cropArea}>
              {url && <img src={url} alt="" draggable={false} className="block max-h-[70vh] max-w-full" />}
            </RectEditor>
          </Stage>
          <p className="text-xs text-text-tertiary">{t.hint}</p>
          <Controls>
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
              <span className="text-lg font-semibold text-text-primary tabular-nums" dir="ltr" aria-live="polite">
                {outW && outW > 0 ? `${outW}×${Math.max(1, Math.round((outW / r.w) * r.h))}` : `${r.w}×${r.h}`}
              </span>
            </div>
            <Button size="sm" variant="ghost" className="gap-1.5" onClick={() => setRect(fitAspect(W, H, aspect))}>
              <Refresh size={15} aria-hidden="true" />
              {t.reset}
            </Button>
            <Button variant="primary" className="gap-1.5" isLoading={busy} onClick={save}>
              <Download size={16} aria-hidden="true" />
              {t.cropDownload}
            </Button>
            <MoreOptions c={c} className="basis-full">
              <NumberField label="X" value={r.x} onChange={(v) => setField("x", v)} min={0} max={W - 1} className="w-28" />
              <NumberField label="Y" value={r.y} onChange={(v) => setField("y", v)} min={0} max={H - 1} className="w-28" />
              <NumberField label={t.width} value={r.w} onChange={(v) => setField("w", v)} min={1} max={W} className="w-32" />
              <NumberField label={t.height} value={r.h} onChange={(v) => setField("h", v)} min={1} max={H} className="w-32" />
              <NumberField label={t.outWidth} value={outW} onChange={setOutW} min={1} max={20000} allowEmpty placeholder={String(r.w)} suffix="px" className="w-40" />
              <FormatPicker t={t} type={type} setType={setType} quality={quality} setQuality={setQuality} keep />
            </MoreOptions>
          </Controls>
          <ErrorText msg={err} />
        </>
      )}
    </div>
  );
}
