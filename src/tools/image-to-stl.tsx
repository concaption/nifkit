"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Slider } from "@/components/ui/Slider";
import { baseName, Check, download, ErrorText, Field, FileDrop, fmt, MoreOptions, Presets, Segmented, Stat, Stats, usePresets, type ToolProps } from "./kit";
import { SettingsCard, SettingsGroup } from "./kit-layout";
import { DEFAULT_VIEW } from "./_kit-3d/engine-defaults";
import { exportModel } from "./_kit-3d/export";
import { useHashState } from "./_kit-3d/hash-state";
import { loadImage, sampleImageFile, type LoadedImage } from "./_kit-3d/image-input";
import { grams } from "./_kit-3d/materials";
import { computeStats, num } from "./_kit-3d/math";
import { buildRelief, RELIEF_DEFAULTS, type ReliefOptions } from "./_kit-3d/relief";
import type { ModelData, ModelStats } from "./_kit-3d/types";
import { Viewer3D, type ViewerHandle } from "./_kit-3d/Viewer3D";
import { lengthFormatter } from "./_kit-3d/controls";

const D = {
  shape: RELIEF_DEFAULTS.shape as string,
  width: RELIEF_DEFAULTS.width,
  maxH: RELIEF_DEFAULTS.maxHeight,
  base: RELIEF_DEFAULTS.base,
  dark: RELIEF_DEFAULTS.darkHigh,
  smooth: RELIEF_DEFAULTS.smooth,
  step: RELIEF_DEFAULTS.step,
  border: RELIEF_DEFAULTS.border,
  contrast: 0,
  gamma: 1,
  levels: 0,
  hole: RELIEF_DEFAULTS.hole,
};
const ALLOWED = { shape: ["rect", "circle", "keychain"] };
const IMG_ACCEPT = "image/png,image/jpeg,image/webp,image/gif,image/bmp,image/avif";

