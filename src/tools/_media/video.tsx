"use client";
// Shared video pieces: load a video file for preview/metadata, seek and grab frames,
// and a generic ffmpeg job shell (start, progress, cancel, before/after, download).
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { Play } from "@/components/icons";
import { ErrorText, FileResult, baseName, fmt, formatBytes, type Common } from "../kit";
import { fmtTime } from "./audio";
import { cancelFfmpeg, runFfmpeg, type Status } from "./ffmpeg";
import { ConverterNote, FileRow, MediaDrop, ProgressBar, VIDEO_ACCEPT, statusText } from "./ui";
import { sampleVideo } from "./sample";

type T = Record<string, string>;

export type VideoMeta = { duration: number; width: number; height: number };

export function useVideoFile() {
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [meta, setMeta] = useState<VideoMeta | null>(null);
  const [unplayable, setUnplayable] = useState(false);
  useEffect(() => () => void (url && URL.revokeObjectURL(url)), [url]);
  const load = useCallback((f: File) => {
    setFile(f);
    setMeta(null);
    setUnplayable(false);
    const u = URL.createObjectURL(f);
    setUrl(u);
    const v = document.createElement("video");
    v.preload = "metadata";
    v.muted = true;
    v.onloadedmetadata = () => {
      const fin = () =>
        setMeta({
          duration: v.duration,
          width: v.videoWidth,
          height: v.videoHeight,
        });
      // Some WebM files report Infinity until you seek to the end.
      if (!isFinite(v.duration)) {
        v.currentTime = 1e9;
        v.ontimeupdate = () => {
          v.ontimeupdate = null;
          fin();
        };
      } else fin();
    };
    v.onerror = () => setUnplayable(true);
    v.src = u;
  }, []);
  const reset = useCallback(() => {
    setFile(null);
    setUrl(null);
    setMeta(null);
    setUnplayable(false);
  }, []);
  return { file, url, meta, unplayable, load, reset };
}
export type VideoFile = ReturnType<typeof useVideoFile>;

export const extOf = (name: string) => (/\.([a-z0-9]+)$/i.exec(name)?.[1] ?? "mp4").toLowerCase();

/** Drop zone naming the formats, with "Try a sample clip" inside (recorded from a canvas in a few seconds). */
export function VideoDrop({ v, t, c }: { v: VideoFile; t: T; c: Common }) {
  return (
    <MediaDrop accept={VIDEO_ACCEPT} onFiles={(f) => v.load(f[0])} c={c} hint={t.videoHint} make={() => sampleVideo()} label={t.trySampleClip} busyLabel={t.makingSample} failLabel={t.sampleFailed} />
  );
}

/**
 * Desktop split once a video is loaded: the preview sticks on the start side while the
 * controls, start button and result sit beside it, so Download is reachable without scrolling.
 */
export function VideoSplit({ source, children }: { source: ReactNode; children: ReactNode }) {
  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div className="min-w-0 lg:sticky lg:top-20">{source}</div>
      <div className="min-w-0 space-y-4">{children}</div>
    </div>
  );
}

