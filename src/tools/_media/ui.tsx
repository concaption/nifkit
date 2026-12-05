"use client";
// Shared UI for the media pack: waveform, PCM player, audio source/result panels,
// the converter download notice and a generic "audio in, audio out" tool shell.
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Download, Pause, Play, RefreshCw } from "@/components/icons";
import { ErrorText, FileDrop, Stat, Stats, baseName, download, fmt, formatBytes, type Common } from "../kit";
import { DecodeError, audioCtx, decodeAudio, fmtTime, frames, parseTime, peaks, seconds, toBuffer, type Pcm } from "./audio";
import { CORE_SIZE_MB, type Status } from "./ffmpeg";
import { sampleAudio, sampleVideo } from "./sample";
import { OUT_FORMATS, convertToWav, encodeAudio, extOf, needsConverter, type OutFormat } from "./encode";

type T = Record<string, string>;

export const AUDIO_ACCEPT = "audio/*,video/*,.mp3,.wav,.m4a,.aac,.ogg,.oga,.opus,.flac,.weba,.webm,.mp4,.mov,.mkv,.aif,.aiff,.caf,.amr,.wma";
export const VIDEO_ACCEPT = "video/*,.mp4,.mov,.m4v,.webm,.mkv,.avi,.ogv,.3gp,.ts,.mts,.flv,.wmv";

/* ---------- small pieces ---------- */

