"use client";
// Single-image effect tool: live preview at reduced size, full-size export in a worker.
// Used by every one-effect tool (grayscale, sepia, halftone, duotone, sketch, grain, ...) and by image-effects (all).
// 2026-12-06 (design-adopt): on the inspector kit. EditorLayout with the FileDrop surface, looks gallery rendered from
// the user's photo (or the sample before one is open), ValueSlider / ChipGrid / HexField parameters, undo/redo,
// URL state (`fx` + one parameter per key), Export section with format chips, quality, Download and Copy image.
import { useEffect, useMemo, useState } from "react";
import { download, EditorLayout, InspectorSection, PresetGallery, useUndo, useUrlState, type Common } from "../kit";
import { EFFECTS, defaults, runSteps, type Step, type Values } from "./effects";
import { encode, fitSize, outName, pixelsToCanvas, readPixels, runStepsAsync, sameType } from "./img";
import { BeforeAfter, CanvasView, ScaledNote, Stage, useSingleImage, type Loaded, type T } from "./ui";
import { dataUrlOf, EditToolbar, FitBox, ImageExport, ImageInfo, ImageSurface, lookLabel, ParamInspector, useThumbSource } from "./editor";
import { lookIndex, looksOf } from "./looks";

const PREVIEW = 960;
const THUMB = 112;

export function usePreviewSource(loaded: Loaded | null, side = PREVIEW) {
  return useMemo(() => {
    if (!loaded) return null;
    const p = fitSize(loaded.w, loaded.h, side);
    return { data: readPixels(loaded.img, p.w, p.h), s: p.s };
  }, [loaded, side]);
}

/** Recompute a preview from steps, debounced so slider drags stay smooth. */
export function useLivePreview(src: { data: ImageData; s: number } | null, steps: Step[]) {
  const [out, setOut] = useState<ImageData | null>(null);
  const key = JSON.stringify(steps);
  useEffect(() => {
    if (!src) return setOut(null);
    const id = setTimeout(() => {
      const d = new ImageData(new Uint8ClampedArray(src.data.data), src.data.width, src.data.height);
      setOut(runSteps(d, steps, src.s));
    }, 30);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, key]);
  return out;
}

/** Render steps at full size and download. */
export async function exportSteps(loaded: Loaded, steps: Step[], type: string, quality: number, suffix: string) {
  const t = type === "keep" ? sameType(loaded.file) : type;
  const blob = await renderSteps(loaded, steps, t, quality);
  download(blob, outName(loaded.file, t, suffix));
}

/** Render steps at full size into a blob of the given type. */
export async function renderSteps(loaded: Loaded, steps: Step[], type: string, quality = 92) {
  const full = fitSize(loaded.w, loaded.h);
  const d = await runStepsAsync(readPixels(loaded.img, full.w, full.h), steps, full.s);
  return encode(pixelsToCanvas(d), type, quality / 100);
}

/** The before/after preview, fitted to the canvas area. */
export function FittedPreview({ src, out, t, ratio }: { src: { data: ImageData } | null; out: ImageData | HTMLCanvasElement | null; t: T; ratio: number }) {
  return (
    <FitBox ratio={ratio}>
      {(box) => (
        <Stage padded={false} className="min-h-0 rounded-lg shadow-card" style={{ width: box.w, height: box.h }}>
          {src && out ? (
            <BeforeAfter
              className="!block h-full w-full"
              labels={[t.original, t.result]}
              before={<CanvasView source={src.data} label={t.original} className="h-full w-full max-h-none" />}
              after={<CanvasView source={out} label={t.result} className="h-full w-full max-h-none" />}
            />
          ) : (
            <CanvasView source={src?.data ?? null} label={t.original} className="h-full w-full max-h-none" />
          )}
        </Stage>
      )}
    </FitBox>
  );
}

type State = { fx: string; vals: Record<string, Values> };
const fmtV = (v: unknown) => (typeof v === "boolean" ? (v ? "1" : "0") : String(v));

