"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Download, Redo, Refresh, RotateCcw, RotateCw, Undo } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { NumberField } from "@/components/ui/NumberField";
import { Slider } from "@/components/ui/Slider";
import { Tabs } from "@/components/ui/Tabs";
import { Controls, ErrorText, MoreOptions, download, type ToolProps } from "./kit";
import { FILM_PRESETS, runSteps, type Step } from "./_image/effects";
import RectEditor, { fitAspect, type Rect } from "./_image/RectEditor";
import { encode, fitSize, makeCanvas, outName, runStepsAsync, sameType } from "./_image/img";
import { BeforeAfter, CanvasView, Chips, FormatPicker, ImageSlot, Stage, useSingleImage } from "./_image/ui";
import { cn } from "@/lib/utils";

const ADJ = ["exposure", "brightness", "contrast", "highlights", "shadows", "saturation", "vibrance", "warmth", "tint", "fade", "hue"] as const;
type Adj = (typeof ADJ)[number];

type Edit = {
  adj: Record<Adj, number>;
  preset: string;
  intensity: number;
  sharpen: number;
  blur: number;
  vignette: number;
  grain: number;
  rot: number;
  flipH: boolean;
  flipV: boolean;
  angle: number;
  crop: Rect | null; // fractions of the rotated image
  ratio: string;
};

const ZERO = Object.fromEntries(ADJ.map((k) => [k, 0])) as Record<Adj, number>;
const INITIAL: Edit = { adj: ZERO, preset: "none", intensity: 100, sharpen: 0, blur: 0, vignette: 0, grain: 0, rot: 0, flipH: false, flipV: false, angle: 0, crop: null, ratio: "free" };
const RATIOS = ["free", "original", "1:1", "4:3", "3:4", "16:9", "9:16", "3:2", "4:5"];

/** Rotate / flip / straighten into a canvas at scale s. Straightening zooms in so no empty corners show. */
function geometry(img: CanvasImageSource, W: number, H: number, e: Edit, s: number) {
  const swap = e.rot % 180 !== 0;
  const w = Math.max(1, Math.round((swap ? H : W) * s)),
    h = Math.max(1, Math.round((swap ? W : H) * s));
  const cv = makeCanvas(w, h);
  const g = cv.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  const th = (Math.abs(e.angle) * Math.PI) / 180;
  const zoom = Math.max((w * Math.cos(th) + h * Math.sin(th)) / w, (w * Math.sin(th) + h * Math.cos(th)) / h);
  g.translate(w / 2, h / 2);
  g.rotate(((e.rot + e.angle) * Math.PI) / 180);
  g.scale((e.flipH ? -1 : 1) * zoom, (e.flipV ? -1 : 1) * zoom);
  g.drawImage(img, (-W * s) / 2, (-H * s) / 2, W * s, H * s);
  return cv;
}

function cropCanvas(src: HTMLCanvasElement, crop: Rect | null) {
  if (!crop) return src;
  const x = Math.round(crop.x * src.width),
    y = Math.round(crop.y * src.height);
  const w = Math.max(1, Math.round(crop.w * src.width)),
    h = Math.max(1, Math.round(crop.h * src.height));
  const cv = makeCanvas(w, h);
  cv.getContext("2d")!.drawImage(src, x, y, w, h, 0, 0, w, h);
  return cv;
}

function colorSteps(e: Edit): Step[] {
  const k = e.intensity / 100;
  const steps: Step[] = [];
  if (e.preset !== "none")
    for (const st of FILM_PRESETS[e.preset] ?? [])
      steps.push(st.id === "adjust" ? { id: "adjust", v: Object.fromEntries(Object.entries(st.v).map(([key, x]) => [key, Number(x) * k])) } : { id: st.id, v: { ...st.v, amount: Number(st.v.amount) * k } });
  if (ADJ.some((a) => e.adj[a])) steps.push({ id: "adjust", v: { ...e.adj } });
  if (e.blur) steps.push({ id: "blur", v: { radius: e.blur } });
  if (e.sharpen) steps.push({ id: "sharpen", v: { amount: e.sharpen, radius: 1, threshold: 2 } });
  if (e.vignette) steps.push({ id: "vignette", v: { amount: e.vignette, size: 50, softness: 60, color: "#000000" } });
  if (e.grain) steps.push({ id: "grain", v: { amount: e.grain, size: 1, mono: true } });
  return steps;
}

function pixels(cv: HTMLCanvasElement) {
  return cv.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, cv.width, cv.height);
}

