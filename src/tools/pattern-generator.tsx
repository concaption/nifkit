"use client";
// Pattern generator on the design-kit editor (2026-12-06, design-adopt): EditorLayout with a fitted preview, a looks
// gallery and a pattern gallery rendered by the generator itself, ValueSlider / HexField / ChipGrid, colours from a
// photo, undo/redo, URL state, and the ExportPanel (W/H, size presets, PNG/JPG/WebP/SVG, Copy image, CSS / SVG tile).
import { useMemo } from "react";
import { ArrowLeftRight, Redo, RotateCcw, Shuffle, Undo } from "@/components/icons";
import { CanvasToolbar, Check, ChipGrid, ColoursFromPhoto, EditorLayout, ExportPanel, HexField, InspectorSection, PresetGallery, ToolbarButton, ToolbarDivider, useUndo, useUrlState, ValueSlider, type ToolProps } from "./kit";
import { hex, randomColor, readableOn } from "./_design/color";
import { PATTERNS, cssSvgUri, patternSvg, svgUri, tile, tileSvg, type PatternKind } from "./_design/c-art";
import { SIZE_PRESETS } from "./_design/c-ui";
import { FitBox } from "./_image/editor";

type S = { kind: PatternKind; fg: string; bg: string; transparent: boolean; size: number; thick: number; rotate: number; opacity: number; w: number; h: number };
const INIT: S = { kind: "dots", fg: "#6366f1", bg: "#eef2ff", transparent: false, size: 24, thick: 2, rotate: 0, opacity: 1, w: 1920, h: 1080 };
const LOOKS: Partial<S>[] = [
  { kind: "dots", fg: "#6366f1", bg: "#eef2ff", size: 24, thick: 2, rotate: 0, opacity: 1 },
  { kind: "grid", fg: "#94a3b8", bg: "#f8fafc", size: 32, thick: 1, rotate: 0, opacity: 0.6 },
  { kind: "diagonal", fg: "#0f172a", bg: "#fde047", size: 20, thick: 4, rotate: 0, opacity: 1 },
  { kind: "checks", fg: "#111827", bg: "#ffffff", size: 28, thick: 2, rotate: 0, opacity: 1 },
  { kind: "waves", fg: "#0ea5e9", bg: "#082f49", size: 40, thick: 2, rotate: 0, opacity: 0.8 },
  { kind: "hexagons", fg: "#f97316", bg: "#fff7ed", size: 30, thick: 1.5, rotate: 0, opacity: 0.7 },
  { kind: "plus", fg: "#ffffff", bg: "#1e1b4b", size: 26, thick: 2, rotate: 0, opacity: 0.35 },
  { kind: "triangles", fg: "#be123c", bg: "#ffe4e6", size: 36, thick: 2, rotate: 45, opacity: 0.5 },
];
const hex6 = (v: string) => (/^[0-9a-f]{6}$/i.test(v) ? `#${v.toLowerCase()}` : null);

