"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Camera, Circle, Video } from "@/components/icons";
import { Check, ErrorText, MoreOptions, download, type ToolProps } from "./kit";
import { audioCtx } from "./_media/audio";
import { LevelMeter, RecBar, Stage, TakeList, mediaSupported, supportedTypes, typeLabel, useCountdown, useDevices, useLevel, useRecorder, useTakes } from "./_media/rec";
import { canvasOf, toBlob } from "./_media/video";

const RES: Record<string, [number, number]> = { "480": [640, 480], "720": [1280, 720], "1080": [1920, 1080], "2160": [3840, 2160] };

export default function WebcamRecorder({ t, c }: ToolProps) {
  const [ok, setOk] = useState(true);
  const [types, setTypes] = useState<string[]>([]);
  const [mime, setMime] = useState("");
  const [camId, setCamId] = useState("");
  const [micId, setMicId] = useState("");
  const [useMic, setUseMic] = useState(true);
  const [res, setRes] = useState("720");
  const [mirror, setMirror] = useState(true);
  const [delay, setDelay] = useState("0");
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const cams = useDevices("videoinput");
  const mics = useDevices("audioinput");
  const takes = useTakes();
  const rec = useRecorder(takes.add, "webcam");
  const cd = useCountdown();
  const level = useLevel(stream, audioCtx);

  useEffect(() => {
    setOk(mediaSupported());
    const ty = supportedTypes("video");
    setTypes(ty);
    setMime(ty[0] ?? "");
  }, []);

  const open = useCallback(async () => {
    setErr(null);
    setStream((old) => (old?.getTracks().forEach((tr) => tr.stop()), null));
    const [w, h] = RES[res];
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: w }, height: { ideal: h }, ...(camId ? { deviceId: { exact: camId } } : {}) },
        audio: useMic ? (micId ? { deviceId: { exact: micId } } : true) : false,
      });
      setStream(s);
      void cams.refresh();
      void mics.refresh();
    } catch {
      setErr(t.camDenied);
    }
  }, [res, camId, micId, useMic, cams, mics, t.camDenied]);

  // Re-open with new settings while previewing (not while recording).
  useEffect(() => {
    if (stream && rec.state === "idle") void open();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [res, camId, micId, useMic]);
  useEffect(() => {
    if (video.current) video.current.srcObject = stream;
  }, [stream]);
  useEffect(() => () => stream?.getTracks().forEach((tr) => tr.stop()), [stream]);

  async function record() {
    if (!stream) return;
    await cd.run(+delay);
    rec.start(stream, mime, { video: res === "2160" ? 16e6 : res === "1080" ? 8e6 : 4e6, audio: 128000 });
  }
  async function snap() {
    const el = video.current;
    if (!el) return;
    const cv = canvasOf(el.videoWidth, el.videoHeight);
    const x = cv.getContext("2d")!;
    if (mirror) {
      x.translate(cv.width, 0);
      x.scale(-1, 1);
    }
    x.drawImage(el, 0, 0);
    download(await toBlob(cv, "image/jpeg", 0.92), `photo-${Date.now()}.jpg`);
  }
  const s = stream?.getVideoTracks()[0]?.getSettings();
  const busy = rec.state !== "idle";
  if (!ok) return <p className="panel text-sm text-text-secondary">{t.unsupported}</p>;
  return (
    <div className="space-y-4">
      <div className="panel space-y-4">
        {stream ? (
          <>
            <div className="relative mx-auto w-fit max-w-full">
              <video ref={video} muted autoPlay playsInline className="block max-h-[60vh] max-w-full rounded-xl border border-border bg-black" style={mirror ? { transform: "scaleX(-1)" } : undefined} aria-label={t.preview} />
              {cd.n > 0 && (
                <span className="absolute inset-0 grid place-items-center text-7xl font-semibold text-white drop-shadow" aria-live="assertive">
                  {cd.n}
                </span>
              )}
            </div>
            {useMic && <LevelMeter level={level} label={t.micLevel} />}
            {rec.state === "idle" ? (
              <div className="flex flex-wrap items-center justify-center gap-3">
                <Button size="lg" variant="primary" className="gap-2" onClick={record} disabled={!mime || cd.n > 0}>
                  <Circle size={14} className="fill-current" aria-hidden="true" />
                  {t.startRec}
                </Button>
                <Button size="lg" variant="secondary" className="gap-2" onClick={snap}>
                  <Camera size={17} aria-hidden="true" />
                  {t.photo}
                </Button>
              </div>
            ) : (
              <RecBar rec={rec} t={t} />
            )}
            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2">
              <Check label={t.mirror} v={mirror} set={setMirror} />
              {s?.width && (
                <span className="text-xs text-text-tertiary tabular-nums" dir="ltr">
                  {s.width}×{s.height}
                  {s.frameRate ? ` · ${Math.round(s.frameRate)} fps` : ""}
                </span>
              )}
            </div>
            {mirror && <p className="text-center text-xs text-text-tertiary">{t.mirrorNote}</p>}
          </>
        ) : (
          <Stage icon={<Camera size={26} />}>
            <Button size="lg" variant="primary" className="gap-2" onClick={open}>
              <Video size={17} aria-hidden="true" />
              {t.openCamera}
            </Button>
            <Check label={t.microphone} v={useMic} set={setUseMic} />
          </Stage>
        )}
        <ErrorText msg={err} />
        <MoreOptions c={c}>
          <Select
            label={t.camera}
            value={camId}
            onChange={setCamId}
            containerClassName="w-60"
            disabled={busy}
            options={[{ value: "", label: t.defaultDevice }, ...cams.list.map((d, i) => ({ value: d.deviceId, label: d.label || `${t.camera} ${i + 1}` }))]}
          />
          {stream && <Check label={t.microphone} v={useMic} set={setUseMic} disabled={busy} />}
          {useMic && (
            <Select
              label={t.micDevice}
              value={micId}
              onChange={setMicId}
              containerClassName="w-60"
              disabled={busy}
              options={[{ value: "", label: t.defaultDevice }, ...mics.list.map((d, i) => ({ value: d.deviceId, label: d.label || `${t.microphone} ${i + 1}` }))]}
            />
          )}
          <Select label={t.resolution} value={res} onChange={setRes} containerClassName="w-32" disabled={busy} options={Object.keys(RES).map((x) => ({ value: x, label: x === "2160" ? "4K" : `${x}p` }))} />
          <Select label={t.format} value={mime} onChange={setMime} containerClassName="w-64" disabled={busy} options={types.map((m) => ({ value: m, label: typeLabel(m) }))} />
          <Select label={t.countdown} value={delay} onChange={setDelay} containerClassName="w-32" disabled={busy} options={["0", "3", "5", "10"].map((x) => ({ value: x, label: x === "0" ? t.none : `${x} s` }))} />
        </MoreOptions>
      </div>
      <TakeList takes={takes.takes} remove={takes.remove} c={c} t={t} kind="video" />
    </div>
  );
}
