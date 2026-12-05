"use client";
// Draw boxes on an image, then cover, pixelate or blur them. Used by image-redact and image-pixelate.
import { useEffect, useRef, useState } from "react";
import { Download, MousePointerClick, Plus, Trash2, X } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Slider } from "@/components/ui/Slider";
import { Controls, ErrorText, MoreOptions, download, fmt, type Common } from "../kit";
import { blurRGBA, pixelateRect } from "./effects";
import RectEditor, { roundRect, type Rect } from "./RectEditor";
import { ctx2d, encode, fitSize, makeCanvas, outName, sameType } from "./img";
import { Chips, ColorField, FormatPicker, ImageSlot, Stage, useSingleImage, type T } from "./ui";

export type RegionMode = "box" | "pixelate" | "blur";

type Opts = { mode: RegionMode; shape: "rect" | "ellipse"; strength: number; color: string };

/** Render the image with every region processed, at scale s of the original. */
export function renderRegions(img: CanvasImageSource, W: number, H: number, s: number, regions: Rect[], o: Opts) {
  const w = Math.max(1, Math.round(W * s)),
    h = Math.max(1, Math.round(H * s));
  const cv = makeCanvas(w, h);
  const g = ctx2d(cv);
  g.drawImage(img, 0, 0, w, h);
  for (const r0 of regions) {
    const x = Math.max(0, Math.floor(r0.x * s)),
      y = Math.max(0, Math.floor(r0.y * s));
    const rw = Math.min(w - x, Math.ceil(r0.w * s)),
      rh = Math.min(h - y, Math.ceil(r0.h * s));
    if (rw < 1 || rh < 1) continue;
    g.save();
    g.beginPath();
    if (o.shape === "ellipse") g.ellipse(x + rw / 2, y + rh / 2, rw / 2, rh / 2, 0, 0, Math.PI * 2);
    else g.rect(x, y, rw, rh);
    g.clip();
    if (o.mode === "box") {
      g.fillStyle = o.color;
      g.fillRect(x, y, rw, rh);
    } else {
      const size = Math.max(1, o.strength * s);
      // Blur reads a margin around the box so edges do not fade to the box colour.
      const pad = o.mode === "blur" ? Math.ceil(size * 2) : 0;
      const px = Math.max(0, x - pad),
        py = Math.max(0, y - pad);
      const pw = Math.min(w - px, rw + pad * 2),
        ph = Math.min(h - py, rh + pad * 2);
      const d = g.getImageData(px, py, pw, ph);
      if (o.mode === "pixelate") pixelateRect(d, x - px, y - py, x - px + rw, y - py + rh, size);
      else {
        // Two passes plus a light pixelation underneath make blurred text much harder to recover.
        pixelateRect(d, 0, 0, pw, ph, Math.max(1, size / 3));
        d.data.set(blurRGBA(d.data, pw, ph, size));
      }
      const tmp = makeCanvas(pw, ph);
      tmp.getContext("2d")!.putImageData(d, 0, 0);
      g.drawImage(tmp, px, py);
    }
    g.restore();
  }
  return cv;
}

