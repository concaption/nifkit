"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { cn } from "@/lib/utils";
import { baseName, Check, download, ErrorText, FileDrop, fmt, MoreOptions, Presets, Segmented, Stat, Stats, usePresets, type ToolProps } from "./kit";
import { SettingsCard, SettingsGroup } from "./kit-layout";
import { lengthFormatter } from "./_kit-3d/controls";
import { DEFAULT_VIEW } from "./_kit-3d/engine-defaults";
import { exportModel } from "./_kit-3d/export";
import { useHashState } from "./_kit-3d/hash-state";
import { loadImage, sampleImageFile, type LoadedImage } from "./_kit-3d/image-input";
import { grams } from "./_kit-3d/materials";
import { computeStats, num } from "./_kit-3d/math";
import { backlightColors, buildLithophane, LITHO_DEFAULTS, type LithoOptions, type LithoShape } from "./_kit-3d/relief";
import type { ModelData, ModelStats } from "./_kit-3d/types";
import { Viewer3D, type ViewerHandle } from "./_kit-3d/Viewer3D";

const L = LITHO_DEFAULTS;
const D = {
  shape: L.shape as string,
  width: L.width,
  minT: L.minT,
  maxT: L.maxT,
  neg: L.negative,
  contrast: L.contrast,
  gamma: L.gamma,
  bright: L.brightness,
  smooth: L.smooth,
  step: L.step,
  frame: L.frame,
  frameT: L.frameT,
  arc: L.arc,
  taper: L.taper,
  hanger: L.hanger,
  light: true,
};
const ALLOWED = { shape: ["flat", "arc", "cylinder", "lamp", "heart"] };
const IMG_ACCEPT = "image/png,image/jpeg,image/webp,image/gif,image/bmp,image/avif";

