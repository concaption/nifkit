"use client";
// Mesh gradient generator, on the design-kit editor parts (2026-12-06): EditorLayout canvas + inspector, floating
// toolbar with undo/redo, value sliders, hex fields, colors from a photo, ExportPanel. State is in the URL.
import { useEffect, useMemo, useRef, useState } from "react";
import { Plus, Redo, Shuffle, Trash2, Undo } from "@/components/icons";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import {
  CanvasToolbar,
  ColoursFromPhoto,
  copyText,
  EditorLayout,
  ExportPanel,
  HexField,
  InspectorAction,
  InspectorSection,
  PairedNumber,
  ToolbarButton,
  ToolbarDivider,
  useUndo,
  useUrlState,
  ValueSlider,
  type ToolProps,
} from "./kit";
import { hex, mix, parseColor, randomColor, rng, rotateHue, type RGB } from "./_design/color";
import { meshCss, meshSvg, randomMesh, svgUri, type MeshPoint } from "./_design/c-art";
import { SIZE_PRESETS } from "./_design/c-ui";
import { decMesh, encMesh } from "./_design/g-gradient";

function harmonyPalette(seed: number): { bg: string; colors: string[] } {
  const r = rng(seed);
  const base = randomColor(r);
  const spread = 25 + r() * 60;
  const colors = [0, 1, 2, 3, 4].map((i) => hex(rotateHue(base, (i - 2) * spread)));
  const white: RGB = { r: 255, g: 255, b: 255, a: 1 };
  const bg = hex(r() > 0.3 ? mix(base, white, 0.7) : mix(base, { r: 10, g: 10, b: 20, a: 1 }, 0.8));
  return { bg, colors };
}

