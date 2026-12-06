"use client";
// SVG wave generator on the design-kit editor (2026-12-06, design-adopt): EditorLayout with a section mock, looks
// gallery, ChipGrid / ValueSlider / HexField, colours from a photo, undo/redo, URL state, ExportPanel (SVG, PNG/JPG/WebP,
// Copy image, Copy SVG / CSS / Data URI).
import { useMemo } from "react";
import { Redo, RotateCcw, Shuffle, Undo } from "@/components/icons";
import {
  CanvasToolbar,
  Check,
  ChipGrid,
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
import { wavePath } from "./_web-dev-3/data";
import { FitBox } from "./_image/editor";

const W = 1440;
type Style = "smooth" | "peaks" | "steps";
type S = { height: number; amp: number; points: number; layers: number; style: Style; pos: "bottom" | "top"; c1: string; c2: string; fade: boolean; flipX: boolean; seed: number; bg: string };
const INIT: S = { height: 320, amp: 50, points: 5, layers: 3, style: "smooth", pos: "bottom", c1: "#f97316", c2: "#fb923c", fade: true, flipX: false, seed: 11, bg: "#ffffff" };
const LOOKS: Partial<S>[] = [
  { c1: "#f97316", c2: "#fb923c", style: "smooth", layers: 3, points: 5 },
  { c1: "#2563eb", c2: "#60a5fa", style: "smooth", layers: 4, points: 4 },
  { c1: "#0f766e", c2: "#5eead4", style: "peaks", layers: 3, points: 7 },
  { c1: "#7c3aed", c2: "#c4b5fd", style: "smooth", layers: 2, points: 3 },
  { c1: "#0f172a", c2: "#64748b", style: "steps", layers: 3, points: 8 },
  { c1: "#db2777", c2: "#f9a8d4", style: "smooth", layers: 5, points: 6 },
  { c1: "#ca8a04", c2: "#fde047", style: "peaks", layers: 2, points: 12 },
  { c1: "#111827", c2: "#111827", style: "smooth", layers: 1, points: 4 },
];
const STYLES: Style[] = ["smooth", "peaks", "steps"];
const hex6 = (v: string) => (/^[0-9a-f]{6}$/i.test(v) ? `#${v.toLowerCase()}` : null);

/** Blend two hex colours. */
function mix(a: string, b: string, k: number) {
  const p = (h: string) => {
    const x = h.replace("#", "");
    const v = x.length === 3 ? x.split("").map((ch) => ch + ch).join("") : x.padEnd(6, "0");
    return [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16) || 0);
  };
  const A = p(a), B = p(b);
  return "#" + A.map((x, i) => Math.round(x + (B[i] - x) * k).toString(16).padStart(2, "0")).join("");
}

/** The wave SVG (same markup as before the editor move). */
function waveSvg(s: S) {
  const paths: string[] = [];
  for (let i = 0; i < s.layers; i++) {
    const k = s.layers > 1 ? i / (s.layers - 1) : 1;
    // Back layers sit higher (further from the edge) so every layer stays visible.
    const base = s.pos === "bottom" ? s.height * (0.3 + 0.45 * k) : s.height * (0.7 - 0.45 * k);
    const d = wavePath({ w: W, h: s.height, base, amp: (s.amp / 100) * s.height * 0.3, points: s.points, seed: s.seed * 31 + i * 7, style: s.style, bottom: s.pos === "bottom" });
    const color = mix(s.c2, s.c1, k);
    const op = s.fade && s.layers > 1 ? +(0.35 + 0.65 * k).toFixed(2) : 1;
    paths.push(`  <path d="${d}" fill="${color}"${op < 1 ? ` fill-opacity="${op}"` : ""}/>`);
  }
  const flip = s.flipX ? ` transform="translate(${W} 0) scale(-1 1)"` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${s.height}" preserveAspectRatio="none" width="100%" height="${s.height}">\n${flip ? `<g${flip}>\n` : ""}${paths.join("\n")}\n${flip ? "</g>\n" : ""}</svg>`;
}

