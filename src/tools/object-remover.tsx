"use client";
// Object remover: brush over what should go, then LaMa (Apache-2.0, ONNX) fills it in on WebGPU or the CPU, or a
// non-AI PatchMatch fill with nothing to download. Only the brushed regions (plus context) are processed, so big
// photos keep full resolution everywhere else. Undo/redo, before/after split, full-resolution download.
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Slider } from "@/components/ui/Slider";
import { Redo2, SplitView, Undo2, Wand2 } from "@/components/icons";
import { ChipGroup, ErrorText, FileDrop, FileResult, Panel, fmt, formatBytes, useUndo, useUrlState, type ToolProps } from "./kit";
import type { Engine, Inpainter } from "./_kit-ai-image/inpaint/remove";
import { LAMA_BYTES } from "./_kit-ai-image/inpaint/model";

type Stroke = { erase: boolean; r: number; pts: number[] };
type Hist = { v: number; strokes: Stroke[] };
type Model = { phase: "unknown" | "absent" | "downloading" | "loading" | "ready"; loaded: number; total: number; backend?: "webgpu" | "wasm"; webgpu?: boolean; cached?: boolean };

/** Longest side of the mask bitmap; the mask is scaled to the photo when removing. */
const MASK_MAX = 2048;
const TINT = "rgba(255, 72, 72, 1)";

function sampleScene(): Promise<File> {
  const W = 1200,
    H = 800;
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const g = cv.getContext("2d")!;
  const sky = g.createLinearGradient(0, 0, 0, H * 0.5);
  sky.addColorStop(0, "#7fb6e6");
  sky.addColorStop(1, "#cfe6f5");
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H * 0.5);
  const sea = g.createLinearGradient(0, H * 0.5, 0, H * 0.68);
  sea.addColorStop(0, "#2f7fae");
  sea.addColorStop(1, "#4fa6c4");
  g.fillStyle = sea;
  g.fillRect(0, H * 0.5, W, H * 0.18);
  const sand = g.createLinearGradient(0, H * 0.68, 0, H);
  sand.addColorStop(0, "#e8d3a6");
  sand.addColorStop(1, "#d4b57e");
  g.fillStyle = sand;
  g.fillRect(0, H * 0.68, W, H * 0.32);
  // Grain so the fill has texture to match.
  let s = 9;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 9000; i++) {
    const y = H * 0.68 + r() * H * 0.32;
    g.fillStyle = `rgba(120, 90, 50, ${0.05 + r() * 0.08})`;
    g.fillRect(r() * W, y, 2, 2);
  }
  for (let i = 0; i < 60; i++) {
    g.strokeStyle = "rgba(255,255,255,0.35)";
    g.beginPath();
    const y = H * 0.5 + r() * H * 0.18;
    const x = r() * W;
    g.moveTo(x, y);
    g.lineTo(x + 20 + r() * 40, y);
    g.stroke();
  }
  // Things to remove: a red buoy, a beach umbrella and a bin.
  g.fillStyle = "#d8322a";
  g.beginPath();
  g.arc(840, 470, 22, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = "#5a4630";
  g.lineWidth = 6;
  g.beginPath();
  g.moveTo(330, 700);
  g.lineTo(350, 520);
  g.stroke();
  g.fillStyle = "#f2a93b";
  g.beginPath();
  g.moveTo(250, 540);
  g.quadraticCurveTo(350, 440, 450, 540);
  g.closePath();
  g.fill();
  g.fillStyle = "#3d6b47";
  g.fillRect(900, 610, 60, 90);
  return new Promise((res) => cv.toBlob((b) => res(new File([b!], "beach-sample.jpg", { type: "image/jpeg" })), "image/jpeg", 0.92));
}

