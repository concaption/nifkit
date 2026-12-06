"use client";
import { useEffect, useRef, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Slider } from "@/components/ui/Slider";
import { cn } from "@/lib/utils";
import { Segmented, fmt, type ToolProps } from "./kit";
import { nextFrame, renderPageWidth, type PdfjsDoc } from "./_pdf/core";
import { usePdfjs } from "./_pdf/pages";
import { samplePdf } from "./_pdf/sample";
import { PdfInput, usePdfFile } from "./_pdf/PdfFile";
import { TextDiff } from "./_hyp-gap/TextDiff";

type Mode = "side" | "overlay" | "blink" | "diff" | "text";
const W = 1000;
/** Difference-image paint colours (data, not UI chrome): the legend swatches use the same values. */
const ADDED = "#16a34a";
const REMOVED = "#dc2626";

/** Render page n (1-based) of doc at a fixed width onto a canvas of exactly w x h (letterboxed), or a blank one. */
async function pageCanvas(doc: PdfjsDoc, n: number, w: number, h?: number) {
  const out = document.createElement("canvas");
  if (n > doc.numPages) {
    out.width = w;
    out.height = h ?? Math.round(w * 1.414);
    const x = out.getContext("2d")!;
    x.fillStyle = "#fff";
    x.fillRect(0, 0, out.width, out.height);
    return out;
  }
  const cv = await renderPageWidth(doc, n, w);
  if (!h || h === cv.height) return cv;
  out.width = w;
  out.height = h;
  const x = out.getContext("2d")!;
  x.fillStyle = "#fff";
  x.fillRect(0, 0, w, h);
  x.drawImage(cv, 0, 0);
  return out;
}

/** Fraction of pixels that differ noticeably, plus an optional coloured difference image. */
function diff(a: HTMLCanvasElement, b: HTMLCanvasElement, paint?: HTMLCanvasElement) {
  const w = Math.min(a.width, b.width),
    h = Math.min(a.height, b.height);
  const da = a.getContext("2d")!.getImageData(0, 0, w, h).data;
  const db = b.getContext("2d")!.getImageData(0, 0, w, h).data;
  const out = paint ? new ImageData(w, h) : null;
  let changed = 0;
  for (let i = 0; i < da.length; i += 4) {
    const la = 0.299 * da[i] + 0.587 * da[i + 1] + 0.114 * da[i + 2];
    const lb = 0.299 * db[i] + 0.587 * db[i + 1] + 0.114 * db[i + 2];
    const d = Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2]);
    const hit = d > 60;
    if (hit) changed++;
    if (out) {
      const faded = 235 + (la / 255) * 20;
      if (hit && lb < la) out.data.set([22, 163, 74, 255], i); // added in B
      else if (hit) out.data.set([220, 38, 38, 255], i); // removed from A
      else out.data.set([faded, faded, faded, 255], i);
    }
  }
  if (paint && out) {
    paint.width = w;
    paint.height = h;
    paint.getContext("2d")!.putImageData(out, 0, 0);
  }
  return changed / (w * h);
}

function Canvas({ src, className, style }: { src: HTMLCanvasElement | null; className?: string; style?: React.CSSProperties }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c || !src) return;
    c.width = src.width;
    c.height = src.height;
    c.getContext("2d")!.drawImage(src, 0, 0);
  }, [src]);
  return <canvas ref={ref} className={cn("block h-auto w-full bg-white", className)} style={style} />;
}