export default function PhotoEditor({ t, c }: ToolProps) {
  const img = useSingleImage();
  const [e, setE] = useState<Edit>(INITIAL);
  const [tab, setTab] = useState("adjust");
  const [type, setType] = useState("keep");
  const [quality, setQuality] = useState(92);
  const [maxSide, setMaxSide] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [preview, setPreview] = useState<ImageData | null>(null);
  const [geo, setGeo] = useState<HTMLCanvasElement | null>(null);

  // History: a snapshot is recorded once edits settle for 400 ms.
  const hist = useRef<{ stack: Edit[]; i: number; skip: boolean }>({ stack: [INITIAL], i: 0, skip: false });
  const [, bump] = useState(0);
  useEffect(() => {
    const h = hist.current;
    if (h.skip) {
      h.skip = false;
      return;
    }
    const id = setTimeout(() => {
      if (JSON.stringify(h.stack[h.i]) === JSON.stringify(e)) return;
      h.stack = [...h.stack.slice(0, h.i + 1), e].slice(-60);
      h.i = h.stack.length - 1;
      bump((n) => n + 1);
    }, 400);
    return () => clearTimeout(id);
  }, [e]);
  const jump = (d: number) => {
    const h = hist.current;
    const i = h.i + d;
    if (i < 0 || i >= h.stack.length) return;
    h.i = i;
    h.skip = true;
    setE(h.stack[i]);
    bump((n) => n + 1);
  };

  useEffect(() => {
    hist.current = { stack: [INITIAL], i: 0, skip: false };
    setE(INITIAL);
  }, [img.loaded]);

  const W = img.loaded?.w ?? 1,
    H = img.loaded?.h ?? 1;
  const ps = fitSize(W, H, 1000).s;
  const steps = useMemo(() => colorSteps(e), [e]);
  const geoKey = `${e.rot}|${e.flipH}|${e.flipV}|${e.angle}`;

  useEffect(() => {
    if (!img.loaded) return setGeo(null);
    setGeo(geometry(img.loaded.img, W, H, e, ps));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [img.loaded, geoKey]);

  const cropping = tab === "crop";
  const key = JSON.stringify([steps, e.crop, cropping]);
  useEffect(() => {
    if (!geo) return setPreview(null);
    const id = setTimeout(() => setPreview(runSteps(pixels(cropping ? geo : cropCanvas(geo, e.crop)), steps, ps)), 30);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geo, key]);

  const original = useMemo(() => (geo ? pixels(cropping ? geo : cropCanvas(geo, e.crop)) : null), [geo, cropping, e.crop]);

  const ratioOf = (r: string) => {
    if (r === "free" || !geo) return null;
    if (r === "original") return W / H;
    const [a, b] = r.split(":").map(Number);
    return a / b;
  };
  const set = <K extends keyof Edit>(k: K, v: Edit[K]) => setE((cur) => ({ ...cur, [k]: v }));
  const setAdj = (k: Adj, v: number) => setE((cur) => ({ ...cur, adj: { ...cur.adj, [k]: v } }));
  // Geometry changes invalidate the crop box.
  const setGeoEdit = (patch: Partial<Edit>) => setE((cur) => ({ ...cur, ...patch, crop: null }));

  const save = async () => {
    if (!img.loaded) return;
    setBusy(true);
    setErr("");
    try {
      const full = fitSize(W, H);
      let cv = cropCanvas(geometry(img.loaded.img, W, H, e, full.s), e.crop);
      let sc = full.s;
      if (maxSide && Math.max(cv.width, cv.height) > maxSide) {
        const k = maxSide / Math.max(cv.width, cv.height);
        const r = makeCanvas(Math.round(cv.width * k), Math.round(cv.height * k));
        const g = r.getContext("2d")!;
        g.imageSmoothingQuality = "high";
        g.drawImage(cv, 0, 0, r.width, r.height);
        cv = r;
        sc *= k;
      }
      const d = await runStepsAsync(pixels(cv), steps, sc);
      const out = makeCanvas(d.width, d.height);
      out.getContext("2d")!.putImageData(d, 0, 0);
      const tp = type === "keep" ? sameType(img.loaded.file) : type;
      download(await encode(out, tp, quality / 100), outName(img.loaded.file, tp, "-edited"));
    } catch (x) {
      setErr(x instanceof Error && x.message === "unsupported" ? t.unsupported : c.error);
    }
    setBusy(false);
  };

  const h = hist.current;
  const gw = geo?.width ?? 1,
    gh = geo?.height ?? 1;
  const cropPx: Rect = e.crop ? { x: e.crop.x * gw, y: e.crop.y * gh, w: e.crop.w * gw, h: e.crop.h * gh } : { x: 0, y: 0, w: gw, h: gh };

  const slider = (label: string, value: number, onChange: (v: number) => void, min: number, max: number, step = 1) => (
    <div key={label} className="min-w-36 flex-1">
      <Slider label={label} thumbLabel={label} value={value} onChange={onChange} min={min} max={max} step={step} />
    </div>
  );

  return (
    <div className="space-y-4">
      <ImageSlot
        c={c}
        t={t}
        {...img}
        extra={
          img.loaded && (
            <>
              <IconButton label={t.undo} variant="secondary" size="sm" disabled={h.i <= 0} onClick={() => jump(-1)}>
                <Undo aria-hidden="true" />
              </IconButton>
              <IconButton label={t.redo} variant="secondary" size="sm" disabled={h.i >= h.stack.length - 1} onClick={() => jump(1)}>
                <Redo aria-hidden="true" />
              </IconButton>
              <Button size="sm" variant="ghost" className="gap-1.5" onClick={() => setE(INITIAL)}>
                <Refresh size={15} aria-hidden="true" />
                {t.resetAll}
              </Button>
              <Button size="sm" variant="primary" className="gap-1.5 lg:hidden" isLoading={busy} onClick={save}>
                <Download size={15} aria-hidden="true" />
                {c.download}
              </Button>
            </>
          )
        }
      />
      {img.loaded && (
        <>
          <Tabs
            tabs={[
              { id: "adjust", label: t.tabAdjust },
              { id: "filters", label: t.tabFilters },
              { id: "crop", label: t.tabCrop },
              { id: "details", label: t.tabDetails },
            ]}
            activeTab={tab}
            onChange={setTab}
          />
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_24rem]">
            <div className="space-y-2 lg:sticky lg:top-20">
          <Stage>
            {cropping ? (
              <RectEditor
                W={gw}
                H={gh}
                rects={[cropPx]}
                onChange={(rs) => rs[0] && set("crop", { x: rs[0].x / gw, y: rs[0].y / gh, w: rs[0].w / gw, h: rs[0].h / gh })}
                selected={0}
                onSelect={() => {}}
                aspect={ratioOf(e.ratio)}
                mode="crop"
                label={t.tabCrop}
              >
                <CanvasView source={preview} label={t.result} />
              </RectEditor>
            ) : (
              original && preview ? (
                <BeforeAfter labels={[t.original, t.result]} before={<CanvasView source={original} label={t.original} />} after={<CanvasView source={preview} label={t.result} />} />
              ) : (
                <CanvasView source={preview} label={t.result} className={cn(!preview && "opacity-0")} />
              )
            )}
          </Stage>
            </div>
            <div className="space-y-4">
          {tab === "adjust" && <Controls>{ADJ.map((k) => slider(t[k], e.adj[k], (v) => setAdj(k, v), k === "hue" ? -180 : -100, k === "hue" ? 180 : 100))}</Controls>}
          {tab === "filters" && (
            <Controls>
              <Chips label={t.tabFilters} value={e.preset} onChange={(p) => set("preset", p)} options={["none", ...Object.keys(FILM_PRESETS)].map((p) => ({ value: p, label: t[`p_${p}`] ?? p }))} />
              {e.preset !== "none" && slider(t.intensity, e.intensity, (v) => set("intensity", v), 0, 150)}
            </Controls>
          )}
          {tab === "crop" && (
            <Controls>
              <span className="label w-full">{t.ratio}</span>
              <Chips
                label={t.ratio}
                value={e.ratio}
                onChange={(r) => setE((cur) => ({ ...cur, ratio: r, crop: r === "free" ? cur.crop : (() => {
                  const f = fitAspect(gw, gh, ratioOf(r));
                  return { x: f.x / gw, y: f.y / gh, w: f.w / gw, h: f.h / gh };
                })() }))}
                options={RATIOS.map((r) => ({ value: r, label: t[`r_${r}`] ?? r }))}
              />
              <div className="flex flex-wrap gap-1.5">
                <IconButton label={t.rotateLeft} variant="secondary" onClick={() => setGeoEdit({ rot: (e.rot + 270) % 360 })}>
                  <RotateCcw aria-hidden="true" />
                </IconButton>
                <IconButton label={t.rotateRight} variant="secondary" onClick={() => setGeoEdit({ rot: (e.rot + 90) % 360 })}>
                  <RotateCw aria-hidden="true" />
                </IconButton>
                <Button size="md" variant={e.flipH ? "primary" : "secondary"} aria-pressed={e.flipH} onClick={() => setGeoEdit({ flipH: !e.flipH })}>
                  {t.flipH}
                </Button>
                <Button size="md" variant={e.flipV ? "primary" : "secondary"} aria-pressed={e.flipV} onClick={() => setGeoEdit({ flipV: !e.flipV })}>
                  {t.flipV}
                </Button>
              </div>
              {slider(t.straighten, e.angle, (v) => setGeoEdit({ angle: v }), -45, 45, 0.5)}
              <Button size="sm" variant="ghost" onClick={() => set("crop", null)}>
                {t.clearCrop}
              </Button>
            </Controls>
          )}
          {tab === "details" && (
            <Controls>
              {slider(t.sharpen, e.sharpen, (v) => set("sharpen", v), 0, 300)}
              {slider(t.blur, e.blur, (v) => set("blur", v), 0, 40, 0.5)}
              {slider(t.vignette, e.vignette, (v) => set("vignette", v), 0, 100)}
              {slider(t.grain, e.grain, (v) => set("grain", v), 0, 100)}
            </Controls>
          )}
          <Controls>
            <Button variant="primary" className="w-full gap-1.5" isLoading={busy} onClick={save}>
              <Download size={16} aria-hidden="true" />
              {c.download}
            </Button>
            <MoreOptions c={c} className="basis-full">
              <NumberField label={t.maxSide} value={maxSide} onChange={setMaxSide} min={16} max={20000} allowEmpty placeholder={t.original} suffix="px" className="w-full" />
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