export default function ObjectRemover({ t, c }: ToolProps) {
  const [engine, setEngine] = useState<Engine>("ai");
  const [brush, setBrush] = useState(40);
  useUrlState({
    engine: { value: engine, set: (v) => (v === "ai" || v === "quick") && setEngine(v), default: "ai" },
    brush: { value: brush, set: (v) => setBrush(Math.max(4, Math.min(160, v))), default: 40 },
  });
  const [tool, setTool] = useState<"brush" | "erase">("brush");
  const [file, setFile] = useState<File | null>(null);
  const [size, setSize] = useState<{ w: number; h: number; mw: number; mh: number } | null>(null);
  const versions = useRef<HTMLCanvasElement[]>([]);
  const hist = useUndo<Hist>({ v: 0, strokes: [] });
  const [model, setModel] = useState<Model>({ phase: "unknown", loaded: 0, total: LAMA_BYTES });
  const [busy, setBusy] = useState<number | null>(null);
  const [err, setErr] = useState("");
  const [compare, setCompare] = useState(false);
  const [split, setSplit] = useState(50);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);

  const view = useRef<HTMLCanvasElement>(null);
  const maskCv = useRef<HTMLCanvasElement | null>(null);
  const live = useRef<Stroke | null>(null);
  const inp = useRef<Inpainter | null>(null);
  const [fitW, setFitW] = useState(0);
  const box = useRef<HTMLDivElement>(null);

  const worker = useCallback(async () => {
    if (!inp.current) {
      const { Inpainter } = await import("./_kit-ai-image/inpaint/remove");
      inp.current = new Inpainter();
    }
    return inp.current;
  }, []);
  useEffect(() => () => inp.current?.terminate(), []);

  const loadModel = useCallback(async () => {
    setErr("");
    const w = await worker();
    setModel((m) => ({ ...m, phase: "downloading" }));
    try {
      const backend = await w.load(
        (loaded, total) => setModel((m) => ({ ...m, phase: "downloading", loaded, total: total || m.total })),
        () => setModel((m) => ({ ...m, phase: "loading" })),
      );
      setModel((m) => ({ ...m, phase: "ready", backend }));
    } catch (e) {
      const kind = (e as { kind?: string }).kind;
      setModel((m) => ({ ...m, phase: "absent", cached: false }));
      if (kind !== "aborted") setErr(kind === "network" ? t.errNetwork : kind === "memory" ? t.errMemory : kind === "space" ? t.errSpace : t.errOther);
    }
  }, [worker, t]);

  // Is the model already on this device? (Checked once; loaded only when a photo is open.)
  useEffect(() => {
    if (engine !== "ai" || model.phase !== "unknown") return;
    let off = false;
    worker()
      .then((w) => w.status())
      .then((st) => !off && setModel((m) => ({ ...m, phase: "absent", webgpu: st.webgpu, cached: st.cached })))
      .catch(() => !off && setModel((m) => ({ ...m, phase: "absent" })));
    return () => {
      off = true;
    };
  }, [engine, model.phase, worker]);

  // Open a photo.
  const open = useCallback(
    async (files: File[]) => {
      const f = files[0];
      if (!f) return;
      setErr("");
      try {
        const bmp = await createImageBitmap(f, { imageOrientation: "from-image" } as ImageBitmapOptions);
        const cv = document.createElement("canvas");
        cv.width = bmp.width;
        cv.height = bmp.height;
        cv.getContext("2d")!.drawImage(bmp, 0, 0);
        bmp.close?.();
        const k = Math.min(1, MASK_MAX / Math.max(cv.width, cv.height));
        const mw = Math.max(1, Math.round(cv.width * k)),
          mh = Math.max(1, Math.round(cv.height * k));
        const m = document.createElement("canvas");
        m.width = mw;
        m.height = mh;
        maskCv.current = m;
        versions.current = [cv];
        hist.reset({ v: 0, strokes: [] });
        setSize({ w: cv.width, h: cv.height, mw, mh });
        setFile(f);
        setCompare(false);
      } catch {
        setErr(t.errImage);
      }
    },
    [hist, t.errImage],
  );

  // A model already on this device is loaded as soon as there is a photo to work on.
  useEffect(() => {
    if (file && engine === "ai" && model.cached && model.phase === "absent") loadModel();
  }, [file, engine, model.cached, model.phase, loadModel]);

  // Fit the view to its box.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setFitW(el.clientWidth));
    ro.observe(el);
    setFitW(el.clientWidth);
    return () => ro.disconnect();
  }, [file]);
  const disp = useMemo(() => {
    if (!size || !fitW) return null;
    const maxH = typeof window !== "undefined" ? Math.max(260, window.innerHeight * 0.68) : 600;
    const s = Math.min(fitW / size.w, maxH / size.h, 1.5);
    return { w: Math.round(size.w * s), h: Math.round(size.h * s), s };
  }, [size, fitW]);

  const paintStroke = (g: CanvasRenderingContext2D, st: Stroke) => {
    g.globalCompositeOperation = st.erase ? "destination-out" : "source-over";
    g.strokeStyle = TINT;
    g.fillStyle = TINT;
    g.lineCap = "round";
    g.lineJoin = "round";
    g.lineWidth = st.r * 2;
    const p = st.pts;
    if (p.length === 2) {
      g.beginPath();
      g.arc(p[0], p[1], st.r, 0, Math.PI * 2);
      g.fill();
    } else {
      g.beginPath();
      g.moveTo(p[0], p[1]);
      for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]);
      g.stroke();
    }
    g.globalCompositeOperation = "source-over";
  };
  const renderMask = useCallback(() => {
    const m = maskCv.current;
    if (!m) return;
    const g = m.getContext("2d")!;
    g.clearRect(0, 0, m.width, m.height);
    for (const st of hist.state.strokes) paintStroke(g, st);
    if (live.current) paintStroke(g, live.current);
  }, [hist.state.strokes]);

  const draw = useCallback(() => {
    const cv = view.current;
    const cur = versions.current[hist.state.v];
    if (!cv || !cur || !disp) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (cv.width !== Math.round(disp.w * dpr)) {
      cv.width = Math.round(disp.w * dpr);
      cv.height = Math.round(disp.h * dpr);
    }
    const g = cv.getContext("2d")!;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.imageSmoothingQuality = "high";
    g.drawImage(cur, 0, 0, cv.width, cv.height);
    if (compare && versions.current[0] && hist.state.v > 0) {
      const sx = (cv.width * split) / 100;
      g.save();
      g.beginPath();
      g.rect(0, 0, sx, cv.height);
      g.clip();
      g.drawImage(versions.current[0], 0, 0, cv.width, cv.height);
      g.restore();
      g.fillStyle = "#fff";
      g.fillRect(sx - dpr, 0, 2 * dpr, cv.height);
    } else if (maskCv.current) {
      g.globalAlpha = 0.5;
      g.drawImage(maskCv.current, 0, 0, cv.width, cv.height);
      g.globalAlpha = 1;
    }
    if (cursor && !compare && busy === null) {
      g.strokeStyle = "rgba(255,255,255,0.95)";
      g.lineWidth = 1.5 * dpr;
      g.beginPath();
      g.arc(cursor.x * dpr, cursor.y * dpr, (brush / 2) * dpr, 0, Math.PI * 2);
      g.stroke();
      g.strokeStyle = "rgba(0,0,0,0.6)";
      g.lineWidth = 1 * dpr;
      g.beginPath();
      g.arc(cursor.x * dpr, cursor.y * dpr, (brush / 2) * dpr + 1.5 * dpr, 0, Math.PI * 2);
      g.stroke();
    }
  }, [hist.state.v, disp, compare, split, cursor, brush, busy]);

  useEffect(() => {
    renderMask();
    draw();
  }, [renderMask, draw]);

  // Result blob for download (at full resolution, in the photo's own format where possible).
  useEffect(() => {
    setBlob(null);
    const cur = versions.current[hist.state.v];
    if (!cur || hist.state.v === 0 || !file) return;
    const type = /jpe?g/i.test(file.type) ? "image/jpeg" : /webp/i.test(file.type) ? "image/webp" : "image/png";
    let off = false;
    const id = setTimeout(() => cur.toBlob((b) => !off && setBlob(b), type, 0.95), 200);
    return () => {
      off = true;
      clearTimeout(id);
    };
  }, [hist.state.v, file]);

  const toMask = (e: RPointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const m = maskCv.current!;
    return { x: ((e.clientX - r.left) / r.width) * m.width, y: ((e.clientY - r.top) / r.height) * m.height, k: m.width / r.width };
  };
  const onDown = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (compare || busy !== null || !maskCv.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = toMask(e);
    live.current = { erase: tool === "erase", r: (brush / 2) * p.k, pts: [p.x, p.y] };
    renderMask();
    draw();
  };
  const onMove = (e: RPointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    setCursor(e.pointerType === "mouse" ? { x: e.clientX - r.left, y: e.clientY - r.top } : null);
    if (!live.current) return;
    const p = toMask(e);
    live.current.pts.push(p.x, p.y);
    renderMask();
    draw();
  };
  const onUp = () => {
    const st = live.current;
    live.current = null;
    if (st) hist.set((h) => ({ ...h, strokes: [...h.strokes, st] }));
  };

  const hasMask = hist.state.strokes.some((s) => !s.erase);
  const aiReady = model.phase === "ready";
  const canRun = !!size && hasMask && busy === null && (engine === "quick" || aiReady);

  const run = useCallback(async () => {
    if (!size || !maskCv.current || busy !== null) return;
    if (!hasMask) return setErr(t.paintFirst);
    if (engine === "ai" && !aiReady) return;
    setErr("");
    setBusy(0);
    try {
      const m = maskCv.current;
      const a = m.getContext("2d")!.getImageData(0, 0, m.width, m.height).data;
      const mask = new Uint8Array(m.width * m.height);
      for (let i = 0; i < mask.length; i++) mask[i] = a[i * 4 + 3] > 40 ? 1 : 0;
      const w = await worker();
      const { removeObjects } = await import("./_kit-ai-image/inpaint/remove");
      const out = await removeObjects(versions.current[hist.state.v], mask, m.width, m.height, engine, w, (f) => setBusy(f));
      versions.current = [...versions.current, out];
      hist.set({ v: versions.current.length - 1, strokes: [] });
    } catch (e) {
      const kind = (e as { kind?: string }).kind;
      setErr(kind === "memory" ? t.errMemory : t.errOther);
    } finally {
      setBusy(null);
    }
  }, [size, busy, hasMask, engine, aiReady, worker, hist, t]);

  // Keyboard shortcuts (not while typing).
  useEffect(() => {
    if (!file) return;
    const on = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el?.closest("input, textarea, select, [contenteditable=true], [role=slider]") || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "b" || e.key === "B") setTool("brush");
      else if (e.key === "e" || e.key === "E") setTool("erase");
      else if (e.key === "[") setBrush((b) => Math.max(4, Math.round(b / 1.25)));
      else if (e.key === "]") setBrush((b) => Math.min(160, Math.round(b * 1.25)));
      else if (e.key === "c" || e.key === "C") setCompare((x) => !x);
      else if (e.key === "Enter" && canRun) run();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [file, canRun, run]);

  const pct = (x: number) => Math.round(x * 100);
  const outName = file ? file.name.replace(/(\.[a-z0-9]+)?$/i, (ext) => `-cleaned${/jpe?g|webp/i.test(file.type) ? ext || ".jpg" : ".png"}`) : "image.png";

  const modelPanel =
    engine === "ai" && model.phase !== "ready" ? (
      <Panel className="space-y-2">
        <h2 className="text-sm font-semibold text-text-primary">{t.modelTitle}</h2>
        {model.phase === "downloading" || model.phase === "loading" ? (
          <>
            <p className="text-sm text-text-secondary" aria-live="polite">
              {model.phase === "loading" ? t.modelLoading : fmt(t.modelProgress, { loaded: formatBytes(model.loaded), total: formatBytes(model.total) })}
            </p>
            <div className="h-1.5 overflow-hidden rounded-full bg-surface-tertiary" aria-hidden="true">
              <div className="h-full rounded-full bg-accent-primary transition-[width] motion-reduce:transition-none" style={{ width: `${model.phase === "loading" ? 100 : pct(model.loaded / (model.total || 1))}%` }} />
            </div>
            {model.phase === "downloading" && (
              <Button type="button" size="sm" variant="secondary" onClick={() => inp.current?.cancel()}>
                {t.modelCancel}
              </Button>
            )}
          </>
        ) : (
          <>
            <p className="text-sm text-text-secondary">{t.modelNeeded}</p>
            {model.webgpu === false && <p className="text-xs text-text-tertiary">{t.noGpu}</p>}
            <Button type="button" size="sm" onClick={loadModel}>
              {t.modelDownload} ({formatBytes(LAMA_BYTES)})
            </Button>
          </>
        )}
      </Panel>
    ) : null;

  const engineChips = (
    <div className="space-y-1">
      <ChipGroup label={t.engine} value={engine} onChange={(v) => setEngine(v as Engine)} options={[{ value: "ai", label: t.engineAi }, { value: "quick", label: t.engineQuick }]} />
      <p className="text-xs text-text-tertiary">
        {engine === "ai" ? t.engineAiHint : t.engineQuickHint}
        {engine === "ai" && aiReady && ` ${fmt(t.modelReady, { backend: model.backend === "webgpu" ? t.backendGpu : t.backendCpu })}`}
      </p>
    </div>
  );

  if (!file || !size)
    return (
      <div className="space-y-4">
        <FileDrop accept="image/jpeg,image/png,image/webp,image/avif,image/bmp" onFiles={open} c={c} hint={t.hint} sample={async () => [await sampleScene()]} />
        <ErrorText variant="panel" msg={err} />
        <Panel className="space-y-3">{engineChips}</Panel>
        {modelPanel}
        <p className="text-xs text-text-tertiary">{t.privacy}</p>
      </div>
    );

  return (
    <div className="space-y-4">
      <Panel className="space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <ChipGroup label={t.tool} value={tool} onChange={(v) => setTool(v as "brush" | "erase")} options={[{ value: "brush", label: t.brush }, { value: "erase", label: t.eraser }]} />
          <div className="min-w-0 flex-1 basis-48">
            <Slider label={t.brushSize} value={brush} onChange={setBrush} min={4} max={160} step={1} formatValue={(v) => `${v} px`} thumbLabel={t.brushSize} />
          </div>
          <div className="flex items-center gap-1.5">
            <IconButton label={t.undo} variant="secondary" size="md" disabled={!hist.canUndo || busy !== null} onClick={hist.undo}>
              <Undo2 size={16} className="rtl:-scale-x-100" />
            </IconButton>
            <IconButton label={t.redo} variant="secondary" size="md" disabled={!hist.canRedo || busy !== null} onClick={hist.redo}>
              <Redo2 size={16} className="rtl:-scale-x-100" />
            </IconButton>
            <Button type="button" variant={compare ? "primary" : "secondary"} className="gap-1.5" disabled={hist.state.v === 0} aria-pressed={compare} onClick={() => setCompare((x) => !x)}>
              <SplitView size={16} aria-hidden="true" />
              {t.compare}
            </Button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" className="gap-1.5" disabled={!canRun} onClick={run}>
            <Wand2 size={16} aria-hidden="true" />
            {busy !== null ? fmt(t.removing, { pct: pct(busy) }) : t.remove}
          </Button>
          <Button type="button" variant="secondary" disabled={!hist.state.strokes.length || busy !== null} onClick={() => hist.set((h) => ({ ...h, strokes: [] }))}>
            {t.clearMask}
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setFile(null);
              setSize(null);
              versions.current = [];
            }}
          >
            {t.newPhoto}
          </Button>
          {!hasMask && busy === null && <span className="text-xs text-text-tertiary">{t.paintFirst}</span>}
        </div>
      </Panel>

      <ErrorText variant="panel" msg={err} />
      {modelPanel}

      <div ref={box} className="flex min-w-0 flex-col items-center gap-2">
        {disp && (
          <div className="relative" style={{ width: disp.w, height: disp.h }}>
            <canvas
              ref={view}
              role="img"
              aria-label={t.canvasLabel}
              className={`block h-full w-full touch-none rounded-lg ${compare ? "cursor-ew-resize" : "cursor-none"} ${busy !== null ? "opacity-80" : ""}`}
              style={{ width: disp.w, height: disp.h }}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
              onPointerLeave={() => setCursor(null)}
            />
            {compare && (
              <>
                <span className="pointer-events-none absolute start-2 top-2 rounded bg-black/60 px-1.5 py-0.5 text-xs text-white" dir="auto">
                  {t.before}
                </span>
                <span className="pointer-events-none absolute end-2 top-2 rounded bg-black/60 px-1.5 py-0.5 text-xs text-white" dir="auto">
                  {t.after}
                </span>
              </>
            )}
            {busy !== null && (
              <div className="absolute inset-x-0 bottom-0 h-1 overflow-hidden rounded-b-lg bg-black/20" aria-hidden="true">
                <div className="h-full bg-accent-primary transition-[width] motion-reduce:transition-none" style={{ width: `${pct(busy)}%` }} />
              </div>
            )}
          </div>
        )}
        {compare && disp && (
          <div className="w-full" style={{ maxWidth: disp.w }} dir="ltr">
            <Slider label={t.split} value={split} onChange={setSplit} min={0} max={100} step={1} formatValue={(v) => `${v}%`} thumbLabel={t.split} />
            <p className="text-xs text-text-tertiary">{t.compareOn}</p>
          </div>
        )}
        <p className="text-xs text-text-tertiary">
          {size.w} x {size.h} · {t.keys}
        </p>
      </div>

      <FileResult c={c} blob={blob} filename={outName} before={file.size} />
      <Panel className="space-y-3">{engineChips}</Panel>
      <p className="text-xs text-text-tertiary">{t.privacy}</p>
    </div>
  );
}
