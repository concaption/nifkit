"use client";
// One canvas editor shared by every social image tool: size presets per platform,
// safe-zone guides, image crop/fit/fill, background, text layers and export.
import { useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Textarea } from "@/components/ui/Textarea";
import { ArrowLeftRight, Copy, Download, ImagePlus, Plus, RotateCcw, RotateCw, Sparkles, Trash2, Undo2 } from "@/components/icons";
import { cn } from "@/lib/utils";
import { Check, Controls, ErrorText, FileDrop, Panel, Segmented, baseName, download, fmt, formatBytes, type ToolProps } from "../kit";
import { byId, type Guide, type Preset } from "./presets";
import { FONT_STACKS, loadImage, newLayer, renderScene, renderToBlob, type BgKind, type Box, type Fit, type Scene, type Shape, type TextLayer } from "./render";
import { ColorField, Grow, MoreBtn, Section } from "./ui";
import { samplePhoto } from "./sample";

export type EditorMode = "design" | "resize" | "avatar";

export type EditorProps = ToolProps & {
  /** Preset ids offered, first is the default. */
  presets: string[];
  mode?: EditorMode;
  /** Allow a free width x height. */
  custom?: boolean;
  /** Starting text layer (text comes from t.sampleText), or null for none. */
  starter?: Partial<TextLayer> | null;
  /** Default background. */
  bg?: { kind: BgKind; color1: string; color2: string; angle?: number };
  /** Filename prefix for downloads. */
  prefix: string;
};

type Format = "png" | "jpeg" | "webp";
type Pane = "image" | "background" | "text" | "guides";

const GRADIENTS: [string, string][] = [
  ["#0f172a", "#4f46e5"],
  ["#f97316", "#db2777"],
  ["#0ea5e9", "#22c55e"],
  ["#111827", "#374151"],
  ["#fde68a", "#f59e0b"],
  ["#a855f7", "#ec4899"],
  ["#14b8a6", "#0f766e"],
  ["#ffffff", "#e5e7eb"],
];

