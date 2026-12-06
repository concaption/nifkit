"use client";
// Draw boxes on an image, then cover, pixelate or blur them. Used by image-redact and image-pixelate.
// 2026-12-06 (design-adopt): on the inspector kit (EditorLayout + FileDrop surface, ChipGrid / ValueSlider / HexField,
// undo/redo over boxes and settings, Add box in the canvas toolbar, URL state for mode/shape/colour, Export section).
import { useEffect, useRef, useState } from "react";
import { MousePointerClick, Plus, Trash2, X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { ChipGrid, download, EditorLayout, fmt, HexField, InspectorHint, InspectorSection, ToolbarButton, useUndo, useUrlState, ValueSlider, type Common } from "../kit";
import { blurRGBA, pixelateRect } from "./effects";
import RectEditor, { roundRect, type Rect } from "./RectEditor";
import { ctx2d, encode, fitSize, makeCanvas, outName, sameType } from "./img";
import { Stage, useSingleImage, type T } from "./ui";
import { EditToolbar, FitBox, ImageExport, ImageInfo, ImageSurface } from "./editor";

export type RegionMode = "box" | "pixelate" | "blur";

type Opts = { mode: RegionMode; shape: "rect" | "ellipse"; strength: number; color: string };

/** Render the image with every region processed, at scale s of the original. */
export function renderRegions(img: CanvasImageSource, W: number, H: number, s: number, regions: Rect[], o: Opts) {
  const w = Math.max(1, Math.round(W * s)),
    h = Math.max(1, Math.round(H * s));
  const cv = makeCanvas(w, h);
  const g = ctx2d(cv);
  g.drawImage(img, 0, 0, w, h);
  for (const r0 of regions) {
    const x = Math.max(0, Math.floor(r0.x * s)),
      y = Math.max(0, Math.floor(r0.y * s));
    const rw = Math.min(w - x, Math.ceil(r0.w * s)),
      rh = Math.min(h - y, Math.ceil(r0.h * s));
    if (rw < 1 || rh < 1) continue;
    g.save();
    g.beginPath();
    if (o.shape === "ellipse") g.ellipse(x + rw / 2, y + rh / 2, rw / 2, rh / 2, 0, 0, Math.PI * 2);
    else g.rect(x, y, rw, rh);
    g.clip();
    if (o.mode === "box") {
      g.fillStyle = o.color;
      g.fillRect(x, y, rw, rh);
    } else {
      const size = Math.max(1, o.strength * s);
      // Blur reads a margin around the box so edges do not fade to the box colour.
      const pad = o.mode === "blur" ? Math.ceil(size * 2) : 0;
      const px = Math.max(0, x - pad),
        py = Math.max(0, y - pad);
      const pw = Math.min(w - px, rw + pad * 2),
        ph = Math.min(h - py, rh + pad * 2);
      const d = g.getImageData(px, py, pw, ph);
      if (o.mode === "pixelate") pixelateRect(d, x - px, y - py, x - px + rw, y - py + rh, size);
      else {
        // Two passes plus a light pixelation underneath make blurred text much harder to recover.
        pixelateRect(d, 0, 0, pw, ph, Math.max(1, size / 3));
        d.data.set(blurRGBA(d.data, pw, ph, size));
      }
      const tmp = makeCanvas(pw, ph);
      tmp.getContext("2d")!.putImageData(d, 0, 0);
      g.drawImage(tmp, px, py);
    }
    g.restore();
  }
  return cv;
}

type RS = Opts & { regions: Rect[] };

export default function RegionTool({ t, c, modes, suffix }: { t: T; c: Common; modes: RegionMode[]; suffix: string }) {
  const img = useSingleImage();
  const u = useUndo<RS>({ regions: [], mode: modes[0], shape: "rect", strength: 16, color: "#000000" });
  const { regions, mode, shape, strength, color } = u.state;
  const [sel, setSel] = useState(-1);
  const [type, setType] = useState("keep");
  const [quality, setQuality] = useState(92);
  const view = useRef<HTMLCanvasElement>(null);
  const W = img.loaded?.w ?? 1,
    H = img.loaded?.h ?? 1;
  const set = (p: Partial<RS>, merge?: string) => u.set((x) => ({ ...x, ...p }), merge ? { merge } : undefined);
  const quiet = (p: Partial<RS>) => u.set((x) => ({ ...x, ...p }), { history: false });
  const setRegions = (r: Rect[]) => set({ regions: r }, "rects");

  useEffect(() => {
    setSel(-1);
    // A new photo starts a new history: no boxes, block size scaled to the photo.
    if (img.loaded) u.reset({ ...u.state, regions: [], strength: Math.max(6, Math.round(Math.max(img.loaded.w, img.loaded.h) / 60)) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [img.loaded]);

  useUrlState({
    ...(modes.length > 1 ? { mode: { value: mode as string, default: modes[0] as string, set: (v: string) => modes.includes(v as RegionMode) && quiet({ mode: v as RegionMode }) } } : {}),
    shape: { value: shape as string, default: "rect", set: (v: string) => (v === "rect" || v === "ellipse") && quiet({ shape: v }) },
    color: { value: color.slice(1), default: "000000", set: (v: string) => /^[0-9a-f]{6}$/i.test(v) && quiet({ color: `#${v.toLowerCase()}` }) },
  });

  const opts: Opts = { mode, shape, strength, color };
  const key = JSON.stringify([regions, opts]);
  useEffect(() => {
    if (!img.loaded || !view.current) return;
    const id = setTimeout(() => {
      if (!view.current) return;
      const p = fitSize(W, H, 1400);
      const cv = renderRegions(img.loaded!.img, W, H, p.s, regions, opts);
      const out = view.current;
      out.width = cv.width;
      out.height = cv.height;
      out.getContext("2d")!.drawImage(cv, 0, 0);
    }, 16);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [img.loaded, key]);

  const render = (tp: string) => {
    const full = fitSize(W, H);
    return encode(renderRegions(img.loaded!.img, W, H, full.s, regions, opts), tp, quality / 100);
  };
  const addBox = () => {
    set({ regions: [...regions, { x: Math.round(W * 0.3), y: Math.round(H * 0.3), w: Math.round(W * 0.4), h: Math.round(H * 0.25) }] });
    setSel(regions.length);
  };

  const canvas = !img.loaded ? (
    <ImageSurface c={c} t={t} take={img.take} err={img.err} />
  ) : (
    <FitBox ratio={W / H}>
      {(box) => (
        <Stage padded={false} className="min-h-0 overflow-visible rounded-lg shadow-card" style={{ width: box.w, height: box.h }}>
          <div className="h-full w-full" onPointerUp={u.commit} onPointerCancel={u.commit}>
            <RectEditor W={W} H={H} rects={regions} onChange={setRegions} selected={sel} onSelect={setSel} mode="regions" label={t.region}>
              <canvas ref={view} role="img" aria-label={t.region} className="block h-full w-full" style={{ width: box.w, height: box.h }} />
            </RectEditor>
          </div>
        </Stage>
      )}
    </FitBox>
  );

  const inspector = (
    <>
      {img.loaded && (
        <InspectorSection label={t.original ?? c.input} collapsible={false}>
          <ImageInfo c={c} loaded={img.loaded} take={img.take} />
        </InspectorSection>
      )}
      <InspectorSection label={c.settings ?? "Settings"}>
        {modes.length > 1 && <ChipGrid label={t.mode} showLabel value={mode} onChange={(v) => set({ mode: v })} options={modes.map((m) => ({ value: m, label: t[`mode_${m}`] ?? m }))} />}
        <ChipGrid
          label={t.shape}
          showLabel
          value={shape}
          onChange={(v) => set({ shape: v })}
          options={[
            { value: "rect" as const, label: t.shape_rect },
            { value: "ellipse" as const, label: t.shape_ellipse },
          ]}
        />
        {mode === "box" ? (
          <HexField label={t.color} showLabel value={color} onChange={(v) => set({ color: v }, "color")} />
        ) : (
          <ValueSlider label={mode === "blur" ? t.blurRadius : t.blockSize} value={strength} onChange={(v) => set({ strength: v }, "strength")} onChangeEnd={u.commit} min={2} max={120} unit="px" />
        )}
      </InspectorSection>
      <InspectorSection label={t.region} action={regions.length ? { label: c.clear, onClick: () => (set({ regions: [] }), setSel(-1)) } : undefined}>
        <InspectorHint>
          <MousePointerClick size={14} aria-hidden="true" className="me-1 inline align-[-2px]" />
          {t.hint}
        </InspectorHint>
        {mode === "blur" && <InspectorHint>{t.blurWarning}</InspectorHint>}
        <Button size="sm" variant="secondary" className="w-full gap-1.5" disabled={!img.loaded} onClick={addBox}>
          <Plus size={15} aria-hidden="true" />
          {t.addBox}
        </Button>
        {regions.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-text-secondary">{fmt(t.count, { n: regions.length })}</span>
            {regions.map((r, i) => (
              <span key={i} className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface-card ps-2 font-mono text-xs text-text-secondary tabular-nums" dir="ltr">
                {i + 1}: {roundRect(r).w}×{roundRect(r).h}
                <IconButton label={c.remove} size="sm" variant="danger" onClick={() => (set({ regions: regions.filter((_, j) => j !== i) }), setSel(-1))}>
                  <X aria-hidden="true" />
                </IconButton>
              </span>
            ))}
          </div>
        )}
      </InspectorSection>
      <ImageExport
        c={c}
        t={t}
        type={type}
        setType={setType}
        quality={quality}
        setQuality={setQuality}
        disabled={!img.loaded || !regions.length}
        onDownload={async () => {
          if (!img.loaded) return;
          const tp = type === "keep" ? sameType(img.loaded.file) : type;
          download(await render(tp), outName(img.loaded.file, tp, suffix));
        }}
        png={img.loaded ? () => render("image/png") : undefined}
      />
    </>
  );

  return (
    <EditorLayout
      canvas={canvas}
      inspector={inspector}
      dots={!img.loaded}
      toolbar={
        img.loaded ? (
          <EditToolbar c={c} u={u} onReset={() => set({ mode: modes[0], shape: "rect", color: "#000000", strength: Math.max(6, Math.round(Math.max(W, H) / 60)) })} label={t.region}>
            <ToolbarButton label={t.addBox} onClick={addBox}>
              <Plus />
            </ToolbarButton>
            <ToolbarButton label={c.clear} disabled={!regions.length} onClick={() => (set({ regions: [] }), setSel(-1))}>
              <Trash2 />
            </ToolbarButton>
          </EditToolbar>
        ) : undefined
      }
      inspectorLabel={c.settings}
    />
  );
}
