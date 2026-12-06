"use client";
// Palette generator on the design-kit editor (2026-12-06, design-adopt): the palette fills the canvas (harmony strip
// with lock / use as base / copy, 50-950 scale, tints and shades), harmonies as a captioned gallery of the real colours,
// base HexField + colours from a photo, undo/redo, URL state (`base`, `h`, `name`), ExportPanel (palette image,
// Copy CSS / SCSS / Tailwind / JSON with See code).
import { useMemo, useState } from "react";
import { IconButton } from "@/components/ui/IconButton";
import { Lock, Unlock, Shuffle, Redo, Undo } from "@/components/icons";
import { CanvasToolbar, ColoursFromPhoto, EditorLayout, ExportPanel, HexField, InspectorHint, InspectorSection, PresetGallery, ToolbarButton, ToolbarDivider, copyText, useUndo, useUrlState, type ToolProps } from "./kit";
import { hex, mix, parseColor, randomColor, readableOn, rotateHue, scale, setLightness, toOklch, rgbToHsl, type RGB } from "./_design/color";

type Harmony = "complementary" | "analogous" | "triadic" | "tetradic" | "split" | "monochrome";
const HARM: Record<Harmony, number[]> = {
  complementary: [0, 180],
  analogous: [-30, 0, 30],
  triadic: [0, 120, 240],
  tetradic: [0, 90, 180, 270],
  split: [0, 150, 210],
  monochrome: [],
};
const WHITE: RGB = { r: 255, g: 255, b: 255, a: 1 };
const BLACK: RGB = { r: 0, g: 0, b: 0, a: 1 };

type S = { base: string; harmony: Harmony; locked: Record<number, string> };
const INIT: S = { base: "#2563eb", harmony: "triadic", locked: {} };
const HARMS = Object.keys(HARM) as Harmony[];

function harmonyOf(col: RGB, harmony: Harmony, locked: Record<number, string> = {}) {
  let list: RGB[];
  if (harmony === "monochrome") {
    const l = rgbToHsl(col).l;
    list = [-30, -15, 0, 15, 30].map((d) => setLightness(col, Math.max(8, Math.min(95, l + d))));
  } else list = HARM[harmony].map((d) => rotateHue(col, d));
  return list.map((x, i) => locked[i] ?? hex({ ...x, a: 1 }));
}