export default function PdfCompare({ t, c }: ToolProps) {
  const a = usePdfFile();
  const b = usePdfFile();
  const { doc: da } = usePdfjs(a.bytes);
  const { doc: db } = usePdfjs(b.bytes);
  const [mode, setMode] = useState<Mode>("side");
  const [page, setPage] = useState(1);
  const [mix, setMix] = useState(50);
  const [blinkB, setBlinkB] = useState(false);
  const [scores, setScores] = useState<number[]>([]);
  const [scanning, setScanning] = useState("");
  const [view, setView] = useState<{ a: HTMLCanvasElement; b: HTMLCanvasElement; d: HTMLCanvasElement; score: number } | null>(null);
  const total = Math.max(da?.numPages ?? 0, db?.numPages ?? 0);
  const isText = mode === "text";

  useEffect(() => {
    setScores([]);
    setPage(1);
    if (!da || !db) return;
    let live = true;
    (async () => {
      const out: number[] = [];
      const n = Math.max(da.numPages, db.numPages);
      for (let i = 1; i <= n && live; i++) {
        setScanning(`${i} / ${n}`);
        const x = await pageCanvas(da, i, 240);
        const y = await pageCanvas(db, i, 240, x.height);
        out.push(diff(x, y));
        setScores([...out]);
        await nextFrame();
      }
      if (live) setScanning("");
    })();
    return () => {
      live = false;
    };
  }, [da, db]);

  useEffect(() => {
    if (!da || !db) return setView(null);
    if (isText) return;
    let live = true;
    (async () => {
      const x = await pageCanvas(da, page, W);
      const y = await pageCanvas(db, page, W, x.height);
      const d = document.createElement("canvas");
      const score = diff(x, y, d);
      if (live) setView({ a: x, b: y, d, score });
    })();
    return () => {
      live = false;
    };
  }, [da, db, page, isText]);

  useEffect(() => {
    if (mode !== "blink") return;
    const id = setInterval(() => setBlinkB((v) => !v), 700);
    return () => clearInterval(id);
  }, [mode]);

  const changedPages = scores.filter((s) => s > 0.0005).length;
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-2">
          <p className="text-sm font-medium text-text-primary">{t.original}</p>
          <PdfInput pdf={a} t={t} c={c} sample={async () => (b.file || samplePdf({ variant: 1, file: "quarterly-report-v2.pdf" }).then((f) => b.pick(f)), [await samplePdf()])} />
        </div>
        <div className="space-y-2">
          <p className="text-sm font-medium text-text-primary">{t.changed}</p>
          <PdfInput pdf={b} t={t} c={c} sample={async () => [await samplePdf({ variant: 1, file: "quarterly-report-v2.pdf" })]} />
        </div>
      </div>
      {da && db && (
        <>
          {mode !== "text" && <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-text-secondary tabular-nums" aria-live="polite">
            <span>
              {t.changedPages}: <b className="font-semibold text-text-primary">{scanning ? `${changedPages}...` : changedPages}</b>
            </span>
            <span>
              {t.thisPage}: <b className="font-semibold text-text-primary">{view ? `${(view.score * 100).toFixed(2)}%` : "-"}</b>
            </span>
            {da.numPages !== db.numPages && (
              <span>
                {t.pagesA}: {da.numPages} · {t.pagesB}: {db.numPages}
              </span>
            )}
          </p>}
          <div className="panel flex flex-wrap items-end gap-4">
            <Segmented
              label={t.view}
              value={mode}
              onChange={setMode}
              options={[
                { value: "side", label: t.side },
                { value: "overlay", label: t.overlay },
                { value: "blink", label: t.blink },
                { value: "diff", label: t.difference },
                { value: "text", label: t.textMode },
              ]}
            />
            {mode === "overlay" && (
              <div className="w-56">
                <Slider label={t.mix} value={mix} onChange={setMix} min={0} max={100} showValue formatValue={(v) => `${100 - v} / ${v}`} thumbLabel={t.mix} />
              </div>
            )}
            {mode === "diff" && (
              <p className="flex flex-wrap items-center gap-3 text-xs text-text-secondary">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-sm" style={{ background: REMOVED }} />
                  {t.removed}
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-sm" style={{ background: ADDED }} />
                  {t.added}
                </span>
              </p>
            )}
          </div>
          {mode === "text" ? (
            <TextDiff da={da} db={db} t={t} c={c} page={Math.min(page, total)} setPage={setPage} names={[a.file?.name ?? "A", b.file?.name ?? "B"]} />
          ) : (
          <div className="grid gap-4 lg:grid-cols-[12rem_minmax(0,1fr)]">
            <ul className="flex max-h-[70vh] gap-2 overflow-auto lg:flex-col" aria-label={t.pagesList}>
              {Array.from({ length: total }, (_, i) => (
                <li key={i} className="shrink-0">
                  <button type="button" onClick={() => setPage(i + 1)} aria-current={page === i + 1} className={cn("flex w-full items-center justify-between gap-2 rounded-lg border px-3 py-1.5 text-sm", page === i + 1 ? "border-brand-primary bg-brand-primary-light" : "border-border bg-surface-card hover:border-border-hover")}>
                    <span className="tabular-nums">{fmt(t.page, { n: i + 1 })}</span>
                    {scores[i] === undefined ? <span className="text-xs text-text-muted">...</span> : <Badge variant={scores[i] <= 0.0005 ? "success" : scores[i] < 0.02 ? "warning" : "error"}>{scores[i] <= 0.0005 ? t.same : `${(scores[i] * 100).toFixed(1)}%`}</Badge>}
                  </button>
                </li>
              ))}
            </ul>
            <div className="subpanel min-w-0">
              {view &&
                (mode === "side" ? (
                  <div className="grid grid-cols-2 gap-3">
                    <Canvas src={view.a} className="shadow-card" />
                    <Canvas src={view.b} className="shadow-card" />
                  </div>
                ) : mode === "overlay" ? (
                  <div className="relative mx-auto max-w-3xl shadow-card">
                    <Canvas src={view.a} />
                    <Canvas src={view.b} className="absolute inset-0" style={{ opacity: mix / 100 }} />
                  </div>
                ) : mode === "blink" ? (
                  <div className="relative mx-auto max-w-3xl shadow-card">
                    <Canvas src={blinkB ? view.b : view.a} />
                    <span className="absolute end-2 top-2">
                      <Badge variant="brand">{blinkB ? "B" : "A"}</Badge>
                    </span>
                  </div>
                ) : (
                  <div className="mx-auto max-w-3xl shadow-card">
                    <Canvas src={view.d} />
                  </div>
                ))}
            </div>
          </div>
          )}
          {mode !== "text" && <p className="text-xs text-text-tertiary">{t.note}</p>}
        </>
      )}
    </div>
  );
}
