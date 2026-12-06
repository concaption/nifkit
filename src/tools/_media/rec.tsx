"use client";
// MediaRecorder helpers for the screen, webcam and voice recorders.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Download, Pause, Play, StopCircle, Trash2 } from "@/components/icons";
import { download, formatBytes, type Common } from "../kit";
import { fmtTime } from "./audio";

type T = Record<string, string>;

const VIDEO_TYPES = ['video/mp4;codecs="avc1.42E01E,mp4a.40.2"', "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
const AUDIO_TYPES = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus", "audio/webm"];

export function supportedTypes(kind: "video" | "audio") {
  if (typeof MediaRecorder === "undefined") return [];
  return (kind === "video" ? VIDEO_TYPES : AUDIO_TYPES).filter((m) => MediaRecorder.isTypeSupported(m));
}

export function typeLabel(m: string) {
  const base = m.split(";")[0];
  const codec = /codecs="?([^"]+)"?/.exec(m)?.[1];
  const name = base.endsWith("mp4") ? (base.startsWith("audio") ? "M4A" : "MP4") : base.endsWith("ogg") ? "Ogg" : "WebM";
  if (!codec) return name;
  const nice = codec
    .split(",")
    .map((c) => (c.startsWith("avc1") ? "H.264" : c.startsWith("mp4a") ? "AAC" : c.toUpperCase().replace("OPUS", "Opus")))
    .join(" + ");
  return `${name} (${nice})`;
}

export const extFor = (m: string) => (m.includes("mp4") ? (m.startsWith("audio") ? "m4a" : "mp4") : m.includes("ogg") ? "ogg" : "webm");

export function mediaSupported() {
  return typeof window !== "undefined" && typeof MediaRecorder !== "undefined" && !!navigator.mediaDevices;
}

export type Take = {
  id: number;
  blob: Blob;
  url: string;
  name: string;
  dur: number;
};
let takeId = 1;

/** Record a stream; tracks elapsed time (excluding pauses). */
export function useRecorder(onDone: (t: Take) => void, prefix: string) {
  const rec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const [state, setState] = useState<"idle" | "recording" | "paused">("idle");
  const [elapsed, setElapsed] = useState(0);
  const acc = useRef(0);
  const since = useRef(0);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    if (state !== "recording") return;
    const id = setInterval(() => setElapsed(acc.current + (performance.now() - since.current) / 1000), 200);
    return () => clearInterval(id);
  }, [state]);
  const start = useCallback(
    (stream: MediaStream, mime: string, bits?: { video?: number; audio?: number }, onStop?: () => void) => {
      chunks.current = [];
      const r = new MediaRecorder(stream, {
        mimeType: mime,
        videoBitsPerSecond: bits?.video,
        audioBitsPerSecond: bits?.audio,
      });
      r.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
      r.onstop = () => {
        const dur = acc.current + (since.current ? (performance.now() - since.current) / 1000 : 0);
        const type = (r.mimeType || mime).split(";")[0];
        const blob = new Blob(chunks.current, { type });
        const d = new Date();
        const p = (n: number) => String(n).padStart(2, "0");
        const name = `${prefix}-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.${extFor(type)}`;
        setState("idle");
        since.current = 0;
        onStop?.();
        if (blob.size)
          done.current({
            id: takeId++,
            blob,
            url: URL.createObjectURL(blob),
            name,
            dur,
          });
      };
      acc.current = 0;
      since.current = performance.now();
      setElapsed(0);
      r.start(1000);
      rec.current = r;
      setState("recording");
    },
    [prefix],
  );
  const pause = useCallback(() => {
    const r = rec.current;
    if (r?.state !== "recording") return;
    r.pause();
    acc.current += (performance.now() - since.current) / 1000;
    since.current = 0;
    setState("paused");
  }, []);
  const resume = useCallback(() => {
    const r = rec.current;
    if (r?.state !== "paused") return;
    r.resume();
    since.current = performance.now();
    setState("recording");
  }, []);
  const stop = useCallback(() => {
    const r = rec.current;
    if (r && r.state !== "inactive") {
      if (r.state === "recording") acc.current += (performance.now() - since.current) / 1000;
      since.current = 0;
      r.stop();
    }
    rec.current = null;
  }, []);
  useEffect(() => () => stop(), [stop]);
  return { state, elapsed, start, pause, resume, stop };
}

export function useTakes() {
  const [takes, setTakes] = useState<Take[]>([]);
  const ref = useRef(takes);
  ref.current = takes;
  useEffect(() => () => ref.current.forEach((x) => URL.revokeObjectURL(x.url)), []);
  const add = useCallback((tk: Take) => setTakes((l) => [tk, ...l]), []);
  const remove = useCallback((id: number) => setTakes((l) => l.filter((x) => (x.id === id ? (URL.revokeObjectURL(x.url), false) : true))), []);
  return { takes, add, remove };
}

