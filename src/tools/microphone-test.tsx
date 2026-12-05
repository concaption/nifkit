"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Mic, Play, StopCircle } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Check, Controls, ErrorText, Panel, Stat, Stats, fmt, type ToolProps } from "./kit";
import { hasMedia, mediaErrorKey, stopStream, useDevices } from "./_media-device/devices";

const FLOOR = -60;
const toDb = (x: number) => (x > 0 ? 20 * Math.log10(x) : -Infinity);
const pct = (db: number) => Math.max(0, Math.min(100, ((db - FLOOR) / -FLOOR) * 100));
const showDb = (db: number) => (isFinite(db) && db > -100 ? `${db.toFixed(1)} dBFS` : "-∞");

export default function MicrophoneTest({ t }: ToolProps) {
  const mics = useDevices("audioinput");
  const [device, setDevice] = useState("");
  const [ec, setEc] = useState(false);
  const [ns, setNs] = useState(false);
  const [agc, setAgc] = useState(false);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [level, setLevel] = useState({ peak: -Infinity, rms: -Infinity, hold: -Infinity, max: -Infinity, clips: 0 });
  const [settings, setSettings] = useState<MediaTrackSettings | null>(null);
  const [rec, setRec] = useState<"idle" | "rec" | "done">("idle");
  const [recLeft, setRecLeft] = useState(0);
  const [clip, setClip] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const scope = useRef<HTMLCanvasElement>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);

  const start = useCallback(async () => {
    if (!hasMedia()) return setErr(t.errUnsupported);
    setErr("");
    stopStream(stream);
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        audio: { deviceId: device ? { exact: device } : undefined, echoCancellation: ec, noiseSuppression: ns, autoGainControl: agc },
      });
      setStream(s);
      setSettings(s.getAudioTracks()[0].getSettings());
      mics.refresh();
      if (!device) setDevice(s.getAudioTracks()[0].getSettings().deviceId ?? "");
    } catch (e) {
      setErr(t[mediaErrorKey(e)]);
      setStream(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [device, ec, ns, agc, t]);

  useEffect(() => {
    if (stream) start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [device, ec, ns, agc]);

  const stop = () => {
    stopStream(stream);
    setStream(null);
  };
  useEffect(() => () => stopStream(stream), [stream]);

  // Meter and oscilloscope from an AnalyserNode.
  useEffect(() => {
    if (!stream) return;
    const ctx = new AudioContext();
    ctxRef.current = ctx;
    const src = ctx.createMediaStreamSource(stream);
    const an = ctx.createAnalyser();
    an.fftSize = 2048;
    src.connect(an);
    const buf = new Float32Array(an.fftSize);
    let raf = 0;
    let hold = -Infinity,
      holdAt = 0,
      max = -Infinity,
      clips = 0,
      last = 0;
    const draw = (now: number) => {
      an.getFloatTimeDomainData(buf);
      let pk = 0,
        sum = 0;
      for (let i = 0; i < buf.length; i++) {
        const a = Math.abs(buf[i]);
        if (a > pk) pk = a;
        sum += buf[i] * buf[i];
      }
      const p = toDb(pk),
        r = toDb(Math.sqrt(sum / buf.length));
      if (p > hold || now - holdAt > 1500) {
        hold = p;
        holdAt = now;
      }
      if (p > max) max = p;
      if (pk >= 0.999) clips++;
      if (now - last > 50) {
        last = now;
        setLevel({ peak: p, rms: r, hold, max, clips });
      }
      const cv = scope.current;
      if (cv) {
        const w = cv.clientWidth,
          h = cv.clientHeight,
          dpr = window.devicePixelRatio || 1;
        if (cv.width !== Math.round(w * dpr)) {
          cv.width = Math.round(w * dpr);
          cv.height = Math.round(h * dpr);
        }
        const g = cv.getContext("2d")!;
        g.setTransform(dpr, 0, 0, dpr, 0, 0);
        g.clearRect(0, 0, w, h);
        const color = getComputedStyle(cv).color;
        g.strokeStyle = color;
        g.globalAlpha = 0.25;
        g.beginPath();
        g.moveTo(0, h / 2);
        g.lineTo(w, h / 2);
        g.stroke();
        g.globalAlpha = 1;
        g.lineWidth = 1.5;
        g.beginPath();
        for (let x = 0; x < w; x++) {
          const v = buf[Math.floor((x / w) * buf.length)];
          const y = h / 2 - v * (h / 2 - 2);
          if (x) g.lineTo(x, y);
          else g.moveTo(x, y);
        }
        g.stroke();
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      ctx.close().catch(() => undefined);
    };
  }, [stream]);

  const record = () => {
    if (!stream || typeof MediaRecorder === "undefined") return setErr(t.noRecorder);
    const chunks: Blob[] = [];
    const r = new MediaRecorder(stream);
    recorder.current = r;
    r.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    r.onstop = () => {
      setClip((old) => {
        if (old) URL.revokeObjectURL(old);
        return URL.createObjectURL(new Blob(chunks, { type: r.mimeType || "audio/webm" }));
      });
      setRec("done");
    };
    r.start();
    setRec("rec");
    let left = 5;
    setRecLeft(left);
    const id = setInterval(() => {
      left--;
      setRecLeft(left);
      if (left <= 0) {
        clearInterval(id);
        if (r.state === "recording") r.stop();
      }
    }, 1000);
  };
  useEffect(() => () => void (clip && URL.revokeObjectURL(clip)), [clip]);

  const heard = level.peak > -50;
  const verdict = !stream ? "" : level.clips > 0 && level.peak > -1 ? t.vClip : heard ? (level.rms > -12 ? t.vLoud : t.vGood) : t.vSilent;
  return (
    <div className="space-y-4">
      <Controls>
        <Select label={t.mic} value={device} onChange={setDevice} containerClassName="w-64" placeholder={t.defaultMic} options={mics.list.map((d, i) => ({ value: d.deviceId, label: d.label || fmt(t.micN, { n: i + 1 }) }))} />
        <Check label={t.ec} v={ec} set={setEc} />
        <Check label={t.ns} v={ns} set={setNs} />
        <Check label={t.agc} v={agc} set={setAgc} />
        {stream ? (
          <Button variant="secondary" className="gap-1.5" onClick={stop}>
            <StopCircle size={15} aria-hidden="true" />
            {t.stop}
          </Button>
        ) : (
          <Button variant="primary" className="gap-1.5" onClick={start}>
            <Mic size={15} aria-hidden="true" />
            {t.start}
          </Button>
        )}
      </Controls>
      <ErrorText msg={err} />
      <Panel className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <p className={cn("text-sm font-medium", heard ? "text-semantic-success" : "text-text-secondary")} aria-live="polite">
            {stream ? verdict : t.idle}
          </p>
          {stream && (
            <span className="text-xs text-text-tertiary tabular-nums" dir="ltr">
              {settings?.sampleRate ? `${settings.sampleRate} Hz` : ""} {settings?.channelCount ? `· ${settings.channelCount} ch` : ""}
            </span>
          )}
        </div>
        {/* Level meter: RMS bar, peak bar on top, and a peak-hold tick. */}
        <div className="space-y-1.5" dir="ltr">
          <div
            className="relative h-6 overflow-hidden rounded-lg bg-surface-section"
            role="meter"
            aria-label={t.level}
            aria-valuemin={FLOOR}
            aria-valuemax={0}
            aria-valuenow={isFinite(level.peak) ? Math.round(level.peak) : FLOOR}
          >
            <div className="absolute inset-y-0 start-0 bg-semantic-success/35 transition-[width] duration-75" style={{ width: `${pct(level.peak)}%` }} />
            <div className={cn("absolute inset-y-0 start-0 transition-[width] duration-75", level.rms > -6 ? "bg-semantic-error" : level.rms > -18 ? "bg-semantic-warning" : "bg-semantic-success")} style={{ width: `${pct(level.rms)}%` }} />
            <div className="absolute inset-y-0 w-0.5 bg-text-primary" style={{ insetInlineStart: `${pct(level.hold)}%` }} />
          </div>
          <div className="flex justify-between text-[11px] text-text-tertiary tabular-nums">
            {[-60, -48, -36, -24, -12, 0].map((d) => (
              <span key={d}>{d}</span>
            ))}
          </div>
        </div>
        <canvas ref={scope} className="block h-28 w-full rounded-xl border border-border bg-surface-section text-brand-primary" aria-hidden="true" />
      </Panel>
      {stream && (
        <Stats>
          <Stat label={t.peak} value={<span dir="ltr">{showDb(level.peak)}</span>} />
          <Stat label={t.rms} value={<span dir="ltr">{showDb(level.rms)}</span>} />
          <Stat label={t.loudest} value={<span dir="ltr">{showDb(level.max)}</span>} />
          <Stat label={t.clipping} value={level.clips ? fmt(t.clipCount, { n: level.clips }) : t.none} />
        </Stats>
      )}
      <Panel className="flex flex-wrap items-center gap-3">
        <Button variant="secondary" className="gap-1.5" onClick={record} disabled={!stream || rec === "rec"}>
          <Mic size={15} aria-hidden="true" />
          {rec === "rec" ? fmt(t.recording, { s: recLeft }) : t.record5}
        </Button>
        {clip && rec === "done" && (
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <Play size={15} className="shrink-0 text-text-tertiary" aria-hidden="true" />
            <audio src={clip} controls className="h-10 w-full max-w-md" aria-label={t.playback} />
          </div>
        )}
        <p className="w-full text-xs text-text-tertiary">{t.recordHint}</p>
      </Panel>
      <p className="text-xs text-text-tertiary">{t.privacy}</p>
    </div>
  );
}