export default function SvgWaveGenerator({ t, c }: ToolProps) {
  const u = useUndo<S>(INIT);
  const s = u.state;
  const set = (p: Partial<S>, merge?: string) => u.set((x) => ({ ...x, ...p }), merge ? { merge } : undefined);
  const quiet = (p: Partial<S>) => u.set((x) => ({ ...x, ...p }), { history: false });
  const num = (k: keyof S, lo: number, hi: number) => ({ value: s[k] as number, default: INIT[k] as number, set: (v: number) => quiet({ [k]: Math.round(Math.min(hi, Math.max(lo, v))) } as Partial<S>) });
  const col = (k: "c1" | "c2" | "bg") => ({ value: s[k].slice(1), default: INIT[k].slice(1), set: (v: string) => hex6(v) && quiet({ [k]: hex6(v)! } as Partial<S>) });
  useUrlState({
    h: num("height", 60, 600),
    a: num("amp", 0, 100),
    n: num("points", 2, 20),
    l: num("layers", 1, 6),
    st: { value: s.style as string, default: INIT.style as string, set: (v: string) => STYLES.includes(v as Style) && quiet({ style: v as Style }) },
    pos: { value: s.pos as string, default: INIT.pos as string, set: (v: string) => (v === "top" || v === "bottom") && quiet({ pos: v }) },
    c1: col("c1"),
    c2: col("c2"),
    bg: col("bg"),
    fade: { value: s.fade, default: INIT.fade, set: (v: boolean) => quiet({ fade: v }) },
    flip: { value: s.flipX, default: INIT.flipX, set: (v: boolean) => quiet({ flipX: v }) },
    seed: num("seed", 0, 999999),
  });

  const svg = useMemo(() => waveSvg(s), [s]);
  const dataUri = `url("data:image/svg+xml,${encodeURIComponent(svg.replace(/\n\s*/g, ""))}")`;
  const css = `.wave-section {\n  position: relative;\n  padding-${s.pos}: ${s.height}px;\n  background-image: ${dataUri};\n  background-repeat: no-repeat;\n  background-position: ${s.pos} center;\n  background-size: 100% ${s.height}px;\n}`;
  const fixed = (w: number, h: number) => svg.replace('width="100%"', `width="${w}"`).replace(`height="${s.height}"`, `height="${h}"`);
  const look = LOOKS.findIndex((l) => (Object.keys(l) as (keyof S)[]).every((k) => l[k] === s[k]));
  const reseed = () => set({ seed: s.seed + 1 });

  const canvas = (
    <FitBox ratio={16 / 10}>
      {(box) => (
        <div className={`flex overflow-hidden rounded-xl shadow-card ring-1 ring-black/5 ${s.pos === "bottom" ? "flex-col justify-end" : "flex-col"}`} style={{ width: box.w, height: box.h, background: s.bg }}>
          <div className="w-full shrink-0" style={{ height: Math.max(8, (s.height / W) * box.w) }} dangerouslySetInnerHTML={{ __html: svg.replace(`height="${s.height}"`, 'height="100%"') }} />
        </div>
      )}
    </FitBox>
  );

  const toolbar = (
    <CanvasToolbar label={t.randomize}>
      <ToolbarButton label={t.randomize} onClick={reseed}>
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
            const v = { ...s, ...l, pos: "bottom" as const, flipX: false, height: 320 };
            return {
              value: String(i),
              label: `${t[v.style]} · ${v.c1}`,
              preview: <span className="absolute inset-0 flex flex-col justify-end bg-white" dangerouslySetInnerHTML={{ __html: waveSvg(v).replace('height="320"', 'height="70%"') }} />,
            };
          })}
        />
      </InspectorSection>
      <InspectorSection label={t.style} action={{ label: t.randomize, onClick: reseed }}>
        <ChipGrid label={t.style} value={s.style} onChange={(v) => set({ style: v })} options={STYLES.map((x) => ({ value: x, label: t[x] }))} />
        <ChipGrid label={t.position} showLabel value={s.pos} onChange={(v) => set({ pos: v })} options={[{ value: "bottom" as const, label: t.bottom }, { value: "top" as const, label: t.top }]} />
        <ValueSlider label={t.height} value={s.height} onChange={(v) => set({ height: v }, "h")} onChangeEnd={u.commit} min={60} max={600} step={10} unit="px" defaultValue={INIT.height} />
        <ValueSlider label={t.amplitude} value={s.amp} onChange={(v) => set({ amp: v }, "a")} onChangeEnd={u.commit} min={0} max={100} unit="%" defaultValue={INIT.amp} />
        <ValueSlider label={t.complexity} value={s.points} onChange={(v) => set({ points: v }, "n")} onChangeEnd={u.commit} min={2} max={20} defaultValue={INIT.points} />
        <ValueSlider label={t.layers} value={s.layers} onChange={(v) => set({ layers: v }, "l")} onChangeEnd={u.commit} min={1} max={6} defaultValue={INIT.layers} />
      </InspectorSection>
      <InspectorSection label={t.palette}>
        <HexField label={t.frontColor} showLabel value={s.c1} onChange={(v) => set({ c1: v }, "c1")} eyedropperLabel={c.pickScreenColor} />
        <HexField label={t.backColor} showLabel value={s.c2} onChange={(v) => set({ c2: v }, "c2")} eyedropperLabel={c.pickScreenColor} />
        <HexField label={t.background} showLabel value={s.bg} onChange={(v) => set({ bg: v }, "bg")} />
        <ColoursFromPhoto c={c} count={3} onColors={(cols) => set({ c1: cols[0] ?? s.c1, c2: cols[1] ?? s.c2, bg: cols[2] ?? s.bg })} />
        <Check label={t.fade} v={s.fade} set={(v) => set({ fade: v })} />
        <Check label={t.flip} v={s.flipX} set={(v) => set({ flipX: v })} />
      </InspectorSection>
      <InspectorSection label={c.export ?? "Export"}>
        <ExportPanel
          c={c}
          name="wave"
          size={[W, s.height]}
          svg={fixed}
          jpgBackground={s.bg}
          code={[
            { id: "svg", label: "SVG", code: svg, filename: "wave.svg" },
            { id: "css", label: "CSS", code: css, filename: "wave.css" },
            { id: "uri", label: t.dataUri, code: dataUri },
          ]}
        />
      </InspectorSection>
    </>
  );

  return <EditorLayout canvas={canvas} inspector={inspector} toolbar={toolbar} inspectorLabel={c.settings} />;
}