export function Elapsed({ s, state, t }: { s: number; state: string; t: T }) {
  return (
    <span className="inline-flex items-center gap-2 text-sm tabular-nums text-text-primary" dir="ltr">
      {state === "recording" && <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-semantic-error" aria-hidden="true" />}
      {fmtTime(s, 0)}
      {state === "paused" && <span className="text-text-tertiary">{t.paused}</span>}
    </span>
  );
}

export function TakeList({ takes, remove, c, t, kind }: { takes: Take[]; remove: (id: number) => void; c: Common; t: T; kind: "video" | "audio" }) {
  if (!takes.length) return null;
  return (
    <div className="space-y-3">
      <div className="text-sm font-medium text-text-primary">{t.recordings}</div>
      {takes.map((tk) => (
        <div key={tk.id} className="panel space-y-2">
          {kind === "video" ? <video src={tk.url} controls playsInline className="mx-auto block max-h-[50vh] max-w-full rounded-xl border border-border bg-black" /> : <audio src={tk.url} controls className="w-full" />}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="min-w-0 break-all text-sm text-text-secondary tabular-nums" dir="ltr">
              {tk.name} · {fmtTime(tk.dur, 0)} · {formatBytes(tk.blob.size)}
            </span>
            <span className="flex items-center gap-1.5">
              <IconButton label={c.remove} variant="danger" onClick={() => remove(tk.id)}>
                <Trash2 size={15} />
              </IconButton>
              <Button size="sm" variant="primary" className="gap-1.5" onClick={() => download(tk.blob, tk.name)}>
                <Download size={14} aria-hidden="true" />
                {c.download}
              </Button>
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}

/** List input devices of a kind (labels appear after permission is granted). */
export function useDevices(kind: MediaDeviceKind) {
  const [list, setList] = useState<MediaDeviceInfo[]>([]);
  const refresh = useCallback(async () => {
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      setList(all.filter((d) => d.kind === kind && d.deviceId));
    } catch {
      setList([]);
    }
  }, [kind]);
  useEffect(() => {
    if (!navigator.mediaDevices) return;
    void refresh();
    navigator.mediaDevices.addEventListener?.("devicechange", refresh);
    return () => navigator.mediaDevices.removeEventListener?.("devicechange", refresh);
  }, [refresh]);
  return { list, refresh };
}

/** Countdown before recording; resolves when done. */
export function useCountdown() {
  const [n, setN] = useState(0);
  const run = useCallback(
    (secs: number) =>
      new Promise<void>((res) => {
        if (!secs) return res();
        setN(secs);
        let k = secs;
        const id = setInterval(() => {
          k--;
          setN(k);
          if (k <= 0) {
            clearInterval(id);
            res();
          }
        }, 1000);
      }),
    [],
  );
  return { n, run };
}

/** Live input level (0..1) of a stream, for meters. */
export function useLevel(stream: MediaStream | null, ctxGetter: () => AudioContext) {
  const [level, setLevel] = useState(0);
  useEffect(() => {
    if (!stream || !stream.getAudioTracks().length) return setLevel(0);
    const ctx = ctxGetter();
    const src = ctx.createMediaStreamSource(stream);
    const an = ctx.createAnalyser();
    an.fftSize = 1024;
    src.connect(an);
    const buf = new Float32Array(an.fftSize);
    let raf = 0;
    const tick = () => {
      an.getFloatTimeDomainData(buf);
      let m = 0;
      for (let i = 0; i < buf.length; i++) m = Math.max(m, Math.abs(buf[i]));
      setLevel(m);
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => {
      cancelAnimationFrame(raf);
      src.disconnect();
    };
  }, [stream, ctxGetter]);
  return level;
}

export function LevelMeter({ level, label }: { level: number; label: string }) {
  const db = level > 0 ? 20 * Math.log10(level) : -60;
  const pct = Math.max(0, Math.min(100, ((db + 60) / 60) * 100));
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-surface-section" role="meter" aria-label={label} aria-valuemin={-60} aria-valuemax={0} aria-valuenow={Math.round(db)} dir="ltr">
      <div className={`h-full rounded-full transition-[width] duration-75 ${db > -3 ? "bg-semantic-error" : db > -12 ? "bg-semantic-warning" : "bg-semantic-success"}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

/**
 * The idle "stage" of a recorder: a calm box with the recorder's icon, its one big start button and the
 * couple of switches people actually change. During a countdown it shows the number instead.
 */
export function Stage({ icon, countdown, children }: { icon: ReactNode; countdown?: number; children: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-4 rounded-2xl border border-border bg-surface-section px-4 py-8 text-center sm:py-10">
      {countdown ? (
        <span className="grid h-16 w-16 place-items-center rounded-full bg-brand-primary text-3xl font-semibold tabular-nums text-brand-on-primary" aria-live="assertive">
          {countdown}
        </span>
      ) : (
        <span className="grid h-14 w-14 place-items-center rounded-2xl bg-brand-primary-light text-brand-primary" aria-hidden="true">
          {icon}
        </span>
      )}
      {children}
    </div>
  );
}

/** Stop, pause/resume and the elapsed time while a recording runs. */
export function RecBar({ rec, t }: { rec: { state: string; elapsed: number; stop: () => void; pause: () => void; resume: () => void }; t: T }) {
  return (
    <div className="flex flex-wrap items-center justify-center gap-3">
      <Button variant="danger" size="lg" className="gap-1.5" onClick={rec.stop}>
        <StopCircle size={17} aria-hidden="true" />
        {t.stopRec}
      </Button>
      <Button variant="secondary" size="lg" className="gap-1.5" onClick={rec.state === "paused" ? rec.resume : rec.pause}>
        {rec.state === "paused" ? <Play size={17} aria-hidden="true" /> : <Pause size={17} aria-hidden="true" />}
        {rec.state === "paused" ? t.resume : t.pause}
      </Button>
      <Elapsed s={rec.elapsed} state={rec.state} t={t} />
    </div>
  );
}
