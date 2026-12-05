"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Slider } from "@/components/ui/Slider";
import { Download } from "@/components/icons";
import { Controls, ErrorText, Field, Segmented, baseName, download, fmt, type ToolProps } from "./kit";
import { MODEL, RUNTIME_MB, SAMPLE, mode as setMode, sampleFile, task } from "./_vision-sc/mp";
import { SourcePanel, fileToCanvas, useCamera, type Mode } from "./_vision-sc/source";
import { compose, maskCanvas, type Effect } from "./_vision-sc/blur";

/* eslint-disable @typescript-eslint/no-explicit-any */

export default function PortraitBackgroundBlur({ t, c }: ToolProps) {
  const out = useRef<HTMLCanvasElement>(null);
  const cam = useCamera();
  const [src, setSrc] = useState<"photo" | "camera">("photo");
  const [file, setFile] = useState<File | null>(null);
  const [photo, setPhoto] = useState<HTMLCanvasElement | null>(null);
  const [effect, setEffect] = useState<Effect>("blur");
  const [blur, setBlur] = useState(14);
  const [feather, setFeather] = useState(3);
  const [threshold, setThreshold] = useState(50);
  const [color, setColor] = useState("#2563eb");
  const [state, setState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [err, setErr] = useState<string | null>(null);
  const [fps, setFps] = useState(0);
  const mask = useRef<{ prob: Float32Array; w: number; h: number } | null>(null);
  const opts = useRef({ effect, blur, feather, threshold, color });
  opts.current = { effect, blur, feather, threshold, color };

  const segmenter = async () => {
    setState((s) => (s === "ready" ? s : "loading"));
    try {
      const s = await task("ImageSegmenter", MODEL.selfie.url, { outputCategoryMask: false, outputConfidenceMasks: true });
      setState("ready");
      return s;
    } catch (e) {
      setState("error");
      setErr(`${t.modelError} ${(e as Error).message}`);
      throw e;
    }
  };

  const grab = (result: any) => {
    const masks = result.confidenceMasks;
    if (!masks?.length) return null;
    const m = masks.length > 1 ? masks[masks.length - 1] : masks[0];
    return { prob: new Float32Array(m.getAsFloat32Array()), w: m.width, h: m.height };
  };

  // Photo: segment once per photo, recompose on every setting change.
  const onFile = async (f: File) => {
    setErr(null);
    setFile(f);
    try {
      const cv = await fileToCanvas(f);
      setPhoto(cv);
      mask.current = null;
      const s = await segmenter();
      await setMode(s, "IMAGE");
      s.segment(cv, (r: any) => (mask.current = grab(r)));
      redraw(cv);
    } catch (e) {
      setErr(`${t.loadError} ${(e as Error).message}`);
    }
  };
  const redraw = (cv: HTMLCanvasElement | null = photo) => {
    if (!cv || !mask.current || !out.current) return;
    const o = opts.current;
    const m = maskCanvas(mask.current.prob, mask.current.w, mask.current.h, cv.width, cv.height, o.threshold / 100, o.feather * (cv.width / 800));
    compose(out.current, cv, m, cv.width, cv.height, { effect: o.effect, blur: o.blur * (cv.width / 800), color: o.color });
  };
  useEffect(() => {
    if (src === "photo") redraw();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effect, blur, feather, threshold, color, photo, src]);

  // Camera: segment every frame.
  useEffect(() => {
    if (src !== "camera" || !cam.on) return;
    let raf = 0;
    let live = true;
    let frames = 0;
    let since = performance.now();
    let last = -1;
    (async () => {
      const s = await segmenter().catch(() => null);
      if (!s || !live) return;
      await setMode(s, "VIDEO");
      const loop = () => {
        if (!live) return;
        const v = cam.video.current;
        if (v && v.readyState >= 2 && v.currentTime !== last && out.current) {
          last = v.currentTime;
          const w = v.videoWidth;
          const h = v.videoHeight;
          s.segmentForVideo(v, performance.now(), (r: any) => {
            const g = grab(r);
            if (!g || !out.current) return;
            const o = opts.current;
            const m = maskCanvas(g.prob, g.w, g.h, w, h, o.threshold / 100, o.feather);
            compose(out.current, v, m, w, h, { effect: o.effect, blur: o.blur, color: o.color });
          });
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, cam.on]);

  const save = () => {
    out.current?.toBlob((b) => b && download(b, `${file && src === "photo" ? baseName(file.name) : "camera"}-${effect === "transparent" ? "cutout" : "background"}.png`, "image/png"), "image/png");
  };
  const showing = (src === "photo" && photo) || (src === "camera" && cam.on);

  return (
    <div className="space-y-4">
      <SourcePanel t={t} c={c} mode={src} setMode={(m: Mode) => setSrc(m)} cam={cam} onFile={onFile} file={file} sample={() => sampleFile(SAMPLE.person, "beach-pose.jpg")} busy={state === "loading"} />
      <Controls>
        <Segmented
          label={t.background}
          showLabel
          value={effect}
          onChange={setEffect}
          options={[
            { value: "blur", label: t.blur },
            { value: "color", label: t.color },
            { value: "gray", label: t.gray },
            { value: "transparent", label: t.transparent },
          ]}
        />
        {effect === "blur" && <Slider label={t.strength} value={blur} onChange={setBlur} min={2} max={40} showValue formatValue={(v) => `${v} px`} className="min-w-44 flex-1" />}
        {effect === "color" && (
          <Field label={t.color} htmlFor="pbb-color">
            <input id="pbb-color" type="color" className="color-input" value={color} onChange={(e) => setColor(e.target.value)} />
          </Field>
        )}
        <Slider label={t.edgeSoftness} value={feather} onChange={setFeather} min={0} max={12} showValue formatValue={(v) => `${v} px`} className="min-w-40 flex-1" />
        <Slider label={t.threshold} value={threshold} onChange={setThreshold} min={10} max={90} showValue formatValue={(v) => `${v}%`} className="min-w-40 flex-1" />
      </Controls>
      <p className="text-sm text-text-secondary">{fmt(t.modelNote, { mb: Math.round(RUNTIME_MB + MODEL.selfie.mb) })}</p>
      {state === "loading" && <p className="text-sm text-text-secondary">{t.loadingModel}</p>}
      <ErrorText msg={err} />
      <div className={showing ? "space-y-3" : "hidden"}>
        <div className="overflow-hidden rounded-2xl border border-border bg-[repeating-conic-gradient(var(--color-surface-section)_0_25%,var(--color-surface-card)_0_50%)] bg-[length:20px_20px]">
          <canvas ref={out} className="mx-auto block h-auto max-h-[70vh] max-w-full" aria-label={t.resultLabel} role="img" />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" onClick={save}>
            <Download className="h-4 w-4" aria-hidden="true" />
            {src === "camera" ? t.snapshot : c.download}
          </Button>
          {src === "camera" && cam.on && <span className="text-sm text-text-secondary">{fmt(t.fps, { n: fps })}</span>}
        </div>
      </div>
    </div>
  );
}