/** Drop zone, then a preview player with file stats. `overlay` renders on top of the video. */
export function VideoSource({
  v,
  t,
  c,
  videoRef,
  overlay,
  children,
  hideStats,
  videoStyle,
}: {
  v: VideoFile;
  t: T;
  c: Common;
  videoRef?: React.RefObject<HTMLVideoElement | null>;
  overlay?: ReactNode;
  children?: ReactNode;
  hideStats?: boolean;
  videoStyle?: React.CSSProperties;
}) {
  if (!v.file) return <VideoDrop v={v} t={t} c={c} />;
  return (
    <div className="panel space-y-3">
      <FileRow file={v.file} onChange={v.reset} c={c} />
      {v.unplayable ? (
        <p className="text-sm text-text-secondary">{t.readFailed}</p>
      ) : (
        v.url && (
          <div className="relative mx-auto w-fit max-w-full overflow-hidden rounded-xl border border-border bg-black">
            <video ref={videoRef} src={v.url} controls playsInline preload="metadata" className="block max-h-[60vh] max-w-full transition-transform duration-200" style={videoStyle} />
            {overlay}
          </div>
        )
      )}
      {v.meta && !hideStats && (
        <dl className="grid grid-cols-3 gap-2">
          {[
            [t.duration, fmtTime(v.meta.duration)],
            [t.resolution, `${v.meta.width}×${v.meta.height}`],
            [t.size, formatBytes(v.file.size)],
          ].map(([k, val]) => (
            <div key={k} className="min-w-0 rounded-xl border border-border bg-surface-section px-3 py-2">
              <dt className="truncate text-xs text-text-tertiary">{k}</dt>
              <dd className="truncate text-sm font-medium text-text-primary tabular-nums">
                <span dir="ltr">{val}</span>
              </dd>
            </div>
          ))}
        </dl>
      )}
      {children}
    </div>
  );
}

export type JobSpec = {
  args: string[];
  ext: string;
  mime: string;
  duration?: number;
  suffix: string;
};

/** Map an output container to its MIME type. */
export function mimeOf(ext: string) {
  return (
    {
      mp4: "video/mp4",
      m4v: "video/mp4",
      mov: "video/quicktime",
      webm: "video/webm",
      mkv: "video/x-matroska",
      avi: "video/x-msvideo",
      ogv: "video/ogg",
      mp3: "audio/mpeg",
      gif: "image/gif",
    }[ext] ?? "application/octet-stream"
  );
}

/** Standard encoder arguments per output container. `crf` follows x264's scale (18 best .. 35 small). */
export function encodeArgs(ext: string, crf = 23, audioKbps: number | null = 128, preset = "veryfast") {
  const a = audioKbps == null ? ["-an"] : null;
  if (ext === "webm") return ["-c:v", "libvpx", "-deadline", "realtime", "-cpu-used", "8", "-crf", String(Math.round(4 + ((crf - 18) * 46) / 17)), "-b:v", "8M", ...(a ?? ["-c:a", "libopus", "-b:a", `${audioKbps}k`])];
  if (ext === "avi") return ["-c:v", "mpeg4", "-q:v", String(Math.max(2, Math.round((crf - 14) / 2))), ...(a ?? ["-c:a", "libmp3lame", "-b:a", `${audioKbps}k`])];
  return ["-c:v", "libx264", "-preset", preset, "-crf", String(crf), "-pix_fmt", "yuv420p", ...(a ?? ["-c:a", "aac", "-b:a", `${audioKbps}k`]), ...(ext === "mp4" || ext === "mov" ? ["-movflags", "+faststart"] : [])];
}

/** Video filters every x264 output needs: even dimensions. */
export const EVEN = "scale=trunc(iw/2)*2:trunc(ih/2)*2";

/**
 * Runs one ffmpeg job on the loaded video. `spec` returns the arguments (input path is
 * `@in/input.<ext>`) or a string error to show instead.
 */
