"use client";
// Background generator on the design-kit editor (2026-12-06, design-adopt): fitted canvas, style and pattern galleries
// rendered by the generator itself, ValueSlider / ChipGrid / HexField, colours from a photo, undo/redo, URL state, and
// the ExportPanel (W/H, size presets, PNG/JPG/WebP/SVG at 1x-2x, Copy image, Copy SVG / CSS).
import { useMemo } from "react";
import { IconButton } from "@/components/ui/IconButton";
import { Plus, Redo, RotateCcw, Shuffle, Trash2, Undo, Refresh } from "@/components/icons";
import { CanvasToolbar, ChipGrid, ColoursFromPhoto, EditorLayout, ExportPanel, HexField, InspectorHint, InspectorSection, PresetGallery, ToolbarButton, ToolbarDivider, useUndo, useUrlState, ValueSlider, type ToolProps } from "./kit";
import { hex, mix, randomColor, rng, rotateHue } from "./_design/color";
import { Swatch } from "./_design/ui";
import { PATTERNS, blobsSvg, gradientSvg, meshCss, meshSvg, patternSvg, randomMesh, svgUri, wavesSvg, wrap, grain, esc, type PatternKind } from "./_design/c-art";
import { SIZE_PRESETS } from "./_design/c-ui";
import { FitBox } from "./_image/editor";

type Style = "gradient" | "mesh" | "blobs" | "waves" | "pattern" | "noise";
const STYLES: Style[] = ["mesh", "gradient", "blobs", "waves", "pattern", "noise"];

function palette(seed: number) {
  const r = rng(seed);
  const base = randomColor(r);
  const step = 20 + r() * 50;
  const dark = r() > 0.6;
  return {
    bg: hex(dark ? mix(base, { r: 8, g: 8, b: 16, a: 1 }, 0.85) : mix(base, { r: 255, g: 255, b: 255, a: 1 }, 0.75)),
    colors: [0, 1, 2, 3].map((i) => hex(rotateHue(base, i * step))),
  };
}

type S = { style: Style; seed: number; bg: string; colors: string[]; w: number; h: number; angle: number; blur: number; grainAmt: number; count: number; amp: number; pattern: PatternKind; pSize: number };
const P0 = palette(42);
const INIT: S = { style: "mesh", seed: 42, bg: P0.bg, colors: P0.colors, w: 1920, h: 1080, angle: 135, blur: 55, grainAmt: 0.12, count: 5, amp: 50, pattern: "dots", pSize: 32 };

/** The background SVG at W x H (same art as before the editor move). */
function render(s: S, w: number, h: number): string {
  const { style, bg, colors, angle, blur, grainAmt, count, amp, pattern, pSize, seed } = s;
  switch (style) {
    case "gradient":
      return gradientSvg(w, h, colors, angle, grainAmt);
    case "mesh":
      return meshSvg(w, h, bg, randomMesh(seed, colors, count), blur, grainAmt);
    case "blobs":
      return blobsSvg(w, h, bg, colors, seed, count, blur, grainAmt);
    case "waves":
      return wavesSvg(w, h, bg, colors, seed, count, amp, grainAmt);
    case "pattern":
      return patternSvg(w, h, pattern, pSize, Math.max(1, pSize / 12), colors[0] ?? "#000", bg, angle % 180, 0.8);
    case "noise": {
      const g = grain(w, h, Math.max(0.05, grainAmt * 2));
      return wrap(
        w,
        h,
        `<linearGradient id="nb" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${esc(bg)}"/><stop offset="1" stop-color="${esc(colors[0] ?? bg)}"/></linearGradient>${g.defs}`,
        `<rect width="${w}" height="${h}" fill="url(#nb)"/>${g.body}`,
      );
    }
  }
}
const hex6 = (v: string) => (/^[0-9a-f]{6}$/i.test(v) ? `#${v.toLowerCase()}` : null);

