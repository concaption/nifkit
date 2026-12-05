"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { NumberField } from "@/components/ui/NumberField";
import { RangeSlider } from "@/components/ui/Slider";
import { Select } from "@/components/ui/Select";
import { Camera, Download, Trash2 } from "@/components/icons";
import { ErrorText, MoreOptions, Segmented, baseName, download, fmt, type ToolProps } from "./kit";
import { fmtTime } from "./_media/audio";
import { ProgressBar } from "./_media/ui";
import { IMG_EXT, VideoSource, canvasOf, frameVideo, seek, stamp, toBlob, useVideoFile } from "./_media/video";

type Mode = "count" | "interval" | "fps";
type Frame = { t: number; blob: Blob; url: string };
const MAX = 600;

export default function VideoFrames({ t, c }: ToolProps) {
  const v = useVideoFile();
  const ref = useRef<HTMLVideoElement>(null);
  const [mode, setMode] = useState<Mode>("count");
  const [count, setCount] = useState<number | null>(12);
  const [every, setEvery] = useState<number | null>(5);
  const [fps, setFps] = useState<number | null>(2);
  const [range, setRange] = useState<[number, number]>([0, 0]);
  const [type, setType] = useState("image/jpeg");
  const [scale, setScale] = useState("1");
  const [frames, setFrames] = useState<Frame[]>([]);
  const [busy, setBusy] = useState(false);
  const [prog, setProg] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const stop = useRef(false);
  const dur = v.meta?.duration ?? 0;
  useEffect(() => {
    if (v.meta) setRange([0, v.meta.duration]);
    setFrames([]);
  }, [v.meta]);
  const framesRef = useRef(frames);
  framesRef.current = frames;
  useEffect(() => () => framesRef.current.forEach((f) => URL.revokeObjectURL(f.url)), []);

  const times = () => {
    const [a, b] = range;
    const span = Math.max(0, b - a);
    const out: number[] = [];
    if (mode === "count") {
      const n = Math.max(1, Math.min(MAX, count ?? 1));
      for (let i = 0; i < n; i++) out.push(n === 1 ? a + span / 2 : a + (span * (i + 0.5)) / n);
    } else {
      const step = mode === "interval" ? Math.max(0.04, every ?? 1) : 1 / Math.max(0.1, fps ?? 1);
      for (let x = a; x < b && out.length < MAX; x += step) out.push(x);
    }
    return out;
  };

  async function grab(el: HTMLVideoElement, at: number): Promise<Frame> {
    await seek(el, at);
    const k = +scale;
    const cv = canvasOf(el.videoWidth * k, el.videoHeight * k);
    cv.getContext("2d")!.drawImage(el, 0, 0, cv.width, cv.height);
    const blob = await toBlob(cv, type, 0.92);
    return { t: at, blob, url: URL.createObjectURL(blob) };
  }

  async function extract() {
    if (!v.url) return;
    setBusy(true);
    setErr(null);
    stop.current = false;
    frames.forEach((f) => URL.revokeObjectURL(f.url));
    setFrames([]);
    try {
      const el = await frameVideo(v.url);
      const list = times();
      const got: Frame[] = [];
      for (let i = 0; i < list.length && !stop.current; i++) {
        got.push(await grab(el, list[i]));
        setProg((i + 1) / list.length);
        if (i % 4 === 3 || i === list.length - 1) setFrames([...got]);
      }
      el.removeAttribute("src");
      el.load();
    } catch {
      setErr(c.error);
    }
    setBusy(false);
  }

  async function current() {
    const el = ref.current;
    if (!el || !v.url) return;
    try {
      const k = +scale;
      const cv = canvasOf(el.videoWidth * k, el.videoHeight * k);
      cv.getContext("2d")!.drawImage(el, 0, 0, cv.width, cv.height);
      const blob = await toBlob(cv, type, 0.92);
      setFrames((f) => [...f, { t: el.currentTime, blob, url: URL.createObjectURL(blob) }].sort((x, y) => x.t - y.t));
    } catch {
      setErr(c.error);
    }
  }

  const name = (f: Frame) => `${baseName(v.file?.name ?? "video")}-${stamp(f.t)}.${IMG_EXT[type]}`;
  async function zipAll() {
    const JSZip = (await import("jszip")).default;
    const zip = new JSZip();
    frames.forEach((f) => zip.file(name(f), f.blob));
    download(await zip.generateAsync({ type: "blob" }), `${baseName(v.file?.name ?? "video")}-frames.zip`);
  }
  const planned = v.meta ? times().length : 0;

  return (
    <div className="space-y-4">
      <VideoSource v={v} t={t} c={c} videoRef={ref}>
        {v.meta && (
          <Button size="sm" variant="secondary" className="gap-1.5" onClick={current}>
            <Camera size={14} aria-hidden="true" />
            {t.grabCurrent}
          </Button>
        )}
      </VideoSource>
      {v.meta && (
        <div className="panel space-y-4">
          <div className="flex flex-wrap items-end gap-4">
            <div>
              <span className="label">{t.mode}</span>
              <Segmented
                label={t.mode}
                value={mode}
                onChange={setMode}
                options={[
                  { value: "count", label: t.byCount },
                  { value: "interval", label: t.byInterval },
                  { value: "fps", label: t.byFps },
                ]}
              />
            </div>
            {mode === "count" && (
              <div className="w-32">
                <NumberField label={t.count} value={count} onChange={setCount} min={1} max={MAX} />
              </div>
            )}
            {mode === "interval" && (
              <div className="w-36">
                <NumberField label={t.every} value={every} onChange={setEvery} min={0.04} max={3600} step={0.1} suffix="s" />
              </div>
            )}
            {mode === "fps" && (
              <div className="w-36">
                <NumberField label={t.perSecond} value={fps} onChange={setFps} min={0.1} max={60} step={0.5} suffix="fps" />
              </div>
            )}
          </div>
          <MoreOptions c={c}>
            <Select
              label={t.imageFormat}
              value={type}
              onChange={setType}
              containerClassName="w-32"
              options={[
                { value: "image/jpeg", label: "JPG" },
                { value: "image/png", label: "PNG" },
                { value: "image/webp", label: "WebP" },
              ]}
            />
            <Select label={t.imageSize} value={scale} onChange={setScale} containerClassName="w-36" options={["1", "0.75", "0.5", "0.25"].map((x) => ({ value: x, label: `${Math.round(+x * 100)}%` }))} />
            <div className="w-full">
              <RangeSlider label={t.range} value={range} onChange={setRange} min={0} max={dur} step={0.01} showValue formatValue={(x) => fmtTime(x, 1)} thumbLabels={[t.from, t.to]} />
            </div>
          </MoreOptions>
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="primary" isLoading={busy} onClick={extract}>
              {fmt(t.extract, { n: planned })}
            </Button>
            {busy && (
              <Button variant="ghost" onClick={() => (stop.current = true)}>
                {t.stopBtn}
              </Button>
            )}
            {planned >= MAX && <span className="text-xs text-text-tertiary">{fmt(t.capped, { n: MAX })}</span>}
          </div>
          {busy && <ProgressBar value={prog} />}
          <ErrorText msg={err} />
        </div>
      )}
      {frames.length > 0 && (
        <div className="panel space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-medium text-text-primary">{fmt(t.framesCount, { n: frames.length })}</span>
            <div className="flex gap-2">
              <Button size="sm" variant="ghost" onClick={() => (frames.forEach((f) => URL.revokeObjectURL(f.url)), setFrames([]))}>
                {c.clear}
              </Button>
              <Button size="sm" variant="primary" className="gap-1.5" onClick={zipAll}>
                <Download size={14} aria-hidden="true" />
                {c.downloadAll}
              </Button>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {frames.map((f, i) => (
              <figure key={f.url} className="overflow-hidden rounded-xl border border-border bg-surface-section">
                <img src={f.url} alt={fmt(t.frameAt, { t: fmtTime(f.t) })} className="block aspect-video w-full object-contain bg-black" loading="lazy" />
                <figcaption className="flex items-center justify-between gap-1 px-2 py-1">
                  <span className="text-xs text-text-secondary tabular-nums" dir="ltr">
                    {fmtTime(f.t)}
                  </span>
                  <span className="flex">
                    <IconButton label={c.download} size="sm" onClick={() => download(f.blob, name(f))}>
                      <Download size={14} />
                    </IconButton>
                    <IconButton label={c.remove} size="sm" variant="danger" onClick={() => (URL.revokeObjectURL(f.url), setFrames((l) => l.filter((_, j) => j !== i)))}>
                      <Trash2 size={14} />
                    </IconButton>
                  </span>
                </figcaption>
              </figure>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