export default function EffectTool({ t, c, effects, suffix }: { t: T; c: Common; effects: string[]; suffix: string }) {
  const img = useSingleImage();
  const u = useUndo<State>(() => ({ fx: effects[0], vals: Object.fromEntries(effects.map((id) => [id, defaults(EFFECTS[id])])) }));
  const { fx, vals } = u.state;
  const [type, setType] = useState("keep");
  const [quality, setQuality] = useState(92);

  const effect = EFFECTS[fx];
  const steps = useMemo<Step[]>(() => [{ id: fx, v: vals[fx] }], [fx, vals]);
  const src = usePreviewSource(img.loaded);
  const preview = useLivePreview(src, steps);
  const full = img.loaded ? fitSize(img.loaded.w, img.loaded.h) : null;
  const thumbSrc = useThumbSource(img.loaded, 112);

  const set = (k: string, v: number | string | boolean, merge?: string) =>
    u.set((s) => ({ ...s, vals: { ...s.vals, [s.fx]: { ...s.vals[s.fx], [k]: v } } }), merge ? { merge: `${fx}.${merge}` } : undefined);
  const reset = () => u.set((s) => ({ ...s, vals: { ...s.vals, [s.fx]: defaults(EFFECTS[s.fx]) } }));

  // URL: `fx` (when the tool hosts several effects) and one parameter per key of the hosted effects' params.
  const ek = effects.join(",");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const keys = useMemo(() => [...new Set(effects.flatMap((id) => EFFECTS[id].params.map((p) => p.key)))], [ek]);
  const urlFx = () => {
    const q = new URLSearchParams(window.location.search).get("fx");
    return q && effects.includes(q) ? q : effects[0];
  };
  useUrlState({
    ...(effects.length > 1 ? { fx: { value: fx, default: effects[0], set: (v: string) => effects.includes(v) && u.set((s) => ({ ...s, fx: v }), { history: false }) } } : {}),
    ...Object.fromEntries(
      keys.map((k) => {
        const p = effect.params.find((x) => x.key === k);
        return [
          k,
          {
            value: p ? fmtV(vals[fx][k]) : "",
            default: p ? fmtV(p.def) : "",
            set: (raw: string) => {
              const id = urlFx();
              const q = EFFECTS[id].params.find((x) => x.key === k);
              if (!q) return;
              let v: number | string | boolean | null = null;
              if (q.kind === "range") {
                const n = Number(raw);
                if (raw.trim() !== "" && Number.isFinite(n)) v = Math.min(q.max, Math.max(q.min, n));
              } else if (q.kind === "select") v = q.options.includes(raw) ? raw : null;
              else if (q.kind === "color") v = /^#?[0-9a-f]{6}$/i.test(raw) ? `#${raw.replace("#", "").toLowerCase()}` : null;
              else v = raw === "1" || raw === "true";
              if (v != null) u.set((s) => ({ ...s, vals: { ...s.vals, [id]: { ...s.vals[id], [k]: v } } }), { history: false });
            },
          },
        ];
      }),
    ),
  });

  // Thumbnails rendered from the user's photo (or the sample): effects (several) and looks (current effect).
  const fxThumbs = useMemo(() => {
    if (!thumbSrc || effects.length < 2) return {};
    return Object.fromEntries(effects.map((id) => [id, dataUrlOf(runSteps(new ImageData(new Uint8ClampedArray(thumbSrc.data.data), 112, 112), [{ id, v: defaults(EFFECTS[id]) }], thumbSrc.s))]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [thumbSrc, ek]);
  const looks = looksOf(fx);
  const lookThumbs = useMemo(() => {
    if (!thumbSrc) return [];
    return looksOf(fx).map((l) => dataUrlOf(runSteps(new ImageData(new Uint8ClampedArray(thumbSrc.data.data), 112, 112), [{ id: fx, v: l.values }], thumbSrc.s)));
  }, [thumbSrc, fx]);
  const active = lookIndex(fx, vals[fx]);

  const fxName = (id: string) => t[`fx_${id}`] ?? id;
  const canvas = !img.loaded ? (
    <ImageSurface c={c} t={t} take={img.take} err={img.err} />
  ) : (
    <FittedPreview src={src} out={preview} t={t} ratio={img.loaded.w / img.loaded.h} />
  );

  const inspector = (
    <>
      {img.loaded && (
        <InspectorSection label={t.original ?? "Image"} collapsible={false}>
          <ImageInfo c={c} loaded={img.loaded} take={img.take} />
          {full && <ScaledNote t={t} w={full.w} h={full.h} ow={img.loaded.w} oh={img.loaded.h} />}
        </InspectorSection>
      )}
      {effects.length > 1 && (
        <InspectorSection label={t.effect ?? "Effect"}>
          <PresetGallery captions label={t.effect ?? "Effect"} value={fx} onPick={(id) => u.set((s) => ({ ...s, fx: id }))} items={effects.map((id) => ({ value: id, label: fxName(id), src: fxThumbs[id] }))} />
        </InspectorSection>
      )}
      {looks.length > 1 && (
        <InspectorSection label={c.presets ?? "Presets"}>
          <PresetGallery
            label={c.presets ?? "Presets"}
            value={active >= 0 ? String(active) : null}
            onPick={(i) => u.set((s) => ({ ...s, vals: { ...s.vals, [s.fx]: looks[Number(i)].values } }))}
            items={looks.map((l, i) => ({ value: String(i), label: lookLabel(effect.params, l.look, t), src: lookThumbs[i] }))}
          />
        </InspectorSection>
      )}
      {effect.params.length > 0 && (
        <InspectorSection label={effects.length > 1 ? fxName(fx) : (t.settings ?? c.settings ?? "Settings")} action={{ label: t.reset ?? c.reset, onClick: reset, disabled: active === 0 }}>
          <ParamInspector params={effect.params} values={vals[fx]} set={set} end={u.commit} t={t} />
        </InspectorSection>
      )}
      <ImageExport
        c={c}
        t={t}
        type={type}
        setType={setType}
        quality={quality}
        setQuality={setQuality}
        disabled={!img.loaded}
        onDownload={async () => { if (img.loaded) await exportSteps(img.loaded, steps, type, quality, suffix); }}
        png={img.loaded ? () => renderSteps(img.loaded!, steps, "image/png") : undefined}
      />
    </>
  );

  return (
    <EditorLayout
      canvas={canvas}
      inspector={inspector}
      dots={!img.loaded}
      toolbar={img.loaded ? <EditToolbar c={c} u={u} onReset={reset} label={t.effect ?? c.presets} /> : undefined}
      inspectorLabel={t.effect ?? c.presets}
    />
  );
}