export default function BackgroundGenerator({ t, c }: ToolProps) {
  const u = useUndo<S>(INIT);
  const s = u.state;
  const { style, w, h, colors } = s;
  const set = (p: Partial<S>, merge?: string) => u.set((x) => ({ ...x, ...p }), merge ? { merge } : undefined);
  const quiet = (p: Partial<S>) => u.set((x) => ({ ...x, ...p }), { history: false });
  const num = (k: keyof S, lo: number, hi: number, round = true) => ({ value: s[k] as number, default: INIT[k] as number, set: (v: number) => quiet({ [k]: Math.min(hi, Math.max(lo, round ? Math.round(v) : v)) } as Partial<S>) });
  useUrlState({
    st: { value: style as string, default: INIT.style as string, set: (v: string) => STYLES.includes(v as Style) && quiet({ style: v as Style }) },
    seed: num("seed", 0, 1e9),
    bg: { value: s.bg.slice(1), default: INIT.bg.slice(1), set: (v: string) => hex6(v) && quiet({ bg: hex6(v)! }) },
    cols: {
      value: colors.map((x) => x.slice(1)).join("-"),
      default: INIT.colors.map((x) => x.slice(1)).join("-"),
      set: (v: string) => {
        const list = v.split("-").map(hex6).filter(Boolean) as string[];
        if (list.length >= 1 && list.length <= 8) quiet({ colors: list });
      },
    },
    w: num("w", 16, 8000),
    h: num("h", 16, 8000),
    a: num("angle", 0, 360),
    bl: num("blur", 0, 100),
    gr: num("grainAmt", 0, 0.5, false),
    n: num("count", 2, 10),
    amp: num("amp", 0, 100),
    pat: { value: s.pattern as string, default: INIT.pattern as string, set: (v: string) => PATTERNS.includes(v as PatternKind) && quiet({ pattern: v as PatternKind }) },
    ps: num("pSize", 8, 160),
  });

  const svg = useMemo(() => render(s, w, h), [s, w, h]);
  // Gallery thumbnails: the current colours in each style / pattern (small SVGs, cheap).
  const styleThumbs = useMemo(() => Object.fromEntries(STYLES.map((st) => [st, svgUri(render({ ...s, style: st, w: 160, h: 160 }, 160, 160))])), [s]);
  const patternThumbs = useMemo(() => (style === "pattern" ? Object.fromEntries(PATTERNS.map((p) => [p, svgUri(render({ ...s, pattern: p, pSize: Math.min(s.pSize, 28) }, 120, 120))])) : {}), [s, style]);

  const randomize = () => {
    const sd = Math.floor(Math.random() * 1e9);
    const p = palette(sd);
    set({ seed: sd, bg: p.bg, colors: p.colors.slice(0, Math.max(2, colors.length)) });
  };
  const reshuffle = () => set({ seed: s.seed + 1 });
  const sizeId = SIZE_PRESETS.find((p) => p.w === w && p.h === h)?.id ?? "custom";
  const css = style === "mesh" ? meshCss(s.bg, randomMesh(s.seed, colors, s.count)) : `background-image: url("${svgUri(render(s, 1920, 1080)).replace(/"/g, "%22")}");\nbackground-size: cover;`;

  const canvas = (
    <FitBox ratio={w / h}>
      {(box) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={svgUri(svg)} alt={t.previewAlt} width={box.w} height={box.h} className="block rounded-xl shadow-card ring-1 ring-black/5" style={{ width: box.w, height: box.h }} />
      )}
    </FitBox>
  );

  const toolbar = (
    <CanvasToolbar label={t.style}>
      <ToolbarButton label={t.random} onClick={randomize}>
        <Shuffle />
      </ToolbarButton>
      <ToolbarButton label={t.reshuffle} disabled={style === "gradient" || style === "pattern" || style === "noise"} onClick={reshuffle}>
        <Refresh />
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
      <InspectorSection label={t.style} action={{ label: t.random, onClick: randomize }}>
        <PresetGallery captions columns={3} label={t.style} value={style} onPick={(v) => set({ style: v })} items={STYLES.map((st) => ({ value: st, label: t[st], src: styleThumbs[st] }))} />
      </InspectorSection>
      {style === "pattern" && (
        <InspectorSection label={t.pattern}>
          <PresetGallery captions label={t.pattern} value={s.pattern} onPick={(v) => set({ pattern: v })} items={PATTERNS.map((p) => ({ value: p, label: t["p_" + p], src: patternThumbs[p] }))} />
          <ValueSlider label={t.patternSize} value={s.pSize} onChange={(v) => set({ pSize: v }, "ps")} onChangeEnd={u.commit} min={8} max={160} unit="px" defaultValue={INIT.pSize} />
        </InspectorSection>
      )}
      <InspectorSection label={t.colors}>
        {style !== "gradient" && <HexField label={t.background} showLabel value={s.bg} onChange={(v) => set({ bg: v }, "bg")} />}
        <div className="flex flex-wrap items-center gap-2">
          {colors.map((col, i) => (
            <div key={i} className="flex items-center gap-1">
              <Swatch label={`${t.color} ${i + 1}`} value={col} onChange={(v) => set({ colors: colors.map((x, j) => (j === i ? v : x)) }, `col${i}`)} />
              <IconButton label={c.remove} size="sm" variant="danger" disabled={colors.length < 2} onClick={() => set({ colors: colors.filter((_, j) => j !== i) })}>
                <Trash2 size={14} />
              </IconButton>
            </div>
          ))}
          <IconButton label={t.addColor} variant="secondary" disabled={colors.length >= 8} onClick={() => set({ colors: [...colors, hex(randomColor())] })}>
            <Plus size={16} />
          </IconButton>
        </div>
        <ColoursFromPhoto c={c} count={Math.max(2, Math.min(5, colors.length + 1))} onColors={(cols) => cols.length && set({ bg: style === "gradient" ? s.bg : cols[cols.length - 1], colors: cols.length > 2 && style !== "gradient" ? cols.slice(0, -1) : cols })} />
      </InspectorSection>
      <InspectorSection label={c.settings ?? "Settings"}>
        {(style === "gradient" || style === "pattern") && <ValueSlider label={t.angle} value={s.angle} onChange={(v) => set({ angle: v }, "a")} onChangeEnd={u.commit} min={0} max={360} unit="°" defaultValue={INIT.angle} />}
        {(style === "mesh" || style === "blobs") && <ValueSlider label={t.blur} value={s.blur} onChange={(v) => set({ blur: v }, "bl")} onChangeEnd={u.commit} min={0} max={100} defaultValue={INIT.blur} />}
        {(style === "mesh" || style === "blobs" || style === "waves") && <ValueSlider label={style === "waves" ? t.layers : t.shapes} value={s.count} onChange={(v) => set({ count: v }, "n")} onChangeEnd={u.commit} min={2} max={10} defaultValue={INIT.count} />}
        {style === "waves" && <ValueSlider label={t.amplitude} value={s.amp} onChange={(v) => set({ amp: v }, "amp")} onChangeEnd={u.commit} min={0} max={100} defaultValue={INIT.amp} />}
        {style !== "pattern" && <ValueSlider label={t.grain} value={s.grainAmt} onChange={(v) => set({ grainAmt: v }, "gr")} onChangeEnd={u.commit} min={0} max={0.5} step={0.01} format={(v) => `${Math.round(v * 100)}%`} defaultValue={INIT.grainAmt} />}
      </InspectorSection>
      <InspectorSection label={t.size}>
        <ChipGrid
          label={t.size}
          value={sizeId}
          columns={2}
          size="compact"
          onChange={(id) => {
            const p = SIZE_PRESETS.find((x) => x.id === id);
            if (p) set({ w: p.w, h: p.h });
          }}
          options={SIZE_PRESETS.map((p) => ({ value: p.id, label: `${p.w}×${p.h}`, title: t["size_" + p.id], dir: "ltr" as const }))}
        />
      </InspectorSection>
      <InspectorSection label={c.export ?? "Export"}>
        <ExportPanel
          c={c}
          name={`background-${style}`}
          size={[w, h]}
          onSizeChange={([nw, nh]) => set({ w: Math.min(8000, Math.max(16, nw)), h: Math.min(8000, Math.max(16, nh)) })}
          scales={[1, 2]}
          svg={(sw, sh) => render(s, sw, sh)}
          jpgBackground={s.bg}
          code={[
            { id: "svg", label: "SVG", code: svg, filename: `background-${style}.svg` },
            { id: "css", label: "CSS", code: css },
          ]}
        />
        {t.exportNote && <InspectorHint>{t.exportNote}</InspectorHint>}
      </InspectorSection>
    </>
  );

  return <EditorLayout canvas={canvas} inspector={inspector} toolbar={toolbar} inspectorLabel={c.settings} />;
}
