"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Camera, Download, StopCircle, Video } from "@/components/icons";
import { Check, Controls, ErrorText, Panel, Stat, Stats, download, fmt, type ToolProps } from "./kit";
import { hasMedia, mediaErrorKey, stopStream, useDevices } from "./_media-device/devices";

type Res = "auto" | "480" | "720" | "1080" | "1440" | "2160";
const RES: Record<Exclude<Res, "auto">, [number, number]> = { "480": [640, 480], "720": [1280, 720], "1080": [1920, 1080], "1440": [2560, 1440], "2160": [3840, 2160] };

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
const ratio = (w: number, h: number) => {
  if (!w || !h) return "-";
  const g = gcd(w, h);
  const r = `${w / g}:${h / g}`;
  return r.length > 7 ? (w / h).toFixed(2) + ":1" : r;
};

type Info = { w: number; h: number; fps: number | null; label: string; facing: string; maxW: number; maxH: number; maxFps: number };

export default function WebcamTest({ t }: ToolProps) {
  const cams = useDevices("videoinput");
  const [device, setDevice] = useState("");
  const [res, setRes] = useState<Res>("auto");
  const [mirror, setMirror] = useState(true);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [info, setInfo] = useState<Info | null>(null);
  const [fps, setFps] = useState<number | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const video = useRef<HTMLVideoElement>(null);

  const start = useCallback(async () => {
    if (!hasMedia()) return setErr(t.errUnsupported);
    setBusy(true);
    setErr("");
    stopStream(stream);
    const v: MediaTrackConstraints = {};
    if (device) v.deviceId = { exact: device };
    if (res !== "auto") {
      v.width = { ideal: RES[res][0] };
      v.height = { ideal: RES[res][1] };
    }
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: Object.keys(v).length ? v : true, audio: false });
      setStream(s);
      cams.refresh();
      const track = s.getVideoTracks()[0];
      if (!device) setDevice(track.getSettings().deviceId ?? "");
    } catch (e) {
      setErr(t[mediaErrorKey(e)]);
      setStream(null);
    }
    setBusy(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [device, res, t]);

  const stop = () => {
    stopStream(stream);
    setStream(null);
    setInfo(null);
    setFps(null);
  };

  // Restart with the new camera or resolution while running.
  useEffect(() => {
    if (stream) start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [device, res]);

  useEffect(() => () => stopStream(stream), [stream]);

  // Attach the stream and read the settings the camera actually agreed to.
  useEffect(() => {
    const el = video.current;
    if (!el || !stream) return;
    el.srcObject = stream;
    const track = stream.getVideoTracks()[0];
    const read = () => {
      const st = track.getSettings();
      const caps = (track.getCapabilities?.() ?? {}) as MediaTrackCapabilities;
      setInfo({
        w: el.videoWidth || st.width || 0,
        h: el.videoHeight || st.height || 0,
        fps: st.frameRate ?? null,
        label: track.label,
        facing: st.facingMode ?? "",
        maxW: caps.width?.max ?? 0,
        maxH: caps.height?.max ?? 0,
        maxFps: caps.frameRate?.max ?? 0,
      });
    };
    el.onloadedmetadata = () => {
      el.play().catch(() => undefined);
      read();
    };
    el.onresize = read;
    // Measured frame rate: count decoded frames over each second.
    let frames = 0;
    let t0 = performance.now();
    let raf = 0;
    let vfc = 0;
    const tick = () => {
      frames++;
      const now = performance.now();
      if (now - t0 >= 1000) {
        setFps((frames * 1000) / (now - t0));
        frames = 0;
        t0 = now;
      }
    };
    const anyEl = el as HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number; cancelVideoFrameCallback?: (h: number) => void };
    if (anyEl.requestVideoFrameCallback) {
      const loop = () => {
        tick();
        vfc = anyEl.requestVideoFrameCallback!(loop);
      };
      vfc = anyEl.requestVideoFrameCallback(loop);
    } else {
      // Fallback: count changes of currentTime (less exact).
      let last = -1;
      const loop = () => {
        if (el.currentTime !== last) {
          last = el.currentTime;
          tick();
        }
        raf = requestAnimationFrame(loop);
      };
      raf = requestAnimationFrame(loop);
    }
    return () => {
      cancelAnimationFrame(raf);
      if (vfc && anyEl.cancelVideoFrameCallback) anyEl.cancelVideoFrameCallback(vfc);
    };
  }, [stream]);

  const snapshot = () => {
    const el = video.current;
    if (!el || !el.videoWidth) return;
    const cv = document.createElement("canvas");
    cv.width = el.videoWidth;
    cv.height = el.videoHeight;
    const g = cv.getContext("2d")!;
    if (mirror) {
      g.translate(cv.width, 0);
      g.scale(-1, 1);
    }
    g.drawImage(el, 0, 0);
    cv.toBlob((b) => b && download(b, `webcam-test-${el.videoWidth}x${el.videoHeight}.png`), "image/png");
  };

  const mp = info ? ((info.w * info.h) / 1e6).toFixed(1) : "";
  return (
    <div className="space-y-4">
      <Controls>
        <Select
          label={t.camera}
          value={device}
          onChange={setDevice}
          containerClassName="w-64"
          placeholder={t.defaultCamera}
          options={cams.list.map((d, i) => ({ value: d.deviceId, label: d.label || fmt(t.cameraN, { n: i + 1 }) }))}
        />
        <Select
          label={t.resolution}
          value={res}
          onChange={(v) => setRes(v as Res)}
          containerClassName="w-44"
          options={[{ value: "auto", label: t.auto }, ...Object.keys(RES).map((k) => ({ value: k, label: k === "2160" ? "4K (2160p)" : `${k}p` }))]}
        />
        <Check label={t.mirror} v={mirror} set={setMirror} />
        {stream ? (
          <Button variant="secondary" className="gap-1.5" onClick={stop}>
            <StopCircle size={15} aria-hidden="true" />
            {t.stop}
          </Button>
        ) : (
          <Button variant="primary" className="gap-1.5" onClick={start} isLoading={busy}>
            <Video size={15} aria-hidden="true" />
            {t.start}
          </Button>
        )}
      </Controls>
      <ErrorText msg={err} />
      <Panel className="p-2 sm:p-3">
        <div className="relative grid aspect-video w-full place-items-center overflow-hidden rounded-xl bg-[#0b0b0f]">
          <video ref={video} muted playsInline autoPlay className={"h-full w-full object-contain" + (stream ? "" : " hidden")} style={{ transform: mirror ? "scaleX(-1)" : undefined }} aria-label={t.preview} />
          {!stream && (
            <div className="flex flex-col items-center gap-3 p-6 text-center">
              <Camera size={36} className="text-[#9ca3af]" aria-hidden="true" />
              <p className="max-w-sm text-sm text-[#d1d5db]">{t.idle}</p>
            </div>
          )}
        </div>
      </Panel>
      {stream && info && (
        <>
          <Stats>
            <Stat label={t.resNow} value={<span dir="ltr">{`${info.w} × ${info.h}`}</span>} hint={fmt(t.megapixels, { mp })} />
            <Stat label={t.fpsMeasured} value={fps ? fps.toFixed(1) : "..."} hint={info.fps ? fmt(t.fpsReported, { n: Math.round(info.fps) }) : undefined} live />
            <Stat label={t.aspect} value={<span dir="ltr">{ratio(info.w, info.h)}</span>} />
            <Stat label={t.maxRes} value={info.maxW ? <span dir="ltr">{`${info.maxW} × ${info.maxH}`}</span> : t.unknown} hint={info.maxFps ? fmt(t.upToFps, { n: Math.round(info.maxFps) }) : undefined} />
          </Stats>
          <Panel className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 text-sm">
              <p className="truncate font-medium text-text-primary" dir="auto">
                {info.label || t.unnamed}
              </p>
              {info.facing && <p className="text-text-tertiary">{t[`facing_${info.facing}`] ?? info.facing}</p>}
            </div>
            <Button variant="secondary" className="gap-1.5" onClick={snapshot}>
              <Download size={15} aria-hidden="true" />
              {t.snapshot}
            </Button>
          </Panel>
        </>
      )}
      <p className="text-xs text-text-tertiary">{t.privacy}</p>
    </div>
  );
}
