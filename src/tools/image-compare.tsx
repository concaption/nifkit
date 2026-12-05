"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Slider } from "@/components/ui/Slider";
import { Controls, DownloadButton, FileDrop, Segmented, Stat, Stats, formatBytes, type ToolProps } from "./kit";
import { fitSize, openImage, readPixels, pixelsToCanvas } from "./_image/img";
import { CanvasView, IMAGE_ACCEPT, Stage } from "./_image/ui";
import { sampleImage } from "./_image/sample";
import { Button } from "@/components/ui/Button";
import { Sparkles } from "@/components/icons";
import { canvasToBlob, makeCanvas } from "./_image/img";
import { useObjectUrl } from "./_image/hooks";

type Pic = { file: File; img: HTMLImageElement; w: number; h: number };
type Mode = "slider" | "side" | "diff" | "onion";

function useBlob(cv: HTMLCanvasElement | null) {
  const [b, setB] = useState<Blob | null>(null);
  useEffect(() => {
    if (!cv) return setB(null);
    let live = true;
    cv.toBlob((x) => live && setB(x), "image/png");
    return () => {
      live = false;
    };
  }, [cv]);
  return b;
}

export default function ImageCompare({ t, c }: ToolProps) {
  const [a, setA] = useState<Pic | null>(null);
  const [b, setB] = useState<Pic | null>(null);
  const [mode, setMode] = useState<Mode>("slider");
  const [pos, setPos] = useState(50);
  const [opacity, setOpacity] = useState(50);
  const [amp, setAmp] = useState(5);
  const [tol, setTol] = useState(8);
  const stage = useRef<HTMLDivElement>(null);
  const ua = useObjectUrl(a?.file),
    ub = useObjectUrl(b?.file);

  const load = (set: (p: Pic) => void) => async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    try {
      const img = await openImage(f);
      set({ file: f, img, w: img.naturalWidth, h: img.naturalHeight });
    } catch {
      /* not an image */
    }
  };

  // Sample pair: a photo and an edited copy (warmer, brighter, with a patch painted over).
  const [sampling, setSampling] = useState(false);
  const trySample = async () => {
    setSampling(true);
    try {
      const fa = await sampleImage(0);
      const ia = await openImage(fa);
      const cv = makeCanvas(ia.naturalWidth, ia.naturalHeight);
      const g = cv.getContext("2d")!;
      g.filter = "brightness(1.08) saturate(1.3) sepia(0.15)";
      g.drawImage(ia, 0, 0);
      g.filter = "none";
      g.fillStyle = "#f2c14e";
      g.fillRect(cv.width * 0.12, cv.height * 0.78, cv.width * 0.1, cv.height * 0.08);
      const fb = new File([await canvasToBlob(cv, "image/jpeg", 0.9)], "sample-photo-edited.jpg", { type: "image/jpeg" });
      await load(setA)([fa]);
      await load(setB)([fb]);
    } finally {
      setSampling(false);
    }
  };

  // Pixel comparison at up to ~2 MP (B is scaled to A's size when they differ).
  const diff = useMemo(() => {
    if (!a || !b) return null;
    const s = fitSize(a.w, a.h, 1600);
    const pa = readPixels(a.img, s.w, s.h),
      pb = readPixels(b.img, s.w, s.h);
    const out = new ImageData(s.w, s.h);
    let changed = 0,
      sum = 0,
      sq = 0;
    const n = s.w * s.h;
    for (let i = 0; i < pa.data.length; i += 4) {
      const dr = Math.abs(pa.data[i] - pb.data[i]),
        dg = Math.abs(pa.data[i + 1] - pb.data[i + 1]),
        db = Math.abs(pa.data[i + 2] - pb.data[i + 2]),
        da = Math.abs(pa.data[i + 3] - pb.data[i + 3]);
      const d = Math.max(dr, dg, db, da);
      sum += (dr + dg + db) / 3;
      sq += (dr * dr + dg * dg + db * db) / 3;
      if (d > tol) changed++;
      const base = (0.299 * pa.data[i] + 0.587 * pa.data[i + 1] + 0.114 * pa.data[i + 2]) * 0.35;
      const k = Math.min(1, (d * amp) / 255);
      out.data[i] = base + (255 - base) * k;
      out.data[i + 1] = base * (1 - k);
      out.data[i + 2] = base * (1 - k);
      out.data[i + 3] = 255;
    }
    const mse = sq / n;
    return { canvas: pixelsToCanvas(out), pct: (changed / n) * 100, mean: sum / n, psnr: mse === 0 ? Infinity : 10 * Math.log10((255 * 255) / mse), size: `${s.w}×${s.h}` };
  }, [a, b, amp, tol]);
  const diffBlob = useBlob(diff?.canvas ?? null);

  const drag = (e: React.PointerEvent) => {
    if (mode !== "slider" || !stage.current || (e.type === "pointermove" && e.buttons === 0)) return;
    const r = stage.current.getBoundingClientRect();
    setPos(Math.round(Math.min(100, Math.max(0, ((e.clientX - r.left) / r.width) * 100))));
  };

  const slot = (p: Pic | null, set: (p: Pic) => void, label: string) => (
    <div className="min-w-0">
      <span className="label">{label}</span>
      <FileDrop c={c} accept={IMAGE_ACCEPT} onFiles={load(set)} compact hint={p ? `${p.file.name} · ${p.w}×${p.h} · ${formatBytes(p.file.size)}` : c.orBrowse} />
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        {slot(a, setA, t.imageA)}
        {slot(b, setB, t.imageB)}
      </div>
      {!a && !b && (
        <div className="flex justify-center">
          <Button size="sm" variant="ghost" className="gap-1.5" isLoading={sampling} onClick={trySample}>
            <Sparkles size={15} aria-hidden="true" />
            {t.samplePair}
          </Button>
        </div>
      )}
      {a && b && (
        <>
          <Controls>
            <Segmented
              label={t.mode}
              value={mode}
              onChange={setMode}
              options={(["slider", "side", "onion", "diff"] as const).map((m) => ({ value: m, label: t[`m_${m}`] }))}
            />
            {mode === "onion" && (
              <div className="min-w-48 flex-1">
                <Slider label={t.opacity} thumbLabel={t.opacity} value={opacity} onChange={setOpacity} min={0} max={100} formatValue={(v) => `${v}%`} />
              </div>
            )}
            {mode === "slider" && (
              <div className="min-w-48 flex-1">
                <Slider label={t.position} thumbLabel={t.position} value={pos} onChange={setPos} min={0} max={100} formatValue={(v) => `${v}%`} />
              </div>
            )}
            {mode === "diff" && (
              <>
                <div className="min-w-44 flex-1">
                  <Slider label={t.amplify} thumbLabel={t.amplify} value={amp} onChange={setAmp} min={1} max={50} formatValue={(v) => `${v}×`} />
                </div>
                <div className="min-w-44 flex-1">
                  <Slider label={t.tolerance} thumbLabel={t.tolerance} value={tol} onChange={setTol} min={0} max={64} />
                </div>
              </>
            )}
          </Controls>
          {(a.w !== b.w || a.h !== b.h) && <p className="text-xs text-semantic-warning">{t.sizeMismatch}</p>}
          <Stage>
            {mode === "side" ? (
              <div className="grid w-full gap-3 sm:grid-cols-2">
                <figure className="min-w-0">
                  <img src={ua} alt={t.imageA} className="mx-auto block max-h-[60vh] max-w-full" />
                  <figcaption className="mt-1 text-center text-xs text-text-secondary">{t.imageA}</figcaption>
                </figure>
                <figure className="min-w-0">
                  <img src={ub} alt={t.imageB} className="mx-auto block max-h-[60vh] max-w-full" />
                  <figcaption className="mt-1 text-center text-xs text-text-secondary">{t.imageB}</figcaption>
                </figure>
              </div>
            ) : mode === "diff" ? (
              diff && <CanvasView source={diff.canvas} label={t.m_diff} />
            ) : (
              <div ref={stage} dir="ltr" className="relative inline-block max-w-full touch-none select-none" onPointerDown={drag} onPointerMove={drag}>
                <img src={ua} alt={t.imageA} draggable={false} className="block max-h-[70vh] max-w-full" />
                <img
                  src={ub}
                  alt={t.imageB}
                  draggable={false}
                  className="absolute inset-0 h-full w-full"
                  style={mode === "onion" ? { opacity: opacity / 100 } : { clipPath: `inset(0 0 0 ${pos}%)` }}
                />
                {mode === "slider" && (
                  <>
                    <div className="pointer-events-none absolute inset-y-0 w-0.5 bg-white shadow-[0_0_0_1px_rgb(0_0_0/0.3)]" style={{ left: `${pos}%` }} />
                    <span className="pointer-events-none absolute top-2 rounded bg-black/60 px-1.5 py-0.5 text-[11px] text-white" style={{ left: 8 }}>
                      A
                    </span>
                    <span className="pointer-events-none absolute top-2 rounded bg-black/60 px-1.5 py-0.5 text-[11px] text-white" style={{ right: 8 }}>
                      B
                    </span>
                  </>
                )}
              </div>
            )}
          </Stage>
          {diff && (
            <>
              <Stats>
                <Stat label={t.changed} value={`${diff.pct.toFixed(2)}%`} hint={diff.size} />
                <Stat label={t.meanDiff} value={diff.mean.toFixed(2)} hint="0-255" />
                <Stat label="PSNR" value={Number.isFinite(diff.psnr) ? `${diff.psnr.toFixed(1)} dB` : t.identical} />
                <Stat label={t.sizes} value={`${a.w}×${a.h}`} hint={`${b.w}×${b.h}`} />
              </Stats>
              {mode === "diff" && (
                <div className="flex justify-end">
                  <DownloadButton data={diffBlob} filename="difference.png" c={c} />
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
