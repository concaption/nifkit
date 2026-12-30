"use client";
// CSS blob generator on the design-kit editor (2026-12-06, design-adopt): EditorLayout, looks gallery, value sliders,
// hex fields, colours from a photo, undo/redo, URL state, and the ExportPanel (CSS / HTML / SVG code, PNG/JPG/WebP/SVG,
// Copy image, and a video of the morph animation).
import type { CSSProperties } from "react";
import { Redo, RotateCcw, Shuffle, Undo } from "@/components/icons";
import {
  CanvasToolbar,
  Check,
  ColoursFromPhoto,
  EditorLayout,
  ExportPanel,
  HexField,
  InspectorSection,
  PresetGallery,
  ToolbarButton,
  ToolbarDivider,
  useUndo,
  useUrlState,
  ValueSlider,
  type ToolProps,
} from "./kit";
import { rng } from "./_design/color";
import { FitBox } from "./_image/editor";

/** Border radii in % (TL, TR, BR, BL horizontal, then vertical). Opposite pairs sum to 100 so the outline stays closed. */
type Radii = { h: [number, number, number, number]; v: [number, number, number, number] };
function shape(seed: number, spread: number): Radii {
  const r = rng(seed);
  const v = () => Math.round(50 - spread / 2 + r() * spread);
  const [a, b, c, d] = [v(), v(), v(), v()];
  return { h: [a, 100 - a, b, 100 - b], v: [c, d, 100 - d, 100 - c] };
}
const radiusCss = (r: Radii) => `${r.h.map((x) => `${x}%`).join(" ")} / ${r.v.map((x) => `${x}%`).join(" ")}`;
const mix = (a: Radii, b: Radii, k: number): Radii => ({ h: a.h.map((x, i) => x + (b.h[i] - x) * k) as Radii["h"], v: a.v.map((x, i) => x + (b.v[i] - x) * k) as Radii["v"] });

/** The blob outline for a W x H box: four elliptical corners joined by straight edges (what CSS draws). */
function outline(r: Radii, W: number, H: number) {
  const [h1, h2, h3, h4] = r.h.map((x) => (x / 100) * W);
  const [v1, v2, v3, v4] = r.v.map((x) => (x / 100) * H);
  return { h1, h2, h3, h4, v1, v2, v3, v4 };
}
function svgPath(r: Radii, W: number, H: number) {
  const { h1, h2, h3, h4, v1, v2, v3, v4 } = outline(r, W, H);
  const n = (x: number) => +x.toFixed(2);
  return `M${n(h1)} 0H${n(W - h2)}A${n(h2)} ${n(v2)} 0 0 1 ${W} ${n(v2)}V${n(H - v3)}A${n(h3)} ${n(v3)} 0 0 1 ${n(W - h3)} ${H}H${n(h4)}A${n(h4)} ${n(v4)} 0 0 1 0 ${n(H - v4)}V${n(v1)}A${n(h1)} ${n(v1)} 0 0 1 ${n(h1)} 0Z`;
}
function canvasPath(ctx: CanvasRenderingContext2D, r: Radii, x: number, y: number, W: number, H: number) {
  const { h1, h2, h3, h4, v1, v2, v3, v4 } = outline(r, W, H);
  ctx.beginPath();
  ctx.moveTo(x + h1, y);
  ctx.lineTo(x + W - h2, y);
  ctx.ellipse(x + W - h2, y + v2, Math.max(0.01, h2), Math.max(0.01, v2), 0, -Math.PI / 2, 0);
  ctx.lineTo(x + W, y + H - v3);
  ctx.ellipse(x + W - h3, y + H - v3, Math.max(0.01, h3), Math.max(0.01, v3), 0, 0, Math.PI / 2);
  ctx.lineTo(x + h4, y + H);
  ctx.ellipse(x + h4, y + H - v4, Math.max(0.01, h4), Math.max(0.01, v4), 0, Math.PI / 2, Math.PI);
  ctx.lineTo(x, y + v1);
  ctx.ellipse(x + h1, y + v1, Math.max(0.01, h1), Math.max(0.01, v1), 0, Math.PI, Math.PI * 1.5);
  ctx.closePath();
}

type S = { seed: number; spread: number; size: number; c1: string; c2: string; grad: boolean; animate: boolean; duration: number };
const INIT: S = { seed: 7, spread: 50, size: 280, c1: "#8b5cf6", c2: "#ec4899", grad: true, animate: true, duration: 8 };
const LOOKS: Partial<S>[] = [
  { c1: "#8b5cf6", c2: "#ec4899", grad: true, seed: 7, spread: 50 },
  { c1: "#06b6d4", c2: "#3b82f6", grad: true, seed: 21, spread: 40 },
  { c1: "#f97316", c2: "#e11d48", grad: true, seed: 33, spread: 60 },
  { c1: "#34d399", c2: "#a3e635", grad: true, seed: 48, spread: 35 },
  { c1: "#fde68a", c2: "#f472b6", grad: true, seed: 90, spread: 70 },
  { c1: "#111827", c2: "#111827", grad: false, seed: 12, spread: 55 },
  { c1: "#2563eb", c2: "#2563eb", grad: false, seed: 64, spread: 25 },
  { c1: "#0ea5e9", c2: "#a855f7", grad: true, seed: 5, spread: 80 },
];
const hex6 = (v: string) => (/^[0-9a-f]{6}$/i.test(v) ? `#${v.toLowerCase()}` : null);

