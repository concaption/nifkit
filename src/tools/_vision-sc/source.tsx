"use client";
// Photo-or-camera input shared by the vision tools: a file drop with a sample, or a live camera stream with
// start/stop and front/back switching. Frames never leave the browser.
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { Camera, RefreshCw, VideoOff } from "@/components/icons";
import { ErrorText, FileDrop, Segmented, formatBytes, type Common } from "../kit";

export type Mode = "photo" | "camera";

/** Decode an image file into a canvas no larger than `max` on its long side. */
export async function fileToCanvas(file: File, max = 2000): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" } as ImageBitmapOptions).catch(async () => {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    } finally {
      URL.revokeObjectURL(url);
    }
  });
  const w0 = "naturalWidth" in bmp ? bmp.naturalWidth : bmp.width;
  const h0 = "naturalHeight" in bmp ? bmp.naturalHeight : bmp.height;
  const s = Math.min(1, max / Math.max(w0, h0));
  const cv = document.createElement("canvas");
  cv.width = Math.max(1, Math.round(w0 * s));
  cv.height = Math.max(1, Math.round(h0 * s));
  cv.getContext("2d")!.drawImage(bmp, 0, 0, cv.width, cv.height);
  if ("close" in bmp) bmp.close();
  return cv;
}

export function useCamera() {
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const [on, setOn] = useState(false);
  const [facing, setFacing] = useState<"user" | "environment">("user");
  const [error, setError] = useState<string | null>(null);

  const stop = useCallback(() => {
    stream.current?.getTracks().forEach((tr) => tr.stop());
    stream.current = null;
    if (video.current) video.current.srcObject = null;
    setOn(false);
  }, []);

  const start = useCallback(
    async (face: "user" | "environment" = facing) => {
      setError(null);
      stop();
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("no-camera-api");
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: face, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
        stream.current = s;
        const v = video.current!;
        v.srcObject = s;
        v.muted = true;
        v.playsInline = true;
        await v.play();
        setFacing(face);
        setOn(true);
      } catch (e) {
        setError((e as Error).name || (e as Error).message);
        setOn(false);
      }
    },
    [facing, stop],
  );

  useEffect(() => stop, [stop]);
  return { video, on, facing, error, start, stop };
}

export type Cam = ReturnType<typeof useCamera>;

/** Source switcher and inputs. `onFile` gets the decoded photo. */
export function SourcePanel({ t, c, mode, setMode, cam, onFile, sample, file, busy, extra }: { t: Record<string, string>; c: Common; mode: Mode; setMode: (m: Mode) => void; cam: Cam; onFile: (f: File) => void; sample?: () => Promise<File[]>; file?: File | null; busy?: boolean; extra?: ReactNode }) {
  const camMsg = cam.error ? (cam.error === "NotAllowedError" ? t.cameraDenied : cam.error === "NotFoundError" ? t.cameraMissing : `${t.cameraError} (${cam.error})`) : null;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <Segmented
          label={t.source}
          value={mode}
          onChange={(m) => {
            if (m === "photo") cam.stop();
            setMode(m);
          }}
          options={[
            { value: "photo", label: t.photo },
            { value: "camera", label: t.camera },
          ]}
        />
        {mode === "camera" &&
          (cam.on ? (
            <>
              <Button variant="secondary" size="sm" onClick={cam.stop}>
                <VideoOff className="h-4 w-4" aria-hidden="true" />
                {t.stopCamera}
              </Button>
              <Button variant="ghost" size="sm" onClick={() => cam.start(cam.facing === "user" ? "environment" : "user")}>
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                {t.switchCamera}
              </Button>
            </>
          ) : (
            <Button size="sm" onClick={() => cam.start()} isLoading={busy}>
              <Camera className="h-4 w-4" aria-hidden="true" />
              {t.startCamera}
            </Button>
          ))}
        {extra}
      </div>
      {mode === "photo" && (
        <>
          <FileDrop accept="image/*" c={c} compact={!!file} onFiles={(f) => f[0] && onFile(f[0])} sample={sample} sampleLabel={t.sample} hint={t.dropHint} />
          {file && (
            <p className="text-sm text-text-secondary" dir="auto">
              {file.name} - {formatBytes(file.size)}
            </p>
          )}
        </>
      )}
      {mode === "camera" && <ErrorText msg={camMsg} />}
      <video ref={cam.video} className="hidden" playsInline muted aria-hidden="true" />
    </div>
  );
}

/** "Downloading model" note with progress-free status. */
export function ModelNote({ text, state, error }: { text: string; state: "idle" | "loading" | "ready" | "error"; error?: string | null }) {
  return (
    <div className="space-y-1">
      <p className="text-sm text-text-secondary">{text}</p>
      {state === "error" && <ErrorText msg={error ?? null} />}
    </div>
  );
}

/**
 * Run `prepare` once, then `frame` for every new camera frame while `active`. Reports frames per second.
 * `prepare` returns the task to use (or null to give up).
 */
export function useVideoLoop<T>(active: boolean, cam: Cam, prepare: () => Promise<T | null>, frame: (task: T, v: HTMLVideoElement, ts: number) => void) {
  const [fps, setFps] = useState(0);
  const cb = useRef(frame);
  cb.current = frame;
  const prep = useRef(prepare);
  prep.current = prepare;
  useEffect(() => {
    if (!active) return;
    let raf = 0;
    let live = true;
    let frames = 0;
    let since = performance.now();
    let last = -1;
    (async () => {
      const tk = await prep.current().catch(() => null);
      if (!tk || !live) return;
      const loop = () => {
        if (!live) return;
        const v = cam.video.current;
        if (v && v.readyState >= 2 && v.currentTime !== last) {
          last = v.currentTime;
          try {
            cb.current(tk, v, performance.now());
          } catch {
            /* a dropped frame is fine */
          }
          frames++;
          const now = performance.now();
          if (now - since > 1000) {
            setFps(Math.round((frames * 1000) / (now - since)));
            frames = 0;
            since = now;
          }
        }
        raf = requestAnimationFrame(loop);
      };
      loop();
    })();
    return () => {
      live = false;
      cancelAnimationFrame(raf);
    };
  }, [active, cam.video]);
  return fps;
}

/** Shared model-loading state for a task. */
export function useTaskState(t: Record<string, string>) {
  const [state, setState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(
    async <T,>(make: () => Promise<T>): Promise<T> => {
      setState((s) => (s === "ready" ? s : "loading"));
      try {
        const r = await make();
        setState("ready");
        return r;
      } catch (e) {
        setState("error");
        setErr(`${t.modelError} ${(e as Error).message}`);
        throw e;
      }
    },
    [t.modelError],
  );
  return { state, err, setErr, load };
}