export default function ImageToStl({ t, c }: ToolProps) {
  const [v, patch, reset] = useHashState(D, ALLOWED);
  const [img, setImg] = useState<LoadedImage | null>(null);
  const [err, setErr] = useState("");
  const [model, setModel] = useState<{ data: ModelData; stats: ModelStats; step: number; size: [number, number] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [exporting, setExporting] = useState<"stl" | "3mf" | null>(null);
  const viewer = useRef<ViewerHandle>(null);

  const open = useCallback(async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    setErr("");
    try {
      const li = await loadImage(f);
      setImg((old) => {
        if (old) URL.revokeObjectURL(old.url);
        return li;
      });
    } catch {
      setErr(t.errImage);
    }
  }, [t.errImage]);

  useEffect(() => {
    sampleImageFile().then((f) => open([f]));
  }, [open]);
  useEffect(() => () => {
    if (img) URL.revokeObjectURL(img.url);
  }, [img]);

  // Rebuild the solid shortly after the last change.
  useEffect(() => {
    if (!img) return;
    setBusy(true);
    const id = setTimeout(() => {
      const o: ReliefOptions = { shape: v.shape as ReliefOptions["shape"], width: v.width, maxHeight: v.maxH, base: v.base, darkHigh: v.dark, smooth: v.smooth, step: v.step, border: v.border, contrast: v.contrast, gamma: v.gamma, levels: v.levels, hole: v.hole };
      const r = buildRelief(img.gray, o);
      setModel({ data: r.model, stats: computeStats(r.model, { check: false }), step: r.step, size: r.size });
      setBusy(false);
    }, 200);
    return () => clearTimeout(id);
  }, [img, v]);

  const presets = usePresets(
    [
      { id: "wall-art", label: t.pArt, hint: t.pArtHint, values: { shape: "rect", width: 120, maxH: 4, base: 1.5, border: 0, dark: false } },
      { id: "coaster", label: t.pCoaster, hint: t.pCoasterHint, values: { shape: "circle", width: 90, maxH: 1.5, base: 3, border: 3, dark: false } },
      { id: "keychain", label: t.pKeychain, hint: t.pKeychainHint, values: { shape: "keychain", width: 45, maxH: 1.2, base: 2, border: 1.5, dark: true } },
      { id: "terrain", label: t.pTerrain, hint: t.pTerrainHint, values: { shape: "rect", width: 100, maxH: 12, base: 2, border: 0, dark: false } },
    ],
    {
      shape: [v.shape, (shape: string) => patch({ shape })],
      width: [v.width, (width: number) => patch({ width })],
      maxH: [v.maxH, (maxH: number) => patch({ maxH })],
      base: [v.base, (base: number) => patch({ base })],
      border: [v.border, (border: number) => patch({ border })],
      dark: [v.dark, (dark: boolean) => patch({ dark })],
    },
  );

  const viewModel = useMemo(() => (model ? { data: model.data } : null), [model]);
  const viewOpts = useMemo(() => ({ ...DEFAULT_VIEW, formatLength: lengthFormatter("mm") }), []);

  const save = async (f: "stl" | "3mf") => {
    if (!model) return;
    setExporting(f);
    try {
      const { blob, filename } = await exportModel(model.data, f, "mm", `${img ? baseName(img.name) : "image"}-relief`);
      download(blob, filename);
    } finally {
      setExporting(null);
    }
  };
  const shot = async () => {
    const b = await viewer.current?.screenshot();
    if (b) download(b, `${img ? baseName(img.name) : "relief"}-preview.png`, "image/png");
  };

  const s = model?.stats;
  const mm = (n: number) => `${num(n, 1)} mm`;

  return (
    <div className="space-y-4">
      <Presets ctl={presets} c={c} />
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 space-y-3">
          <Viewer3D ref={viewer} model={viewModel} options={viewOpts} t={t} keepCamera className="h-[52vh] max-h-[560px] min-h-72" onScreenshot={shot} />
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
            <Segmented
              value={v.shape}
              onChange={(shape) => patch({ shape })}
              label={t.shape}
              size="sm"
              options={[
                { value: "rect", label: t.shapeRect },
                { value: "circle", label: t.shapeCircle },
                { value: "keychain", label: t.shapeKeychain },
              ]}
            />
            <Slider label={v.shape === "circle" ? t.diameter : t.width} value={v.width} min={20} max={300} step={1} showValue formatValue={mm} onChange={(width) => patch({ width })} />
            <Slider label={t.maxHeight} value={v.maxH} min={0.4} max={30} step={0.1} showValue formatValue={mm} onChange={(maxH) => patch({ maxH })} />
            <Slider label={t.base} value={v.base} min={0.4} max={10} step={0.1} showValue formatValue={mm} onChange={(base) => patch({ base })} />
            <Check label={t.darkHigh} v={v.dark} set={(dark) => patch({ dark })} />
          </SettingsGroup>
          <SettingsGroup label={t.gDetail}>
            <Slider label={t.detail} value={v.step} min={0.1} max={1.5} step={0.05} showValue formatValue={(n) => `${num(n, 2)} mm`} onChange={(step) => patch({ step })} />
            <Slider label={t.smooth} value={v.smooth} min={0} max={10} step={1} showValue onChange={(smooth) => patch({ smooth })} />
            <Slider label={t.border} value={v.border} min={0} max={20} step={0.5} showValue formatValue={(n) => (n ? mm(n) : t.none)} onChange={(border) => patch({ border })} />
            <MoreOptions c={c}>
              <Slider label={t.contrast} value={v.contrast} min={-0.9} max={0.9} step={0.05} showValue formatValue={(n) => `${Math.round(n * 100)}%`} onChange={(contrast) => patch({ contrast })} />
              <Slider label={t.gamma} value={v.gamma} min={0.3} max={3} step={0.05} showValue formatValue={(n) => num(n, 2)} onChange={(gamma) => patch({ gamma })} />
              <Slider label={t.levels} value={v.levels} min={0} max={12} step={1} showValue formatValue={(n) => (n < 2 ? t.smoothLevels : String(n))} onChange={(levels) => patch({ levels: levels === 1 ? 0 : levels })} />
              {v.shape === "keychain" && <Slider label={t.hole} value={v.hole} min={2} max={12} step={0.5} showValue formatValue={mm} onChange={(hole) => patch({ hole })} />}
            </MoreOptions>
          </SettingsGroup>
        </SettingsCard>
      </div>

      {model && s && (
        <div className="space-y-3" aria-live="polite">
          <Stats>
            <Stat label={t.size} value={<span dir="ltr">{s.size.map((d) => num(d, 1)).join(" x ")} mm</span>} />
            <Stat label={t.triangles} value={s.triangles.toLocaleString()} hint={model.step > v.step + 1e-6 ? fmt(t.coarsened, { step: num(model.step, 2) }) : undefined} />
            <Stat label={t.volume} value={<span dir="ltr">{num(s.volume / 1000, 1)} cm³</span>} />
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
            <p className="min-w-0 flex-1 basis-60 text-xs text-text-tertiary">{t.outHint}</p>
          </div>
        </div>
      )}
    </div>
  );
}