export default function LithophaneMaker({ t, c }: ToolProps) {
  const [v, patch, reset] = useHashState(D, ALLOWED);
  const [img, setImg] = useState<LoadedImage | null>(null);
  const [err, setErr] = useState("");
  const [built, setBuilt] = useState<{ data: ModelData; lit: ModelData; stats: ModelStats; step: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState<"stl" | "3mf" | null>(null);
  const viewer = useRef<ViewerHandle>(null);
  const shape = v.shape as LithoShape;

  const open = useCallback(
    async (files: File[]) => {
      const f = files[0];
      if (!f) return;
      setErr("");
      try {
        const li = await loadImage(f, 1400);
        setImg((old) => {
          if (old) URL.revokeObjectURL(old.url);
          return li;
        });
      } catch {
        setErr(t.errImage);
      }
    },
    [t.errImage],
  );
  useEffect(() => {
    sampleImageFile().then((f) => open([f]));
  }, [open]);
  useEffect(
    () => () => {
      if (img) URL.revokeObjectURL(img.url);
    },
    [img],
  );

  const opts: LithoOptions = useMemo(
    () => ({ shape, width: v.width, minT: v.minT, maxT: Math.max(v.maxT, v.minT + 0.2), negative: v.neg, contrast: v.contrast, gamma: v.gamma, brightness: v.bright, smooth: v.smooth, step: v.step, frame: v.frame, frameT: Math.max(v.frameT, v.maxT), arc: v.arc, taper: v.taper, hanger: v.hanger }),
    [shape, v],
  );

  useEffect(() => {
    if (!img) return;
    setBusy(true);
    const id = setTimeout(() => {
      const r = buildLithophane(img.gray, opts);
      const colors = backlightColors(r.model, shape, opts);
      const lit: ModelData = { ...r.model, parts: [{ ...r.model.parts[0], color: colors }] };
      setBuilt({ data: r.model, lit, stats: computeStats(r.model, { check: false }), step: r.step });
      setBusy(false);
    }, 200);
    return () => clearTimeout(id);
  }, [img, opts, shape]);

  const presets = usePresets(
    [
      { id: "frame", label: t.pFrame, hint: t.pFrameHint, values: { shape: "flat", width: 100, frame: 3, hanger: false } },
      { id: "night-light", label: t.pNight, hint: t.pNightHint, values: { shape: "cylinder", width: 220, frame: 3 } },
      { id: "lamp-shade", label: t.pLamp, hint: t.pLampHint, values: { shape: "lamp", width: 280, frame: 4 } },
      { id: "curved", label: t.pCurved, hint: t.pCurvedHint, values: { shape: "arc", width: 140, frame: 3 } },
      { id: "heart", label: t.pHeart, hint: t.pHeartHint, values: { shape: "heart", width: 90, frame: 3, hanger: true } },
    ],
    {
      shape: [v.shape, (shape: string) => patch({ shape })],
      width: [v.width, (width: number) => patch({ width })],
      frame: [v.frame, (frame: number) => patch({ frame })],
      hanger: [v.hanger, (hanger: boolean) => patch({ hanger })],
    },
  );

  const viewModel = useMemo(() => (built ? { data: v.light ? built.lit : built.data } : null), [built, v.light]);
  const viewOpts = useMemo(() => ({ ...DEFAULT_VIEW, unlit: v.light, grid: !v.light, formatLength: lengthFormatter("mm") }), [v.light]);

  const save = async (f: "stl" | "3mf") => {
    if (!built) return;
    setExporting(f);
    try {
      const { blob, filename } = await exportModel(built.data, f, "mm", `${img ? baseName(img.name) : "photo"}-lithophane-${shape}`);
      download(blob, filename);
    } finally {
      setExporting(null);
    }
  };
  const shot = async () => {
    const b = await viewer.current?.screenshot();
    if (b) download(b, `${img ? baseName(img.name) : "lithophane"}-preview.png`, "image/png");
  };

  const mm = (n: number) => `${num(n, 1)} mm`;
  const s = built?.stats;
  const widthLabel = shape === "cylinder" || shape === "lamp" ? t.circumference : shape === "arc" ? t.arcLength : t.width;

  return (
    <div className="space-y-4">
      <Presets ctl={presets} c={c} />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-3">
          <Viewer3D
            ref={viewer}
            model={viewModel}
            options={viewOpts}
            t={t}
            keepCamera
            view={shape === "flat" || shape === "heart" ? "top" : "front"}
            className={cn("h-[52vh] max-h-[560px] min-h-72", v.light && "bg-[#0d0b0a]")}
            onScreenshot={shot}
          />
          <div className="flex flex-wrap items-center gap-3">
            <Segmented
              value={v.light ? "lit" : "model"}
              onChange={(x) => patch({ light: x === "lit" })}
              label={t.preview}
              size="sm"
              options={[
                { value: "lit", label: t.previewLit },
                { value: "model", label: t.previewModel },
              ]}
            />
            <p className="text-[13px] text-text-secondary">{v.light ? t.litHint : t.modelHint}</p>
          </div>
          <div className="flex flex-wrap items-stretch gap-3">
            {img && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={img.url} alt={t.sourceAlt} className="h-24 w-auto max-w-[40%] rounded-xl border border-border object-contain" />
            )}
            <div className="min-w-0 flex-1 basis-56">
              <FileDrop accept={IMG_ACCEPT} onFiles={open} c={c} compact hint={t.dropHint} sample={async () => [await sampleImageFile()]} />
            </div>
          </div>
          {err && <ErrorText msg={err} />}
        </div>

        <SettingsCard title={c.settings} changed={JSON.stringify(v) !== JSON.stringify(D)} onReset={reset} resetLabel={c.reset}>
          <SettingsGroup label={t.gShape}>
            <Select
              label={t.shape}
              size="sm"
              value={v.shape}
              onChange={(x) => patch({ shape: x })}
              options={[
                { value: "flat", label: t.shapeFlat },
                { value: "arc", label: t.shapeArc },
                { value: "cylinder", label: t.shapeCylinder },
                { value: "lamp", label: t.shapeLamp },
                { value: "heart", label: t.shapeHeart },
              ]}
            />
            <Slider label={widthLabel} value={v.width} min={40} max={400} step={1} showValue formatValue={mm} onChange={(width) => patch({ width })} />
            {shape === "arc" && <Slider label={t.arcAngle} value={v.arc} min={30} max={300} step={5} showValue formatValue={(n) => `${n}°`} onChange={(arc) => patch({ arc })} />}
            {shape === "lamp" && <Slider label={t.taper} value={v.taper} min={0.4} max={1} step={0.05} showValue formatValue={(n) => `${Math.round(n * 100)}%`} onChange={(taper) => patch({ taper })} />}
            {(shape === "flat" || shape === "heart") && <Check label={t.hanger} v={v.hanger} set={(hanger) => patch({ hanger })} />}
          </SettingsGroup>
          <SettingsGroup label={t.gThickness}>
            <Slider label={t.minT} value={v.minT} min={0.4} max={3} step={0.1} showValue formatValue={mm} onChange={(minT) => patch({ minT })} />
            <Slider label={t.maxT} value={v.maxT} min={1} max={8} step={0.1} showValue formatValue={mm} onChange={(maxT) => patch({ maxT })} />
            <Segmented
              value={v.neg ? "neg" : "pos"}
              onChange={(x) => patch({ neg: x === "neg" })}
              label={t.mode}
              size="sm"
              options={[
                { value: "pos", label: t.positive },
                { value: "neg", label: t.negative },
              ]}
            />
            <Slider label={t.frame} value={v.frame} min={0} max={15} step={0.5} showValue formatValue={(n) => (n ? mm(n) : t.none)} onChange={(frame) => patch({ frame })} />
          </SettingsGroup>
          <SettingsGroup label={t.gImage}>
            <Slider label={t.contrast} value={v.contrast} min={-0.9} max={0.9} step={0.05} showValue formatValue={(n) => `${Math.round(n * 100)}%`} onChange={(contrast) => patch({ contrast })} />
            <Slider label={t.gamma} value={v.gamma} min={0.3} max={3} step={0.05} showValue formatValue={(n) => num(n, 2)} onChange={(gamma) => patch({ gamma })} />
            <MoreOptions c={c}>
              <Slider label={t.brightness} value={v.bright} min={-0.5} max={0.5} step={0.02} showValue formatValue={(n) => `${Math.round(n * 100)}%`} onChange={(bright) => patch({ bright })} />
              <Slider label={t.smooth} value={v.smooth} min={0} max={6} step={1} showValue onChange={(smooth) => patch({ smooth })} />
              <Slider label={t.detail} value={v.step} min={0.1} max={1} step={0.05} showValue formatValue={(n) => `${num(n, 2)} mm`} onChange={(step) => patch({ step })} />
              <Slider label={t.frameT} value={v.frameT} min={1} max={10} step={0.1} showValue formatValue={mm} onChange={(frameT) => patch({ frameT })} />
            </MoreOptions>
          </SettingsGroup>
        </SettingsCard>
      </div>

      {built && s && (
        <div className="space-y-3" aria-live="polite">
          <Stats>
            <Stat label={t.size} value={<span dir="ltr">{s.size.map((d) => num(d, 1)).join(" x ")} mm</span>} />
            <Stat label={t.triangles} value={s.triangles.toLocaleString()} hint={built.step > v.step + 1e-6 ? fmt(t.coarsened, { step: num(built.step, 2) }) : undefined} />
            <Stat label={t.weight} value={<span dir="ltr">{num(grams(s.volume, 1.24), 0)} g</span>} hint={t.weightHint} />
          </Stats>
          <div className="panel flex flex-wrap items-center gap-3">
            <Button variant="primary" className="gap-1.5" isLoading={exporting === "stl"} disabled={busy} onClick={() => save("stl")}>
              <Download size={16} aria-hidden="true" />
              {t.downloadStl}
            </Button>
            <Button variant="secondary" className="gap-1.5" isLoading={exporting === "3mf"} disabled={busy} onClick={() => save("3mf")}>
              <Download size={16} aria-hidden="true" />
              {t.download3mf}
            </Button>
            <p className="min-w-0 flex-1 basis-60 text-xs text-text-tertiary">{t.printTip}</p>
          </div>
        </div>
      )}
    </div>
  );
}