export default function CssBlobGenerator({ t, c }: ToolProps) {
  const u = useUndo<S>(INIT);
  const s = u.state;
  const set = (p: Partial<S>, merge?: string) => u.set((x) => ({ ...x, ...p }), merge ? { merge } : undefined);
  const quiet = (p: Partial<S>) => u.set((x) => ({ ...x, ...p }), { history: false });
  const num = (k: keyof S, lo: number, hi: number) => ({ value: s[k] as number, default: INIT[k] as number, set: (v: number) => quiet({ [k]: Math.round(Math.min(hi, Math.max(lo, v))) } as Partial<S>) });
  useUrlState({
    seed: num("seed", 0, 999999),
    sp: num("spread", 0, 80),
    sz: num("size", 80, 420),
    c1: { value: s.c1.slice(1), default: INIT.c1.slice(1), set: (v: string) => hex6(v) && quiet({ c1: hex6(v)! }) },
    c2: { value: s.c2.slice(1), default: INIT.c2.slice(1), set: (v: string) => hex6(v) && quiet({ c2: hex6(v)! }) },
    g: { value: s.grad, default: INIT.grad, set: (v: boolean) => quiet({ grad: v }) },
    an: { value: s.animate, default: INIT.animate, set: (v: boolean) => quiet({ animate: v }) },
    d: num("duration", 2, 30),
  });

  const R1 = shape(s.seed, s.spread);
  const R2 = shape(s.seed + 101, s.spread);
  const R3 = shape(s.seed + 202, s.spread);
  const [r1, r2, r3] = [R1, R2, R3].map(radiusCss);
  const bg = s.grad ? `linear-gradient(135deg, ${s.c1}, ${s.c2})` : s.c1;
  let css = `.blob {\n  width: ${s.size}px;\n  aspect-ratio: 1;\n  background: ${bg};\n  border-radius: ${r1};${s.animate ? `\n  animation: blob-morph ${s.duration}s ease-in-out infinite;` : ""}\n}`;
  if (s.animate) css += `\n\n@keyframes blob-morph {\n  0%, 100% { border-radius: ${r1}; }\n  33% { border-radius: ${r2}; }\n  66% { border-radius: ${r3}; }\n}\n\n@media (prefers-reduced-motion: reduce) {\n  .blob { animation: none; }\n}`;
  const html = `<div class="blob"></div>`;
  const svg = (w: number, h: number) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${s.grad ? `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${s.c1}"/><stop offset="1" stop-color="${s.c2}"/></linearGradient></defs>` : ""}<path d="${svgPath(R1, w, h)}" fill="${s.grad ? "url(#g)" : s.c1}"/></svg>`;

  /** Radii at time t (seconds) of the CSS animation: 0 -> 33% -> 66% -> 100%, ease-in-out per segment. */
  const at = (time: number): Radii => {
    if (!s.animate) return R1;
    const p = (time % s.duration) / s.duration;
    const seg = p < 1 / 3 ? [R1, R2, p * 3] : p < 2 / 3 ? [R2, R3, (p - 1 / 3) * 3] : [R3, R1, (p - 2 / 3) * 3];
    const k = seg[2] as number;
    const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
    return mix(seg[0] as Radii, seg[1] as Radii, e);
  };
  const paint = (ctx: CanvasRenderingContext2D, r: Radii, w: number, h: number, bgFill?: string) => {
    ctx.clearRect(0, 0, w, h);
    if (bgFill) {
      ctx.fillStyle = bgFill;
      ctx.fillRect(0, 0, w, h);
    }
    const m = bgFill ? Math.min(w, h) * 0.1 : 0;
    const side = Math.min(w, h) - 2 * m;
    const x = (w - side) / 2,
      y = (h - side) / 2;
    if (s.grad) {
      const g = ctx.createLinearGradient(x, y, x + side, y + side);
      g.addColorStop(0, s.c1);
      g.addColorStop(1, s.c2);
      ctx.fillStyle = g;
    } else ctx.fillStyle = s.c1;
    canvasPath(ctx, r, x, y, side, side);
    ctx.fill();
  };
  const raster = (w: number, h: number) => {
    const cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    paint(cv.getContext("2d")!, R1, w, h);
    return cv;
  };

  const look = LOOKS.findIndex((l) => (Object.keys(l) as (keyof S)[]).every((k) => l[k] === s[k]));
  const scoped = css.replace(/\.blob\b/g, ".cbx-blob").replace(/blob-morph/g, "cbx-morph").replace(/width: \d+px;/, "width: var(--cbx-w);");

  const canvas = (
    <FitBox ratio={1}>
      {(box) => (
        <>
          <style>{scoped}</style>
          <div className="cbx-blob" style={{ "--cbx-w": `${Math.min(s.size, Math.floor(box.w * 0.92))}px` } as CSSProperties} role="img" aria-label={t.size} />
        </>
      )}
    </FitBox>
  );

  const toolbar = (
    <CanvasToolbar label={t.randomize}>
      <ToolbarButton label={t.randomize} onClick={() => set({ seed: Math.floor(Math.random() * 1e6) })}>
        <Shuffle />
      </ToolbarButton>
      <ToolbarDivider />
      <ToolbarButton label={c.undo ?? "Undo"} shortcut="mod+Z" disabled={!u.canUndo} onClick={u.undo}>
        <Undo />
      </ToolbarButton>
      <ToolbarButton label={c.redo ?? "Redo"} shortcut="mod+Shift+Z" disabled={!u.canRedo} onClick={u.redo}>
        <Redo />
      </ToolbarButton>
      <ToolbarDivider />
      <ToolbarButton label={c.reset ?? "Reset"} onClick={() => set(INIT)}>
        <RotateCcw />
      </ToolbarButton>
    </CanvasToolbar>
  );

  const inspector = (
    <>
      <InspectorSection label={c.presets ?? "Presets"}>
        <PresetGallery
          label={c.presets ?? "Presets"}
          value={look >= 0 ? String(look) : null}
          onPick={(i) => set(LOOKS[Number(i)])}
          items={LOOKS.map((l, i) => {
            const v = { ...s, ...l };
            return {
              value: String(i),
              label: `${v.c1}${v.grad ? ` · ${v.c2}` : ""}`,
              preview: (
                <span className="absolute inset-0 grid place-items-center">
                  <span className="block h-3/4 w-3/4" style={{ background: v.grad ? `linear-gradient(135deg, ${v.c1}, ${v.c2})` : v.c1, borderRadius: radiusCss(shape(v.seed, v.spread)) }} />
                </span>
              ),
            };
          })}
        />
      </InspectorSection>
      <InspectorSection label={t.complexity} action={{ label: t.randomize, onClick: () => set({ seed: Math.floor(Math.random() * 1e6) }) }}>
        <ValueSlider label={t.complexity} value={s.spread} onChange={(v) => set({ spread: v }, "spread")} onChangeEnd={u.commit} min={0} max={80} defaultValue={INIT.spread} />
        <ValueSlider label={t.size} value={s.size} onChange={(v) => set({ size: v }, "size")} onChangeEnd={u.commit} min={80} max={420} unit="px" defaultValue={INIT.size} />
      </InspectorSection>
      <InspectorSection label={t.color}>
        <HexField label={t.color} value={s.c1} onChange={(v) => set({ c1: v }, "c1")} eyedropperLabel={c.pickScreenColor} />
        <Check label={t.gradient} v={s.grad} set={(v) => set({ grad: v })} />
        {s.grad && <HexField label={t.color2} value={s.c2} onChange={(v) => set({ c2: v }, "c2")} eyedropperLabel={c.pickScreenColor} />}
        <ColoursFromPhoto c={c} count={2} onColors={(cols) => set({ c1: cols[0] ?? s.c1, c2: cols[1] ?? cols[0] ?? s.c2, grad: cols.length > 1 })} />
      </InspectorSection>
      <InspectorSection label={t.animate} defaultOpen={false}>
        <Check label={t.animate} v={s.animate} set={(v) => set({ animate: v })} />
        {s.animate && <ValueSlider label={t.duration} value={s.duration} onChange={(v) => set({ duration: v }, "duration")} onChangeEnd={u.commit} min={2} max={30} unit="s" defaultValue={INIT.duration} />}
      </InspectorSection>
      <InspectorSection label={c.export ?? "Export"}>
        <ExportPanel
          c={c}
          name="blob"
          size={[s.size, s.size]}
          raster={raster}
          svg={svg}
          code={[
            { id: "css", label: "CSS", code: css, filename: "blob.css" },
            { id: "html", label: "HTML", code: html },
            { id: "svg", label: "SVG", code: svg(s.size, s.size), filename: "blob.svg" },
          ]}
          video={s.animate ? { frame: (ctx, time, w, h) => paint(ctx, at(time), w, h, "#ffffff"), durations: [s.duration, s.duration * 2].filter((x, i, a) => a.indexOf(x) === i) } : undefined}
        />
      </InspectorSection>
    </>
  );

  return <EditorLayout canvas={canvas} inspector={inspector} toolbar={toolbar} inspectorLabel={c.settings} dots />;
}
