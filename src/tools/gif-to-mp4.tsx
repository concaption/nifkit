"use client";
import { useEffect, useState } from "react";
import { Select } from "@/components/ui/Select";
import { NumberField } from "@/components/ui/NumberField";
import { MoreOptions, Panel, Segmented, Stat, Stats, fmt, formatBytes, type ToolProps } from "./kit";
import { EVEN, VideoJob, encodeArgs, mimeOf, type VideoFile } from "./_media/video";
import { FileRow, MediaDrop, Swatches } from "./_media/ui";
import { sampleGif } from "./_image-2/sample";
import { gifFps, gifInfo, type GifInfo } from "./_media-device/gifinfo";

type Fmt = "mp4" | "webm";
type Q = "high" | "balanced" | "small";
const CRF: Record<Q, number> = { high: 18, balanced: 23, small: 30 };
const SCALES = ["0", "1080", "720", "480", "320"];

export default function GifToMp4({ t, c }: ToolProps) {
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [info, setInfo] = useState<GifInfo | null>(null);
  const [err, setErr] = useState("");
  const [fmtOut, setFmtOut] = useState<Fmt>("mp4");
  const [q, setQ] = useState<Q>("balanced");
  const [loops, setLoops] = useState<number | null>(1);
  const [speed, setSpeed] = useState("1");
  const [maxW, setMaxW] = useState("0");
  const [bg, setBg] = useState("#ffffff");

  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);

  const load = async (f: File) => {
    setErr("");
    setInfo(null);
    setFile(f);
    setUrl(URL.createObjectURL(f));
    try {
      setInfo(gifInfo(new Uint8Array(await f.arrayBuffer())));
    } catch {
      setErr(t.notGif);
    }
  };
  const reset = () => {
    setFile(null);
    setUrl(null);
    setInfo(null);
    setErr("");
  };

  if (!file)
    return (
      <MediaDrop accept="image/gif,.gif" onFiles={(f) => load(f[0])} c={c} hint={t.gifHint} make={() => sampleGif()} label={c.trySample} busyLabel={t.makingSample} failLabel={t.sampleFailed} />
    );

  const sp = +speed;
  const n = typeof loops === "number" ? Math.max(1, Math.min(100, loops)) : 1;
  const outDur = info ? ((info.durationMs / 1000) * n) / sp : undefined;
  // Pretend to be a loaded video for the shared ffmpeg job runner (progress, cancel, result).
  const v: VideoFile = { file, url, meta: info && outDur ? { duration: outDur, width: info.w, height: info.h } : null, unplayable: false, load: () => undefined, reset };

  const spec = () => {
    if (!info) return t.notGif;
    const fps = Math.min(60, Math.round(gifFps(info) * sp));
    const W = +maxW;
    const hex = /^#[0-9a-f]{6}$/i.test(bg) ? bg.replace("#", "0x") : "0xffffff";
    // A solid background the size of the GIF (videos have no transparency), the GIF on top, then even dimensions.
    const chain = [
      `color=c=${hex}:s=${info.w}x${info.h}:r=${fps}[bg]`,
      `[0:v]setpts=PTS/${sp}[g]`,
      `[bg][g]overlay=shortest=1:format=auto,${W ? `scale='min(${W},iw)':-2:flags=lanczos,` : ""}${EVEN},format=yuv420p,fps=${fps}[v]`,
    ].join(";");
    return {
      args: ["-stream_loop", String(n - 1), "-i", "@input", "-filter_complex", chain, "-map", "[v]", "-r", String(fps), ...encodeArgs(fmtOut, CRF[q], null)],
      ext: fmtOut,
      mime: mimeOf(fmtOut),
      duration: outDur,
      suffix: "",
    };
  };

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div className="panel min-w-0 space-y-3 lg:sticky lg:top-20">
        <FileRow file={file} onChange={reset} c={c} />
        {url && (
          <div className="mx-auto w-fit max-w-full overflow-hidden rounded-xl border border-border" style={{ background: info?.transparent ? bg : undefined }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt={t.preview} className="block max-h-[50vh] max-w-full" />
          </div>
        )}
        {info && (
          <Stats>
            <Stat label={t.resolution} value={<span dir="ltr">{`${info.w}×${info.h}`}</span>} />
            <Stat label={t.frames} value={info.frames} hint={fmt(t.fps, { n: Math.round((info.frames * 1000) / info.durationMs) })} />
            <Stat label={t.duration} value={`${(info.durationMs / 1000).toFixed(2)} s`} hint={info.loops === 0 ? t.loopsForever : info.loops ? fmt(t.loopsN, { n: info.loops }) : t.playsOnce} />
            <Stat label={t.size} value={formatBytes(file.size)} />
          </Stats>
        )}
      </div>
      <div className="min-w-0 space-y-4">
        <Panel className="space-y-4">
          <Segmented
            showLabel
            label={t.outFormat}
            value={fmtOut}
            onChange={setFmtOut}
            options={[
              { value: "mp4", label: "MP4 (H.264)" },
              { value: "webm", label: "WebM (VP8)" },
            ]}
          />
          <Segmented
            showLabel
            label={t.quality}
            value={q}
            onChange={setQ}
            options={[
              { value: "high", label: t.q_high },
              { value: "balanced", label: t.q_balanced },
              { value: "small", label: t.q_small },
            ]}
          />
          <NumberField label={t.loops} value={loops} onChange={setLoops} min={1} max={100} step={1} allowEmpty suffix="×" />
          <p className="text-xs text-text-tertiary">{outDur ? fmt(t.outLength, { s: outDur.toFixed(1) }) : ""}</p>
          <MoreOptions c={c}>
            <div className="flex flex-wrap items-end gap-3">
              <Select label={t.speed} value={speed} onChange={setSpeed} containerClassName="w-32" options={["0.25", "0.5", "0.75", "1", "1.5", "2", "4"].map((s) => ({ value: s, label: `${s}×` }))} />
              <Select label={t.maxWidth} value={maxW} onChange={setMaxW} containerClassName="w-40" options={SCALES.map((s) => ({ value: s, label: s === "0" ? t.original : `${s} px` }))} />
              <Swatches label={t.background} value={bg} onChange={setBg} colors={["#ffffff", "#000000", "#f3f4f6", "#111827", "#00b140"]} />
            </div>
            <p className="mt-2 text-xs text-text-tertiary">{info?.transparent ? t.bgTransparent : t.bgHint}</p>
          </MoreOptions>
          {err && <p className="text-sm text-semantic-error">{err}</p>}
        </Panel>
        <VideoJob v={v} t={t} c={c} spec={spec} startLabel={fmt(t.convert, { f: fmtOut.toUpperCase() })} note={<p className="text-xs text-text-tertiary">{t.whyNote}</p>} />
      </div>
    </div>
  );
}
