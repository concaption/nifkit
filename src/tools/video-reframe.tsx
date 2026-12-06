"use client";
import { useEffect, useRef, useState } from "react";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { MoreOptions, Segmented, fmt, type ToolProps } from "./kit";
import { Presets, Swatches } from "./_media/ui";
import { VideoJob, VideoSource, VideoSplit, mimeOf, useVideoFile } from "./_media/video";
import { encoderArgs } from "./_ed-video-editor/ffargs";
import { blurPlan, buildReframe, cropWindow, even, fitRect, type ReframeMode } from "./_hyp-gap/ffvideo";

type Preset = "reel" | "square" | "portrait" | "youtube" | "x";
const SIZES: Record<Preset, [number, number]> = { reel: [1080, 1920], square: [1080, 1080], portrait: [1080, 1350], youtube: [1920, 1080], x: [1280, 720] };
const COLORS = ["#000000", "#ffffff", "#111827", "#f5f5f4", "#1d4ed8", "#dc2626"];
type Out = "mp4" | "webm";

/** Draw the reframed frame the way ffmpeg will (crop window, blurred fill or colour pad). */
function paint(cv: HTMLCanvasElement, v: HTMLVideoElement, W: number, H: number, mode: ReframeMode, pos: number, blur: number, color: string) {
  const vw = v.videoWidth,
    vh = v.videoHeight;
  if (!vw || !vh) return;
  const k = Math.min(1, 360 / Math.max(W, H)); // preview at a small size
  cv.width = Math.round(W * k);
  cv.height = Math.round(H * k);
  const g = cv.getContext("2d");
  if (!g) return;
  const w = cv.width,
    h = cv.height;
  if (mode === "crop") {
    const c = cropWindow(vw, vh, w, h, pos);
    g.drawImage(v, c.sx, c.sy, c.sw, c.sh, 0, 0, w, h);
    return;
  }
  if (mode === "color") {
    g.fillStyle = color;
    g.fillRect(0, 0, w, h);
  } else {
    const c = cropWindow(vw, vh, w, h, 0.5);
    g.save();
    g.filter = `blur(${Math.max(1, blurPlan(W, H, blur).cssPx * k)}px) brightness(0.94)`;
    g.drawImage(v, c.sx, c.sy, c.sw, c.sh, -8, -8, w + 16, h + 16);
    g.restore();
  }
  const r = fitRect(vw, vh, w, h);
  g.drawImage(v, r.x, r.y, r.w, r.h);
}