export default function ImageEditor({ t, c, presets, mode = "design", custom, starter = null, bg, prefix }: EditorProps) {
  const avatar = mode === "avatar";
  const resize = mode === "resize";
  const options = useMemo(() => presets.map(byId), [presets]);
  const [presetId, setPresetId] = useState(presets[0]);
  const [cw, setCw] = useState<number | null>(1200);
  const [ch, setCh] = useState<number | null>(800);
  const isCustom = presetId === "custom";
  const preset: Preset = isCustom ? { id: "custom", key: "custom", platform: "", w: clampSize(cw), h: clampSize(ch) } : (options.find((p) => p.id === presetId) ?? options[0]);
  const W = preset.w;
  const H = preset.h;

  // image
  const [file, setFile] = useState<File | null>(null);
  const [src, setSrc] = useState<{ img: CanvasImageSource; w: number; h: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [fit, setFit] = useState<Fit>(resize ? "fit" : "fill");
  const [zoom, setZoom] = useState(100);
  const [ox, setOx] = useState(0);
  const [oy, setOy] = useState(0);
  const [rotation, setRotation] = useState(0);
  const [flip, setFlip] = useState(false);
  const [tint, setTint] = useState(0);
  const [tintColor, setTintColor] = useState("#000000");
  // background
  const [bgKind, setBgKind] = useState<BgKind>(bg?.kind ?? (resize ? "blur" : "gradient"));
  const [color1, setColor1] = useState(bg?.color1 ?? GRADIENTS[0][0]);
  const [color2, setColor2] = useState(bg?.color2 ?? GRADIENTS[0][1]);
  const [angle, setAngle] = useState(bg?.angle ?? 135);
  // text
  const [layers, setLayers] = useState<TextLayer[]>(() => (starter ? [newLayer(t.sampleText ?? "", starter)] : []));
  const [selId, setSelId] = useState<number | null>(layers[0]?.id ?? null);
  const sel = layers.find((l) => l.id === selId) ?? null;
  // avatar
  const [shape, setShape] = useState<Shape>(avatar ? "circle" : "rect");
  const [ring, setRing] = useState(0);
  const [ringColor, setRingColor] = useState("#ffffff");
  // guides and export
  const [guideState, setGuideState] = useState<Record<string, boolean>>({});
  const [thirds, setThirds] = useState(false);
  const [center, setCenter] = useState(false);
  const [format, setFormat] = useState<Format>(avatar ? "png" : "jpeg");
  const [quality, setQuality] = useState(92);
  const [busy, setBusy] = useState(false);
  const [sampling, setSampling] = useState(false);
  const [moreText, setMoreText] = useState(false);
  const [moreImage, setMoreImage] = useState(false);
  const [pane, setPane] = useState<Pane>(resize || avatar ? "image" : starter ? "text" : "image");
  const [batch, setBatch] = useState<string[]>(() => presets.slice(0, 3));

  const scene: Scene = {
    w: W,
    h: H,
    bg: bgKind === "blur" && !src ? "color" : bgKind,
    color1,
    color2,
    angle,
    img: src?.img ?? null,
    imgW: src?.w ?? 1,
    imgH: src?.h ?? 1,
    fit,
    zoom: zoom / 100,
    ox,
    oy,
    rotation,
    flip,
    tint,
    tintColor,
    layers,
    shape: avatar ? shape : "rect",
    ring: avatar ? ring : 0,
    ringColor,
  };

  const cv = useRef<HTMLCanvasElement>(null);
  const boxes = useRef<Box[]>([]);
  const sceneRef = useRef(scene);
  sceneRef.current = scene;
  const raf = useRef(0);
  useEffect(() => {
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => {
      if (cv.current) boxes.current = renderScene(cv.current, sceneRef.current);
    });
    return () => cancelAnimationFrame(raf.current);
  });

  async function take(files: File[]) {
    const f = files[0];
    if (!f) return;
    setErr(null);
    try {
      const r = await loadImage(f);
      if (typeof ImageBitmap !== "undefined" && src?.img instanceof ImageBitmap) src.img.close();
      setSrc(r);
      setFile(f);
      setZoom(100);
      setOx(0);
      setOy(0);
      setRotation(0);
      setFlip(false);
    } catch {
      setErr(t.badImage);
    }
  }

  async function trySample() {
    setSampling(true);
    try {
      await take([await samplePhoto(avatar ? 2 : 0)]);
    } finally {
      setSampling(false);
    }
  }

  function resetImage() {
    setZoom(100);
    setOx(0);
    setOy(0);
    setRotation(0);
    setFlip(false);
  }

  const upd = (patch: Partial<TextLayer>) => setLayers((ls) => ls.map((l) => (l.id === selId ? { ...l, ...patch } : l)));
  const setL =
    <K extends keyof TextLayer>(k: K) =>
    (v: TextLayer[K]) =>
      upd({ [k]: v } as Partial<TextLayer>);
  function addLayer(dup = false) {
    const l = dup && sel ? newLayer(sel.text, { ...sel, y: Math.min(0.95, sel.y + 0.08) }) : newLayer(t.newText ?? "", { y: layers.length ? 0.75 : 0.5 });
    setLayers((ls) => [...ls, l]);
    setSelId(l.id);
    setPane("text");
  }
  function removeLayer() {
    setLayers((ls) => ls.filter((l) => l.id !== selId));
    setSelId(layers.find((l) => l.id !== selId)?.id ?? null);
  }

  // dragging: grab a text layer if hit, otherwise pan the image
  const drag = useRef<{ kind: "text" | "image"; id?: number; sx: number; sy: number; ax: number; ay: number } | null>(null);
  function point(e: RPointerEvent) {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
  }
  function onDown(e: RPointerEvent<HTMLDivElement>) {
    const p = point(e);
    const hit = [...boxes.current].reverse().find((b) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h);
    if (hit) {
      const l = layers.find((x) => x.id === hit.id)!;
      setSelId(hit.id);
      drag.current = { kind: "text", id: hit.id, sx: p.x, sy: p.y, ax: l.x, ay: l.y };
    } else if (src) {
      drag.current = { kind: "image", sx: p.x, sy: p.y, ax: ox, ay: oy };
    } else return;
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function onMove(e: RPointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d) return;
    const p = point(e);
    const dx = (p.x - d.sx) / W;
    const dy = (p.y - d.sy) / H;
    if (d.kind === "text") {
      let nx = clamp(d.ax + dx, 0, 1);
      let ny = clamp(d.ay + dy, 0, 1);
      if (Math.abs(nx - 0.5) < 0.015) nx = 0.5;
      if (Math.abs(ny - 0.5) < 0.015) ny = 0.5;
      setLayers((ls) => ls.map((l) => (l.id === d.id ? { ...l, x: nx, y: ny } : l)));
    } else {
      setOx(clamp(d.ax + dx, -1.5, 1.5));
      setOy(clamp(d.ay + dy, -1.5, 1.5));
    }
  }
  const onUp = () => (drag.current = null);

  const ext = format === "jpeg" ? "jpg" : format;
  const nameFor = (p: { id: string; w: number; h: number }) => `${file ? baseName(file.name) : prefix}-${p.id === "custom" ? "" : p.id + "-"}${p.w}x${p.h}.${ext}`;
  async function exportOne() {
    setBusy(true);
    try {
      const blob = await renderToBlob(scene, `image/${format}`, quality / 100);
      download(blob, nameFor(preset));
    } catch {
      setErr(t.exportFailed);
    } finally {
      setBusy(false);
    }
  }
  async function exportBatch() {
    if (!batch.length) return;
    setBusy(true);
    try {
      const { default: JSZip } = await import("jszip");
      const zip = new JSZip();
      for (const id of batch) {
        const p = byId(id);
        const blob = await renderToBlob({ ...scene, w: p.w, h: p.h }, `image/${format}`, quality / 100);
        zip.file(nameFor(p), blob);
        await new Promise((r) => setTimeout(r, 0));
      }
      download(await zip.generateAsync({ type: "blob" }), `${file ? baseName(file.name) : prefix}-sizes.zip`);
    } catch {
      setErr(t.exportFailed);
    } finally {
      setBusy(false);
    }
  }

  const guides: Guide[] = preset.guides ?? [];
  const gKey = (g: Guide) => `${preset.id}:${g.key}`;
  const guideOn = (g: Guide) => guideState[gKey(g)] ?? !!g.on;
  const anyAvoid = guides.some((g) => guideOn(g) && g.shapes.some((s) => s.mode === "avoid"));
  const anyKeep = guides.some((g) => guideOn(g) && g.shapes.some((s) => s.mode === "keep"));

  const presetOptions = [...options.map((p) => ({ value: p.id, label: `${p.platform ? p.platform + " - " : ""}${t[p.key] ?? p.id}`, description: `${p.w} × ${p.h}` })), ...(custom ? [{ value: "custom", label: t.customSize, description: "" }] : [])];
  const fontOptions = FONT_STACKS.map((f) => ({ value: f.value, label: t[f.key] ?? f.key }));
  const paneOptions: { value: Pane; label: string }[] = [
    { value: "image", label: t.paneImage },
    { value: "background", label: t.paneBackground },
    { value: "text", label: t.paneText },
    { value: "guides", label: t.paneGuides },
  ];

  return (
    <div className="space-y-4">
      <Controls>
        {presetOptions.length > 1 && <Select label={t.size} value={presetId} onChange={setPresetId} options={presetOptions} containerClassName="w-full sm:w-80" searchable={presetOptions.length > 12} />}
        {isCustom && (
          <>
            <NumberField label={t.width} value={cw} onChange={setCw} min={16} max={8192} suffix="px" className="w-32" />
            <NumberField label={t.height} value={ch} onChange={setCh} min={16} max={8192} suffix="px" className="w-32" />
          </>
        )}
        <div className="flex h-10 items-center text-sm text-text-secondary" dir="ltr">
          {W} × {H} px
        </div>
        <div className="ms-auto flex flex-wrap items-end gap-3">
          <Segmented
            label={t.format}
            value={format}
            onChange={setFormat}
            options={[
              { value: "jpeg", label: "JPG" },
              { value: "png", label: "PNG" },
              { value: "webp", label: "WebP" },
            ]}
          />
          <Button variant="primary" className="gap-1.5" isLoading={busy} onClick={exportOne}>
            <Download size={16} aria-hidden="true" />
            {c.download}
          </Button>
        </div>
      </Controls>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <Panel className="min-w-0 space-y-3 self-start lg:sticky lg:top-20">
          <div className="flex justify-center">
            <div
              className="relative touch-none select-none overflow-hidden rounded-lg border border-border shadow-xs"
              style={{
                width: `min(100%, calc(68vh * ${W / H}))`,
                aspectRatio: `${W} / ${H}`,
                cursor: src || layers.length ? "move" : "default",
                backgroundImage: "repeating-conic-gradient(rgb(128 128 128 / 0.18) 0 25%, transparent 0 50%)",
                backgroundSize: "16px 16px",
              }}
              onPointerDown={onDown}
              onPointerMove={onMove}
              onPointerUp={onUp}
              onPointerCancel={onUp}
            >
              <canvas ref={cv} width={W} height={H} className="block h-full w-full" role="img" aria-label={t.preview} />
              <GuideOverlay w={W} h={H} guides={guides.filter(guideOn)} thirds={thirds} center={center} avatarCircle={avatar && shape === "rect"} />
            </div>
          </div>
          <p className="text-center text-xs text-text-tertiary">{t.dragHint}</p>
          {(anyAvoid || anyKeep) && (
            <div className="flex flex-wrap justify-center gap-4 text-xs text-text-secondary">
              {anyAvoid && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-3 w-3 rounded-sm border border-[rgb(239_68_68)] bg-[rgb(239_68_68/0.35)]" aria-hidden="true" />
                  {t.legendAvoid}
                </span>
              )}
              {anyKeep && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-3 w-3 rounded-sm border-2 border-dashed border-[rgb(14_165_233)]" aria-hidden="true" />
                  {t.legendKeep}
                </span>
              )}
            </div>
          )}
          <ErrorText msg={err} />
        </Panel>

        <Panel className="min-w-0 space-y-4">
          <Segmented label={t.panel} value={pane} onChange={setPane} options={paneOptions} />

          {pane === "image" && (
            <div className="space-y-4">
              {src && file ? (
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-surface-section px-3 py-2">
                  <span className="min-w-0 flex-1 truncate text-sm text-text-primary" dir="auto">
                    {file.name}
                  </span>
                  <span className="text-xs text-text-tertiary" dir="ltr">
                    {src.w} × {src.h} · {formatBytes(file.size)}
                  </span>
                  <IconButton label={c.remove} variant="danger" size="sm" onClick={() => (setSrc(null), setFile(null))}>
                    <Trash2 aria-hidden="true" />
                  </IconButton>
                </div>
              ) : null}
              <FileDrop accept="image/*" onFiles={take} c={c} compact hint={src ? t.replaceHint : t.imageHint} />
              {!src && t.trySample && (
                <div className="flex justify-center">
                  <Button size="sm" variant="secondary" className="gap-1.5" isLoading={sampling} onClick={trySample}>
                    <Sparkles size={15} aria-hidden="true" />
                    {t.trySample}
                  </Button>
                </div>
              )}
              {src && (
                <>
                  <Segmented
                    label={t.fit}
                    value={fit}
                    onChange={(v) => (setFit(v), setZoom(100), setOx(0), setOy(0))}
                    options={[
                      { value: "fill", label: t.fitFill },
                      { value: "fit", label: t.fitFit },
                      { value: "stretch", label: t.fitStretch },
                    ]}
                  />
                  <p className="text-xs text-text-tertiary">{fit === "fill" ? t.fitFillHint : fit === "fit" ? t.fitFitHint : t.fitStretchHint}</p>
                  <Slider label={t.zoom} value={zoom} onChange={setZoom} min={10} max={400} showValue formatValue={(v) => `${v}%`} thumbLabel={t.zoom} />
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => setRotation((r) => (r + 270) % 360)}>
                      <RotateCcw size={15} aria-hidden="true" />
                      {t.rotateLeft}
                    </Button>
                    <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => setRotation((r) => (r + 90) % 360)}>
                      <RotateCw size={15} aria-hidden="true" />
                      {t.rotateRight}
                    </Button>
                    <Button size="sm" variant="secondary" className="gap-1.5" aria-pressed={flip} onClick={() => setFlip((f) => !f)}>
                      <ArrowLeftRight size={15} aria-hidden="true" />
                      {t.flip}
                    </Button>
                    <Button size="sm" variant="ghost" className="gap-1.5" onClick={resetImage}>
                      <Undo2 size={15} aria-hidden="true" />
                      {t.reset}
                    </Button>
                  </div>
                  <div>
                    <MoreBtn open={moreImage} set={setMoreImage} t={t} />
                  </div>
                  {moreImage && (
                    <>
                      <Slider label={t.posX} value={Math.round(ox * 100)} onChange={(v) => setOx(v / 100)} min={-150} max={150} showValue formatValue={(v) => `${v}%`} thumbLabel={t.posX} />
                      <Slider label={t.posY} value={Math.round(oy * 100)} onChange={(v) => setOy(v / 100)} min={-150} max={150} showValue formatValue={(v) => `${v}%`} thumbLabel={t.posY} />
                      <div className="flex flex-wrap items-end gap-3">
                        <Grow>
                          <Slider label={t.tint} value={tint} onChange={setTint} min={0} max={90} showValue formatValue={(v) => `${v}%`} thumbLabel={t.tint} />
                        </Grow>
                        <ColorField label={t.tintColor} value={tintColor} onChange={setTintColor} />
                      </div>
                    </>
                  )}
                </>
              )}
              {avatar && (
                <Section title={t.shapeTitle}>
                  <Segmented
                    label={t.shapeTitle}
                    value={shape}
                    onChange={setShape}
                    options={[
                      { value: "circle", label: t.shapeCircle },
                      { value: "rounded", label: t.shapeRounded },
                      { value: "rect", label: t.shapeSquare },
                    ]}
                  />
                  <div className="flex flex-wrap items-end gap-3">
                    <Grow>
                      <Slider label={t.ring} value={ring} onChange={setRing} min={0} max={15} step={0.5} showValue formatValue={(v) => `${v}%`} thumbLabel={t.ring} />
                    </Grow>
                    <ColorField label={t.ringColor} value={ringColor} onChange={setRingColor} />
                  </div>
                  {shape !== "rect" && format === "jpeg" && <p className="text-xs text-semantic-warning">{t.jpegNoAlpha}</p>}
                </Section>
              )}
            </div>
          )}

          {pane === "background" && (
            <div className="space-y-4">
              <Segmented
                label={t.paneBackground}
                value={bgKind}
                onChange={setBgKind}
                options={[
                  { value: "color", label: t.bgColor },
                  { value: "gradient", label: t.bgGradient },
                  { value: "blur", label: t.bgBlur },
                  { value: "none", label: t.bgNone },
                ]}
              />
              {bgKind === "blur" && !src && <p className="text-xs text-text-tertiary">{t.bgBlurHint}</p>}
              {bgKind === "none" && <p className="text-xs text-text-tertiary">{t.bgNoneHint}</p>}
              {(bgKind === "color" || bgKind === "gradient" || (bgKind === "blur" && !src)) && (
                <div className="flex flex-wrap items-end gap-3">
                  <ColorField label={bgKind === "gradient" ? t.color1 : t.color} value={color1} onChange={setColor1} />
                  {bgKind === "gradient" && <ColorField label={t.color2} value={color2} onChange={setColor2} />}
                  {bgKind === "gradient" && (
                    <Grow>
                      <Slider label={t.angle} value={angle} onChange={setAngle} min={0} max={360} step={5} showValue formatValue={(v) => `${v}°`} thumbLabel={t.angle} />
                    </Grow>
                  )}
                </div>
              )}
              {bgKind === "gradient" && (
                <div>
                  <p className="label">{t.presetsLabel}</p>
                  <div className="flex flex-wrap gap-2">
                    {GRADIENTS.map(([a, b]) => (
                      <button
                        key={a + b}
                        type="button"
                        aria-label={`${a} ${b}`}
                        onClick={() => (setColor1(a), setColor2(b))}
                        className="h-9 w-9 rounded-lg border border-border shadow-xs hover:border-border-hover focus-visible:shadow-focus focus-visible:outline-none"
                        style={{ backgroundImage: `linear-gradient(135deg, ${a}, ${b})` }}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {pane === "text" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                {layers.map((l, i) => (
                  <button
                    key={l.id}
                    type="button"
                    aria-pressed={l.id === selId}
                    onClick={() => setSelId(l.id)}
                    dir="auto"
                    className={cn(
                      "max-w-40 truncate rounded-xl border px-3 py-1.5 text-sm shadow-xs",
                      l.id === selId ? "border-brand-primary bg-brand-primary-light text-text-primary" : "border-border bg-surface-card text-text-secondary hover:border-border-hover",
                    )}
                  >
                    {l.text.split("\n")[0].trim() || fmt(t.layerN, { n: i + 1 })}
                  </button>
                ))}
                <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => addLayer()}>
                  <Plus size={15} aria-hidden="true" />
                  {t.addText}
                </Button>
                {sel && (
                  <>
                    <IconButton label={t.duplicate} size="sm" onClick={() => addLayer(true)}>
                      <Copy aria-hidden="true" />
                    </IconButton>
                    <IconButton label={c.remove} variant="danger" size="sm" onClick={removeLayer}>
                      <Trash2 aria-hidden="true" />
                    </IconButton>
                  </>
                )}
              </div>
              {!sel && <p className="text-sm text-text-tertiary">{t.noText}</p>}
              {sel && (
                <>
                  <Textarea label={t.text} value={sel.text} onChange={(e) => setL("text")(e.target.value)} rows={3} dir="auto" />
                  <Select label={t.font} value={sel.font} onChange={setL("font")} options={fontOptions} />
                  <div className="flex flex-wrap items-end gap-3">
                    <ColorField label={t.textColor} value={sel.color} onChange={setL("color")} />
                    <Segmented
                      label={t.align}
                      value={sel.align}
                      onChange={setL("align")}
                      options={[
                        { value: "left", label: t.alignLeft },
                        { value: "center", label: t.alignCenter },
                        { value: "right", label: t.alignRight },
                      ]}
                    />
                  </div>
                  <div className="flex flex-wrap gap-x-4">
                    <Check label={t.bold} v={sel.bold} set={setL("bold")} />
                    <Check label={t.italic} v={sel.italic} set={setL("italic")} />
                    <Check label={t.uppercase} v={sel.upper} set={setL("upper")} />
                    <Check label={t.shadow} v={sel.shadow} set={setL("shadow")} />
                  </div>
                  <Slider label={t.textSize} value={sel.size} onChange={setL("size")} min={1} max={40} step={0.5} showValue formatValue={(v) => `${v}%`} thumbLabel={t.textSize} />
                  <Slider label={t.maxWidth} value={sel.maxWidth} onChange={setL("maxWidth")} min={10} max={100} showValue formatValue={(v) => `${v}%`} thumbLabel={t.maxWidth} />
                  <div className="flex flex-wrap items-end gap-3">
                    <Grow>
                      <Slider label={t.outline} value={sel.outline} onChange={setL("outline")} min={0} max={20} step={0.5} showValue formatValue={(v) => `${v}`} thumbLabel={t.outline} />
                    </Grow>
                    <ColorField label={t.outlineColor} value={sel.outlineColor} onChange={setL("outlineColor")} />
                  </div>
                  <Check label={t.box} v={sel.box} set={setL("box")} />
                  {sel.box && (
                    <div className="flex flex-wrap items-end gap-3">
                      <ColorField label={t.boxColor} value={sel.boxColor} onChange={setL("boxColor")} />
                      <Grow>
                        <Slider label={t.boxOpacity} value={sel.boxOpacity} onChange={setL("boxOpacity")} min={5} max={100} showValue formatValue={(v) => `${v}%`} thumbLabel={t.boxOpacity} />
                      </Grow>
                    </div>
                  )}
                  <div>
                    <MoreBtn open={moreText} set={setMoreText} t={t} />
                  </div>
                  {moreText && (
                    <>
                      <Slider label={t.lineHeight} value={sel.lineHeight} onChange={setL("lineHeight")} min={0.8} max={2} step={0.05} showValue formatValue={(v) => v.toFixed(2)} thumbLabel={t.lineHeight} />
                      <Slider label={t.rotate} value={sel.rotate} onChange={setL("rotate")} min={-45} max={45} showValue formatValue={(v) => `${v}°`} thumbLabel={t.rotate} />
                      <Slider label={t.textX} value={Math.round(sel.x * 100)} onChange={(v) => upd({ x: v / 100 })} min={0} max={100} showValue formatValue={(v) => `${v}%`} thumbLabel={t.textX} />
                      <Slider label={t.textY} value={Math.round(sel.y * 100)} onChange={(v) => upd({ y: v / 100 })} min={0} max={100} showValue formatValue={(v) => `${v}%`} thumbLabel={t.textY} />
                      <Button size="sm" variant="secondary" onClick={() => upd({ x: 0.5, y: 0.5 })}>
                        {t.centerText}
                      </Button>
                    </>
                  )}
                </>
              )}
            </div>
          )}

          {pane === "guides" && (
            <div className="space-y-3">
              <p className="text-xs text-text-tertiary">{t.guidesHint}</p>
              {guides.map((g) => (
                <div key={gKey(g)}>
                  <Check label={t[g.key] ?? g.key} v={guideOn(g)} set={(v) => setGuideState((o) => ({ ...o, [gKey(g)]: v }))} />
                </div>
              ))}
              {!guides.length && <p className="text-sm text-text-secondary">{t.noGuides}</p>}
              <div className="flex flex-col border-t border-border pt-2">
                <Check label={t.thirds} v={thirds} set={setThirds} />
                <Check label={t.centerLines} v={center} set={setCenter} />
              </div>
            </div>
          )}

          {format !== "png" && (
            <div className="border-t border-border pt-3">
              <Slider label={t.quality} value={quality} onChange={setQuality} min={40} max={100} showValue formatValue={(v) => `${v}%`} thumbLabel={t.quality} />
            </div>
          )}
        </Panel>
      </div>

      {resize && (
        <Panel className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-text-primary">{t.batchTitle}</h3>
            <div className="flex gap-2">
              <Button size="sm" variant="ghost" onClick={() => setBatch(batch.length === options.length ? [] : options.map((p) => p.id))}>
                {batch.length === options.length ? t.selectNone : t.selectAll}
              </Button>
              <Button size="sm" variant="primary" className="gap-1.5" disabled={!batch.length} isLoading={busy} onClick={exportBatch}>
                <Download size={15} aria-hidden="true" />
                {fmt(t.downloadZip, { n: batch.length })}
              </Button>
            </div>
          </div>
          <p className="text-xs text-text-tertiary">{t.batchHint}</p>
          <div className="grid gap-x-4 sm:grid-cols-2 lg:grid-cols-3">
            {options.map((p) => (
              <Check
                key={p.id}
                label={
                  <span>
                    {p.platform ? `${p.platform} - ` : ""}
                    {t[p.key] ?? p.id}{" "}
                    <span className="text-text-tertiary" dir="ltr">
                      {p.w}×{p.h}
                    </span>
                  </span>
                }
                v={batch.includes(p.id)}
                set={(v) => setBatch((b) => (v ? [...b, p.id] : b.filter((x) => x !== p.id)))}
              />
            ))}
          </div>
        </Panel>
      )}

      {!src && !resize && (
        <p className="flex items-center gap-1.5 text-xs text-text-tertiary">
          <ImagePlus size={14} aria-hidden="true" />
          {t.optionalImage}
        </p>
      )}
    </div>
  );
}

function GuideOverlay({ w, h, guides, thirds, center, avatarCircle }: { w: number; h: number; guides: Guide[]; thirds: boolean; center: boolean; avatarCircle: boolean }) {
  const shapes = guides.flatMap((g) => g.shapes);
  if (!shapes.length && !thirds && !center && !avatarCircle) return null;
  const keep = { fill: "none", stroke: "rgb(14 165 233)", strokeWidth: 2, strokeDasharray: "8 6", vectorEffect: "non-scaling-stroke" as const };
  const halo = { fill: "none", stroke: "rgb(0 0 0 / 0.45)", strokeWidth: 4, vectorEffect: "non-scaling-stroke" as const };
  const avoid = { fill: "rgb(239 68 68 / 0.28)", stroke: "rgb(239 68 68 / 0.9)", strokeWidth: 1.5, vectorEffect: "non-scaling-stroke" as const };
  const line = { stroke: "rgb(255 255 255 / 0.7)", strokeWidth: 1, vectorEffect: "non-scaling-stroke" as const };
  return (
    <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
      {shapes.map((s, i) =>
        s.type === "rect" ? (
          s.mode === "avoid" ? (
            <rect key={i} x={s.x} y={s.y} width={s.w} height={s.h} {...avoid} />
          ) : (
            <g key={i}>
              <rect x={s.x} y={s.y} width={s.w} height={s.h} {...halo} />
              <rect x={s.x} y={s.y} width={s.w} height={s.h} {...keep} />
            </g>
          )
        ) : s.mode === "avoid" ? (
          <circle key={i} cx={s.cx} cy={s.cy} r={s.r} {...avoid} />
        ) : (
          <g key={i}>
            <circle cx={s.cx} cy={s.cy} r={s.r} {...halo} />
            <circle cx={s.cx} cy={s.cy} r={s.r} {...keep} />
          </g>
        ),
      )}
      {avatarCircle && (
        <g>
          <ellipse cx={w / 2} cy={h / 2} rx={w / 2} ry={h / 2} {...halo} />
          <ellipse cx={w / 2} cy={h / 2} rx={w / 2} ry={h / 2} {...keep} />
        </g>
      )}
      {thirds && (
        <g>
          <line x1={w / 3} y1={0} x2={w / 3} y2={h} {...line} />
          <line x1={(2 * w) / 3} y1={0} x2={(2 * w) / 3} y2={h} {...line} />
          <line x1={0} y1={h / 3} x2={w} y2={h / 3} {...line} />
          <line x1={0} y1={(2 * h) / 3} x2={w} y2={(2 * h) / 3} {...line} />
        </g>
      )}
      {center && (
        <g>
          <line x1={w / 2} y1={0} x2={w / 2} y2={h} {...line} strokeDasharray="4 4" />
          <line x1={0} y1={h / 2} x2={w} y2={h / 2} {...line} strokeDasharray="4 4" />
        </g>
      )}
    </svg>
  );
}

function clamp(v: number, a: number, b: number) {
  return Math.min(b, Math.max(a, v));
}
function clampSize(v: number | null) {
  return Math.round(clamp(v ?? 1000, 16, 8192));
}
