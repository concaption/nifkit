"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Slider } from "@/components/ui/Slider";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { Flame, Upload } from "@/components/icons";
import { Check, Controls, ErrorText, Field, FileDrop, FileResult, PaneHeader, Segmented, baseName, fmt, formatBytes, type ToolProps } from "./kit";
import { decodeSubtitleBytes, parseSubs, shortTime } from "./_subtitles/core";
import { CORE_SIZE_MB, cancelFfmpeg, runFfmpeg, type Status } from "./_media/ffmpeg";
import { activeCue, drawCue, segments, type SubStyle } from "./_vision-sc/subs";

const SAMPLE = `1
00:00:00,500 --> 00:00:03,000
Subtitles are drawn into the picture,
so they show on every player.

2
00:00:03,200 --> 00:00:06,000
Pick a font, size, colour and position,
then press Burn subtitles.
`;

const DEFAULT: SubStyle = { font: "sans", size: 5.5, bold: true, color: "#ffffff", outline: "#000000", outlineWidth: 12, box: false, boxColor: "#000000", boxOpacity: 60, position: "bottom", margin: 7 };

export default function BurnSubtitles({ t, c }: ToolProps) {
  const [video, setVideo] = useState<File | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [meta, setMeta] = useState<{ w: number; h: number; dur: number } | null>(null);
  const [subs, setSubs] = useState(SAMPLE);
  const [subName, setSubName] = useState("");
  const [style, setStyle] = useState<SubStyle>(DEFAULT);
  const [offset, setOffset] = useState(0);
  const [quality, setQuality] = useState("20");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [progress, setProgress] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [out, setOut] = useState<Blob | null>(null);
  const vid = useRef<HTMLVideoElement>(null);
  const overlay = useRef<HTMLCanvasElement>(null);
  const subInput = useRef<HTMLInputElement>(null);
  const set = (p: Partial<SubStyle>) => setStyle((s) => ({ ...s, ...p }));

  const parsed = useMemo(() => {
    try {
      const p = parseSubs(subs);
      return { cues: p.cues.map((q) => ({ ...q, start: q.start + offset * 1000, end: q.end + offset * 1000 })).filter((q) => q.end > 0), skipped: p.skipped };
    } catch {
      return { cues: [], skipped: 0 };
    }
  }, [subs, offset]);

  useEffect(() => {
    if (!video) return;
    const u = URL.createObjectURL(video);
    setUrl(u);
    setOut(null);
    return () => URL.revokeObjectURL(u);
  }, [video]);

  // Preview: redraw the overlay canvas at the current playback time.
  useEffect(() => {
    let raf = 0;
    const tick = () => {
      const v = vid.current;
      const cv = overlay.current;
      if (v && cv && meta) {
        if (cv.width !== meta.w || cv.height !== meta.h) {
          cv.width = meta.w;
          cv.height = meta.h;
        }
        const ctx = cv.getContext("2d")!;
        ctx.clearRect(0, 0, meta.w, meta.h);
        const text = activeCue(parsed.cues, v.currentTime * 1000).map((q) => q.text).join("\n");
        if (text) drawCue(ctx, meta.w, meta.h, text, style);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [parsed, style, meta]);

  const loadSubFile = async (f: File) => {
    setSubs(decodeSubtitleBytes(await f.arrayBuffer()));
    setSubName(f.name);
  };

  const burn = async () => {
    if (!video || !meta) return;
    setBusy(true);
    setErr(null);
    setOut(null);
    setProgress(0);
    try {
      const durMs = Math.round(meta.dur * 1000);
      const segs = segments(parsed.cues, durMs);
      const cv = document.createElement("canvas");
      cv.width = meta.w;
      cv.height = meta.h;
      const ctx = cv.getContext("2d")!;
      const inputs: { name: string; data: Blob }[] = [];
      const cache = new Map<string, string>();
      const list: string[] = ["ffconcat version 1.0"];
      setStatus(t.renderingText);
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i];
        let name = cache.get(s.text);
        if (!name) {
          ctx.clearRect(0, 0, meta.w, meta.h);
          if (s.text) drawCue(ctx, meta.w, meta.h, s.text, style);
          const png = await new Promise<Blob>((res) => cv.toBlob((b) => res(b!), "image/png"));
          name = `s${cache.size}.png`;
          cache.set(s.text, name);
          inputs.push({ name, data: png });
        }
        list.push(`file ${name}`, `duration ${((s.end - s.start) / 1000).toFixed(3)}`);
        if (i % 20 === 0) await new Promise((r) => setTimeout(r));
      }
      // The concat demuxer ignores the last duration unless the last file is listed again.
      list.push(`file ${cache.get(segs[segs.length - 1].text)}`);
      const ext = (video.name.match(/\.[a-z0-9]+$/i)?.[0] ?? ".mp4").toLowerCase();
      inputs.unshift({ name: `video${ext}`, data: video }, { name: "subs.txt", data: new Blob([list.join("\n")], { type: "text/plain" }) });
      const blob = await runFfmpeg({
        inputs,
        args: [
          "-i", `@in/video${ext}`,
          "-f", "concat", "-safe", "0", "-i", "@in/subs.txt",
          "-filter_complex", "[1:v]format=rgba[s];[0:v][s]overlay=0:0:eof_action=pass:format=auto,scale=trunc(iw/2)*2:trunc(ih/2)*2[v]",
          "-map", "[v]", "-map", "0:a?",
          "-c:v", "libx264", "-preset", "veryfast", "-crf", quality, "-pix_fmt", "yuv420p",
          "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart",
        ],
        output: "out.mp4",
        mime: "video/mp4",
        duration: meta.dur,
        onProgress: (f) => {
          setStatus(t.encoding);
          setProgress(f);
        },
        onStatus: (s: Status) => setStatus(s.phase === "download" ? fmt(t.downloadingConverter, { pct: Math.round(s.progress * 100) }) : t.startingConverter),
      });
      setOut(blob);
      setStatus("");
    } catch (e) {
      setErr(`${t.burnError} ${(e as Error).message}`);
      setStatus("");
    } finally {
      setBusy(false);
    }
  };
  const cancel = () => {
    cancelFfmpeg();
    setBusy(false);
    setStatus("");
  };

  return (
    <div className="space-y-4">
      {!video ? (
        <FileDrop accept="video/*,.mkv,.mov,.webm,.mp4" c={c} onFiles={(f) => f[0] && setVideo(f[0])} hint={t.dropVideo} />
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-text-secondary" dir="auto">
            {video.name} - {formatBytes(video.size)}
            {meta && ` - ${meta.w} x ${meta.h} px, ${shortTime(meta.dur * 1000)}`}
          </p>
          <Button size="sm" variant="ghost" onClick={() => (setVideo(null), setMeta(null), setOut(null))} disabled={busy}>
            {c.change}
          </Button>
        </div>
      )}
      {url && (
        <div className="relative mx-auto w-full max-w-3xl overflow-hidden rounded-2xl border border-border bg-black">
          <video ref={vid} src={url} controls playsInline className="block h-auto w-full" onLoadedMetadata={(e) => setMeta({ w: e.currentTarget.videoWidth, h: e.currentTarget.videoHeight, dur: e.currentTarget.duration })} />
          <canvas ref={overlay} className="pointer-events-none absolute inset-x-0 top-0 h-auto w-full" style={meta ? { aspectRatio: `${meta.w} / ${meta.h}` } : undefined} aria-hidden="true" />
        </div>
      )}
      <div>
        <PaneHeader label={t.subtitles} htmlFor="bs-subs">
          <input ref={subInput} type="file" accept=".srt,.vtt,text/vtt,application/x-subrip" className="hidden" onChange={(e) => e.target.files?.[0] && loadSubFile(e.target.files[0])} />
          <Button size="sm" variant="secondary" onClick={() => subInput.current?.click()}>
            <Upload className="h-4 w-4" aria-hidden="true" />
            {t.openSubs}
          </Button>
        </PaneHeader>
        <Textarea id="bs-subs" value={subs} onChange={(e) => (setSubs(e.target.value), setSubName(""))} rows={7} className="font-mono text-[13px]" dir="auto" />
        <p className="mt-1 text-xs text-text-tertiary">
          {fmt(t.cueCount, { n: parsed.cues.length })}
          {subName && ` - ${subName}`}
          {parsed.skipped > 0 && ` - ${fmt(t.skipped, { n: parsed.skipped })}`}
        </p>
      </div>
      <Controls>
        <Select label={t.font} value={style.font} onChange={(v) => set({ font: v as SubStyle["font"] })} options={[{ value: "sans", label: "Sans" }, { value: "serif", label: "Serif" }, { value: "rounded", label: "Humanist" }, { value: "mono", label: "Mono" }]} containerClassName="min-w-36" />
        <Slider label={t.size} value={style.size} onChange={(v) => set({ size: v })} min={2.5} max={12} step={0.5} showValue formatValue={(v) => `${v}%`} className="min-w-40 flex-1" />
        <Check label={t.bold} v={style.bold} set={(v) => set({ bold: v })} />
        <Field label={t.textColor} htmlFor="bs-color">
          <input id="bs-color" type="color" className="color-input" value={style.color} onChange={(e) => set({ color: e.target.value })} />
        </Field>
        <Field label={t.outlineColor} htmlFor="bs-outline">
          <input id="bs-outline" type="color" className="color-input" value={style.outline} onChange={(e) => set({ outline: e.target.value })} />
        </Field>
        <Slider label={t.outline} value={style.outlineWidth} onChange={(v) => set({ outlineWidth: v })} min={0} max={25} showValue formatValue={(v) => `${v}%`} className="min-w-36 flex-1" />
      </Controls>
      <Controls>
        <Segmented label={t.position} showLabel value={style.position} onChange={(v) => set({ position: v })} options={[{ value: "bottom", label: t.bottom }, { value: "middle", label: t.middle }, { value: "top", label: t.top }]} />
        <Slider label={t.margin} value={style.margin} onChange={(v) => set({ margin: v })} min={0} max={30} showValue formatValue={(v) => `${v}%`} className="min-w-36 flex-1" />
        <Check label={t.box} v={style.box} set={(v) => set({ box: v })} />
        {style.box && (
          <>
            <Field label={t.boxColor} htmlFor="bs-box">
              <input id="bs-box" type="color" className="color-input" value={style.boxColor} onChange={(e) => set({ boxColor: e.target.value })} />
            </Field>
            <Slider label={t.boxOpacity} value={style.boxOpacity} onChange={(v) => set({ boxOpacity: v })} min={10} max={100} showValue formatValue={(v) => `${v}%`} className="min-w-36 flex-1" />
          </>
        )}
      </Controls>
      <Controls>
        <Slider label={t.offset} value={offset} onChange={setOffset} min={-10} max={10} step={0.1} showValue formatValue={(v) => `${v > 0 ? "+" : ""}${v.toFixed(1)} s`} className="min-w-48 flex-1" />
        <Select label={t.quality} value={quality} onChange={setQuality} options={[{ value: "18", label: t.qHigh }, { value: "20", label: t.qGood }, { value: "24", label: t.qSmall }]} containerClassName="min-w-40" />
      </Controls>
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={burn} isLoading={busy} disabled={!video || !meta || !parsed.cues.length}>
          <Flame className="h-4 w-4" aria-hidden="true" />
          {t.burn}
        </Button>
        {busy && (
          <Button variant="ghost" onClick={cancel}>
            {t.cancel}
          </Button>
        )}
        {status && (
          <span className="text-sm tabular-nums text-text-secondary" aria-live="polite">
            {status}
            {progress > 0 && progress < 1 && ` ${Math.round(progress * 100)}%`}
          </span>
        )}
      </div>
      <ErrorText msg={err} />
      {out && video && <FileResult c={c} blob={out} filename={`${baseName(video.name)}-subtitled.mp4`} before={video.size} />}
      <p className="text-sm text-text-secondary">{fmt(t.note, { mb: CORE_SIZE_MB })}</p>
    </div>
  );
}
