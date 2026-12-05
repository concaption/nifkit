"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Camera, Download, Trash2, VideoOff } from "@/components/icons";
import { Check, Controls, ErrorText, download, type ToolProps } from "./kit";
import { EXT, ctx2d, encode, newCanvas, type OutType } from "./_image-2/canvas";

type Shot = { id: number; blob: Blob; url: string; w: number; h: number; at: Date };
let seq = 0;

const RES: Record<string, { width?: number; height?: number }> = {
  auto: {},
  "720": { width: 1280, height: 720 },
  "1080": { width: 1920, height: 1080 },
  "2160": { width: 3840, height: 2160 },
};

export default function WebcamPhoto({ t, c }: ToolProps) {
  const video = useRef<HTMLVideoElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [device, setDevice] = useState("");
  const [res, setRes] = useState("1080");
  const [mirror, setMirror] = useState(true);
  const [timer, setTimer] = useState("0");
  const [burst, setBurst] = useState("1");
  const [type, setType] = useState<OutType>("image/jpeg");
  const [count, setCount] = useState<number | null>(null);
  const [flash, setFlash] = useState(false);
  const [shots, setShots] = useState<Shot[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const live = useRef({ stream, shots });
  live.current = { stream, shots };

  useEffect(
    () => () => {
      live.current.stream?.getTracks().forEach((tr) => tr.stop());
      live.current.shots.forEach((s) => URL.revokeObjectURL(s.url));
    },
    [],
  );

  async function start(deviceId = device, r = res) {
    setErr(null);
    stream?.getTracks().forEach((tr) => tr.stop());
    if (!navigator.mediaDevices?.getUserMedia) return setErr(t.noCamera);
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        video: { ...(deviceId ? { deviceId: { exact: deviceId } } : { facingMode: "user" }), ...(RES[r].width ? { width: { ideal: RES[r].width }, height: { ideal: RES[r].height } } : {}) },
        audio: false,
      });
      setStream(s);
      if (video.current) {
        video.current.srcObject = s;
        await video.current.play().catch(() => {});
      }
      const all = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput");
      setDevices(all);
      if (!deviceId) setDevice(s.getVideoTracks()[0]?.getSettings().deviceId ?? "");
    } catch (e) {
      setErr(e instanceof DOMException && e.name === "NotAllowedError" ? t.denied : t.noCamera);
    }
  }

  function stop() {
    stream?.getTracks().forEach((tr) => tr.stop());
    setStream(null);
  }

  useEffect(() => {
    if (video.current && stream) video.current.srcObject = stream;
  }, [stream]);

  async function snap() {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const cv = newCanvas(v.videoWidth, v.videoHeight);
    const x = ctx2d(cv);
    if (mirror) {
      x.translate(cv.width, 0);
      x.scale(-1, 1);
    }
    x.drawImage(v, 0, 0);
    setFlash(true);
    setTimeout(() => setFlash(false), 120);
    try {
      const blob = await encode(cv, type, 0.92);
      setShots((s) => [{ id: ++seq, blob, url: URL.createObjectURL(blob), w: cv.width, h: cv.height, at: new Date() }, ...s]);
    } catch {
      setErr(t.noEncode);
    }
  }

  async function take() {
    for (let n = +timer; n > 0; n--) {
      setCount(n);
      await new Promise((r) => setTimeout(r, 1000));
    }
    setCount(null);
    for (let i = 0; i < +burst; i++) {
      await snap();
      if (i < +burst - 1) await new Promise((r) => setTimeout(r, 400));
    }
  }

  const name = (s: Shot) => `photo-${s.at.toISOString().slice(0, 19).replace(/[:T]/g, "-")}-${s.id}.${EXT[s.blob.type] ?? "jpg"}`;

  const [zipping, setZipping] = useState(false);
  async function downloadAll() {
    if (shots.length === 1) return download(shots[0].blob, name(shots[0]));
    setZipping(true);
    try {
      const JSZip = (await import("jszip")).default;
      const zip = new JSZip();
      shots.forEach((s) => zip.file(name(s), s.blob));
      download(await zip.generateAsync({ type: "blob" }), "photos.zip");
    } finally {
      setZipping(false);
    }
  }

  return (
    <div className="space-y-4">
      <Controls>
        {devices.length > 1 && (
          <Select
            label={t.camera}
            value={device}
            onChange={(v) => (setDevice(v), start(v, res))}
            containerClassName="w-56"
            options={devices.map((d, i) => ({ value: d.deviceId, label: d.label || `${t.camera} ${i + 1}` }))}
          />
        )}
        <Select
          label={t.resolution}
          value={res}
          onChange={(v) => (setRes(v), stream && start(device, v))}
          containerClassName="w-36"
          options={[
            { value: "auto", label: t.auto },
            { value: "720", label: "720p" },
            { value: "1080", label: "1080p" },
            { value: "2160", label: "4K" },
          ]}
        />
        <Select
          label={t.timer}
          value={timer}
          onChange={setTimer}
          containerClassName="w-32"
          options={[
            { value: "0", label: t.off },
            { value: "3", label: "3 s" },
            { value: "5", label: "5 s" },
            { value: "10", label: "10 s" },
          ]}
        />
        <Select label={t.burst} value={burst} onChange={setBurst} containerClassName="w-28" options={["1", "3", "5"].map((v) => ({ value: v, label: v }))} />
        <Select
          label={t.format}
          value={type}
          onChange={(v) => setType(v as OutType)}
          containerClassName="w-28"
          options={[
            { value: "image/jpeg", label: "JPG" },
            { value: "image/png", label: "PNG" },
            { value: "image/webp", label: "WebP" },
          ]}
        />
        <Check label={t.mirror} v={mirror} set={setMirror} />
      </Controls>
      <div className="panel space-y-3">
        <div className="relative grid aspect-video place-items-center overflow-hidden rounded-xl border border-border bg-surface-section">
          <video ref={video} playsInline muted className={`h-full w-full object-contain ${stream ? "" : "hidden"}`} style={{ transform: mirror ? "scaleX(-1)" : undefined }} />
          {!stream && (
            <Button variant="primary" size="lg" className="gap-2" onClick={() => start()}>
              <Camera size={18} aria-hidden="true" />
              {t.start}
            </Button>
          )}
          {count !== null && <span className="absolute inset-0 grid place-items-center text-8xl font-bold text-white [text-shadow:0_2px_12px_rgb(0_0_0/0.6)]" aria-live="assertive">{count}</span>}
          {flash && <span className="absolute inset-0 bg-white/80" aria-hidden="true" />}
        </div>
        {stream && (
          <div className="flex flex-wrap justify-center gap-2">
            <Button variant="primary" size="lg" className="gap-2" disabled={count !== null} onClick={take}>
              <Camera size={18} aria-hidden="true" />
              {t.take}
            </Button>
            <Button variant="secondary" size="lg" className="gap-2" onClick={stop}>
              <VideoOff size={18} aria-hidden="true" />
              {t.stop}
            </Button>
          </div>
        )}
        <p className="text-center text-xs text-text-tertiary">{t.privacy}</p>
      </div>
      <ErrorText msg={err} />
      {shots.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm text-text-secondary tabular-nums">{shots.length}</span>
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" onClick={() => (shots.forEach((s) => URL.revokeObjectURL(s.url)), setShots([]))}>
                {c.clear}
              </Button>
              <Button size="sm" variant="primary" className="gap-1.5" isLoading={zipping} onClick={downloadAll}>
                <Download size={15} aria-hidden="true" />
                {c.downloadAll}
              </Button>
            </div>
          </div>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {shots.map((s) => (
              <li key={s.id} className="rounded-2xl border border-border bg-surface-card p-2 shadow-xs">
                <img src={s.url} alt="" className="aspect-video w-full rounded-lg object-cover" />
                <div className="mt-2 flex items-center justify-between gap-1 text-xs text-text-secondary tabular-nums">
                  <span dir="ltr">
                    {s.w}×{s.h}
                  </span>
                  <span className="flex gap-1">
                    <IconButton label={c.download} size="sm" variant="secondary" onClick={() => download(s.blob, name(s))}>
                      <Download aria-hidden="true" />
                    </IconButton>
                    <IconButton label={c.remove} size="sm" variant="danger" onClick={() => (URL.revokeObjectURL(s.url), setShots((all) => all.filter((x) => x.id !== s.id)))}>
                      <Trash2 aria-hidden="true" />
                    </IconButton>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
