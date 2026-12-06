"use client";
// Type scale on the design-kit editor (2026-12-06, design-adopt): the specimen fills the canvas; ratios as a captioned
// gallery that draws each scale; ValueSlider / ChipGrid settings; undo/redo; URL state; code export (CSS / SCSS /
// Tailwind / JSON) with copy and download.
import { useState } from "react";
import { Redo, RotateCcw, Undo } from "@/components/icons";
import { CanvasToolbar, ChipGrid, EditorLayout, InspectorAction, InspectorSection, PresetGallery, ToolbarButton, ToolbarDivider, copyText, useUndo, useUrlState, ValueSlider, type ToolProps } from "./kit";
import { CodeOut } from "./_design/ui";
import { RATIOS, SYSTEM_FONTS } from "./_design/c-type";
import { num } from "./_design/c-ui";

const NAMES = ["xs", "sm", "base", "lg", "xl", "2xl", "3xl", "4xl", "5xl", "6xl", "7xl", "8xl", "9xl"];
type Fmt = "css" | "scss" | "tailwind" | "json";
type S = { base: number; ratio: string; custom: number; up: number; down: number; root: number; unit: "rem" | "px"; font: string };
const INIT: S = { base: 16, ratio: "1.25", custom: 1.25, up: 6, down: 2, root: 16, unit: "rem", font: "system-ui" };
const RATIO_IDS = [...RATIOS.map((x) => x.id), "custom"];