export default function PatternGenerator({ t, c }: ToolProps) {
  const u = useUndo<S>(INIT);
  const s = u.state;
  const set = (p: Partial<S>, merge?: string) => u.set((x) => ({ ...x, ...p }), merge ? { merge } : undefined);
  const quiet = (p: Partial<S>) => u.set((x) => ({ ...x, ...p }), { history: false });
  const num = (k: keyof S, lo: number, hi: number) => ({ value: s[k] as number, default: INIT[k] as number, set: (v: number) => Number.isFinite(v) && quiet({ [k]: Math.min(hi, Math.max(lo, v)) } as Partial<S>) });
  useUrlState({
    k: { value: s.kind as string, default: INIT.kind as string, set: (v: string) => PATTERNS.includes(v as PatternKind) && quiet({ kind: v as PatternKind }) },
    fg: { value: s.fg.slice(1), default: INIT.fg.slice(1), set: (v: string) => hex6(v) && quiet({ fg: hex6(v)! }) },
    bg: { value: s.bg.slice(1), default: INIT.bg.slice(1), set: (v: string) => hex6(v) && quiet({ bg: hex6(v)! }) },
    tr: { value: s.transparent, default: INIT.transparent, set: (v: boolean) => quiet({ transparent: v }) },
    sz: num("size", 6, 120),
    th: num("thick", 0.5, 16),
    rot: num("rotate", 0, 180),
    op: num("opacity", 0.05, 1),
    w: num("w", 16, 8000),
    h: num("h", 16, 8000),
  });

  const bgc = s.transparent ? null : s.bg;
  const svg = useMemo(() => patternSvg(s.w, s.h, s.kind, s.size, s.thick, s.fg, bgc, s.rotate, s.opacity), [s, bgc]);
  const tileStr = tileSvg(s.kind, s.size, s.thick, s.fg, null, s.opacity);
  const tl = tile(s.kind, s.size, s.thick, s.fg);
  const css = `.pattern {\n${bgc ? `  background-color: ${bgc};\n` : ""}  background-image: ${cssSvgUri(tileStr)};\n  background-size: ${tl.w}px ${tl.h}px;\n}${s.rotate ? `\n\n/* CSS backgrounds cannot rotate a tile; use the SVG or PNG export for rotated patterns. */` : ""}`;
  const thumbs = useMemo(() => Object.fromEntries(PATTERNS.map((p) => [p, svgUri(patternSvg(96, 96, p, 16, 2, s.fg, bgc ?? "#ffffff", 0, s.opacity))])), [s.fg, bgc, s.opacity]);
  const lookThumbs = useMemo(() => LOOKS.map((l) => svgUri(patternSvg(96, 96, l.kind!, (l.size ?? 24) * 0.66, l.thick ?? 2, l.fg!, l.bg!, l.rotate ?? 0, l.opacity ?? 1))), []);
  const look = LOOKS.findIndex((l) => (Object.keys(l) as (keyof S)[]).every((k) => l[k] === s[k]) && !s.transparent);
  const sizeId = SIZE_PRESETS.find((p) => p.w === s.w && p.h === s.h)?.id ?? "custom";

  const randomize = () => {
    const a = randomColor();
    const bg = readableOn(a) === "#000000" ? hex({ ...a, r: Math.min(255, a.r + 160), g: Math.min(255, a.g + 160), b: Math.min(255, a.b + 160) }) : "#111827";
    set({ fg: hex(a), bg, kind: PATTERNS[Math.floor(Math.random() * PATTERNS.length)] });
  };
  const swap = () => set({ fg: s.bg, bg: s.fg });

  const canvas = (
    <FitBox ratio={s.w / s.h}>
      {(box) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={svgUri(svg)}
          alt={t.previewAlt}
          width={box.w}
          height={box.h}
          className="block rounded-xl shadow-card ring-1 ring-black/5"
          style={{ width: box.w, height: box.h, background: s.transparent ? "repeating-conic-gradient(#e5e5e5 0 25%, #fff 0 50%) 0 0 / 16px 16px" : undefined }}
        />
      )}
    </FitBox>
  );

  const toolbar = (
    <CanvasToolbar label={t.pattern}>
      <ToolbarButton label={t.random} onClick={randomize}>
        <Shuffle />
      </ToolbarButton>
      <ToolbarButton label={t.swap} onClick={swap}>
        <ArrowLeftRight />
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
      <InspectorSection label={c.presets ?? "Presets"} action={{ label: t.random, onClick: randomize }}>
        <PresetGallery
          label={c.presets ?? "Presets"}
          value={look >= 0 ? String(look) : null}
          onPick={(i) => set({ ...LOOKS[Number(i)], transparent: false })}
          items={LOOKS.map((l, i) => ({ value: String(i), label: `${t[l.kind!]} · ${l.fg}`, src: lookThumbs[i] }))}
        />
      </InspectorSection>
      <InspectorSection label={t.pattern}>
        <PresetGallery captions label={t.pattern} value={s.kind} onPick={(v) => set({ kind: v })} items={PATTERNS.map((p) => ({ value: p, label: t[p], src: thumbs[p] }))} />
      </InspectorSection>
      <InspectorSection label={c.settings ?? "Settings"} action={{ label: t.swap, onClick: swap }}>
        <HexField label={t.foreground} showLabel value={s.fg} onChange={(v) => set({ fg: v }, "fg")} eyedropperLabel={c.pickScreenColor} />
        <HexField label={t.background} showLabel value={s.bg} onChange={(v) => set({ bg: v }, "bg")} eyedropperLabel={c.pickScreenColor} />
        <Check label={t.transparent} v={s.transparent} set={(v) => set({ transparent: v })} />
        <ColoursFromPhoto c={c} count={2} onColors={(cols) => cols.length && set({ fg: cols[0], bg: cols[1] ?? s.bg })} />
        <ValueSlider label={t.scale} value={s.size} onChange={(v) => set({ size: v }, "sz")} onChangeEnd={u.commit} min={6} max={120} unit="px" defaultValue={INIT.size} />
        <ValueSlider label={t.thickness} value={s.thick} onChange={(v) => set({ thick: v }, "th")} onChangeEnd={u.commit} min={0.5} max={16} step={0.5} defaultValue={INIT.thick} />
        <ValueSlider label={t.rotation} value={s.rotate} onChange={(v) => set({ rotate: v }, "rot")} onChangeEnd={u.commit} min={0} max={180} unit="°" defaultValue={INIT.rotate} />
        <ValueSlider label={t.opacity} value={s.opacity} onChange={(v) => set({ opacity: v }, "op")} onChangeEnd={u.commit} min={0.05} max={1} step={0.05} format={(v) => `${Math.round(v * 100)}%`} defaultValue={INIT.opacity} />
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
          name={`pattern-${s.kind}`}
          size={[s.w, s.h]}
          onSizeChange={([nw, nh]) => set({ w: Math.min(8000, Math.max(16, nw)), h: Math.min(8000, Math.max(16, nh)) })}
          scales={[1, 2]}
          svg={(sw, sh) => patternSvg(sw, sh, s.kind, s.size, s.thick, s.fg, bgc, s.rotate, s.opacity)}
          jpgBackground={s.bg}
          code={[
            { id: "css", label: t.css, code: css, filename: "pattern.css" },
            { id: "tile", label: t.tile, code: tileStr, filename: `pattern-${s.kind}-tile.svg` },
          ]}
        />
      </InspectorSection>
    </>
  );

  return <EditorLayout canvas={canvas} inspector={inspector} toolbar={toolbar} inspectorLabel={c.settings} />;
}
