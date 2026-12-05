"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Download } from "@/components/icons";
import { Check, Controls, ErrorText, Segmented, Stat, Stats, baseName, download, fmt, type ToolProps } from "./kit";
import { MODEL, RUNTIME_MB, SAMPLE, connections, mode, sampleFile, task } from "./_vision-sc/mp";
import { SourcePanel, fileToCanvas, useCamera, useTaskState, useVideoLoop } from "./_vision-sc/source";
import { base, dots, lines, type Conn, type Lm } from "./_vision-sc/draw";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Result = { faces: Lm[][]; shapes: { name: string; score: number }[][]; w: number; h: number };

export default function FaceLandmarkDetection({ t, c }: ToolProps) {
  const out = useRef<HTMLCanvasElement>(null);
  const cam = useCamera();
  const [src, setSrc] = useState<"photo" | "camera">("photo");
  const [file, setFile] = useState<File | null>(null);
  const [photo, setPhoto] = useState<HTMLCanvasElement | null>(null);
  const [faces, setFaces] = useState("1");
  const [mesh, setMesh] = useState(true);
  const [contours, setContours] = useState(true);
  const [points, setPoints] = useState(false);
  const [res, setRes] = useState<Result | null>(null);
  const conns = useRef<{ mesh: Conn[]; contours: Conn[] } | null>(null);
  const { state, err, setErr, load } = useTaskState(t);
  const view = useRef({ mesh, contours, points });
  view.current = { mesh, contours, points };

  const landmarker = () =>
    load(async () => {
      const tk = await task("FaceLandmarker", MODEL.face.url, { numFaces: 4, outputFaceBlendshapes: true });
      if (!conns.current) conns.current = { mesh: await connections("FaceLandmarker", "FACE_LANDMARKS_TESSELATION"), contours: await connections("FaceLandmarker", "FACE_LANDMARKS_CONTOURS") };
      return tk;
    });

  const toResult = (r: any, w: number, h: number): Result => {
    const n = Number(faces);
    const fl: Lm[][] = (r.faceLandmarks ?? []).slice(0, n);
    const bs = (r.faceBlendshapes ?? []).slice(0, n).map((b: any) => b.categories.map((x: any) => ({ name: x.categoryName, score: x.score })));
    return { faces: fl, shapes: bs, w, h };
  };

  const paint = (srcImg: CanvasImageSource, r: Result) => {
    if (!out.current) return;
    const ctx = base(out.current, srcImg, r.w, r.h);
    const v = view.current;
    const s = Math.max(1, r.w / 900);
    for (const f of r.faces) {
      if (v.mesh && conns.current) lines(ctx, f, conns.current.mesh, r.w, r.h, "rgba(56,189,248,0.55)", 0.8 * s);
      if (v.contours && conns.current) lines(ctx, f, conns.current.contours, r.w, r.h, "#f97316", 1.8 * s);
      if (v.points) dots(ctx, f, r.w, r.h, "#22c55e", 1.3 * s);
    }
  };

  const onFile = async (f: File) => {
    setErr(null);
    setFile(f);
    try {
      const cv = await fileToCanvas(f);
      setPhoto(cv);
      const tk = await landmarker();
      await mode(tk, "IMAGE");
      const r = toResult(tk.detect(cv), cv.width, cv.height);
      setRes(r);
      paint(cv, r);
    } catch (e) {
      setErr(`${t.loadError} ${(e as Error).message}`);
    }
  };
  useEffect(() => {
    if (src === "photo" && photo && res) paint(photo, { ...res });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mesh, contours, points]);
  useEffect(() => {
    if (src === "photo" && photo && res && conns.current) {
      // Re-run to respect a changed face count.
      task("FaceLandmarker", MODEL.face.url).then(async (tk) => {
        await mode(tk, "IMAGE");
        const r = toResult(tk.detect(photo), photo.width, photo.height);
        setRes(r);
        paint(photo, r);
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [faces]);

  const lastLive = useRef(0);
  const fps = useVideoLoop(
    src === "camera" && cam.on,
    cam,
    async () => {
      const tk = await landmarker();
      await mode(tk, "VIDEO");
      return tk;
    },
    (tk: any, v, ts) => {
      const r = toResult(tk.detectForVideo(v, ts), v.videoWidth, v.videoHeight);
      paint(v, r);
      if (ts - lastLive.current > 400) {
        lastLive.current = ts;
        setRes(r);
      }
    },
  );

  const json = () => {
    if (!res) return "";
    return JSON.stringify(
      {
        image: { width: res.w, height: res.h },
        faces: res.faces.map((f, i) => ({
          landmarks: f.map((p) => ({ x: +p.x.toFixed(5), y: +p.y.toFixed(5), z: +(p.z ?? 0).toFixed(5), px: Math.round(p.x * res.w), py: Math.round(p.y * res.h) })),
          blendshapes: Object.fromEntries((res.shapes[i] ?? []).map((b) => [b.name, +b.score.toFixed(4)])),
        })),
      },
      null,
      2,
    );
  };
  const name = file && src === "photo" ? baseName(file.name) : "camera";
  const top = (res?.shapes[0] ?? []).filter((b) => b.name !== "_neutral").sort((a, b) => b.score - a.score).slice(0, 6);
  const showing = (src === "photo" && photo) || (src === "camera" && cam.on);

  return (
    <div className="space-y-4">
      <SourcePanel t={t} c={c} mode={src} setMode={setSrc} cam={cam} onFile={onFile} file={file} sample={() => sampleFile(SAMPLE.person, "beach-pose.jpg")} busy={state === "loading"} />
      <Controls>
        <Segmented label={t.maxFaces} showLabel value={faces} onChange={setFaces} options={["1", "2", "3", "4"].map((v) => ({ value: v, label: v }))} />
        <Check label={t.mesh} v={mesh} set={setMesh} />
        <Check label={t.contours} v={contours} set={setContours} />
        <Check label={t.points} v={points} set={setPoints} />
      </Controls>
      <p className="text-sm text-text-secondary">{fmt(t.modelNote, { mb: Math.round(RUNTIME_MB + MODEL.face.mb) })}</p>
      {state === "loading" && <p className="text-sm text-text-secondary">{t.loadingModel}</p>}
      <ErrorText msg={err} />
      <div className={showing ? "space-y-4" : "hidden"}>
        <div className="overflow-hidden rounded-2xl border border-border bg-surface-section">
          <canvas ref={out} className="mx-auto block h-auto max-h-[70vh] max-w-full" aria-label={t.resultLabel} role="img" />
        </div>
        <Stats>
          <Stat label={t.facesFound} value={res?.faces.length ?? 0} live />
          <Stat label={t.pointsPerFace} value={res?.faces[0]?.length ?? 0} />
          {src === "camera" && <Stat label="FPS" value={fps} />}
        </Stats>
        {res && res.faces.length === 0 && <p className="text-sm text-text-secondary">{t.noFace}</p>}
        {top.length > 0 && (
          <div className="panel space-y-2">
            <p className="text-sm font-medium text-text-primary">{t.expressions}</p>
            {top.map((b) => (
              <div key={b.name} className="flex items-center gap-3 text-sm">
                <span className="w-36 shrink-0 truncate text-text-secondary" dir="ltr">
                  {b.name}
                </span>
                <span className="h-2 flex-1 overflow-hidden rounded-full bg-surface-section">
                  <span className="block h-full rounded-full bg-brand-primary" style={{ width: `${Math.round(b.score * 100)}%` }} />
                </span>
                <span className="w-10 text-end tabular-nums text-text-primary">{Math.round(b.score * 100)}%</span>
              </div>
            ))}
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => out.current?.toBlob((b) => b && download(b, `${name}-face-mesh.png`, "image/png"), "image/png")}>
            <Download className="h-4 w-4" aria-hidden="true" />
            {t.downloadImage}
          </Button>
          <Button size="sm" variant="secondary" disabled={!res?.faces.length} onClick={() => download(json(), `${name}-face-landmarks.json`, "application/json")}>
            <Download className="h-4 w-4" aria-hidden="true" />
            {t.downloadJson}
          </Button>
        </div>
      </div>
    </div>
  );
}
