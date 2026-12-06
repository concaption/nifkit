"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { RangeSlider, Slider } from "@/components/ui/Slider";
import { ArrowLeftRight, ArrowUpDown, ImagePlus, Pause, Play, RotateCcw, RotateCw } from "@/components/icons";
import { Check, ChipGroup, ColorField, ErrorText, FileDrop, FileResult, MoreOptions, ProgressBar, Segmented, Stage, STAGE_CHECKER, baseName, fmt, formatBytes, type ToolProps } from "./kit";
import { sampleGif } from "./_image-2/sample";
import { TooBig, baseSize, decodeGif, encodeGif, outSize, renderFrame, retime, sequence, type Edit, type Gif, type Rect } from "./_tk-image/gif";

type Tab = "time" | "crop" | "size" | "text";
const SPEEDS = [0.5, 0.75, 1, 1.5, 2, 3];
const RATIOS: Record<string, number | null> = { free: null, "1:1": 1, "4:3": 4 / 3, "16:9": 16 / 9, "9:16": 9 / 16 };

const initialEdit = (n: number): Edit => ({
  start: 0,
  end: Math.max(0, n - 1),
  skip: [],
  speed: 1,
  reverse: false,
  boomerang: false,
  crop: null,
  rotate: 0,
  flipH: false,
  flipV: false,
  width: null,
  caption: "",
  capPos: "bottom",
  capSize: 12,
  capColor: "#ffffff",
});

