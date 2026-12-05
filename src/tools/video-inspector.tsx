"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Camera } from "@/components/icons";
import { Stat, Stats, baseName, download, formatBytes, type ToolProps } from "./kit";
import { fmtTime } from "./_media/audio";
import { probe, type Probe, type Row } from "./_media/probe";
import { InfoTable, ProbeTables } from "./_media/InfoTable";
import { VideoSource, canvasOf, stamp, toBlob, useVideoFile } from "./_media/video";

/** Measure the playback frame rate by counting presented frames for a moment. */
function measureFps(el: HTMLVideoElement): Promise<number | null> {
  const v = el as HTMLVideoElement & { requestVideoFrameCallback?: (cb: (now: number, m: { mediaTime: number; presentedFrames: number }) => void) => number };
  if (!v.requestVideoFrameCallback) return Promise.resolve(null);
  return new Promise((res) => {
    const samples: number[] = [];
    let last: number | null = null;
    const step = (_: number, m: { mediaTime: number }) => {
      if (last != null && m.mediaTime > last) samples.push(m.mediaTime - last);
      last = m.mediaTime;
      if (samples.length < 20) v.requestVideoFrameCallback!(step);
      else {
        el.pause();
        samples.sort((a, b) => a - b);
        res(1 / samples[Math.floor(samples.length / 2)]);
      }
    };
    v.requestVideoFrameCallback(step);
    el.muted = true;
    el.play().catch(() => res(null));
    setTimeout(() => res(null), 4000);
  });
}

export default function VideoInspector({ t, c }: ToolProps) {
  const v = useVideoFile();
  const ref = useRef<HTMLVideoElement>(null);
  const [info, setInfo] = useState<Probe | null>(null);
  const [fps, setFps] = useState<number | null>(null);
  const [measuring, setMeasuring] = useState(false);
  useEffect(() => {
    setInfo(null);
    setFps(null);
    if (v.file) probe(v.file).then(setInfo, () => setInfo(null));
  }, [v.file]);

  const file = v.file;
  const m = v.meta;
  const vt = info?.tracks.find((x) => x.kind === "video");
  const at = info?.tracks.find((x) => x.kind === "audio");
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
  const ar = m && m.width && m.height ? `${m.width / gcd(m.width, m.height)}:${m.height / gcd(m.width, m.height)}` : "-";
  const support = (mime: string) => {
    const r = document.createElement("video").canPlayType(mime);
    return r === "probably" ? t.yes : r === "maybe" ? t.probably : t.no;
  };
  const fileRows: Row[] = file
    ? [
        [t.fileName, file.name],
        [t.fileType, file.type || "-"],
        [t.fileSize, `${formatBytes(file.size)} (${file.size.toLocaleString()} B)`],
        ...(m && isFinite(m.duration) && m.duration > 0 ? ([[t.avgBitrate, `${((file.size * 8) / m.duration / 1e6).toFixed(2)} Mbps`]] as Row[]) : []),
        ...(file.lastModified ? ([[t.modified, new Date(file.lastModified).toLocaleString()]] as Row[]) : []),
      ]
    : [];
  const playRows: Row[] = [
    ["H.264 MP4", support('video/mp4; codecs="avc1.42E01E"')],
    ["HEVC MP4", support('video/mp4; codecs="hvc1.1.6.L93.B0"')],
    ["AV1 MP4", support('video/mp4; codecs="av01.0.05M.08"')],
    ["VP9 WebM", support('video/webm; codecs="vp9"')],
    ["VP8 WebM", support('video/webm; codecs="vp8"')],
  ];

  async function snap() {
    const el = ref.current;
    if (!el || !file) return;
    const cv = canvasOf(el.videoWidth, el.videoHeight);
    cv.getContext("2d")!.drawImage(el, 0, 0);
    download(await toBlob(cv), `${baseName(file.name)}-${stamp(el.currentTime)}.png`);
  }

  return (
    <div className="space-y-4">
      <VideoSource v={v} t={t} c={c} videoRef={ref} hideStats>
        {m && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" className="gap-1.5" onClick={snap}>
              <Camera size={14} aria-hidden="true" />
              {t.saveFrame}
            </Button>
            {!vt?.rows.some(([k]) => k === "Frame rate") && (
              <Button
                size="sm"
                variant="ghost"
                isLoading={measuring}
                onClick={async () => {
                  if (!ref.current) return;
                  setMeasuring(true);
                  setFps(await measureFps(ref.current));
                  setMeasuring(false);
                }}
              >
                {t.measureFps}
              </Button>
            )}
          </div>
        )}
      </VideoSource>
      {m && file && (
        <Stats>
          <Stat label={t.duration} value={<span dir="ltr">{fmtTime(m.duration, 3)}</span>} />
          <Stat label={t.resolution} value={<span dir="ltr">{m.width}×{m.height}</span>} />
          <Stat label={t.aspect} value={<span dir="ltr">{ar}</span>} />
          <Stat label={t.orientation} value={m.width > m.height ? t.landscape : m.width < m.height ? t.portrait : t.square} />
          {fps != null && <Stat label={t.frameRate} value={<span dir="ltr">≈ {fps.toFixed(2)} fps</span>} />}
          {vt && <Stat label={t.videoCodec} value={<span dir="ltr">{vt.codec}</span>} />}
          {at && <Stat label={t.audioCodec} value={<span dir="ltr">{at.codec}</span>} />}
          {info && !at && info.tracks.length > 0 && <Stat label={t.audioCodec} value={t.noAudio} />}
        </Stats>
      )}
      {file && (
        <div className="grid gap-4 lg:grid-cols-2">
          <InfoTable title={t.file} rows={fileRows} t={t} />
          {info && <ProbeTables p={info} t={t} />}
          <InfoTable title={t.browserSupport} rows={playRows} t={t} />
        </div>
      )}
      {file && info && !info.tracks.length && <p className="text-xs text-text-tertiary">{t.limitedNote}</p>}
    </div>
  );
}