type M = { bg: string; pts: MeshPoint[]; blur: number; grain: number };
const INIT = (() => {
  const p = harmonyPalette(7);
  return { bg: p.bg, pts: randomMesh(7, p.colors, 5), blur: 60, grain: 0.15 } as M;
})();
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export default function MeshGradientGenerator({ t, c }: ToolProps) {
  const u = useUndo<M>(INIT);
  const { bg, pts, blur, grain: grainAmt } = u.state;
  const [size, setSize] = useState<[number, number]>([1920, 1080]);
  const [w, h] = size;
  const [locked, setLocked] = useState(false);
  const [sel, setSel] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState({ w: 0, h: 0 });
  const cur = Math.min(sel, pts.length - 1);

  const patch = (p: Partial<M> | ((m: M) => Partial<M>), merge?: string) => u.set((m) => ({ ...m, ...(typeof p === "function" ? p(m) : p) }), merge ? { merge } : undefined);
  const quiet = (p: Partial<M>) => u.set((m) => ({ ...m, ...p }), { history: false });
  const set = (i: number, p: Partial<MeshPoint>, merge = `pt${i}`) => patch((m) => ({ pts: m.pts.map((x, j) => (j === i ? { ...x, ...p } : x)) }), merge);

  useUrlState({
    m: { value: encMesh(pts), default: encMesh(INIT.pts), set: (v) => { const m = decMesh(v); if (m) quiet({ pts: m }); } },
    bg: { value: bg.slice(1), default: INIT.bg.slice(1), set: (v) => /^[0-9a-f]{6}$/i.test(v) && quiet({ bg: `#${v.toLowerCase()}` }) },
    bl: { value: blur, default: 60, set: (v) => quiet({ blur: clamp(v, 0, 100) }) },
    n: { value: grainAmt, default: 0.15, set: (v) => quiet({ grain: clamp(v, 0, 0.6) }) },
    w: { value: w, default: 1920, set: (v) => setSize((s) => [clamp(Math.round(v), 16, 8000), s[1]]) },
    h: { value: h, default: 1080, set: (v) => setSize((s) => [s[0], clamp(Math.round(v), 16, 8000)]) },
  });

  // Fit the preview box (w:h) inside the canvas area.
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const W = el.clientWidth, H = el.clientHeight;
      if (!W || !H) return;
      const fw = Math.min(W, (H * w) / h);
      setFit({ w: Math.floor(fw), h: Math.floor((fw * h) / w) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [w, h]);

  // Preview at screen size (cheap); exports render at full size.
  const preview = useMemo(() => (fit.w ? svgUri(meshSvg(Math.max(64, fit.w), Math.max(64, fit.h), bg, pts, blur, grainAmt)) : ""), [fit, bg, pts, blur, grainAmt]);
  const css = meshCss(bg, pts);

  const randomize = () => {
    const s = Math.floor(Math.random() * 1e9);
    const pal = harmonyPalette(s);
    patch({ bg: pal.bg, pts: randomMesh(s, pal.colors, pts.length) });
  };
  const addPoint = (x?: number, y?: number) => {
    if (pts.length >= 10) return;
    const r = rng(pts.length * 31 + 7);
    const last = parseColor(pts[pts.length - 1]?.color ?? "#888");
    patch((m) => ({ pts: [...m.pts, { x: Math.round(x ?? r() * 100), y: Math.round(y ?? r() * 100), r: 50, color: hex(last ? rotateHue(last, 40) : randomColor()) }] }));
    setSel(pts.length);
  };
  const removePoint = (i: number) => {
    if (pts.length < 2) return;
    patch((m) => ({ pts: m.pts.filter((_, j) => j !== i) }));
    setSel(Math.max(0, i - 1));
  };
  const move = (e: React.PointerEvent, i: number) => {
    const r = box.current!.getBoundingClientRect();
    set(i, { x: Math.round(clamp(((e.clientX - r.left) / r.width) * 100, 0, 100)), y: Math.round(clamp(((e.clientY - r.top) / r.height) * 100, 0, 100)) });
  };

  const canvas = (
    <div ref={area} className="flex h-full w-full items-center justify-center">
      {fit.w > 0 && (
        <div
          ref={box}
          dir="ltr"
          className="relative touch-none select-none overflow-hidden rounded-xl shadow-card ring-1 ring-black/5"
          style={{ width: fit.w, height: fit.h }}
          onDoubleClick={(e) => {
            if (e.target !== e.currentTarget && !(e.target as HTMLElement).dataset.surface) return;
            const r = e.currentTarget.getBoundingClientRect();
            addPoint(((e.clientX - r.left) / r.width) * 100, ((e.clientY - r.top) / r.height) * 100);
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={preview} alt={t.previewAlt} data-surface="1" className="absolute inset-0 h-full w-full" draggable={false} />
          {pts.map((p, i) => (
            <button
              key={i}
              type="button"
              aria-label={`${t.point} ${i + 1}`}
              aria-pressed={i === cur}
              className="absolute h-6 w-6 -translate-x-1/2 -translate-y-1/2 cursor-grab rounded-full border-2 border-white shadow-elevated outline-none focus-visible:ring-2 focus-visible:ring-brand-primary touch:after:absolute touch:after:-inset-2.5 touch:after:rounded-full touch:after:content-['']"
              style={{ left: `${p.x}%`, top: `${p.y}%`, background: p.color, scale: active === i || i === cur ? "1.2" : undefined }}
              onPointerDown={(e) => {
                (e.target as HTMLElement).setPointerCapture(e.pointerId);
                setActive(i);
                setSel(i);
              }}
              onPointerMove={(e) => active === i && move(e, i)}
              onPointerUp={() => {
                setActive(null);
                u.commit();
              }}
              onFocus={() => setSel(i)}
              onKeyDown={(e) => {
                if (e.key === "Delete" || e.key === "Backspace") {
                  e.preventDefault();
                  removePoint(i);
                  return;
                }
                const d = e.shiftKey ? 10 : 2;
                const k: Record<string, [number, number]> = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] };
                if (k[e.key]) {
                  e.preventDefault();
                  e.stopPropagation();
                  set(i, { x: clamp(p.x + k[e.key][0], 0, 100), y: clamp(p.y + k[e.key][1], 0, 100) }, "keys");
                }
              }}
            />
          ))}
        </div>
      )}
    </div>
  );

  const toolbar = (
    <CanvasToolbar label={t.points}>
      <ToolbarButton label={t.addPoint} disabled={pts.length >= 10} onClick={() => addPoint()}>
        <Plus />
      </ToolbarButton>
      <ToolbarButton label={t.random} onClick={randomize}>
        <Shuffle />
      </ToolbarButton>
      <ToolbarDivider />
      <ToolbarButton label={c.undo ?? "Undo"} shortcut="mod+Z" disabled={!u.canUndo} onClick={u.undo}>
        <Undo />
      </ToolbarButton>
      <ToolbarButton label={c.redo ?? "Redo"} shortcut="mod+Shift+Z" disabled={!u.canRedo} onClick={u.redo}>
        <Redo />
      </ToolbarButton>
    </CanvasToolbar>
  );

  const preset = SIZE_PRESETS.find((p) => p.w === w && p.h === h)?.id ?? "custom";
  const point = pts[cur];
  const inspector = (
    <>
      <InspectorSection label={t.points} action={{ label: t.addPoint, onClick: () => addPoint(), disabled: pts.length >= 10 }}>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={t.points}>
          {pts.map((p, i) => (
            <button
              key={i}
              type="button"
              aria-label={`${t.color} ${i + 1}`}
              aria-pressed={i === cur}
              onClick={() => setSel(i)}
              className={`h-8 w-8 rounded-full border-2 shadow-xs focus-visible:shadow-focus focus-visible:outline-none touch:h-10 touch:w-10 ${i === cur ? "border-text-primary" : "border-white dark:border-white/30"}`}
              style={{ background: p.color }}
            />
          ))}
        </div>
        {point && (
          <>
            <div className="flex items-center gap-1.5">
              <HexField label={`${t.color} ${cur + 1}`} value={point.color} onChange={(v) => set(cur, { color: v }, `c${cur}`)} eyedropperLabel={c.pickScreenColor} className="min-w-0 flex-1" />
              <IconButton label={c.remove} size="lg" variant="secondary" disabled={pts.length < 2} onClick={() => removePoint(cur)}>
                <Trash2 size={16} aria-hidden="true" />
              </IconButton>
            </div>
            <ValueSlider label={t.size} value={point.r} onChange={(v) => set(cur, { r: v }, `r${cur}`)} onChangeEnd={u.commit} min={10} max={100} unit="%" defaultValue={50} />
          </>
        )}
      </InspectorSection>
      <InspectorSection label={t.background}>
        <HexField label={t.background} value={bg} onChange={(v) => patch({ bg: v }, "bg")} eyedropperLabel={c.pickScreenColor} />
        <ValueSlider label={t.blur} value={blur} onChange={(v) => patch({ blur: v }, "blur")} onChangeEnd={u.commit} min={0} max={100} defaultValue={60} />
        <ValueSlider label={t.grain} value={Math.round(grainAmt * 100)} onChange={(v) => patch({ grain: v / 100 }, "grain")} onChangeEnd={u.commit} min={0} max={60} unit="%" defaultValue={15} />
      </InspectorSection>
      <InspectorSection label={c.colorsFromPhoto ?? t.color}>
        <ColoursFromPhoto
          c={c}
          count={Math.min(6, pts.length + 1)}
          onColors={(cols) => {
            const [base, ...rest] = cols;
            patch((m) => ({ bg: hex(mix(parseColor(base)!, { r: 255, g: 255, b: 255, a: 1 }, 0.5)), pts: m.pts.map((p, i) => ({ ...p, color: rest[i % Math.max(1, rest.length)] ?? base })) }));
          }}
        />
      </InspectorSection>
      <InspectorSection label={t.size}>
        <Select
          label={t.size}
          size="sm"
          value={preset}
          onChange={(v) => {
            const p = SIZE_PRESETS.find((x) => x.id === v);
            if (p) setSize([p.w, p.h]);
          }}
          containerClassName="block w-full [&_label]:sr-only"
          options={[{ value: "custom", label: t.custom }, ...SIZE_PRESETS.map((p) => ({ value: p.id, label: `${p.w} × ${p.h}${t["size_" + p.id] ? ` ${t["size_" + p.id]}` : ""}` }))]}
        />
        <PairedNumber value={size} onChange={setSize} labels={[t.width, t.height]} min={16} max={8000} locked={locked} onLockedChange={setLocked} lockLabel={c.lockRatio} />
      </InspectorSection>
      <InspectorSection label={c.export ?? "Export"} action={<InspectorAction onClick={() => copyText(css)}>{(c.copyX ?? "Copy {x}").replace("{x}", "CSS")}</InspectorAction>}>
        <ExportPanel
          c={c}
          name="mesh-gradient"
          size={size}
          scales={[1, 2]}
          svg={(W, H) => meshSvg(W, H, bg, pts, blur, grainAmt)}
          raster={async (W, H) => {
            // Raster at the export size so the blur scales with it.
            const url = URL.createObjectURL(new Blob([meshSvg(W, H, bg, pts, blur, grainAmt)], { type: "image/svg+xml" }));
            try {
              const img = new Image();
              await new Promise<void>((res, rej) => ((img.onload = () => res()), (img.onerror = () => rej(new Error("svg"))), (img.src = url)));
              const cv = document.createElement("canvas");
              cv.width = W;
              cv.height = H;
              cv.getContext("2d")!.drawImage(img, 0, 0, W, H);
              return cv;
            } finally {
              URL.revokeObjectURL(url);
            }
          }}
          code={[{ id: "css", label: "CSS", code: `/* ${t.css} */\n${css}`, filename: "mesh-gradient.css" }]}
        />
        {t.exportNote && <p className="text-xs text-text-tertiary">{t.exportNote}</p>}
      </InspectorSection>
    </>
  );

  return <EditorLayout canvas={canvas} inspector={inspector} toolbar={toolbar} hint={t.dragHint} inspectorLabel={t.points} dots />;
}