export default function PaletteGenerator({ t, c }: ToolProps) {
  const u = useUndo<S>(INIT);
  const { base, harmony, locked } = u.state;
  const setBase = (v: string, merge?: boolean) => u.set((x) => ({ ...x, base: v }), merge ? { merge: "base" } : undefined);
  const setHarmony = (h: Harmony) => u.set((x) => ({ ...x, harmony: h, locked: {} }));
  const [name, setName] = useState("brand");
  const col = parseColor(base) ?? { r: 37, g: 99, b: 235, a: 1 };
  useUrlState({
    base: { value: base.slice(1), default: INIT.base.slice(1), set: (v: string) => /^[0-9a-f]{6}$/i.test(v) && u.set((x) => ({ ...x, base: `#${v.toLowerCase()}` }), { history: false }) },
    h: { value: harmony as string, default: INIT.harmony as string, set: (v: string) => HARMS.includes(v as Harmony) && u.set((x) => ({ ...x, harmony: v as Harmony }), { history: false }) },
    name: { value: name, default: "brand", maxLen: 40, set: setName },
  });

  const harmonyColors = useMemo(() => harmonyOf(col, harmony, locked), [base, harmony, locked]); // eslint-disable-line react-hooks/exhaustive-deps

  const shades = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8].map((k) => hex({ ...mix(col, BLACK, k), a: 1 }));
  const tints = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8].map((k) => hex({ ...mix(col, WHITE, k), a: 1 }));
  const sc = scale(col).map((s) => ({ step: s.step, hex: hex(s.color) }));
  const slug = name.trim().toLowerCase().replace(/[^a-z0-9-]+/g, "-") || "color";

  const out = (fmt: "css" | "scss" | "tailwind" | "json") => {
    if (fmt === "css") return `:root {\n${sc.map((s) => `  --${slug}-${s.step}: ${s.hex};`).join("\n")}\n${harmonyColors.map((h, i) => `  --${slug}-harmony-${i + 1}: ${h};`).join("\n")}\n}`;
    if (fmt === "scss") return `${sc.map((s) => `$${slug}-${s.step}: ${s.hex};`).join("\n")}\n${harmonyColors.map((h, i) => `$${slug}-harmony-${i + 1}: ${h};`).join("\n")}`;
    if (fmt === "tailwind") return `// tailwind.config.js\nmodule.exports = {\n  theme: {\n    extend: {\n      colors: {\n        "${slug}": {\n${sc.map((s) => `          ${s.step}: "${s.hex}",`).join("\n")}\n        },\n      },\n    },\n  },\n};\n\n/* Tailwind v4 (CSS) */\n@theme {\n${sc.map((s) => `  --color-${slug}-${s.step}: ${s.hex};`).join("\n")}\n}`;
    return JSON.stringify({ [slug]: Object.fromEntries(sc.map((s) => [s.step, s.hex])), harmony: harmonyColors, shades, tints }, null, 2);
  };

  const randomize = () => u.set((x) => ({ ...x, base: hex(randomColor()), locked: {} }));
  const toggleLock = (i: number, h: string) =>
    u.set((x) => {
      const n = { ...x.locked };
      if (n[i]) delete n[i];
      else n[i] = h;
      return { ...x, locked: n };
    });

  const [copied, setCopied] = useState<number | null>(null);
  const copyHex = async (i: number, h: string) => {
    await copyText(h);
    setCopied(i);
    setTimeout(() => setCopied((x) => (x === i ? null : x)), 1200);
  };

  /** Palette image: harmony stripes on top, the 50-950 scale below. */
  const raster = (w: number, h: number) => {
    const cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    const g = cv.getContext("2d")!;
    const top = Math.round(h * 0.62);
    harmonyColors.forEach((hc, i) => {
      g.fillStyle = hc;
      const x0 = Math.round((i * w) / harmonyColors.length);
      g.fillRect(x0, 0, Math.round(((i + 1) * w) / harmonyColors.length) - x0, top);
    });
    sc.forEach((s, i) => {
      g.fillStyle = s.hex;
      const x0 = Math.round((i * w) / sc.length);
      g.fillRect(x0, top, Math.round(((i + 1) * w) / sc.length) - x0, h - top);
    });
    return cv;
  };

  const canvas = (
    <div className="h-full w-full space-y-4 overflow-y-auto overscroll-contain">
      <div className="flex h-44 overflow-hidden rounded-xl shadow-card ring-1 ring-black/5 sm:h-56" aria-live="polite">
        {harmonyColors.map((h, i) => (
          <div key={i} className="group flex min-w-0 flex-1 flex-col items-center justify-between gap-1 p-2" style={{ background: h, color: readableOn(parseColor(h)!) }}>
            <IconButton label={locked[i] ? t.unlock : t.lock} size="sm" variant="ghost" className={locked[i] ? "!text-current" : "!text-current opacity-60 group-hover:opacity-100"} onClick={() => toggleLock(i, h)}>
              {locked[i] ? <Lock size={14} /> : <Unlock size={14} />}
            </IconButton>
            <div className="flex flex-col items-center gap-1">
              <button type="button" onClick={() => setBase(h)} className="rounded-full border border-current/30 px-2 py-0.5 text-[11px] font-medium touch:px-3 touch:py-1.5 touch:text-[12px] opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100 touch:opacity-100">
                {t.useAsBase}
              </button>
              <button type="button" onClick={() => copyHex(i, h)} className="truncate rounded-md px-1.5 py-0.5 font-mono text-[12px] hover:bg-black/10 touch:py-1.5" dir="ltr" title={c.copy}>
                {copied === i ? c.copied : h}
              </button>
            </div>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 xl:grid-cols-11">
        {sc.map((s) => {
          const o = toOklch(parseColor(s.hex)!);
          return (
            <button key={s.step} type="button" onClick={() => setBase(s.hex)} className="overflow-hidden rounded-lg border border-border bg-surface-card text-start transition-shadow hover:shadow-card" aria-label={`${s.step} ${s.hex}`}>
              <div className="h-10" style={{ background: s.hex }} />
              <div className="px-1.5 py-1">
                <div className="text-[12px] font-medium text-text-primary">{s.step}</div>
                <div className="font-mono text-[11px] text-text-tertiary" dir="ltr">{s.hex}</div>
                <div className="font-mono text-[11px] text-text-muted" dir="ltr">L {(o.l * 100).toFixed(0)}</div>
              </div>
            </button>
          );
        })}
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        {[
          [t.tints, tints],
          [t.shades, shades],
        ].map(([label, list]) => (
          <div key={label as string}>
            <span className="label">{label as string}</span>
            <div className="flex h-10 overflow-hidden rounded-lg border border-border">
              {(list as string[]).map((h) => (
                <button key={h} type="button" title={h} aria-label={h} onClick={() => setBase(h)} className="min-w-0 flex-1 transition-[flex] hover:flex-[1.6]" style={{ background: h }} />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  const toolbar = (
    <CanvasToolbar label={t.harmony}>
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

  const inspector = (
    <>
      <InspectorSection label={t.base} action={{ label: t.random, onClick: randomize }}>
        <HexField label={t.base} value={base} onChange={(v) => setBase(v, true)} eyedropperLabel={c.pickScreenColor} />
        <ColoursFromPhoto c={c} count={1} onColors={(cols) => cols[0] && setBase(cols[0])} />
      </InspectorSection>
      <InspectorSection label={t.harmony}>
        <PresetGallery
          captions
          columns={3}
          label={t.harmony}
          value={harmony}
          onPick={setHarmony}
          items={HARMS.map((h) => ({
            value: h,
            label: t[h],
            preview: (
              <span className="absolute inset-0 flex">
                {harmonyOf(col, h).map((x, i) => (
                  <span key={i} className="h-full flex-1" style={{ background: x }} />
                ))}
              </span>
            ),
          }))}
        />
        <InspectorHint>{t.pickHint}</InspectorHint>
      </InspectorSection>
      <InspectorSection label={c.export ?? "Export"}>
        <div>
          <label className="label" htmlFor="pg-name">
            {t.name}
          </label>
          <input id="pg-name" className="field font-mono" dir="ltr" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <ExportPanel
          c={c}
          name={`palette-${slug}`}
          size={[1200, 630]}
          scales={[1, 2]}
          raster={raster}
          code={[
            { id: "css", label: "CSS", code: out("css"), filename: "palette.css" },
            { id: "scss", label: "SCSS", code: out("scss"), filename: "palette.scss" },
            { id: "tailwind", label: "Tailwind", code: out("tailwind"), filename: "palette.js" },
            { id: "json", label: "JSON", code: out("json"), filename: "palette.json" },
          ]}
        />
      </InspectorSection>
    </>
  );

  return <EditorLayout canvas={canvas} inspector={inspector} toolbar={toolbar} inspectorLabel={c.settings} canvasClassName="[&>div]:items-stretch" />;
}