export default function RegionTool({ t, c, modes, suffix }: { t: T; c: Common; modes: RegionMode[]; suffix: string }) {
  const img = useSingleImage();
  const [regions, setRegions] = useState<Rect[]>([]);
  const [sel, setSel] = useState(-1);
  const [mode, setMode] = useState<RegionMode>(modes[0]);
  const [shape, setShape] = useState<"rect" | "ellipse">("rect");
  const [strength, setStrength] = useState(16);
  const [color, setColor] = useState("#000000");
  const [type, setType] = useState("keep");
  const [quality, setQuality] = useState(92);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const view = useRef<HTMLCanvasElement>(null);
  const W = img.loaded?.w ?? 1,
    H = img.loaded?.h ?? 1;

  useEffect(() => {
    setRegions([]);
    setSel(-1);
    if (img.loaded) setStrength(Math.max(6, Math.round(Math.max(img.loaded.w, img.loaded.h) / 60)));
  }, [img.loaded]);

  const opts: Opts = { mode, shape, strength, color };
  const key = JSON.stringify([regions, opts]);
  useEffect(() => {
    if (!img.loaded || !view.current) return;
    const id = setTimeout(() => {
      const p = fitSize(W, H, 1400);
      const cv = renderRegions(img.loaded!.img, W, H, p.s, regions, opts);
      const out = view.current!;
      out.width = cv.width;
      out.height = cv.height;
      out.getContext("2d")!.drawImage(cv, 0, 0);
    }, 16);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [img.loaded, key]);

  const save = async () => {
    if (!img.loaded) return;
    setBusy(true);
    setErr("");
    try {
      const full = fitSize(W, H);
      const cv = renderRegions(img.loaded.img, W, H, full.s, regions, opts);
      const tp = type === "keep" ? sameType(img.loaded.file) : type;
      download(await encode(cv, tp, quality / 100), outName(img.loaded.file, tp, suffix));
    } catch (e) {
      setErr(e instanceof Error && e.message === "unsupported" ? t.unsupported : c.error);
    }
    setBusy(false);
  };

  return (
    <div className="space-y-4">
      <ImageSlot c={c} t={t} {...img} />
      {img.loaded && (
        <>
          <Controls>
            {modes.length > 1 && (
              <div>
                <span className="label">{t.mode}</span>
                <Chips label={t.mode} value={mode} onChange={(v) => setMode(v as RegionMode)} options={modes.map((m) => ({ value: m, label: t[`mode_${m}`] ?? m }))} />
              </div>
            )}
            <div>
              <span className="label">{t.shape}</span>
              <Chips
              label={t.shape}
              value={shape}
              onChange={(v) => setShape(v as "rect" | "ellipse")}
              options={[
                { value: "rect", label: t.shape_rect },
                { value: "ellipse", label: t.shape_ellipse },
              ]}
              />
            </div>
            {mode === "box" ? (
              <ColorField label={t.color} value={color} onChange={setColor} />
            ) : (
              <div className="min-w-52 flex-1">
                <Slider label={mode === "blur" ? t.blurRadius : t.blockSize} thumbLabel={t.blockSize} value={strength} onChange={setStrength} min={2} max={120} showValue formatValue={(v) => `${v}px`} />
              </div>
            )}
          </Controls>
          <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl px-3 py-2 text-sm", regions.length ? "text-text-tertiary" : "bg-brand-primary-light text-text-primary")}>
            <MousePointerClick size={16} aria-hidden="true" className="shrink-0" />
            <span className="min-w-0 flex-1">{mode === "blur" ? t.blurWarning : t.hint}</span>
            <Button
              size="sm"
              variant="secondary"
              className="gap-1.5"
              onClick={() => {
                const r = { x: Math.round(W * 0.3), y: Math.round(H * 0.3), w: Math.round(W * 0.4), h: Math.round(H * 0.25) };
                setRegions([...regions, r]);
                setSel(regions.length);
              }}
            >
              <Plus size={15} aria-hidden="true" />
              {t.addBox}
            </Button>
          </div>
          <Stage>
            <RectEditor W={W} H={H} rects={regions} onChange={setRegions} selected={sel} onSelect={setSel} mode="regions" label={t.region}>
              <canvas ref={view} role="img" aria-label={t.region} className="block h-auto max-h-[70vh] max-w-full" />
            </RectEditor>
          </Stage>
          {regions.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-text-secondary">{fmt(t.count, { n: regions.length })}</span>
              {regions.map((r, i) => (
                <span key={i} className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface-card ps-2 text-xs text-text-secondary tabular-nums">
                  {i + 1}: {roundRect(r).w}×{roundRect(r).h}
                  <IconButton label={c.remove} size="sm" variant="danger" onClick={() => (setRegions(regions.filter((_, j) => j !== i)), setSel(-1))}>
                    <X aria-hidden="true" />
                  </IconButton>
                </span>
              ))}
              <Button size="sm" variant="ghost" className="gap-1.5" onClick={() => (setRegions([]), setSel(-1))}>
                <Trash2 size={15} aria-hidden="true" />
                {c.clear}
              </Button>
            </div>
          )}
          <Controls>
            <Button variant="primary" className="gap-1.5" isLoading={busy} disabled={!regions.length} onClick={save}>
              <Download size={16} aria-hidden="true" />
              {c.download}
            </Button>
            <MoreOptions c={c} className="basis-full">
              <FormatPicker t={t} type={type} setType={setType} quality={quality} setQuality={setQuality} keep />
            </MoreOptions>
          </Controls>
          <ErrorText msg={err} />
        </>
      )}
    </div>
  );
}