export default function TypeScale({ t, c }: ToolProps) {
  const u = useUndo<S>(INIT);
  const s = u.state;
  const set = (p: Partial<S>, merge?: string) => u.set((x) => ({ ...x, ...p }), merge ? { merge } : undefined);
  const quiet = (p: Partial<S>) => u.set((x) => ({ ...x, ...p }), { history: false });
  const [sample, setSample] = useState(t.sampleText);
  const [fmt, setFmt] = useState<Fmt>("css");
  const n = (k: keyof S, lo: number, hi: number) => ({ value: s[k] as number, default: INIT[k] as number, set: (v: number) => quiet({ [k]: Math.min(hi, Math.max(lo, v)) } as Partial<S>) });
  useUrlState({
    base: n("base", 6, 64),
    r: { value: s.ratio, default: INIT.ratio, set: (v: string) => RATIO_IDS.includes(v) && quiet({ ratio: v }) },
    cr: n("custom", 1.01, 4),
    up: n("up", 0, 10),
    down: n("down", 0, 5),
    root: n("root", 1, 64),
    unit: { value: s.unit as string, default: INIT.unit as string, set: (v: string) => (v === "rem" || v === "px") && quiet({ unit: v }) },
    font: { value: s.font, default: INIT.font, set: (v: string) => SYSTEM_FONTS.some((f) => f.id === v) && quiet({ font: v }) },
    fmt: { value: fmt as string, default: "css", set: (v: string) => ["css", "scss", "tailwind", "json"].includes(v) && setFmt(v as Fmt) },
  });

  const { base, ratio, custom, up, down, root, unit, font } = s;
  const r = ratio === "custom" ? custom || 1.2 : +ratio;
  const steps = Array.from({ length: up + down + 1 }, (_, i) => i - down).reverse();
  const nameOf = (st: number) => (st >= -2 && st <= 10 ? NAMES[st + 2] : `step-${st}`);
  const rows = steps.map((st) => {
    const px = base * r ** st;
    return { s: st, name: nameOf(st), px, rem: px / root, lh: px <= 20 ? 1.6 : px <= 32 ? 1.35 : 1.15 };
  });
  const val = (x: { px: number; rem: number }) => (unit === "rem" ? `${num(x.rem, 4)}rem` : `${num(x.px, 2)}px`);
  const stack = SYSTEM_FONTS.find((f) => f.id === font)!.stack;
  const code =
    fmt === "css"
      ? `:root {\n${rows.map((x) => `  --text-${x.name}: ${val(x)};`).join("\n")}\n}\n\n${rows.map((x) => `.text-${x.name} { font-size: var(--text-${x.name}); line-height: ${x.lh}; }`).join("\n")}`
      : fmt === "scss"
        ? rows.map((x) => `$text-${x.name}: ${val(x)};`).join("\n")
        : fmt === "tailwind"
          ? `// tailwind.config.js\nmodule.exports = {\n  theme: {\n    fontSize: {\n${rows.map((x) => `      "${x.name}": ["${val(x)}", { lineHeight: "${x.lh}" }],`).join("\n")}\n    },\n  },\n};`
          : JSON.stringify(Object.fromEntries(rows.map((x) => [x.name, { fontSize: val(x), px: +x.px.toFixed(2), lineHeight: x.lh }])), null, 2);

  const canvas = (
    <div className="h-full w-full overflow-auto overscroll-contain rounded-xl bg-surface-card shadow-card ring-1 ring-black/5">
      <div className="divide-y divide-border">
        {rows.map((x) => (
          <div key={x.s} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-baseline sm:gap-4">
            <div className="w-40 shrink-0 font-mono text-[12px] text-text-tertiary tabular-nums" dir="ltr">
              <span className="font-medium text-text-secondary">{x.name}</span> {num(x.px, 2)}px / {num(x.rem, 3)}rem
            </div>
            <div className="min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap text-text-primary" dir="auto" style={{ fontSize: x.px, lineHeight: x.lh, fontFamily: stack }}>
              {sample}
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  const toolbar = (
    <CanvasToolbar label={t.ratio}>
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

  const ratioLabel = (id: string) => {
    const x = RATIOS.find((q) => q.id === id);
    return x ? `${x.v} ${t[x.key]}` : t.custom;
  };
  const inspector = (
    <>
      <InspectorSection label={t.ratio}>
        <PresetGallery
          columns={4}
          label={t.ratio}
          value={ratio}
          onPick={(v) => set({ ratio: v })}
          items={RATIO_IDS.map((id) => {
            const rv = id === "custom" ? custom : +id;
            return {
              value: id,
              label: ratioLabel(id),
              preview: (
                <span className="absolute inset-0 flex flex-col items-start justify-center gap-px bg-surface-card ps-2 font-semibold leading-none text-text-primary" style={{ fontFamily: stack }}>
                  {[2, 1, 0].map((st) => (
                    <span key={st} style={{ fontSize: Math.min(28, 9 * rv ** st) }}>
                      Aa
                    </span>
                  ))}
                  <span className="absolute bottom-1 end-1.5 font-mono text-[9px] font-normal text-text-tertiary" dir="ltr">
                    {id === "custom" ? "…" : id}
                  </span>
                </span>
              ),
            };
          })}
        />
        <p className="text-xs text-text-secondary">{ratioLabel(ratio)}</p>
        {ratio === "custom" && <ValueSlider label={t.customRatio} value={custom} onChange={(v) => set({ custom: v }, "cr")} onChangeEnd={u.commit} min={1.01} max={4} step={0.001} defaultValue={1.25} />}
      </InspectorSection>
      <InspectorSection label={t.base}>
        <ValueSlider label={t.base} value={base} onChange={(v) => set({ base: v }, "base")} onChangeEnd={u.commit} min={6} max={64} unit="px" defaultValue={INIT.base} />
        <ValueSlider label={t.stepsUp} value={up} onChange={(v) => set({ up: v }, "up")} onChangeEnd={u.commit} min={0} max={10} defaultValue={INIT.up} />
        <ValueSlider label={t.stepsDown} value={down} onChange={(v) => set({ down: v }, "down")} onChangeEnd={u.commit} min={0} max={5} defaultValue={INIT.down} />
        <ValueSlider label={t.root} value={root} onChange={(v) => set({ root: v }, "root")} onChangeEnd={u.commit} min={1} max={64} unit="px" defaultValue={INIT.root} />
        <ChipGrid label={t.unit} showLabel value={unit} onChange={(v) => set({ unit: v })} options={[{ value: "rem" as const, label: "rem", dir: "ltr" as const }, { value: "px" as const, label: "px", dir: "ltr" as const }]} />
      </InspectorSection>
      <InspectorSection label={t.font}>
        <ChipGrid label={t.font} value={font} onChange={(v) => set({ font: v })} columns={2} options={SYSTEM_FONTS.map((f) => ({ value: f.id, label: t["font_" + f.id.replace("-", "")] }))} />
        <div>
          <label className="label" htmlFor="ts-sample">
            {t.sample}
          </label>
          <input id="ts-sample" className="field" dir="auto" value={sample} onChange={(e) => setSample(e.target.value)} />
        </div>
      </InspectorSection>
      <InspectorSection label={c.export ?? t.export} action={<InspectorAction onClick={() => copyText(code)}>{(c.copyX ?? "Copy {x}").replace("{x}", fmt === "tailwind" ? "Tailwind" : fmt.toUpperCase())}</InspectorAction>}>
        <ChipGrid label={t.export} value={fmt} onChange={setFmt} columns={4} size="compact" options={[{ value: "css" as Fmt, label: "CSS" }, { value: "scss" as Fmt, label: "SCSS" }, { value: "tailwind" as Fmt, label: "Tailwind" }, { value: "json" as Fmt, label: "JSON" }]} />
        <CodeOut code={code} c={c} filename={`type-scale.${fmt === "tailwind" ? "js" : fmt}`} maxH="max-h-72" />
      </InspectorSection>
    </>
  );

  return <EditorLayout canvas={canvas} inspector={inspector} toolbar={toolbar} inspectorLabel={c.settings} />;
}
