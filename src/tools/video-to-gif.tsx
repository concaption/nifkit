"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { RangeSlider, Slider } from "@/components/ui/Slider";
import { Select } from "@/components/ui/Select";
import { Check, ErrorText, FileResult, MoreOptions, Presets, baseName, fmt, usePresets, type ToolProps } from "./kit";
import { fmtTime } from "./_media/audio";
import { ProgressBar } from "./_media/ui";
import { VideoSource, VideoSplit, canvasOf, frameVideo, seek, useVideoFile } from "./_media/video";

const MAX_FRAMES = 800;

export default function VideoToGif({ t, c }: ToolProps) {
  const v = useVideoFile();
  const ref = useRef<HTMLVideoElement>(null);
  const [range, setRange] = useState<[number, number]>([0, 0]);
  const [fps, setFps] = useState(12);
  const [width, setWidth] = useState("480");
  const [speed, setSpeed] = useState(1);
  const [colors, setColors] = useState("256");
  const [loop, setLoop] = useState("0");
  const [boomerang, setBoomerang] = useState(false);
  const [busy, setBusy] = useState(false);
  const [prog, setProg] = useState(0);
  const [out, setOut] = useState<{
    blob: Blob;
    url: string;
    w: number;
    h: number;
    n: number;
  } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const presets = usePresets(
    [
      { id: "sticker", label: t.pSticker, hint: t.pStickerHint, values: { width: "240", fps: 10, colors: "64" } },
      { id: "chat", label: t.pChat, hint: t.pChatHint, values: { width: "360", fps: 12, colors: "128" } },
      { id: "smooth", label: t.pSmooth, hint: t.pSmoothHint, values: { width: "480", fps: 20, colors: "256" } },
      { id: "hq", label: t.pHq, hint: t.pHqHint, values: { width: "640", fps: 24, colors: "256" } },
    ],
    { width: [width, setWidth], fps: [fps, setFps], colors: [colors, setColors] },
  );
  const stop = useRef(false);
  const dur = v.meta?.duration ?? 0;
  useEffect(() => {
    if (v.meta) setRange([0, Math.min(v.meta.duration, 5)]);
    setOut(null);
  }, [v.meta]);
  useEffect(() => () => void (out && URL.revokeObjectURL(out.url)), [out]);
  const len = Math.max(0, range[1] - range[0]);
  const count = Math.min(MAX_FRAMES, Math.max(1, Math.round((len / speed) * fps)));

  async function make() {
    if (!v.url || !v.meta) return;
    setBusy(true);
    setErr(null);
    setProg(0);
    stop.current = false;
    try {
      const { GIFEncoder, quantize, applyPalette } = await import("gifenc");
      const el = await frameVideo(v.url);
      const W = width === "0" ? el.videoWidth : Math.min(+width, el.videoWidth);
      const H = Math.max(1, Math.round((W * el.videoHeight) / el.videoWidth));
      const cv = canvasOf(W, H);
      const x = cv.getContext("2d", { willReadFrequently: true })!;
      const delay = Math.round(1000 / fps);
      const repeat = loop === "0" ? 0 : -1;
      const step = (1 / fps) * speed;
      const grabbed: Uint8ClampedArray[] = [];
      const gif = GIFEncoder();
      const write = (data: Uint8ClampedArray) => {
        const palette = quantize(data, +colors);
        gif.writeFrame(applyPalette(data, palette), W, H, {
          palette,
          delay,
          repeat,
        });
      };
      for (let i = 0; i < count && !stop.current; i++) {
        await seek(el, range[0] + i * step);
        x.drawImage(el, 0, 0, W, H);
        const data = x.getImageData(0, 0, W, H).data;
        write(data);
        if (boomerang) grabbed.push(data);
        setProg((i + 1) / (boomerang ? count * 2 : count));
      }
      if (boomerang) for (let i = grabbed.length - 2; i > 0 && !stop.current; i--) write(grabbed[i]);
      el.removeAttribute("src");
      el.load();
      gif.finish();
      const blob = new Blob([gif.bytes() as BlobPart], { type: "image/gif" });
      setOut({
        blob,
        url: URL.createObjectURL(blob),
        w: W,
        h: H,
        n: boomerang ? count * 2 - 2 : count,
      });
    } catch {
      setErr(c.error);
    }
    setBusy(false);
  }

  return (
    <div className="space-y-4">
      <Presets ctl={presets} c={c} />
      {v.file ? (
    <VideoSplit source={<VideoSource v={v} t={t} c={c} videoRef={ref} />}>
      {v.meta && (
        <div className="panel space-y-4">
          <RangeSlider
            label={fmt(t.clip, { d: fmtTime(len) })}
            value={range}
            onChange={(r) => {
              setRange(r);
              if (ref.current) ref.current.currentTime = r[0] !== range[0] ? r[0] : r[1];
            }}
            min={0}
            max={dur}
            step={0.01}
            showValue
            formatValue={(x) => fmtTime(x, 1)}
            thumbLabels={[t.start, t.end]}
          />
          <Select
            label={t.width}
            value={width}
            onChange={setWidth}
            containerClassName="w-40"
            options={[
              { value: "0", label: t.original },
              ...["800", "640", "480", "360", "320", "240"].map((x) => ({
                value: x,
                label: `${x}px`,
              })),
            ]}
          />
          <MoreOptions c={c}>
            <div className="min-w-44 flex-1">
              <Slider label={t.fps} value={fps} onChange={setFps} min={4} max={30} showValue formatValue={(x) => `${x} fps`} thumbLabel={t.fps} />
            </div>
            <div className="min-w-44 flex-1">
              <Slider label={t.speed} value={speed} onChange={setSpeed} min={0.25} max={4} step={0.25} showValue formatValue={(x) => `${x}×`} thumbLabel={t.speed} />
            </div>
            <Select
              label={t.colors}
              value={colors}
              onChange={setColors}
              containerClassName="w-28"
              options={["256", "128", "64", "32", "16"].map((x) => ({
                value: x,
                label: x,
              }))}
            />
            <Select
              label={t.loop}
              value={loop}
              onChange={setLoop}
              containerClassName="w-36"
              options={[
                { value: "0", label: t.loopForever },
                { value: "once", label: t.loopOnce },
              ]}
            />
            <Check label={t.boomerang} v={boomerang} set={setBoomerang} />
          </MoreOptions>
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="primary" isLoading={busy} onClick={make} disabled={len <= 0}>
              {t.make}
            </Button>
            {busy && (
              <Button variant="ghost" onClick={() => (stop.current = true)}>
                {t.stopBtn}
              </Button>
            )}
            <span className="text-xs text-text-tertiary">{fmt(t.frames, { n: boomerang ? count * 2 - 2 : count })}</span>
            {count >= MAX_FRAMES && <span className="text-xs text-semantic-warning">{fmt(t.capped, { n: MAX_FRAMES })}</span>}
          </div>
          {busy && <ProgressBar value={prog} />}
          <ErrorText msg={err} />
        </div>
      )}
      {out && (
        <div className="space-y-3">
          <div className="grid place-items-center overflow-auto subpanel">
            <img src={out.url} alt={t.result} className="block h-auto max-h-[60vh] max-w-full" />
          </div>
          <FileResult
            c={c}
            blob={out.blob}
            filename={`${baseName(v.file!.name)}.gif`}
            extra={
              <span className="text-xs text-text-tertiary tabular-nums" dir="ltr">
                {out.w}×{out.h} · {out.n}
              </span>
            }
          />
        </div>
      )}
    </VideoSplit>
  ) : (
    <VideoSource v={v} t={t} c={c} videoRef={ref} />
      )}
    </div>
  );
}
