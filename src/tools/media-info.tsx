"use client";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { Copy, Download } from "@/components/icons";
import { ErrorText, Stat, Stats, baseName, copyText, download, fmt, formatBytes, type ToolProps } from "./kit";
import { fmtTime } from "./_media/audio";
import { InfoTable, ProbeTables } from "./_media/InfoTable";
import { probe, type Probe, type Row } from "./_media/probe";
import { sampleVideo, sampleAudio } from "./_media/sample";
import { FileRow, MediaDrop } from "./_media/ui";
import { MEDIAINFO_MB, mediaInfo, report, rows, value, type Track } from "./_tk-video/mediainfo";

const ACCEPT = "video/*,audio/*,image/*,.mp4,.mov,.m4v,.mkv,.webm,.avi,.wmv,.flv,.ts,.mts,.m2ts,.3gp,.ogv,.mpg,.mpeg,.vob,.mxf,.mp3,.wav,.m4a,.aac,.flac,.ogg,.opus,.wma,.aif,.aiff,.ac3,.dts,.amr,.caf";

type Browser = { duration?: number; width?: number; height?: number };

/** What the browser itself can tell, used when MediaInfo cannot load (offline). */
function browserMeta(file: File): Promise<Browser> {
  return new Promise((res) => {
    const kind = file.type.startsWith("audio") ? "audio" : "video";
    const el = document.createElement(kind);
    const url = URL.createObjectURL(file);
    const done = (b: Browser) => (URL.revokeObjectURL(url), res(b));
    el.preload = "metadata";
    el.onloadedmetadata = () => done({ duration: isFinite(el.duration) ? el.duration : undefined, ...(el instanceof HTMLVideoElement && el.videoWidth ? { width: el.videoWidth, height: el.videoHeight } : {}) });
    el.onerror = () => done({});
    setTimeout(() => done({}), 5000);
    el.src = url;
  });
}

const get = (tr: Track | undefined, k: string) => (tr && tr[k] != null ? String(tr[k]) : undefined);

export default function MediaInfo({ t, c }: ToolProps) {
  const [file, setFile] = useState<File | null>(null);
  const [tracks, setTracks] = useState<Track[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [fallback, setFallback] = useState<{ probe: Probe | null; b: Browser } | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!file) return;
    let live = true;
    setTracks(null);
    setFailed(false);
    setFallback(null);
    setBusy(true);
    mediaInfo(file)
      .then((tr) => live && setTracks(tr))
      .catch(async () => {
        if (!live) return;
        setFailed(true);
        const [p, b] = await Promise.all([probe(file).catch(() => null), browserMeta(file)]);
        if (live) setFallback({ probe: p, b });
      })
      .finally(() => live && setBusy(false));
    return () => {
      live = false;
    };
  }, [file]);

  if (!file)
    return (
      <div className="space-y-2">
        <MediaDrop
          accept={ACCEPT}
          onFiles={(f) => setFile(f[0])}
          c={c}
          hint={t.hint}
          make={async () => {
            try {
              return await sampleVideo();
            } catch {
              return sampleAudio();
            }
          }}
          label={c.trySample}
          busyLabel={t.makingSample}
        />
        <p className="text-center text-xs text-text-tertiary">{fmt(t.libNote, { mb: MEDIAINFO_MB })}</p>
      </div>
    );

  const g = tracks?.find((x) => x["@type"] === "General");
  const vt = tracks?.find((x) => x["@type"] === "Video");
  const at = tracks?.find((x) => x["@type"] === "Audio");
  const codec = (tr?: Track) => (tr ? [get(tr, "Format"), get(tr, "Format_Profile")].filter(Boolean).join(" ") : undefined);
  const durS = Number(get(g, "Duration") ?? get(vt, "Duration") ?? get(at, "Duration") ?? fallback?.b.duration ?? NaN);
  const stats: [string, string][] = [
    [t.container, get(g, "Format") ?? fallback?.probe?.container ?? (file.type || "-")],
    [t.duration, isFinite(durS) ? fmtTime(durS, 3) : "-"],
    ...(vt || fallback?.b.width ? ([[t.resolution, vt ? `${get(vt, "Width")}×${get(vt, "Height")}` : `${fallback!.b.width}×${fallback!.b.height}`]] as [string, string][]) : []),
    ...(vt ? ([[t.videoCodec, codec(vt)!]] as [string, string][]) : []),
    ...(vt && get(vt, "FrameRate") ? ([[t.frameRate, `${Number(get(vt, "FrameRate")).toFixed(3).replace(/\.?0+$/, "")} fps`]] as [string, string][]) : []),
    ...(at ? ([[t.audioCodec, codec(at)!]] as [string, string][]) : []),
    ...(at && get(at, "SamplingRate") ? ([[t.audio, `${value("SamplingRate", get(at, "SamplingRate"))} · ${get(at, "Channels") ?? "?"} ch`]] as [string, string][]) : []),
    [t.bitrate, get(g, "OverallBitRate") ? value("OverallBitRate", get(g, "OverallBitRate")) : isFinite(durS) && durS > 0 ? value("OverallBitRate", (file.size * 8) / durS) : "-"],
    [t.size, formatBytes(file.size)],
  ];
  const text = tracks ? report(tracks, file.name) : "";
  const name = (tr: Track, i: number, all: Track[]) => {
    const type = tr["@type"];
    const label = t["track" + type] ?? type;
    const same = all.filter((x) => x["@type"] === type).length;
    return same > 1 ? `${label} ${tr["@typeorder"] ?? i}` : label;
  };

  return (
    <div className="space-y-4">
      <div className="panel space-y-3">
        <FileRow file={file} onChange={() => setFile(null)} c={c} />
        {busy && (
          <p className="flex items-center gap-2 text-sm text-text-secondary" aria-live="polite">
            <Spinner size="sm" />
            {fmt(t.reading, { mb: MEDIAINFO_MB })}
          </p>
        )}
        {tracks && (
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="primary"
              className="gap-1.5"
              onClick={async () => {
                await copyText(text);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
            >
              <Copy size={14} aria-hidden="true" />
              {copied ? c.copied : t.copyReport}
            </Button>
            <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => download(text, `${baseName(file.name)}-mediainfo.txt`)}>
              <Download size={14} aria-hidden="true" />
              TXT
            </Button>
            <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => download(JSON.stringify({ file: file.name, tracks }, null, 2), `${baseName(file.name)}-mediainfo.json`, "application/json")}>
              <Download size={14} aria-hidden="true" />
              JSON
            </Button>
          </div>
        )}
        {failed && <ErrorText msg={t.libFailed} />}
      </div>
      {(tracks || fallback) && (
        <Stats>
          {stats.map(([k, v]) => (
            <Stat key={k} label={k} value={<span dir="ltr">{v}</span>} />
          ))}
        </Stats>
      )}
      {tracks && tracks.length > 0 && (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {tracks.map((tr, i) => (
            <InfoTable key={i} t={{}} title={name(tr, i, tracks)} rows={(tr["@type"] === "General" ? [[t.fileName, file.name] as Row, ...rows(tr)] : rows(tr)) as Row[]} />
          ))}
        </div>
      )}
      {tracks && tracks.length <= 1 && <p className="text-sm text-text-secondary">{t.notMedia}</p>}
      {fallback && (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {fallback.probe ? <ProbeTables p={fallback.probe} t={t} /> : <p className="text-sm text-text-secondary">{t.noFallback}</p>}
        </div>
      )}
    </div>
  );
}