export default function GifEditor({ t, c }: ToolProps) {
  const [file, setFile] = useState<File | null>(null);
  const [gif, setGif] = useState<Gif | null>(null);
  const [loadP, setLoadP] = useState<number | null>(null);
  const [e, setE] = useState<Edit>(initialEdit(1));
  const [tab, setTab] = useState<Tab>("time");
  const [ratio, setRatio] = useState("free");
  const [playing, setPlaying] = useState(true);
  const [pos, setPos] = useState(0);
  const [colors, setColors] = useState("256");
  const [loop, setLoop] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [prog, setProg] = useState<number | null>(null);
  const [out, setOut] = useState<Blob | null>(null);
  const cancel = useRef(false);
  const view = useRef<HTMLCanvasElement>(null);
  const cropBox = useRef<HTMLDivElement>(null);
  const drag = useRef<{ mode: "new" | "move"; x0: number; y0: number; r0: Rect | null } | null>(null);
  const set = <K extends keyof Edit>(k: K, v: Edit[K]) => setE((p) => ({ ...p, [k]: v }));

  async function open(f: File) {
    setErr(null);
    setGif(null);
    setOut(null);
    setFile(f);
    setLoadP(0);
    try {
      const g = await decodeGif(await f.arrayBuffer(), setLoadP);
      setGif(g);
      setE(initialEdit(g.frames.length));
      setPos(0);
      setPlaying(true);
    } catch (x) {
      setErr(x instanceof TooBig ? t.tooBig : t.badGif);
      setFile(null);
    }
    setLoadP(null);
  }

  const plan = useMemo(() => (gif ? retime(sequence(gif.frames.length, e), gif.frames.map((f) => f.delay), e.speed) : []), [gif, e]);
  const totalMs = plan.reduce((s, [, d]) => s + d, 0);
  const size = gif ? outSize(gif, e) : null;
  useEffect(() => setOut(null), [e, colors, loop]);

  // Playback of the edited result (or the raw frame while cropping, so the crop box sits on the source).
  useEffect(() => {
    if (!gif || !plan.length) return;
    const p = Math.min(pos, plan.length - 1);
    const [idx, delay] = plan[p];
    const v = view.current;
    if (v) {
      const cv = tab === "crop" ? gif.frames[idx].cv : renderFrame(gif.frames[idx].cv, gif, e);
      v.width = cv.width;
      v.height = cv.height;
      const x = v.getContext("2d")!;
      x.clearRect(0, 0, v.width, v.height);
      x.drawImage(cv, 0, 0);
    }
    if (!playing) return;
    const id = setTimeout(() => setPos((q) => (q + 1) % plan.length), delay);
    return () => clearTimeout(id);
  }, [gif, plan, pos, playing, tab, e]);

  if (!gif)
    return (
      <div className="space-y-3">
        <FileDrop c={c} accept="image/gif,.gif" onFiles={(f) => open(f[0])} hint={t.dropHint} sample={async () => [await sampleGif()]} sampleLabel={c.trySample} />
        {loadP != null && <ProgressBar value={loadP} label={t.decoding} />}
        <ErrorText msg={err} />
      </div>
    );

  const n = gif.frames.length;
  const skip = new Set(e.skip);
  const crop = e.crop;
  const cropPct = crop ? { left: `${(crop.x / gif.w) * 100}%`, top: `${(crop.y / gif.h) * 100}%`, width: `${(crop.w / gif.w) * 100}%`, height: `${(crop.h / gif.h) * 100}%` } : null;

  // Crop dragging, in GIF pixels.
  const ptr = (ev: React.PointerEvent) => {
    const r = cropBox.current!.getBoundingClientRect();
    return { x: Math.max(0, Math.min(gif.w, ((ev.clientX - r.left) / r.width) * gif.w)), y: Math.max(0, Math.min(gif.h, ((ev.clientY - r.top) / r.height) * gif.h)) };
  };
  const fitRatio = (x0: number, y0: number, x1: number, y1: number): Rect => {
    let w = Math.abs(x1 - x0),
      h = Math.abs(y1 - y0);
    const rt = RATIOS[ratio];
    if (rt) {
      if (w / Math.max(h, 1) > rt) w = h * rt;
      else h = w / rt;
    }
    const x = x1 < x0 ? x0 - w : x0,
      y = y1 < y0 ? y0 - h : y0;
    return clampRect({ x, y, w, h }, gif);
  };
  const setRatioPreset = (r: string) => {
    setRatio(r);
    const rt = RATIOS[r];
    if (!rt) return;
    // Largest centred box of that shape.
    let w = gif.w,
      h = w / rt;
    if (h > gif.h) (h = gif.h), (w = h * rt);
    set("crop", { x: Math.round((gif.w - w) / 2), y: Math.round((gif.h - h) / 2), w: Math.round(w), h: Math.round(h) });
  };

  async function save() {
    if (!gif) return;
    setErr(null);
    setOut(null);
    setProg(0);
    cancel.current = false;
    try {
      setOut(await encodeGif(gif, e, { colors: +colors, loop }, setProg, () => cancel.current));
    } catch (x) {
      if (!cancel.current) setErr(x instanceof Error && x.message === "no-frames" ? t.noFrames : c.error);
    }
    setProg(null);
  }

  const base = baseSize(gif, e);
  return (
    <div className="space-y-4">
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="panel space-y-3 lg:sticky lg:top-20">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 text-sm">
              <div className="truncate font-medium text-text-primary" dir="auto">
                {file?.name}
              </div>
              <div className="text-xs text-text-secondary tabular-nums" dir="ltr">
                {gif.w}×{gif.h} · {n} frames · {formatBytes(file?.size ?? 0)}
                {size && ` → ${size.w}×${size.h} · ${plan.length} frames · ${(totalMs / 1000).toFixed(2)} s`}
              </div>
            </div>
            <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => (setGif(null), setFile(null))}>
              <ImagePlus size={15} aria-hidden="true" />
              {c.change}
            </Button>
          </div>
          <Stage padded>
            <div
              ref={cropBox}
              className={`relative max-w-full ${tab === "crop" ? "touch-none select-none" : ""}`}
              style={tab === "crop" ? { cursor: "crosshair" } : undefined}
              onPointerDown={(ev) => {
                if (tab !== "crop") return;
                const p = ptr(ev);
                ev.currentTarget.setPointerCapture(ev.pointerId);
                const inside = crop && p.x >= crop.x && p.x <= crop.x + crop.w && p.y >= crop.y && p.y <= crop.y + crop.h;
                drag.current = { mode: inside ? "move" : "new", x0: p.x, y0: p.y, r0: crop };
              }}
              onPointerMove={(ev) => {
                const d = drag.current;
                if (!d) return;
                const p = ptr(ev);
                if (d.mode === "move" && d.r0) set("crop", clampRect({ ...d.r0, x: d.r0.x + p.x - d.x0, y: d.r0.y + p.y - d.y0 }, gif, true));
                else if (Math.abs(p.x - d.x0) > 2 || Math.abs(p.y - d.y0) > 2) set("crop", fitRatio(d.x0, d.y0, p.x, p.y));
              }}
              onPointerUp={() => {
                drag.current = null;
                setE((p) => (p.crop && (p.crop.w < 4 || p.crop.h < 4) ? { ...p, crop: null } : p.crop ? { ...p, crop: roundRect(p.crop) } : p));
              }}
            >
              <canvas ref={view} className="block h-auto max-h-[60vh] w-auto max-w-full [image-rendering:auto]" style={STAGE_CHECKER} aria-label={t.previewLabel} />
              {tab === "crop" && cropPct && (
                <div className="pointer-events-none absolute border-2 border-white shadow-[0_0_0_9999px_rgba(0,0,0,.45)]" style={cropPct} />
              )}
            </div>
          </Stage>
          <div className="flex flex-wrap items-center gap-3">
            <IconButton label={playing ? t.pause : t.play} onClick={() => setPlaying((p) => !p)}>
              {playing ? <Pause size={16} /> : <Play size={16} />}
            </IconButton>
            <div className="min-w-40 flex-1">
              <Slider label={t.frame} value={Math.min(pos, Math.max(0, plan.length - 1))} onChange={(v) => (setPlaying(false), setPos(v))} min={0} max={Math.max(0, plan.length - 1)} thumbLabel={t.frame} />
            </div>
            <span className="text-xs text-text-tertiary tabular-nums" dir="ltr">
              {Math.min(pos, plan.length - 1) + 1}/{plan.length}
            </span>
          </div>
          {tab === "crop" && <p className="text-xs text-text-tertiary">{t.cropHint}</p>}
        </div>

        <div className="space-y-4">
          <div className="panel space-y-4">
            <Segmented
              label={t.section}
              value={tab}
              onChange={setTab}
              options={[
                { value: "time", label: t.tabTime },
                { value: "crop", label: t.tabCrop },
                { value: "size", label: t.tabSize },
                { value: "text", label: t.tabText },
              ]}
            />
            {tab === "time" && (
              <>
                <RangeSlider
                  label={t.trim}
                  value={[e.start, e.end]}
                  onChange={([a, b]) => setE((p) => ({ ...p, start: a, end: b }))}
                  min={0}
                  max={n - 1}
                  showValue
                  formatValue={(v) => `${v + 1}`}
                  thumbLabels={[t.firstFrame, t.lastFrame]}
                />
                <ChipGroup label={t.speed} showLabel value={SPEEDS.includes(e.speed) ? e.speed : null} onChange={(v) => set("speed", v)} options={SPEEDS.map((s) => ({ value: s, label: `${s}×`, dir: "ltr" as const }))} />
                <Slider label={t.customSpeed} value={e.speed} onChange={(v) => set("speed", v)} min={0.25} max={4} step={0.05} showValue formatValue={(v) => `${v.toFixed(2)}×`} thumbLabel={t.speed} />
                <div className="flex flex-wrap gap-x-5 gap-y-2">
                  <Check label={t.reverse} v={e.reverse} set={(v) => set("reverse", v)} />
                  <Check label={t.boomerang} v={e.boomerang} set={(v) => set("boomerang", v)} />
                </div>
              </>
            )}
            {tab === "crop" && (
              <>
                <ChipGroup label={t.ratio} showLabel value={ratio} onChange={setRatioPreset} options={Object.keys(RATIOS).map((r) => ({ value: r, label: r === "free" ? t.free : r, dir: "ltr" as const }))} />
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="ghost" disabled={!crop} onClick={() => (set("crop", null), setRatio("free"))}>
                    {t.clearCrop}
                  </Button>
                </div>
                {crop && (
                  <p className="text-xs text-text-secondary tabular-nums" dir="ltr">
                    {crop.w}×{crop.h} @ {crop.x},{crop.y}
                  </p>
                )}
              </>
            )}
            {tab === "size" && (
              <>
                <div>
                  <span className="label">{t.rotate}</span>
                  <div className="flex flex-wrap gap-2">
                    <IconButton label={t.rotateLeft} onClick={() => set("rotate", (((e.rotate + 270) % 360) as Edit["rotate"]))}>
                      <RotateCcw size={16} />
                    </IconButton>
                    <IconButton label={t.rotateRight} onClick={() => set("rotate", (((e.rotate + 90) % 360) as Edit["rotate"]))}>
                      <RotateCw size={16} />
                    </IconButton>
                    <IconButton label={t.flipH} onClick={() => set("flipH", !e.flipH)} aria-pressed={e.flipH}>
                      <ArrowLeftRight size={16} />
                    </IconButton>
                    <IconButton label={t.flipV} onClick={() => set("flipV", !e.flipV)} aria-pressed={e.flipV}>
                      <ArrowUpDown size={16} />
                    </IconButton>
                    <span className="self-center text-xs text-text-tertiary tabular-nums" dir="ltr">
                      {e.rotate}°
                    </span>
                  </div>
                </div>
                <ChipGroup
                  label={t.width}
                  showLabel
                  value={e.width == null ? "orig" : String(e.width)}
                  onChange={(v) => set("width", v === "orig" ? null : +v)}
                  options={[{ value: "orig", label: t.original }, ...[480, 320, 240].filter((w) => w < base.w).map((w) => ({ value: String(w), label: `${w}px`, dir: "ltr" as const }))]}
                />
                <NumberField label={t.customWidth} value={e.width ?? Math.round(base.w)} onChange={(v) => set("width", v == null ? null : Math.max(16, Math.min(2000, v)))} min={16} max={2000} step={1} suffix="px" className="w-40" />
                {size && <p className="text-xs text-text-secondary tabular-nums" dir="ltr">{fmt(t.outSize, { w: size.w, h: size.h })}</p>}
              </>
            )}
            {tab === "text" && (
              <>
                <Input label={t.caption} value={e.caption} onChange={(ev) => set("caption", ev.target.value)} placeholder={t.captionPlaceholder} dir="auto" />
                <div>
                  <span className="label">{t.position}</span>
                  <Segmented
                    label={t.position}
                    value={e.capPos}
                    onChange={(v) => set("capPos", v)}
                    options={[
                      { value: "top", label: t.top },
                      { value: "bottom", label: t.bottom },
                    ]}
                  />
                </div>
                <Slider label={t.textSize} value={e.capSize} onChange={(v) => set("capSize", v)} min={5} max={30} showValue formatValue={(v) => `${v}%`} thumbLabel={t.textSize} />
                <ColorField label={t.textColor} value={e.capColor} onChange={(v) => set("capColor", v)} />
              </>
            )}
          </div>

          <div className="panel space-y-3">
            <MoreOptions c={c}>
              <div>
                <span className="label">{t.colors}</span>
                <Segmented
                  label={t.colors}
                  value={colors}
                  onChange={setColors}
                  options={[
                    { value: "256", label: "256" },
                    { value: "128", label: "128" },
                    { value: "64", label: "64" },
                  ]}
                />
              </div>
              <Check label={t.loopForever} v={loop} set={setLoop} />
              <p className="w-full text-xs text-text-tertiary">{t.colorsHint}</p>
            </MoreOptions>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="primary" isLoading={prog != null} disabled={!plan.length} onClick={save}>
                {t.save}
              </Button>
              {prog != null && (
                <Button variant="ghost" onClick={() => (cancel.current = true)}>
                  {t.cancel}
                </Button>
              )}
              <Button variant="ghost" onClick={() => (setE(initialEdit(n)), setRatio("free"))}>
                {t.resetAll}
              </Button>
            </div>
            {prog != null && <ProgressBar value={prog} label={fmt(t.encoding, { p: Math.round(prog * 100) })} />}
            {!plan.length && <p className="text-xs text-semantic-warning">{t.noFrames}</p>}
            <ErrorText msg={err} />
          </div>
          {out && file && <FileResult c={c} blob={out} filename={`${baseName(file.name)}-edited.gif`} before={file.size} />}
        </div>
      </div>
      {tab === "time" && n > 1 && (
        <div className="panel space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-medium text-text-primary">{t.frames}</span>
            <span className="text-xs text-text-tertiary">{t.framesHint}</span>
          </div>
          <div className="flex gap-2 overflow-x-auto pb-2">
            {gif.frames.slice(0, 400).map((f, i) => {
              const inRange = i >= e.start && i <= e.end;
              const kept = inRange && !skip.has(i);
              return (
                <button
                  key={i}
                  type="button"
                  aria-pressed={kept}
                  aria-label={fmt(kept ? t.frameKept : t.frameDropped, { n: i + 1 })}
                  disabled={!inRange}
                  onClick={() => set("skip", skip.has(i) ? e.skip.filter((x) => x !== i) : [...e.skip, i])}
                  className={`shrink-0 rounded-lg border p-1 text-center transition ${kept ? "border-border bg-surface-card" : "border-dashed border-border opacity-40"} focus-visible:outline-2 focus-visible:outline-brand-primary`}
                >
                  <Thumb cv={f.cv} />
                  <span className="block text-[11px] text-text-tertiary tabular-nums" dir="ltr">
                    {i + 1} · {f.delay}ms
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function Thumb({ cv }: { cv: HTMLCanvasElement }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const v = ref.current!;
    const s = Math.min(1, 72 / Math.max(cv.width, cv.height));
    v.width = Math.max(1, Math.round(cv.width * s));
    v.height = Math.max(1, Math.round(cv.height * s));
    v.getContext("2d")!.drawImage(cv, 0, 0, v.width, v.height);
  }, [cv]);
  return <canvas ref={ref} className="mx-auto block h-14 w-auto" style={STAGE_CHECKER} />;
}

function clampRect(r: Rect, g: { w: number; h: number }, keepSize = false): Rect {
  const w = Math.min(r.w, g.w),
    h = Math.min(r.h, g.h);
  if (keepSize) return { x: Math.max(0, Math.min(g.w - w, r.x)), y: Math.max(0, Math.min(g.h - h, r.y)), w, h };
  const x = Math.max(0, r.x),
    y = Math.max(0, r.y);
  return { x, y, w: Math.min(w, g.w - x), h: Math.min(h, g.h - y) };
}
const roundRect = (r: Rect): Rect => ({ x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h) });