export function VideoJob({ v, t, c, spec, startLabel, note }: { v: VideoFile; t: T; c: Common; spec: () => JobSpec | string; startLabel?: string; note?: ReactNode }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [prog, setProg] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [out, setOut] = useState<{
    blob: Blob;
    url: string;
    name: string;
  } | null>(null);
  const cancelled = useRef(false);
  useEffect(() => () => void (out && URL.revokeObjectURL(out.url)), [out]);
  useEffect(() => setOut(null), [v.file]);
  if (!v.file) return null;
  const file = v.file;

  async function start() {
    const s = spec();
    if (typeof s === "string") return setErr(s);
    setErr(null);
    setOut(null);
    setProg(0);
    cancelled.current = false;
    const inName = `input.${extOf(file.name)}`;
    try {
      const blob = await runFfmpeg({
        inputs: [{ name: inName, data: file }],
        args: s.args.map((a) => (a === "@input" ? `@in/${inName}` : a)),
        output: `output.${s.ext}`,
        mime: s.mime,
        duration: s.duration ?? v.meta?.duration,
        onStatus: setStatus,
        onProgress: (x) => {
          setStatus(null);
          setProg(x);
        },
      });
      setOut({
        blob,
        url: URL.createObjectURL(blob),
        name: `${baseName(file.name)}${s.suffix}.${s.ext}`,
      });
    } catch (e) {
      if (!cancelled.current) setErr(`${t.failed} ${e instanceof Error ? e.message : ""}`.trim());
    }
    setStatus(null);
    setProg(null);
  }
  const busy = prog != null;
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary" className="gap-1.5" isLoading={busy} onClick={start}>
            <Play size={15} aria-hidden="true" />
            {startLabel ?? t.start}
          </Button>
          {busy && (
            <Button
              variant="ghost"
              onClick={() => {
                cancelled.current = true;
                cancelFfmpeg();
              }}
            >
              {t.cancel}
            </Button>
          )}
        </div>
        {busy && <ProgressBar value={status ? status.progress : prog} label={status ? statusText(t, status) : fmt(t.working, { p: Math.round((prog ?? 0) * 100) })} />}
        {!out && !busy && <ConverterNote t={t} />}
        {note}
        {file.size > 1.5e9 && <p className="text-xs text-semantic-warning">{t.bigFile}</p>}
        <ErrorText msg={err} />
      </div>
      {out && (
        <div className="space-y-3">
          {out.blob.type.startsWith("video") ? (
            <video src={out.url} controls playsInline aria-label={t.result} className="mx-auto block max-h-[60vh] max-w-full rounded-xl border border-border bg-black" />
          ) : out.blob.type.startsWith("audio") ? (
            <audio src={out.url} controls aria-label={t.result} className="w-full" />
          ) : null}
          <FileResult c={c} blob={out.blob} filename={out.name} before={file.size} />
        </div>
      )}
    </div>
  );
}

/* ---------- frame grabbing (no ffmpeg) ---------- */

/** A detached, muted video element for seeking and drawing frames. */
export function frameVideo(url: string): Promise<HTMLVideoElement> {
  return new Promise((res, rej) => {
    const el = document.createElement("video");
    el.muted = true;
    el.playsInline = true;
    el.preload = "auto";
    el.crossOrigin = "anonymous";
    el.onloadeddata = () => res(el);
    el.onerror = () => rej(new Error("video"));
    el.src = url;
  });
}

export function seek(el: HTMLVideoElement, time: number): Promise<void> {
  return new Promise((res) => {
    const target = Math.max(0, Math.min(time, (el.duration || time) - 0.001));
    if (Math.abs(el.currentTime - target) < 1e-4 && el.readyState >= 2) return res();
    const done = () => {
      el.removeEventListener("seeked", done);
      // Wait for the decoded frame to be ready to paint (Chrome/Safari).
      const v = el as HTMLVideoElement & {
        requestVideoFrameCallback?: (cb: () => void) => number;
      };
      if (v.requestVideoFrameCallback) {
        let fired = false;
        v.requestVideoFrameCallback(() => {
          fired = true;
          res();
        });
        setTimeout(() => !fired && res(), 120);
      } else res();
    };
    el.addEventListener("seeked", done);
    el.currentTime = target;
  });
}

export function canvasOf(w: number, h: number) {
  const cv = document.createElement("canvas");
  cv.width = Math.max(1, Math.round(w));
  cv.height = Math.max(1, Math.round(h));
  return cv;
}

export function toBlob(cv: HTMLCanvasElement, type = "image/png", q = 0.92): Promise<Blob> {
  return new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("encode"))), type, q));
}

export const IMG_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

/** Timestamp for file names: 1m05s250 */
export function stamp(s: number) {
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  const ms = Math.round((s % 1) * 1000);
  return `${m}m${String(sec).padStart(2, "0")}s${String(ms).padStart(3, "0")}`;
}
