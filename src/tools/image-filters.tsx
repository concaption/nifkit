"use client";
// Photo filters (film looks) on the design-kit inspector (2026-12-06, design-adopt): EditorLayout with the FileDrop
// surface, a captioned looks gallery rendered from the user's photo (or the sample before one is open), intensity
// ValueSlider, undo/redo, URL state (`p` look, `k` intensity), Export section with Copy image.
import { useMemo, useState } from "react";
import { EditorLayout, InspectorSection, PresetGallery, useUndo, useUrlState, ValueSlider, type ToolProps } from "./kit";
import { FILM_PRESETS, runSteps, type Step } from "./_image/effects";
import { exportSteps, FittedPreview, renderSteps, useLivePreview, usePreviewSource } from "./_image/EffectTool";
import { ScaledNote, useSingleImage } from "./_image/ui";
import { dataUrlOf, EditToolbar, ImageExport, ImageInfo, ImageSurface, useThumbSource } from "./_image/editor";
import { fitSize } from "./_image/img";

const IDS = Object.keys(FILM_PRESETS);

/** Scale a preset toward neutral by k (0..1). */
function scaled(id: string, k: number): Step[] {
  return (FILM_PRESETS[id] ?? []).map((st) => {
    if (st.id === "adjust") return { id: st.id, v: Object.fromEntries(Object.entries(st.v).map(([key, x]) => [key, Number(x) * k])) };
    return { id: st.id, v: { ...st.v, amount: Number(st.v.amount) * k } };
  });
}

type S = { preset: string; k: number };
const INIT: S = { preset: IDS[0], k: 100 };

export default function ImageFilters({ t, c }: ToolProps) {
  const img = useSingleImage();
  const u = useUndo<S>(INIT);
  const { preset, k } = u.state;
  const [type, setType] = useState("keep");
  const [quality, setQuality] = useState(92);
  const quiet = (p: Partial<S>) => u.set((x) => ({ ...x, ...p }), { history: false });
  useUrlState({
    p: { value: preset, default: INIT.preset, set: (v) => IDS.includes(v) && quiet({ preset: v }) },
    k: { value: k, default: INIT.k, set: (v) => quiet({ k: Math.min(150, Math.max(0, Math.round(v))) }) },
  });

  const steps = useMemo(() => scaled(preset, k / 100), [preset, k]);
  const src = usePreviewSource(img.loaded);
  const preview = useLivePreview(src, steps);
  const full = img.loaded ? fitSize(img.loaded.w, img.loaded.h) : null;
  const thumbSrc = useThumbSource(img.loaded, 120);
  const thumbs = useMemo(() => {
    if (!thumbSrc) return {} as Record<string, string>;
    return Object.fromEntries(IDS.map((id) => [id, dataUrlOf(runSteps(new ImageData(new Uint8ClampedArray(thumbSrc.data.data), 120, 120), scaled(id, 1), thumbSrc.s))]));
  }, [thumbSrc]);

  const canvas = !img.loaded ? <ImageSurface c={c} t={t} take={img.take} err={img.err} /> : <FittedPreview src={src} out={preview} t={t} ratio={img.loaded.w / img.loaded.h} />;
  const inspector = (
    <>
      {img.loaded && (
        <InspectorSection label={t.original} collapsible={false}>
          <ImageInfo c={c} loaded={img.loaded} take={img.take} />
          {full && <ScaledNote t={t} w={full.w} h={full.h} ow={img.loaded.w} oh={img.loaded.h} />}
        </InspectorSection>
      )}
      <InspectorSection label={c.presets ?? "Presets"}>
        <PresetGallery captions label={c.presets ?? "Presets"} value={preset} onPick={(id) => u.set((x) => ({ ...x, preset: id }))} items={IDS.map((id) => ({ value: id, label: t[`p_${id}`] ?? id, src: thumbs[id] }))} />
      </InspectorSection>
      <InspectorSection label={c.settings ?? "Settings"} action={{ label: t.reset ?? c.reset, onClick: () => u.set((x) => ({ ...x, k: 100 })), disabled: k === 100 }}>
        <ValueSlider label={t.intensity} value={k} onChange={(v) => u.set((x) => ({ ...x, k: v }), { merge: "k" })} onChangeEnd={u.commit} min={0} max={150} unit="%" defaultValue={100} />
      </InspectorSection>
      <ImageExport
        c={c}
        t={t}
        type={type}
        setType={setType}
        quality={quality}
        setQuality={setQuality}
        disabled={!img.loaded}
        onDownload={async () => {
          if (img.loaded) await exportSteps(img.loaded, steps, type, quality, `-${preset}`);
        }}
        png={img.loaded ? () => renderSteps(img.loaded!, steps, "image/png") : undefined}
      />
    </>
  );
  return (
    <EditorLayout
      canvas={canvas}
      inspector={inspector}
      dots={!img.loaded}
      toolbar={img.loaded ? <EditToolbar c={c} u={u} onReset={() => u.set(INIT)} label={c.presets ?? "Presets"} /> : undefined}
      inspectorLabel={c.settings}
    />
  );
}
