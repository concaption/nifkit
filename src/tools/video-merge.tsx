"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowDown, ArrowUp, GripVertical, Play, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { cn } from "@/lib/utils";
import { Check, ErrorText, FileDrop, FileResult, MoreOptions, Segmented, baseName, fmt, formatBytes, type ToolProps } from "./kit";
import { fmtTime } from "./_media/audio";
import { cancelFfmpeg, runFfmpeg, type Status } from "./_media/ffmpeg";
import { sampleVideo } from "./_media/sample";
import { ConverterNote, MediaDrop, ProgressBar, VIDEO_ACCEPT, statusText } from "./_media/ui";
import { canvasOf, extOf, frameVideo, mimeOf, seek } from "./_media/video";
import { encoderArgs } from "./_ed-video-editor/ffargs";
import { probeAudio } from "./_ed-video-editor/exporter";
import { buildMerge, even, type Fit } from "./_hyp-gap/ffvideo";

type Item = { id: string; file: File; duration: number; width: number; height: number; thumb: string; bad?: boolean };
type Out = "mp4" | "webm";
const SIZES = ["first", "1920x1080", "1280x720", "1080x1920", "720x1280", "1080x1080", "1080x1350"];
let seq = 0;

/** Duration, size and a small thumbnail, read by the browser's own player. */
async function readClip(file: File): Promise<Item> {
  const id = `c${++seq}`;
  const url = URL.createObjectURL(file);
  try {
    const el = await frameVideo(url);
    let duration = el.duration;
    if (!isFinite(duration)) {
      el.currentTime = 1e9;
      await new Promise((r) => (el.ontimeupdate = r));
      duration = el.duration;
    }
    await seek(el, Math.min(0.5, duration / 3));
    const cv = canvasOf(120, (120 * el.videoHeight) / el.videoWidth || 68);
    cv.getContext("2d")!.drawImage(el, 0, 0, cv.width, cv.height);
    return { id, file, duration, width: el.videoWidth, height: el.videoHeight, thumb: cv.toDataURL("image/jpeg", 0.7) };
  } catch {
    return { id, file, duration: 0, width: 0, height: 0, thumb: "", bad: true };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export default function VideoMerge({ t, c }: ToolProps) {
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(0);
  const [size, setSize] = useState("first");
  const [fit, setFit] = useState<Fit>("letterbox");
  const [fps, setFps] = useState("30");
  const [audio, setAudio] = useState(true);
  const [format, setFormat] = useState<Out>("mp4");
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [prog, setProg] = useState<number | null>(null);
  const [phase, setPhase] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [out, setOut] = useState<{ blob: Blob; url: string; name: string } | null>(null);
  const cancelled = useRef(false);
  const noWasm = typeof window !== "undefined" && typeof WebAssembly === "undefined";
  useEffect(() => () => void (out && URL.revokeObjectURL(out.url)), [out]);
  useEffect(() => setOut(null), [items, size, fit, fps, audio, format]);

  async function add(files: File[]) {
    setLoading((n) => n + files.length);
    for (const f of files) {
      const it = await readClip(f);
      setItems((x) => [...x, it]);
      setLoading((n) => n - 1);
    }
  }
  const move = (from: number, to: number) =>
    setItems((x) => {
      if (to < 0 || to >= x.length || from === to) return x;
      const y = x.slice();
      const [m] = y.splice(from, 1);
      y.splice(to, 0, m);
      return y;
    });

  const good = items.filter((i) => !i.bad);
  const first = good[0];
  const [W, H] = size === "first" ? (first ? [even(first.width), even(first.height)] : [1280, 720]) : size.split("x").map(Number);
  const total = good.reduce((s, i) => s + i.duration, 0);
  const mixed = good.some((i) => Math.abs(i.width / i.height - W / H) > 0.01);

  async function start() {
    if (good.length < 2) return setErr(t.needTwo);
    setErr(null);
    setOut(null);
    setProg(0);
    cancelled.current = false;
    try {
      const named = good.map((it, i) => ({ it, name: `c${i}.${extOf(it.file.name)}` }));
      const inputs = named.map((n) => ({ name: n.name, data: n.it.file as Blob }));
      setPhase(t.checking);
      const has = audio ? await probeAudio(inputs, setStatus) : {};
      setStatus(null);
      setPhase(t.joining);
      const b = buildMerge(
        named.map((n) => ({ name: n.name, duration: n.it.duration, hasAudio: !!has[n.name] })),
        { w: W, h: H, fps: +fps, fit, audio },
      );
      const blob = await runFfmpeg({
        inputs,
        args: [...b.args, ...encoderArgs(format, 21), ...(audio ? [] : ["-an"])],
        output: `merged.${format}`,
        mime: mimeOf(format),
        duration: b.duration,
        onStatus: setStatus,
        onProgress: (x) => {
          setStatus(null);
          setProg(x);
        },
      });
      setOut({ blob, url: URL.createObjectURL(blob), name: `${baseName(good[0].file.name)}-merged.${format}` });
    } catch (e) {
      if (!cancelled.current) setErr(`${t.failed} ${e instanceof Error ? e.message : ""}`.trim());
    }
    setStatus(null);
    setProg(null);
    setPhase("");
  }
  const busy = prog != null;

  if (noWasm) return <p className="panel text-sm text-text-secondary">{t.noWasm}</p>;
  if (!items.length && !loading)
    return <MediaDrop accept={VIDEO_ACCEPT} multiple onFiles={add} c={c} hint={t.videosHint} make={async () => [await sampleVideo(3), await sampleVideo(2)]} label={t.trySampleClips} busyLabel={t.makingSample} failLabel={t.sampleFailed} />;

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <div className="min-w-0 space-y-3">
        <div className="panel space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-sm font-medium text-text-primary">{fmt(t.clips, { n: items.length })}</p>
            <p className="text-xs text-text-tertiary tabular-nums" dir="auto">
              {fmt(t.totalLength, { d: fmtTime(total, 1) })}
            </p>
          </div>
          <ol className="space-y-2" aria-label={t.order}>
            {items.map((it, i) => (
              <li
                key={it.id}
                draggable={!busy}
                onDragStart={(e) => {
                  setDrag(i);
                  e.dataTransfer.effectAllowed = "move";
                }}
                onDragOver={(e) => {
                  if (drag == null) return;
                  e.preventDefault();
                  setOver(i);
                }}
                onDragLeave={() => setOver((o) => (o === i ? null : o))}
                onDrop={(e) => {
                  e.preventDefault();
                  if (drag != null) move(drag, i);
                  setDrag(null);
                  setOver(null);
                }}
                onDragEnd={() => {
                  setDrag(null);
                  setOver(null);
                }}
                className={cn(
                  "flex items-center gap-3 rounded-xl border bg-surface-card p-2 transition-colors",
                  over === i && drag !== i ? "border-brand-primary bg-brand-primary-light/40" : "border-border",
                  drag === i && "opacity-50",
                )}
              >
                <GripVertical size={16} aria-hidden="true" className="shrink-0 cursor-grab text-text-muted" />
                <span className="w-5 shrink-0 text-center text-xs font-medium text-text-tertiary tabular-nums">{i + 1}</span>
                {it.thumb ? <img src={it.thumb} alt="" className="h-10 w-16 shrink-0 rounded-md border border-border bg-black object-contain" /> : <span className="h-10 w-16 shrink-0 rounded-md border border-border bg-surface-section" />}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-medium text-text-primary" dir="auto">
                    {it.file.name}
                  </div>
                  <div className="text-xs text-text-tertiary tabular-nums" dir="ltr">
                    {it.bad ? <span className="text-semantic-error">{t.unreadable}</span> : `${fmtTime(it.duration, 1)} · ${it.width}×${it.height} · ${formatBytes(it.file.size)}`}
                  </div>
                </div>
                <div className="flex shrink-0 items-center">
                  <IconButton label={c.moveUp} size="sm" disabled={i === 0 || busy} onClick={() => move(i, i - 1)}>
                    <ArrowUp size={15} />
                  </IconButton>
                  <IconButton label={c.moveDown} size="sm" disabled={i === items.length - 1 || busy} onClick={() => move(i, i + 1)}>
                    <ArrowDown size={15} />
                  </IconButton>
                  <IconButton label={c.remove} size="sm" disabled={busy} onClick={() => setItems((x) => x.filter((y) => y.id !== it.id))}>
                    <Trash2 size={15} />
                  </IconButton>
                </div>
              </li>
            ))}
            {loading > 0 && <li className="skeleton h-14 rounded-xl" aria-label={c.processing} />}
          </ol>
          <p className="text-xs text-text-tertiary">{t.dragHint}</p>
          <FileDrop accept={VIDEO_ACCEPT} multiple compact onFiles={add} c={c} hint={t.addMore} />
        </div>
      </div>
      <div className="min-w-0 space-y-4 lg:sticky lg:top-20">
        <div className="panel space-y-4">
          <Select
            label={t.frameSize}
            value={size}
            onChange={setSize}
            options={SIZES.map((s) => ({ value: s, label: s === "first" ? fmt(t.sameAsFirst, { s: first ? `${even(first.width)}×${even(first.height)}` : "-" }) : s.replace("x", "×") }))}
          />
          <div>
            <span className="label">{t.fit}</span>
            <Segmented
              label={t.fit}
              value={fit}
              onChange={setFit}
              options={[
                { value: "letterbox", label: t.letterbox },
                { value: "fill", label: t.fillCrop },
              ]}
            />
            {mixed && <p className="mt-1.5 text-xs text-text-tertiary">{fit === "letterbox" ? t.letterboxHint : t.fillHint}</p>}
          </div>
          <MoreOptions c={c}>
            <div className="flex flex-wrap items-end gap-4">
              <Select label={t.fps} value={fps} onChange={setFps} containerClassName="w-28" options={["24", "25", "30", "50", "60"].map((x) => ({ value: x, label: x }))} />
              <Select
                label={t.outFormat}
                value={format}
                onChange={(x) => setFormat(x as Out)}
                containerClassName="w-32"
                options={[
                  { value: "mp4", label: "MP4" },
                  { value: "webm", label: "WebM" },
                ]}
              />
              <Check label={t.keepAudio} v={audio} set={setAudio} />
            </div>
          </MoreOptions>
        </div>
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="primary" className="gap-1.5" isLoading={busy} disabled={good.length < 2 || loading > 0} onClick={start}>
              <Play size={15} aria-hidden="true" />
              {t.merge}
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
          {good.length < 2 && <p className="text-xs text-text-tertiary">{t.needTwo}</p>}
          {busy && <ProgressBar value={status ? status.progress : prog} label={status ? statusText(t, status) : `${phase} ${fmt(t.working, { p: Math.round((prog ?? 0) * 100) })}`} />}
          {!out && !busy && <ConverterNote t={t} />}
          {!out && !busy && <p className="text-xs text-text-tertiary">{t.slowNote}</p>}
          <ErrorText msg={err} />
        </div>
        {out && (
          <div className="space-y-3" aria-live="polite">
            <video src={out.url} controls playsInline aria-label={t.result} className="mx-auto block max-h-[50vh] max-w-full rounded-xl border border-border bg-black" />
            <FileResult c={c} blob={out.blob} filename={out.name} />
          </div>
        )}
      </div>
    </div>
  );
}
