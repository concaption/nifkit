"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Slider } from "@/components/ui/Slider";
import { Download } from "@/components/icons";
import { Check, Controls, ErrorText, Stat, Stats, baseName, download, fmt, type ToolProps } from "./kit";
import { MODEL, RUNTIME_MB, SAMPLE, mode, sampleFile, task } from "./_vision-sc/mp";
import { SourcePanel, fileToCanvas, useCamera, useTaskState, useVideoLoop } from "./_vision-sc/source";
import { BOX_COLORS, base, label } from "./_vision-sc/draw";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Det = { name: string; score: number; x: number; y: number; w: number; h: number };
type Result = { dets: Det[]; w: number; h: number };

const colorFor = (name: string) => {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return BOX_COLORS[h % BOX_COLORS.length];
};

export default function ObjectDetection({ t, c }: ToolProps) {
  const out = useRef<HTMLCanvasElement>(null);
  const cam = useCamera();
  const [src, setSrc] = useState<"photo" | "camera">("photo");
  const [file, setFile] = useState<File | null>(null);
  const [photo, setPhoto] = useState<HTMLCanvasElement | null>(null);
  const [raw, setRaw] = useState<Result | null>(null);
  const [threshold, setThreshold] = useState(40);
  const [labels, setLabels] = useState(true);
  const { state, err, setErr, load } = useTaskState(t);
  const opts = useRef({ threshold, labels });
  opts.current = { threshold, labels };

  const detector = () => load(() => task("ObjectDetector", MODEL.objects.url, { scoreThreshold: 0.1, maxResults: 50 }));
  const toResult = (r: any, w: number, h: number): Result => ({
    dets: (r.detections ?? []).map((d: any) => ({ name: d.categories?.[0]?.categoryName ?? "?", score: d.categories?.[0]?.score ?? 0, x: d.boundingBox.originX, y: d.boundingBox.originY, w: d.boundingBox.width, h: d.boundingBox.height })),
    w,
    h,
  });
  const keep = (r: Result) => r.dets.filter((d) => d.score * 100 >= opts.current.threshold);

  const paint = (img: CanvasImageSource, r: Result) => {
    if (!out.current) return;
    const ctx = base(out.current, img, r.w, r.h);
    const s = Math.max(1, r.w / 700);
    for (const d of keep(r)) {
      const col = colorFor(d.name);
      ctx.strokeStyle = col;
      ctx.lineWidth = 3 * s;
      ctx.strokeRect(d.x, d.y, d.w, d.h);
      if (opts.current.labels) label(ctx, `${d.name} ${Math.round(d.score * 100)}%`, d.x, d.y, col, 13 * s);
    }
  };

  const onFile = async (f: File) => {
    setErr(null);
    setFile(f);
    try {
      const cv = await fileToCanvas(f);
      setPhoto(cv);
      const tk = await detector();
      await mode(tk, "IMAGE");
      const r = toResult(tk.detect(cv), cv.width, cv.height);
      setRaw(r);
      paint(cv, r);
    } catch (e) {
      setErr(`${t.loadError} ${(e as Error).message}`);
    }
  };
  useEffect(() => {
    if (src === "photo" && photo && raw) paint(photo, raw);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [threshold, labels]);

  const shown = useRef(0);
  const fps = useVideoLoop(
    src === "camera" && cam.on,
    cam,
    async () => {
      const tk = await detector();
      await mode(tk, "VIDEO");
      return tk;
    },
    (tk: any, v, ts) => {
      const r = toResult(tk.detectForVideo(v, ts), v.videoWidth, v.videoHeight);
      paint(v, r);
      if (ts - shown.current > 300) {
        shown.current = ts;
        setRaw(r);
      }
    },
  );

  const dets = useMemo(() => (raw ? raw.dets.filter((d) => d.score * 100 >= threshold) : []), [raw, threshold]);
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const d of dets) m.set(d.name, (m.get(d.name) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [dets]);
  const name = file && src === "photo" ? baseName(file.name) : "camera";
  const csv = () => ["label,score,x,y,width,height", ...dets.map((d) => `${d.name},${d.score.toFixed(4)},${Math.round(d.x)},${Math.round(d.y)},${Math.round(d.w)},${Math.round(d.h)}`)].join("\n");
  const json = () => JSON.stringify({ image: raw ? { width: raw.w, height: raw.h } : null, detections: dets.map((d) => ({ label: d.name, score: +d.score.toFixed(4), box: { x: Math.round(d.x), y: Math.round(d.y), width: Math.round(d.w), height: Math.round(d.h) } })) }, null, 2);
  const showing = (src === "photo" && photo) || (src === "camera" && cam.on);

  return (
    <div className="space-y-4">
      <SourcePanel t={t} c={c} mode={src} setMode={setSrc} cam={cam} onFile={onFile} file={file} sample={() => sampleFile(SAMPLE.beach, "beach-kites.jpg")} busy={state === "loading"} />
      <Controls>
        <Slider label={t.minConfidence} value={threshold} onChange={setThreshold} min={10} max={95} showValue formatValue={(v) => `${v}%`} className="min-w-48 flex-1" />
        <Check label={t.showLabels} v={labels} set={setLabels} />
      </Controls>
      <p className="text-sm text-text-secondary">{fmt(t.modelNote, { mb: Math.round(RUNTIME_MB + MODEL.objects.mb) })}</p>
      {state === "loading" && <p className="text-sm text-text-secondary">{t.loadingModel}</p>}
      <ErrorText msg={err} />
      <div className={showing ? "space-y-4" : "hidden"}>
        <div className="overflow-hidden rounded-2xl border border-border bg-surface-section">
          <canvas ref={out} className="mx-auto block h-auto max-h-[70vh] max-w-full" aria-label={t.resultLabel} role="img" />
        </div>
        <Stats>
          <Stat label={t.objects} value={dets.length} live />
          <Stat label={t.classes} value={counts.length} />
          {src === "camera" && <Stat label="FPS" value={fps} />}
        </Stats>
        {counts.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {counts.map(([n, k]) => (
              <span key={n} className="inline-flex items-center gap-2 rounded-full border border-border bg-surface-card px-3 py-1 text-sm text-text-primary" dir="ltr">
                <span className="h-2.5 w-2.5 rounded-full" style={{ background: colorFor(n) }} />
                {n} x{k}
              </span>
            ))}
          </div>
        ) : (
          raw && <p className="text-sm text-text-secondary">{t.nothing}</p>
        )}
        {dets.length > 0 && src === "photo" && (
          <div className="overflow-auto rounded-xl border border-border">
            <table className="w-full text-sm">
              <thead className="bg-surface-section text-text-secondary">
                <tr>
                  <th className="px-3 py-2 text-start font-medium">{t.label}</th>
                  <th className="px-3 py-2 text-end font-medium">{t.score}</th>
                  <th className="px-3 py-2 text-end font-medium">{t.box}</th>
                </tr>
              </thead>
              <tbody>
                {dets.map((d, i) => (
                  <tr key={i} className="border-t border-border">
                    <td className="px-3 py-1.5 text-text-primary" dir="ltr">
                      {d.name}
                    </td>
                    <td className="px-3 py-1.5 text-end tabular-nums">{Math.round(d.score * 100)}%</td>
                    <td className="px-3 py-1.5 text-end tabular-nums text-text-secondary" dir="ltr">
                      {Math.round(d.x)}, {Math.round(d.y)}, {Math.round(d.w)} x {Math.round(d.h)} px
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => out.current?.toBlob((b) => b && download(b, `${name}-objects.png`, "image/png"), "image/png")}>
            <Download className="h-4 w-4" aria-hidden="true" />
            {t.downloadImage}
          </Button>
          <Button size="sm" variant="secondary" disabled={!dets.length} onClick={() => download(json(), `${name}-objects.json`, "application/json")}>
            JSON
          </Button>
          <Button size="sm" variant="secondary" disabled={!dets.length} onClick={() => download(csv(), `${name}-objects.csv`, "text/csv")}>
            CSV
          </Button>
        </div>
      </div>
      <p className="text-sm text-text-secondary">{t.classesNote}</p>
    </div>
  );
}
