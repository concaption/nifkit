"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Circle, Monitor } from "@/components/icons";
import { Check, ErrorText, MoreOptions, Presets, usePresets, type ToolProps } from "./kit";
import { audioCtx } from "./_media/audio";
import { LevelMeter, RecBar, Stage, TakeList, mediaSupported, supportedTypes, typeLabel, useCountdown, useDevices, useLevel, useRecorder, useTakes } from "./_media/rec";

export default function ScreenRecorder({ t, c }: ToolProps) {
  const [ok, setOk] = useState(true);
  const [types, setTypes] = useState<string[]>([]);
  const [mime, setMime] = useState("");
  const [sysAudio, setSysAudio] = useState(true);
  const [mic, setMic] = useState(false);
  const [micId, setMicId] = useState("");
  const [fps, setFps] = useState("30");
  const [quality, setQuality] = useState("5000000");
  const [delay, setDelay] = useState("3");
  const presets = usePresets(
    [
      { id: "tutorial", label: t.pTutorial, hint: t.pTutorialHint, values: { sysAudio: true, mic: true, fps: "30", quality: "5000000" } },
      { id: "bug-report", label: t.pBug, hint: t.pBugHint, values: { sysAudio: false, mic: false, fps: "15", quality: "2500000" } },
      { id: "meeting", label: t.pMeeting, hint: t.pMeetingHint, values: { sysAudio: true, mic: true, fps: "15", quality: "2500000" } },
      { id: "smooth", label: t.pSmooth, hint: t.pSmoothHint, values: { sysAudio: true, mic: false, fps: "60", quality: "10000000" } },
    ],
    { sysAudio: [sysAudio, setSysAudio], mic: [mic, setMic], fps: [fps, setFps], quality: [quality, setQuality] },
  );
  const [err, setErr] = useState<string | null>(null);
  const [live, setLive] = useState<MediaStream | null>(null);
  const [micStream, setMicStream] = useState<MediaStream | null>(null);
  const preview = useRef<HTMLVideoElement>(null);
  const cleanup = useRef<() => void>(() => {});
  const mics = useDevices("audioinput");
  const takes = useTakes();
  const rec = useRecorder(takes.add, "screen");
  const cd = useCountdown();
  const level = useLevel(micStream, audioCtx);

  useEffect(() => {
    const has = mediaSupported() && !!navigator.mediaDevices.getDisplayMedia;
    setOk(has);
    const ty = supportedTypes("video");
    setTypes(ty);
    setMime(ty[0] ?? "");
  }, []);
  useEffect(() => {
    if (preview.current) preview.current.srcObject = live;
  }, [live]);
  useEffect(() => () => cleanup.current(), []);

  async function start() {
    setErr(null);
    let display: MediaStream;
    try {
      display = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: +fps },
        audio: sysAudio,
      });
    } catch {
      return setErr(t.shareDenied);
    }
    let mstream: MediaStream | null = null;
    if (mic) {
      try {
        mstream = await navigator.mediaDevices.getUserMedia({
          audio: micId ? { deviceId: { exact: micId } } : true,
        });
        void mics.refresh();
      } catch {
        setErr(t.micDenied);
      }
    }
    // Mix system audio and microphone into one track (MediaRecorder records one audio track).
    const tracks: MediaStreamTrack[] = [...display.getVideoTracks()];
    const audioIn = [display, mstream].filter((s): s is MediaStream => !!s && s.getAudioTracks().length > 0);
    let mixCleanup = () => {};
    if (audioIn.length === 1) tracks.push(audioIn[0].getAudioTracks()[0]);
    else if (audioIn.length > 1) {
      const ctx = audioCtx();
      const dest = ctx.createMediaStreamDestination();
      const nodes = audioIn.map((s) => {
        const n = ctx.createMediaStreamSource(s);
        n.connect(dest);
        return n;
      });
      tracks.push(dest.stream.getAudioTracks()[0]);
      mixCleanup = () => nodes.forEach((n) => n.disconnect());
    }
    const stream = new MediaStream(tracks);
    const stopAll = () => {
      mixCleanup();
      [display, mstream].forEach((s) => s?.getTracks().forEach((tr) => tr.stop()));
      setLive(null);
      setMicStream(null);
    };
    cleanup.current = stopAll;
    setLive(display);
    setMicStream(mstream);
    // Stopping the share from the browser's own bar ends the recording too.
    display.getVideoTracks()[0].addEventListener("ended", () => rec.stop());
    await cd.run(+delay);
    if (display.getVideoTracks()[0].readyState === "ended") return stopAll();
    rec.start(stream, mime, { video: +quality, audio: 128000 }, stopAll);
  }

  if (!ok) return <p className="panel text-sm text-text-secondary">{t.unsupported}</p>;
  const busy = rec.state !== "idle" || cd.n > 0;
  const toggles = (
    <div className="flex flex-wrap items-end justify-center gap-x-5 gap-y-3">
      <Check label={t.systemAudio} v={sysAudio} set={setSysAudio} disabled={busy} />
      <Check label={t.microphone} v={mic} set={setMic} disabled={busy} />
      {mic && (
        <Select
          label={t.micDevice}
          value={micId}
          onChange={setMicId}
          containerClassName="w-60 text-start"
          disabled={busy}
          options={[
            { value: "", label: t.defaultDevice },
            ...mics.list.map((d, i) => ({
              value: d.deviceId,
              label: d.label || `${t.microphone} ${i + 1}`,
            })),
          ]}
        />
      )}
    </div>
  );
  return (
    <div className="space-y-4">
      {!busy && <Presets ctl={presets} c={c} />}
      <div className="panel space-y-4">
        {rec.state === "idle" && !live ? (
          <Stage icon={<Monitor size={26} />} countdown={cd.n}>
            <Button variant="primary" size="lg" className="gap-2" onClick={start} disabled={!mime || cd.n > 0}>
              <Circle size={14} className="fill-current" aria-hidden="true" />
              {t.startRec}
            </Button>
            {toggles}
          </Stage>
        ) : (
          <div className="space-y-3">
            {live && <video ref={preview} muted autoPlay playsInline className="mx-auto block max-h-[45vh] max-w-full rounded-xl border border-border bg-black" aria-label={t.preview} />}
            {cd.n > 0 ? (
              <p className="text-center text-3xl font-semibold tabular-nums text-brand-primary" aria-live="assertive">
                {cd.n}
              </p>
            ) : (
              <RecBar rec={rec} t={t} />
            )}
          </div>
        )}
        <MoreOptions c={c}>
            <Select label={t.format} value={mime} onChange={setMime} containerClassName="w-64" options={types.map((m) => ({ value: m, label: typeLabel(m) }))} disabled={busy} />
            <Select
              label={t.frameRate}
              value={fps}
              onChange={setFps}
              containerClassName="w-32"
              options={["15", "30", "60"].map((x) => ({
                value: x,
                label: `${x} fps`,
              }))}
              disabled={busy}
            />
            <Select
              label={t.quality}
              value={quality}
              onChange={setQuality}
              containerClassName="w-44"
              disabled={busy}
              options={[
                { value: "2500000", label: t.qSmall },
                { value: "5000000", label: t.qStandard },
                { value: "10000000", label: t.qHigh },
              ]}
            />
            <Select
              label={t.countdown}
              value={delay}
              onChange={setDelay}
              containerClassName="w-32"
              disabled={busy}
              options={["0", "3", "5", "10"].map((x) => ({
                value: x,
                label: x === "0" ? t.none : `${x} s`,
              }))}
            />
        </MoreOptions>
        {micStream && <LevelMeter level={level} label={t.micLevel} />}
        <p className="text-xs text-text-tertiary">{t.audioNote}</p>
        <ErrorText msg={err} />
      </div>
      <TakeList takes={takes.takes} remove={takes.remove} c={c} t={t} kind="video" />
    </div>
  );
}