export default function VideoReframe({ t, c }: ToolProps) {
  const v = useVideoFile();
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [preset, setPreset] = useState<Preset>("reel");
  const [mode, setMode] = useState<ReframeMode>("blur");
  const [pos, setPos] = useState(50);
  const [blur, setBlur] = useState(12);
  const [color, setColor] = useState("#000000");
  const [scale, setScale] = useState("1");
  const [out, setOut] = useState<Out>("mp4");
  const [W0, H0] = SIZES[preset];
  const W = even(W0 * +scale),
    H = even(H0 * +scale);

  // Live preview: repaint on every decoded frame while playing, and after seeks or setting changes.
  useEffect(() => {
    const el = videoRef.current;
    const cv = canvasRef.current;
    if (!el || !cv) return;
    const draw = () => paint(cv, el, W, H, mode, pos / 100, blur, color);
    draw();
    let id = 0;
    let stop = false;
    const vf = el as HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number; cancelVideoFrameCallback?: (n: number) => void };
    const loop = () => {
      if (stop) return;
      draw();
      id = vf.requestVideoFrameCallback ? vf.requestVideoFrameCallback(loop) : requestAnimationFrame(loop);
    };
    loop();
    const evs = ["loadeddata", "seeked", "timeupdate"] as const;
    evs.forEach((e) => el.addEventListener(e, draw));
    return () => {
      stop = true;
      if (vf.cancelVideoFrameCallback) vf.cancelVideoFrameCallback(id);
      else cancelAnimationFrame(id);
      evs.forEach((e) => el.removeEventListener(e, draw));
    };
  }, [v.url, v.meta, W, H, mode, pos, blur, color]);

  const src = v.meta;
  const axis = src ? (src.width / src.height > W / H ? t.axisX : t.axisY) : "";
  const noRoom = src ? Math.abs(src.width / src.height - W / H) < 0.01 : false;

  const preview = (
    <figure className="panel space-y-2">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-2 text-sm font-medium text-text-primary">
        {t.preview}
        <span dir="ltr" className="text-xs font-normal text-text-tertiary tabular-nums">{`${W}×${H}`}</span>
      </figcaption>
      <div className="grid min-h-48 place-items-center rounded-xl bg-surface-section p-3">
        <canvas ref={canvasRef} aria-label={t.preview} className="block max-h-[50vh] max-w-full rounded-md border border-border shadow-card" />
      </div>
      <p className="text-xs text-text-tertiary">{t.previewHint}</p>
    </figure>
  );

  if (!v.file) return <VideoSource v={v} t={t} c={c} videoRef={videoRef} />;
  return (
    <VideoSplit
      source={
        <div className="space-y-4">
          <VideoSource v={v} t={t} c={c} videoRef={videoRef} />
          {preview}
        </div>
      }
    >
      <div className="panel space-y-4">
        <Presets
          label={t.format}
          value={preset}
          onChange={setPreset}
          options={[
            { value: "reel", label: t.reel, hint: "9:16 · 1080×1920" },
            { value: "square", label: t.square, hint: "1:1 · 1080×1080" },
            { value: "portrait", label: t.portrait, hint: "4:5 · 1080×1350" },
            { value: "youtube", label: t.youtube, hint: "16:9 · 1920×1080" },
            { value: "x", label: t.x, hint: "16:9 · 1280×720" },
          ]}
        />
        <div>
          <span className="label">{t.fill}</span>
          <Segmented
            label={t.fill}
            value={mode}
            onChange={setMode}
            options={[
              { value: "crop", label: t.modeCrop },
              { value: "blur", label: t.modeBlur },
              { value: "color", label: t.modeColor },
            ]}
          />
        </div>
        {mode === "crop" && (
          <div className="space-y-1">
            <Slider label={fmt(t.position, { axis })} value={pos} onChange={setPos} min={0} max={100} showValue formatValue={(x) => `${x}%`} thumbLabel={t.positionLabel} disabled={noRoom} />
            {noRoom && <p className="text-xs text-text-tertiary">{t.sameShape}</p>}
          </div>
        )}
        {mode === "blur" && <Slider label={t.blurAmount} value={blur} onChange={setBlur} min={2} max={40} showValue thumbLabel={t.blurAmount} />}
        {mode === "color" && <Swatches label={t.background} value={color} onChange={setColor} colors={COLORS} />}
        <MoreOptions c={c}>
          <div className="flex flex-wrap gap-4">
            <Select
              label={t.outSize}
              value={scale}
              onChange={setScale}
              containerClassName="w-48"
              options={[
                { value: "1", label: fmt(t.full, { s: `${W0}×${H0}` }) },
                { value: "0.6667", label: fmt(t.smaller, { s: `${even(W0 * 0.6667)}×${even(H0 * 0.6667)}` }) },
                { value: "0.5", label: fmt(t.smaller, { s: `${even(W0 * 0.5)}×${even(H0 * 0.5)}` }) },
              ]}
            />
            <Select
              label={t.outFormat}
              value={out}
              onChange={(x) => setOut(x as Out)}
              containerClassName="w-32"
              options={[
                { value: "mp4", label: "MP4" },
                { value: "webm", label: "WebM" },
              ]}
            />
          </div>
        </MoreOptions>
      </div>
      <VideoJob
        v={v}
        t={t}
        c={c}
        startLabel={t.reframe}
        note={<p className="text-xs text-text-tertiary">{t.slowNote}</p>}
        spec={() => {
          const r = buildReframe({ w: W, h: H, mode, pos: pos / 100, blur, color });
          return { args: [...r.args, ...encoderArgs(out, 21)], ext: out, mime: mimeOf(out), suffix: `-${preset}` };
        }}
      />
    </VideoSplit>
  );
}