export function ProgressBar({ value, label }: { value: number; label?: string }) {
  const pct = Math.round(Math.max(0, Math.min(1, value)) * 100);
  return (
    <div className="space-y-1.5">
      {label && <div className="text-sm text-text-secondary tabular-nums">{label}</div>}
      <div className="h-2 overflow-hidden rounded-full bg-surface-section" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
        <div className="h-full rounded-full bg-brand-primary transition-[width] duration-200" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/** Text for the converter's download/start state. */
export function statusText(t: T, s: Status | null) {
  if (!s) return "";
  return s.phase === "download" ? fmt(t.downloadingConverter, { p: Math.round(s.progress * 100) }) : t.loadingConverter;
}

export function ConverterNote({ t }: { t: T }) {
  return <p className="text-xs text-text-tertiary">{fmt(t.converterNote, { mb: CORE_SIZE_MB })}</p>;
}

/** Time field that accepts 1:05.3 or 65.3 and commits on blur/Enter. */
export function TimeInput({ label, value, onChange, max, className }: { label: string; value: number; onChange: (v: number) => void; max?: number; className?: string }) {
  const [text, setText] = useState(fmtTime(value));
  useEffect(() => setText(fmtTime(value)), [value]);
  const commit = () => {
    const v = parseTime(text);
    if (isNaN(v)) return setText(fmtTime(value));
    onChange(Math.max(0, max != null ? Math.min(max, v) : v));
  };
  return (
    <div className={className ?? "w-32"}>
      <label className="label">
        {label}
        <input className="field mt-1.5 font-mono tabular-nums" dir="ltr" value={text} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === "Enter" && commit()} spellCheck={false} inputMode="decimal" />
      </label>
    </div>
  );
}

export function FileRow({ file, onChange, c, extra }: { file: File; onChange: () => void; c: Common; extra?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="min-w-0 text-sm">
        <span className="break-all font-medium text-text-primary" dir="auto">
          {file.name}
        </span>
        <span className="ms-2 text-text-tertiary tabular-nums">{formatBytes(file.size)}</span>
        {extra}
      </div>
      <Button size="sm" variant="secondary" className="gap-1.5" onClick={onChange}>
        <RefreshCw size={14} aria-hidden="true" />
        {c.change}
      </Button>
    </div>
  );
}

/**
 * The pack's drop zone: the kit FileDrop with the "Try a sample" button inside it. `make` builds the sample in
 * code (nothing is fetched); while it runs (a video sample records for a few seconds) `busyLabel` shows under the
 * zone, and if it fails (no MediaRecorder) `failLabel` says what to do instead.
 */
export function MediaDrop({
  accept,
  multiple,
  onFiles,
  c,
  hint,
  make,
  label,
  busyLabel,
  failLabel,
}: {
  accept: string;
  multiple?: boolean;
  onFiles: (f: File[]) => void;
  c: Common;
  hint?: string;
  make?: () => File | File[] | Promise<File | File[]>;
  label?: string;
  busyLabel?: string;
  failLabel?: string;
}) {
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  const sample = make
    ? async () => {
        setState("busy");
        try {
          const r = await make();
          setState("idle");
          return Array.isArray(r) ? r : [r];
        } catch {
          setState("failed");
          return [];
        }
      }
    : undefined;
  return (
    <div>
      <FileDrop accept={accept} multiple={multiple} onFiles={onFiles} c={c} hint={hint} sample={sample} sampleLabel={label} />
      <p aria-live="polite" className="mt-2 text-center text-xs empty:mt-0">
        {state === "busy" && busyLabel && <span className="text-text-tertiary">{busyLabel}</span>}
        {state === "failed" && failLabel && <span className="text-semantic-error">{failLabel}</span>}
      </p>
    </div>
  );
}

/**
 * Preset cards: a radio group of big tap targets, each with a title and a short hint
 * ("720p, good for sharing"). Use for the one choice most visitors make.
 */
export function Presets<V extends string>({ label, value, onChange, options, className }: { label: string; value: V; onChange: (v: V) => void; options: { value: V; label: string; hint?: string }[]; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  return (
    <div className={className ?? "w-full"}>
      <span className="label" id={id}>
        {label}
      </span>
      <div ref={ref} role="radiogroup" aria-labelledby={id} className="mt-1.5 grid grid-cols-2 gap-2 sm:grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))]">
        {options.map((o, i) => {
          const on = o.value === value;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={on}
              tabIndex={on ? 0 : -1}
              onClick={() => onChange(o.value)}
              onKeyDown={(e) => radioKeys(e, i, options, onChange, ref.current)}
              className={
                "min-h-11 rounded-xl border px-3 py-2 text-start transition-[background-color,border-color,box-shadow] duration-150 focus-visible:shadow-focus focus-visible:outline-none " +
                (on ? "border-brand-primary bg-brand-primary-light shadow-xs" : "border-border bg-surface-card hover:border-border-hover")
              }
            >
              <span className={"block text-sm font-medium " + (on ? "text-brand-primary" : "text-text-primary")}>{o.label}</span>
              {o.hint && <span className="mt-0.5 block text-xs text-text-tertiary">{o.hint}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Arrow keys move the choice inside a radio group (RTL aware). */
function radioKeys<V>(e: React.KeyboardEvent, i: number, list: { value: V }[], onChange: (v: V) => void, root: HTMLElement | null) {
  const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
  const fwd = e.key === "ArrowDown" || e.key === (rtl ? "ArrowLeft" : "ArrowRight");
  const back = e.key === "ArrowUp" || e.key === (rtl ? "ArrowRight" : "ArrowLeft");
  if (!fwd && !back) return;
  e.preventDefault();
  const n = (i + (fwd ? 1 : -1) + list.length) % list.length;
  onChange(list[n].value);
  root?.querySelectorAll<HTMLButtonElement>("[role=radio]")[n]?.focus();
}

/** Small single-choice pills ("720p", "1080p"...), for a short list of values. */
export function ChipGroup<V extends string>({ label, value, onChange, options, className }: { label: string; value: V; onChange: (v: V) => void; options: { value: V; label: string }[]; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  return (
    <div className={className}>
      <span className="label" id={id}>
        {label}
      </span>
      <div ref={ref} role="radiogroup" aria-labelledby={id} className="mt-1.5 flex flex-wrap gap-1.5">
        {options.map((o, i) => {
          const on = o.value === value;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={on}
              tabIndex={on || (i === 0 && !options.some((x) => x.value === value)) ? 0 : -1}
              onClick={() => onChange(o.value)}
              onKeyDown={(e) => radioKeys(e, i, options, onChange, ref.current)}
              className={
                "min-h-9 rounded-lg border px-3 text-sm font-medium tabular-nums transition-colors focus-visible:shadow-focus focus-visible:outline-none " +
                (on ? "border-brand-primary bg-brand-primary-light text-brand-primary" : "border-border bg-surface-card text-text-secondary hover:border-border-hover hover:text-text-primary")
              }
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Aspect-ratio choice drawn as little frames in their real proportions ("9:16" is tall, "16:9" wide). */
export function AspectPicker({ label, value, onChange, options, customLabel }: { label: string; value: string; onChange: (v: string) => void; options: string[]; customLabel: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  const list = options.map((value) => ({ value }));
  return (
    <div className="w-full">
      <span className="label" id={id}>
        {label}
      </span>
      <div ref={ref} role="radiogroup" aria-labelledby={id} className="mt-1.5 flex flex-wrap gap-2">
        {options.map((o, i) => {
          const on = o === value;
          const [w, h] = o.split(":").map(Number);
          const k = w && h ? 22 / Math.max(w, h) : 0;
          return (
            <button
              key={o}
              type="button"
              role="radio"
              aria-checked={on}
              tabIndex={on ? 0 : -1}
              onClick={() => onChange(o)}
              onKeyDown={(e) => radioKeys(e, i, list, onChange, ref.current)}
              className={
                "flex min-h-11 min-w-14 flex-col items-center justify-center gap-1 rounded-xl border px-2 py-1.5 text-xs font-medium tabular-nums transition-colors focus-visible:shadow-focus focus-visible:outline-none " +
                (on ? "border-brand-primary bg-brand-primary-light text-brand-primary" : "border-border bg-surface-card text-text-secondary hover:border-border-hover hover:text-text-primary")
              }
            >
              <span className="grid h-6 w-6 place-items-center" aria-hidden="true">
                <span className={"block rounded-[3px] border-[1.5px] border-current " + (k ? "" : "border-dashed")} style={k ? { width: w * k, height: h * k } : { width: 18, height: 14 }} />
              </span>
              <span dir="ltr">{k ? o : customLabel}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Colour swatches plus a "custom" colour well, instead of a bare colour input. */
export function Swatches({ label, value, onChange, colors }: { label: string; value: string; onChange: (v: string) => void; colors: string[] }) {
  const id = useId();
  const custom = !colors.some((x) => x.toLowerCase() === value.toLowerCase());
  return (
    <div>
      <span className="label" id={id}>
        {label}
      </span>
      <div role="radiogroup" aria-labelledby={id} className="mt-1.5 flex flex-wrap items-center gap-1.5">
        {colors.map((x) => {
          const on = x.toLowerCase() === value.toLowerCase();
          return (
            <button
              key={x}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={x}
              onClick={() => onChange(x)}
              className={"h-8 w-8 rounded-full border border-border transition-shadow focus-visible:shadow-focus focus-visible:outline-none " + (on ? "ring-2 ring-brand-primary ring-offset-2 ring-offset-surface-card" : "")}
              style={{ background: x }}
            />
          );
        })}
        <input type="color" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={"color-input " + (custom ? "ring-2 ring-brand-primary ring-offset-2 ring-offset-surface-card" : "")} />
      </div>
    </div>
  );
}

/* ---------- waveform ---------- */

function useThemeTick() {
  const [n, setN] = useState(0);
  useEffect(() => {
    const mo = new MutationObserver(() => setN((x) => x + 1));
    mo.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "data-theme", "style"],
    });
    return () => mo.disconnect();
  }, []);
  return n;
}

/**
 * Waveform with optional range selection (drag to select, drag the edges to adjust)
 * and a playhead. Click without dragging seeks.
 */
export function Waveform({
  pcm,
  height = 120,
  selection,
  onSelect,
  playhead,
  onSeek,
  label,
  marks,
}: {
  pcm: Pcm;
  height?: number;
  selection?: [number, number] | null;
  onSelect?: (s: [number, number]) => void;
  playhead?: number | null;
  onSeek?: (t: number) => void;
  label?: string;
  marks?: [number, number][];
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const [w, setW] = useState(0);
  const theme = useThemeTick();
  const dur = seconds(pcm);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(el.clientWidth));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  const pk = useMemo(() => (w ? pcm.ch.slice(0, 2).map((c) => peaks(c, Math.floor(w))) : []), [pcm, w]);

  useEffect(() => {
    const c = cv.current;
    if (!c || !w) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.floor(w * dpr);
    c.height = Math.floor(height * dpr);
    const x = c.getContext("2d")!;
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    x.clearRect(0, 0, w, height);
    const st = getComputedStyle(c);
    const brand = st.color;
    const muted = st.borderColor || "rgba(128,128,128,.4)";
    const mid = height / 2;
    x.fillStyle = muted;
    x.fillRect(0, mid, w, 1);
    const toX = (s: number) => (dur ? (s / dur) * w : 0);
    if (marks)
      for (const [a, b] of marks) {
        x.fillStyle = "rgba(220,38,38,.14)";
        x.fillRect(toX(a), 0, Math.max(1, toX(b) - toX(a)), height);
      }
    if (selection) {
      x.globalAlpha = 0.14;
      x.fillStyle = brand;
      x.fillRect(toX(selection[0]), 0, toX(selection[1]) - toX(selection[0]), height);
      x.globalAlpha = 1;
    }
    x.fillStyle = brand;
    const cols = Math.floor(w);
    for (let i = 0; i < cols; i++) {
      let lo = 0,
        hi = 0;
      for (const p of pk) {
        lo = Math.min(lo, p[i * 2]);
        hi = Math.max(hi, p[i * 2 + 1]);
      }
      const inSel = !selection || (toX(selection[0]) <= i && i <= toX(selection[1]));
      x.globalAlpha = inSel ? 0.9 : 0.35;
      const top = mid - hi * (mid - 2);
      const bot = mid - lo * (mid - 2);
      x.fillRect(i, top, 1, Math.max(1, bot - top));
    }
    x.globalAlpha = 1;
    if (selection) {
      x.fillStyle = brand;
      for (const s of selection) x.fillRect(Math.round(toX(s)) - 1, 0, 2, height);
    }
    if (playhead != null && playhead >= 0) {
      x.fillStyle = brand;
      x.fillRect(Math.round(toX(playhead)), 0, 1, height);
      x.globalAlpha = 0.25;
      x.fillRect(0, 0, toX(playhead), 2);
      x.globalAlpha = 1;
    }
  }, [pk, w, height, selection, playhead, dur, theme, marks]);

  const drag = useRef<{
    mode: "a" | "b" | "new";
    x0: number;
    t0: number;
    moved: boolean;
  } | null>(null);
  const tAt = (clientX: number) => {
    const r = cv.current!.getBoundingClientRect();
    return Math.max(0, Math.min(dur, ((clientX - r.left) / r.width) * dur));
  };
  return (
    <div ref={wrap} dir="ltr" className="relative w-full overflow-hidden rounded-xl border border-border bg-surface-section text-brand-primary">
      <canvas
        ref={cv}
        role="img"
        aria-label={label ?? "waveform"}
        style={{
          width: "100%",
          height,
          touchAction: onSelect ? "none" : undefined,
          display: "block",
        }}
        className={onSelect || onSeek ? "cursor-crosshair border-border" : "border-border"}
        onPointerDown={(e) => {
          if (!onSelect && !onSeek) return;
          const t = tAt(e.clientX);
          const r = cv.current!.getBoundingClientRect();
          let mode: "a" | "b" | "new" = "new";
          if (selection && onSelect) {
            const px = (s: number) => r.left + (s / dur) * r.width;
            if (Math.abs(e.clientX - px(selection[0])) < 10) mode = "a";
            else if (Math.abs(e.clientX - px(selection[1])) < 10) mode = "b";
          }
          drag.current = { mode, x0: e.clientX, t0: t, moved: false };
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d || !onSelect) return;
          if (Math.abs(e.clientX - d.x0) > 3) d.moved = true;
          if (!d.moved) return;
          const t = tAt(e.clientX);
          if (d.mode === "new") onSelect([Math.min(d.t0, t), Math.max(d.t0, t)]);
          else if (selection) {
            const s: [number, number] = d.mode === "a" ? [t, selection[1]] : [selection[0], t];
            if (s[0] > s[1]) {
              s.reverse();
              d.mode = d.mode === "a" ? "b" : "a";
            }
            onSelect(s);
          }
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          drag.current = null;
          if (d && !d.moved) onSeek?.(tAt(e.clientX));
        }}
      />
    </div>
  );
}

/* ---------- player ---------- */

/** Play a PCM clip (or a range of it) through Web Audio, with a moving position. */
export function usePcmPlayer(pcm: Pcm | null) {
  const buf = useMemo(() => (pcm && frames(pcm) ? toBuffer(pcm) : null), [pcm]);
  const node = useRef<AudioBufferSourceNode | null>(null);
  const raf = useRef(0);
  const [pos, setPos] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const stop = useCallback(() => {
    cancelAnimationFrame(raf.current);
    if (node.current) {
      node.current.onended = null;
      try {
        node.current.stop();
      } catch {
        /* not started */
      }
    }
    node.current = null;
    setPlaying(false);
  }, []);
  const play = useCallback(
    (from = 0, to?: number) => {
      stop();
      if (!buf) return;
      const ctx = audioCtx();
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      const end = Math.min(to ?? buf.duration, buf.duration);
      const start = Math.max(0, Math.min(from, end));
      src.start(0, start, Math.max(0.01, end - start));
      const t0 = ctx.currentTime;
      node.current = src;
      setPlaying(true);
      const tick = () => {
        setPos(Math.min(end, start + (ctx.currentTime - t0)));
        raf.current = requestAnimationFrame(tick);
      };
      tick();
      src.onended = () => {
        cancelAnimationFrame(raf.current);
        setPlaying(false);
        setPos(start);
      };
    },
    [buf, stop],
  );
  useEffect(() => {
    setPos(null);
    return stop;
  }, [buf, stop]);
  return { play, stop, playing, pos, setPos };
}

export function PlayButton({ playing, onPlay, onStop, t, label }: { playing: boolean; onPlay: () => void; onStop: () => void; t: T; label?: string }) {
  return (
    <Button size="sm" variant="secondary" className="gap-1.5" onClick={playing ? onStop : onPlay}>
      {playing ? <Pause size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}
      {playing ? t.stop : (label ?? t.play)}
    </Button>
  );
}

/* ---------- audio source ---------- */

export type Loaded = { file: File; pcm: Pcm };

/** Load an audio (or video) file into PCM, falling back to the converter when the browser cannot decode it. */
export function useAudioFile(onLoaded?: (l: Loaded) => void) {
  const [file, setFile] = useState<File | null>(null);
  const [pcm, setPcm] = useState<Pcm | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const cb = useRef(onLoaded);
  cb.current = onLoaded;
  const load = useCallback(async (f: File) => {
    setFile(f);
    setPcm(null);
    setFailed(false);
    setErr(null);
    setBusy(true);
    try {
      const p = await decodeAudio(f);
      setPcm(p);
      cb.current?.({ file: f, pcm: p });
    } catch (e) {
      if (e instanceof DecodeError) setFailed(true);
      else setErr(String(e));
    }
    setBusy(false);
  }, []);
  const viaConverter = useCallback(async () => {
    if (!file) return;
    setBusy(true);
    setErr(null);
    try {
      const wav = await convertToWav(file, file.name, setStatus);
      const p = await decodeAudio(wav);
      setPcm(p);
      setFailed(false);
      cb.current?.({ file, pcm: p });
    } catch {
      setErr("convert");
    }
    setStatus(null);
    setBusy(false);
  }, [file]);
  const reset = useCallback(() => {
    setFile(null);
    setPcm(null);
    setFailed(false);
    setErr(null);
  }, []);
  return { file, pcm, busy, failed, err, status, load, viaConverter, reset };
}

export type AudioFile = ReturnType<typeof useAudioFile>;

/** Drop zone, then file row + stats + waveform (with optional selection) once loaded. */
export function AudioSource({
  a,
  t,
  c,
  selection,
  onSelect,
  hint,
  children,
  marks,
}: {
  a: AudioFile;
  t: T;
  c: Common;
  selection?: [number, number] | null;
  onSelect?: (s: [number, number]) => void;
  hint?: string;
  children?: ReactNode;
  marks?: [number, number][];
}) {
  const pl = usePcmPlayer(a.pcm);
  if (!a.file)
    return t.trySampleClip ? (
      <MediaDrop accept={AUDIO_ACCEPT} onFiles={(f) => a.load(f[0])} c={c} hint={hint ?? t.audioHint} make={() => sampleVideo()} label={t.trySampleClip} busyLabel={t.makingSample} failLabel={t.sampleFailed} />
    ) : (
      <MediaDrop accept={AUDIO_ACCEPT} onFiles={(f) => a.load(f[0])} c={c} hint={hint ?? t.audioHint} make={sampleAudio} />
    );
  return (
    <div className="panel space-y-3">
      <FileRow file={a.file} onChange={a.reset} c={c} />
      {a.busy && <ProgressBar value={a.status?.progress ?? 0.5} label={a.status ? statusText(t, a.status) : t.decoding} />}
      {a.failed && !a.busy && (
        <div className="space-y-2">
          <ErrorText msg={t.decodeFailed} />
          <Button size="sm" variant="primary" onClick={a.viaConverter}>
            {t.useConverter}
          </Button>
          <ConverterNote t={t} />
        </div>
      )}
      {a.err && <ErrorText msg={c.error} />}
      {a.pcm && (
        <>
          <Waveform pcm={a.pcm} selection={selection} onSelect={onSelect} playhead={pl.pos} onSeek={(x) => (pl.playing ? pl.play(x) : pl.setPos(x))} label={t.original} marks={marks} />
          <div className="flex flex-wrap items-center gap-3">
            <PlayButton t={t} playing={pl.playing} onPlay={() => pl.play(pl.pos ?? 0)} onStop={pl.stop} />
            {selection && onSelect && <PlayButton t={t} playing={false} label={t.playSelection} onPlay={() => pl.play(selection[0], selection[1])} onStop={pl.stop} />}
            <span className="text-sm text-text-secondary tabular-nums" dir="ltr">
              {fmtTime(seconds(a.pcm))} · {a.pcm.rate} Hz · {a.pcm.ch.length === 1 ? t.mono : a.pcm.ch.length === 2 ? t.stereo : `${a.pcm.ch.length} ch`}
            </span>
          </div>
          {children}
        </>
      )}
    </div>
  );
}

/* ---------- result ---------- */

export function useOutFormat(initial: OutFormat = "wav16") {
  return useState<OutFormat>(initial);
}

export function FormatSelect({ t, value, onChange, className, formats }: { t: T; value: OutFormat; onChange: (f: OutFormat) => void; className?: string; formats?: OutFormat[] }) {
  return <Select label={t.format} value={value} onChange={(v) => onChange(v as OutFormat)} containerClassName={className ?? "w-52"} options={OUT_FORMATS.filter((f) => !formats || formats.includes(f.value))} />;
}

/** Encode + download with converter status for compressed formats. */
export function useEncoder(t: T) {
  const [status, setStatus] = useState<Status | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const save = useCallback(
    async (pcm: Pcm, f: OutFormat, name: string) => {
      setErr(null);
      setProgress(0);
      try {
        const blob = await encodeAudio(pcm, f, setStatus, (x) => {
          setStatus(null);
          setProgress(x);
        });
        download(blob, `${name}.${extOf(f)}`);
        return blob;
      } catch {
        setErr(t.encodeFailed);
      } finally {
        setStatus(null);
        setProgress(null);
      }
    },
    [t.encodeFailed],
  );
  const busy = progress != null;
  const line = status ? statusText(t, status) : busy ? fmt(t.encoding, { p: Math.round((progress ?? 0) * 100) }) : "";
  return {
    save,
    busy,
    line,
    err,
    progress: status ? status.progress : (progress ?? 0),
  };
}

/**
 * The processed audio: waveform, play, format and Download. `compact` drops the waveform (for tools whose
 * result looks like the source, such as format conversion), leaving one row.
 */
export function AudioResult({ pcm, t, c, name, children, formats, defaultFormat, compact }: { pcm: Pcm; t: T; c: Common; name: string; children?: ReactNode; formats?: OutFormat[]; defaultFormat?: OutFormat; compact?: boolean }) {
  const pl = usePcmPlayer(pcm);
  const [f, setF] = useOutFormat(defaultFormat);
  const enc = useEncoder(t);
  return (
    <div className="panel space-y-3" aria-live="polite">
      <div className="text-sm font-medium text-text-primary">{t.result}</div>
      {!compact && <Waveform pcm={pcm} playhead={pl.pos} onSeek={(x) => (pl.playing ? pl.play(x) : pl.setPos(x))} label={t.result} />}
      <div className="flex flex-wrap items-end gap-3">
        <PlayButton t={t} playing={pl.playing} onPlay={() => pl.play(pl.pos ?? 0)} onStop={pl.stop} />
        <span className="pb-1.5 text-sm text-text-secondary tabular-nums" dir="ltr">
          {fmtTime(seconds(pcm))} · {pcm.rate} Hz · {pcm.ch.length === 1 ? t.mono : pcm.ch.length === 2 ? t.stereo : `${pcm.ch.length} ch`}
        </span>
        {children}
        <div className="ms-auto flex flex-wrap items-end gap-3">
          <FormatSelect t={t} value={f} onChange={setF} formats={formats} />
          <Button variant="primary" className="gap-1.5" isLoading={enc.busy} onClick={() => enc.save(pcm, f, name)}>
            <Download size={15} aria-hidden="true" />
            {c.download}
          </Button>
        </div>
      </div>
      {enc.busy && <ProgressBar value={enc.progress} label={enc.line} />}
      {needsConverter(f) && !enc.busy && <ConverterNote t={t} />}
      <ErrorText msg={enc.err} />
    </div>
  );
}

/* ---------- generic tool shell ---------- */

/**
 * Audio file in, processed audio out. `process` runs live (debounced) when `live`,
 * otherwise on the Apply button. Controls render between the source and the result.
 */
export function AudioTool({
  t,
  c,
  a: external,
  controls,
  process,
  deps,
  live,
  suffix,
  selection,
  onSelect,
  marks,
  sourceExtra,
  resultExtra,
  defaultFormat,
  hint,
  compactResult,
}: {
  t: T;
  c: Common;
  a?: AudioFile;
  controls?: ReactNode;
  process: (p: Pcm, onProgress: (f: number) => void) => Promise<Pcm> | Pcm;
  deps: unknown[];
  live?: boolean;
  suffix: string;
  selection?: [number, number] | null;
  onSelect?: (s: [number, number]) => void;
  marks?: [number, number][];
  sourceExtra?: (p: Pcm) => ReactNode;
  resultExtra?: (out: Pcm, src: Pcm) => ReactNode;
  defaultFormat?: OutFormat;
  hint?: string;
  /** Result without its own waveform: for tools whose output looks like the input. */
  compactResult?: boolean;
}) {
  const own = useAudioFile();
  const a = external ?? own;
  const [out, setOut] = useState<Pcm | null>(null);
  const [busy, setBusy] = useState(false);
  const [prog, setProg] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const proc = useRef(process);
  proc.current = process;
  const run = useCallback(async () => {
    if (!a.pcm) return;
    setBusy(true);
    setErr(null);
    setProg(0);
    await new Promise((r) => setTimeout(r, 0));
    try {
      setOut(await proc.current(a.pcm, setProg));
    } catch (e) {
      setErr(e instanceof Error && e.message && e.message.length < 200 ? e.message : c.error);
    }
    setBusy(false);
  }, [a.pcm, c.error]);
  useEffect(() => {
    if (!live || !a.pcm) return;
    const id = setTimeout(run, 200);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live, a.pcm, run, ...deps]);
  useEffect(() => {
    if (!live) setOut(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [a.pcm]);
  return (
    <div className="space-y-4">
      <AudioSource a={a} t={t} c={c} selection={selection} onSelect={onSelect} marks={marks} hint={hint}>
        {a.pcm && sourceExtra?.(a.pcm)}
      </AudioSource>
      {a.pcm && controls && <div className="panel flex flex-wrap items-end gap-4">{controls}</div>}
      {a.pcm && !live && (
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary" isLoading={busy} onClick={run}>
            {t.apply}
          </Button>
          {busy && prog > 0 && <span className="text-sm text-text-secondary tabular-nums">{Math.round(prog * 100)}%</span>}
        </div>
      )}
      <ErrorText msg={err} />
      {a.pcm && out && frames(out) > 0 && (
        <AudioResult pcm={out} t={t} c={c} name={baseName(a.file!.name) + suffix} defaultFormat={defaultFormat} compact={compactResult}>
          {resultExtra?.(out, a.pcm)}
        </AudioResult>
      )}
    </div>
  );
}

export function PcmStats({ t, pcm, extra }: { t: T; pcm: Pcm; extra?: ReactNode }) {
  return (
    <Stats>
      <Stat label={t.duration} value={<span dir="ltr">{fmtTime(seconds(pcm))}</span>} />
      <Stat label={t.sampleRate} value={`${pcm.rate} Hz`} />
      <Stat label={t.channels} value={pcm.ch.length} />
      {extra}
    </Stats>
  );
}
