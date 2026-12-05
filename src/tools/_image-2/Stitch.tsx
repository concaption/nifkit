"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Slider } from "@/components/ui/Slider";
import { Download } from "@/components/icons";
import { Check, Controls, ErrorText, MoreOptions, Segmented, download, type ToolProps } from "../kit";
import { CHECKER, EXT, EncodeError, MAX_AREA, MAX_SIDE, ctx2d, encode, flatten, newCanvas, type OutType } from "./canvas";
import { ImageListView, useImageList, type Loaded } from "./ImageList";
import { Chips, ColorField, Grow } from "./ui";

type Match = "none" | "max" | "min";
type Align = "start" | "center" | "end";

function layout(items: Loaded[], vertical: boolean, match: Match, gap: number, scale = 1) {
  const cross = items.map((i) => (vertical ? i.w : i.h));
  const target = match === "max" ? Math.max(...cross) : match === "min" ? Math.min(...cross) : 0;
  const sizes = items.map((i) => {
    const s = target ? target / (vertical ? i.w : i.h) : 1;
    return { w: i.w * s * scale, h: i.h * s * scale };
  });
  const G = gap * scale;
  const W = vertical ? Math.max(...sizes.map((s) => s.w)) : sizes.reduce((a, s) => a + s.w, 0) + G * (items.length - 1);
  const H = vertical ? sizes.reduce((a, s) => a + s.h, 0) + G * (items.length - 1) : Math.max(...sizes.map((s) => s.h));
  return { sizes, W: Math.round(W), H: Math.round(H), G };
}

function paint(items: Loaded[], vertical: boolean, o: { match: Match; gap: number; align: Align; bg: string | null }, scale = 1) {
  const { sizes, W, H, G } = layout(items, vertical, o.match, o.gap, scale);
  const cv = newCanvas(W, H);
  const x = ctx2d(cv);
  if (o.bg) {
    x.fillStyle = o.bg;
    x.fillRect(0, 0, W, H);
  }
  x.imageSmoothingQuality = "high";
  const f = o.align === "start" ? 0 : o.align === "end" ? 1 : 0.5;
  let p = 0;
  items.forEach((it, i) => {
    const s = sizes[i];
    if (vertical) x.drawImage(it.img, (W - s.w) * f, p, s.w, s.h);
    else x.drawImage(it.img, p, (H - s.h) * f, s.w, s.h);
    p += (vertical ? s.h : s.w) + G;
  });
  return cv;
}

export default function Stitch({ t, c, vertical }: ToolProps & { vertical: boolean }) {
  const list = useImageList();
  const [match, setMatch] = useState<Match>("max");
  const [align, setAlign] = useState<Align>("center");
  const [gap, setGap] = useState(0);
  const [bgOn, setBgOn] = useState(true);
  const [bg, setBg] = useState("#ffffff");
  const [type, setType] = useState<OutType>("image/png");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const view = useRef<HTMLCanvasElement>(null);
  const items = list.items;
  const opts = { match, gap, align, bg: bgOn ? bg : null };
  const size = items.length ? layout(items, vertical, match, gap) : null;
  const tooBig = !!size && (size.W > MAX_SIDE || size.H > MAX_SIDE || size.W * size.H > MAX_AREA);

  useEffect(() => {
    if (!items.length || !size) return;
    const id = setTimeout(() => {
      const s = Math.min(1, 1600 / Math.max(size.W, size.H));
      const cv = paint(items, vertical, opts, s);
      const v = view.current;
      if (!v) return;
      v.width = cv.width;
      v.height = cv.height;
      ctx2d(v).drawImage(cv, 0, 0);
    }, 40);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, vertical, match, gap, align, bgOn, bg]);

  async function save() {
    setBusy(true);
    setErr(null);
    await new Promise((r) => setTimeout(r, 20));
    try {
      const cv = paint(items, vertical, opts);
      const blob = await encode(type === "image/jpeg" ? flatten(cv, bgOn ? bg : "#ffffff") : cv, type, 0.92);
      download(blob, `stitched-${vertical ? "vertical" : "horizontal"}.${EXT[type]}`);
    } catch (e) {
      setErr(e instanceof EncodeError ? t.noEncode : t.tooBig);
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
          kinds: vertical ? ["screen", "photo"] : ["photo", "product", "logo"],
        }}
      />
      {items.length > 1 && (
        <Controls>
          <Grow>
            <Slider label={t.gap} value={gap} onChange={setGap} min={0} max={200} showValue formatValue={(v) => `${v}px`} thumbLabel={t.gap} />
          </Grow>
          <MoreOptions c={c} className="w-full">
            <Chips
              label={vertical ? t.matchWidth : t.matchHeight}
              value={match}
              onChange={setMatch}
              options={[
                { value: "max", label: t.matchLargest },
                { value: "min", label: t.matchSmallest },
                { value: "none", label: t.matchNone },
              ]}
            />
            {match === "none" && (
              <div>
                <span className="label">{t.align}</span>
                <Segmented
                  label={t.align}
                  value={align}
                  onChange={setAlign}
                  options={[
                    { value: "start", label: vertical ? t.alignLeft : t.alignTop },
                    { value: "center", label: t.alignCenter },
                    { value: "end", label: vertical ? t.alignRight : t.alignBottom },
                  ]}
                />
              </div>
            )}
            <Check label={t.background} v={bgOn} set={setBgOn} />
            {bgOn && <ColorField label={t.backgroundColor} value={bg} onChange={setBg} />}
            <Chips
              label={t.format}
              value={type}
              onChange={setType}
              options={[
                { value: "image/png", label: "PNG" },
                { value: "image/jpeg", label: "JPG" },
                { value: "image/webp", label: "WebP" },
              ]}
            />
          </MoreOptions>
        </Controls>
      )}
      {items.length > 0 && size && (
        <div className="panel space-y-3">
          <div className="grid place-items-center overflow-auto rounded-xl border border-border bg-surface-section p-3">
            <canvas ref={view} className="block h-auto max-h-[70vh] max-w-full object-contain" style={CHECKER} role="img" aria-label={t.preview} />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm text-text-secondary tabular-nums" dir="ltr">
              {size.W}×{size.H}px
            </span>
            <Button variant="primary" className="ms-auto gap-1.5" isLoading={busy} disabled={tooBig} onClick={save}>
              <Download size={15} aria-hidden="true" />
              {c.download} <span dir="ltr">{EXT[type].toUpperCase()}</span>
            </Button>
          </div>
          <ErrorText msg={tooBig ? t.tooBig : err} />
        </div>
      )}
    </div>
  );
}
