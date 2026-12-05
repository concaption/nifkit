"use client";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Slider } from "@/components/ui/Slider";
import { Download } from "@/components/icons";
import { Check, Controls, ErrorText, Segmented, Stat, Stats, baseName, download, fmt, type ToolProps } from "./kit";
import { MODEL, RUNTIME_MB, SAMPLE, connections, mode, sampleFile, task } from "./_vision-sc/mp";
import { SourcePanel, fileToCanvas, useCamera, useTaskState, useVideoLoop } from "./_vision-sc/source";
import { base, dots, label, lines, type Conn, type Lm } from "./_vision-sc/draw";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Hand = { side: string; gesture: string; score: number; pts: Lm[]; world: Lm[] };
type Result = { hands: Hand[]; w: number; h: number };
const GESTURE_KEY: Record<string, string> = { None: "gNone", Closed_Fist: "gFist", Open_Palm: "gPalm", Pointing_Up: "gPointUp", Thumb_Down: "gThumbDown", Thumb_Up: "gThumbUp", Victory: "gVictory", ILoveYou: "gLove" };
const COLORS = ["#f97316", "#3b82f6"];

export default function HandGestureRecognition({ t, c }: ToolProps) {
  const out = useRef<HTMLCanvasElement>(null);
  const cam = useCamera();
  const [src, setSrc] = useState<"photo" | "camera">("camera");
  const [file, setFile] = useState<File | null>(null);
  const [photo, setPhoto] = useState<HTMLCanvasElement | null>(null);
  const [hands, setHands] = useState("2");
  const [minScore, setMinScore] = useState(50);
  const [skeleton, setSkeleton] = useState(true);
  const [res, setRes] = useState<Result | null>(null);
  const [log, setLog] = useState<string[]>([]);
  const conns = useRef<Conn[] | null>(null);
  const { state, err, setErr, load } = useTaskState(t);
  const opts = useRef({ hands, minScore, skeleton });
  opts.current = { hands, minScore, skeleton };
  const lastGesture = useRef("");

  const recognizer = () =>
    load(async () => {
      const tk = await task("GestureRecognizer", MODEL.gesture.url, { numHands: 2 });
      if (!conns.current) conns.current = await connections("GestureRecognizer", "HAND_CONNECTIONS");
      return tk;
    });
  const gName = (g: string) => t[GESTURE_KEY[g] ?? "gNone"] ?? g;

  const toResult = (r: any, w: number, h: number): Result => {
    const o = opts.current;
    const list: Hand[] = (r.landmarks ?? []).map((pts: Lm[], i: number) => {
      const g = r.gestures?.[i]?.[0];
      const ok = g && g.score * 100 >= o.minScore;
      return { side: r.handedness?.[i]?.[0]?.categoryName ?? "", gesture: ok ? g.categoryName : "None", score: g?.score ?? 0, pts, world: r.worldLandmarks?.[i] ?? [] };
    });
    return { hands: list.slice(0, Number(o.hands)), w, h };
  };

  const paint = (img: CanvasImageSource, r: Result) => {
    if (!out.current) return;
    const ctx = base(out.current, img, r.w, r.h);
    const s = Math.max(1, r.w / 700);
    r.hands.forEach((hd, i) => {
      const col = COLORS[i % 2];
      if (opts.current.skeleton && conns.current) lines(ctx, hd.pts, conns.current, r.w, r.h, col, 3 * s);
      dots(ctx, hd.pts, r.w, r.h, "#fff", 3.5 * s);
      dots(ctx, hd.pts, r.w, r.h, col, 2.2 * s);
      const minX = Math.min(...hd.pts.map((p) => p.x)) * r.w;
      const minY = Math.min(...hd.pts.map((p) => p.y)) * r.h;
      label(ctx, `${gName(hd.gesture)}${hd.gesture !== "None" ? ` ${Math.round(hd.score * 100)}%` : ""}`, minX, minY - 6 * s, col, 15 * s);
    });
  };

  const onFile = async (f: File) => {
    setErr(null);
    setFile(f);
    try {
      const cv = await fileToCanvas(f);
      setPhoto(cv);
      const tk = await recognizer();
      await mode(tk, "IMAGE");
      const r = toResult(tk.recognize(cv), cv.width, cv.height);
      setRes(r);
      paint(cv, r);
    } catch (e) {
      setErr(`${t.loadError} ${(e as Error).message}`);
    }
  };
  const rerun = async () => {
    if (src !== "photo" || !photo) return;
    const tk = await recognizer();
    await mode(tk, "IMAGE");
    const r = toResult(tk.recognize(photo), photo.width, photo.height);
    setRes(r);
    paint(photo, r);
  };

  const shown = useRef(0);
  const fps = useVideoLoop(
    src === "camera" && cam.on,
    cam,
    async () => {
      const tk = await recognizer();
      await mode(tk, "VIDEO");
      return tk;
    },
    (tk: any, v, ts) => {
      const r = toResult(tk.recognizeForVideo(v, ts), v.videoWidth, v.videoHeight);
      paint(v, r);
      const g = r.hands.map((h) => h.gesture).filter((x) => x !== "None").join(" + ");
      if (g && g !== lastGesture.current) setLog((l) => [`${new Date().toLocaleTimeString()}  ${r.hands.filter((h) => h.gesture !== "None").map((h) => gName(h.gesture)).join(" + ")}`, ...l].slice(0, 12));
      lastGesture.current = g;
      if (ts - shown.current > 250) {
        shown.current = ts;
        setRes(r);
      }
    },
  );

  const name = file && src === "photo" ? baseName(file.name) : "camera";
  const json = () =>
    JSON.stringify(
      {
        image: res ? { width: res.w, height: res.h } : null,
        hands: (res?.hands ?? []).map((h) => ({ handedness: h.side, gesture: h.gesture, score: +h.score.toFixed(4), landmarks: h.pts.map((p) => ({ x: +p.x.toFixed(5), y: +p.y.toFixed(5), z: +(p.z ?? 0).toFixed(5) })), worldLandmarksMeters: h.world.map((p) => ({ x: +p.x.toFixed(5), y: +p.y.toFixed(5), z: +(p.z ?? 0).toFixed(5) })) })),
      },
      null,
      2,
    );
  const showing = (src === "photo" && photo) || (src === "camera" && cam.on);

  return (
    <div className="space-y-4">
      <SourcePanel t={t} c={c} mode={src} setMode={setSrc} cam={cam} onFile={onFile} file={file} sample={() => sampleFile(SAMPLE.person, "beach-pose.jpg")} busy={state === "loading"} />
      <Controls>
        <Segmented label={t.maxHands} showLabel value={hands} onChange={(v) => (setHands(v), setTimeout(rerun))} options={[{ value: "1", label: "1" }, { value: "2", label: "2" }]} />
        <Slider label={t.minConfidence} value={minScore} onChange={setMinScore} onChangeEnd={() => rerun()} min={10} max={95} showValue formatValue={(v) => `${v}%`} className="min-w-44 flex-1" />
        <Check label={t.skeleton} v={skeleton} set={(v) => (setSkeleton(v), setTimeout(rerun))} />
      </Controls>
      <p className="text-sm text-text-secondary">{fmt(t.modelNote, { mb: Math.round(RUNTIME_MB + MODEL.gesture.mb) })}</p>
      {state === "loading" && <p className="text-sm text-text-secondary">{t.loadingModel}</p>}
      <ErrorText msg={err} />
      <div className={showing ? "space-y-4" : "hidden"}>
        <div className="overflow-hidden rounded-2xl border border-border bg-surface-section">
          <canvas ref={out} className="mx-auto block h-auto max-h-[70vh] max-w-full" aria-label={t.resultLabel} role="img" />
        </div>
        <Stats>
          {(res?.hands.length ? res.hands : [null]).map((h, i) => (
            <Stat key={i} live label={h ? fmt(t.handN, { side: h.side === "Left" ? t.leftHand : h.side === "Right" ? t.rightHand : String(i + 1) }) : t.gesture} value={h ? gName(h.gesture) : t.noHand} hint={h && h.gesture !== "None" ? `${Math.round(h.score * 100)}%` : undefined} />
          ))}
          {src === "camera" && <Stat label="FPS" value={fps} />}
        </Stats>
        {src === "camera" && log.length > 0 && (
          <div className="panel">
            <p className="mb-2 text-sm font-medium text-text-primary">{t.history}</p>
            <ul className="space-y-1 text-sm text-text-secondary">
              {log.map((l, i) => (
                <li key={i} className="tabular-nums" dir="auto">
                  {l}
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => out.current?.toBlob((b) => b && download(b, `${name}-hands.png`, "image/png"), "image/png")}>
            <Download className="h-4 w-4" aria-hidden="true" />
            {t.downloadImage}
          </Button>
          <Button size="sm" variant="secondary" disabled={!res?.hands.length} onClick={() => download(json(), `${name}-hand-landmarks.json`, "application/json")}>
            <Download className="h-4 w-4" aria-hidden="true" />
            {t.downloadJson}
          </Button>
        </div>
      </div>
      <p className="text-sm text-text-secondary">{t.supported}</p>
    </div>
  );
}
