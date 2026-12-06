"use client";
// Glassmorphism generator, on the design-kit editor parts (2026-12-06): EditorLayout, value sliders, hex fields,
// swatch row backdrops, looks gallery, undo/redo, URL state, and the FileDrop surface for "your image".
import { useState } from "react";
import { Redo, RotateCcw, Undo } from "@/components/icons";
import {
  CanvasToolbar,
  Check,
  copyText,
  EditorLayout,
  FileDrop,
  HexField,
  InspectorAction,
  InspectorSection,
  PresetGallery,
  SwatchRow,
  ToolbarButton,
  ToolbarDivider,
  useUndo,
  useUrlState,
  ValueSlider,
  type ToolProps,
} from "./kit";
import { CodeOut, useObjectUrl } from "./_design/ui";
import { fromHex, parseColor, rgba } from "./_design/color";

const BGS: Record<string, string> = {
  aurora: "radial-gradient(circle at 20% 30%, #22d3ee 0, transparent 40%), radial-gradient(circle at 80% 20%, #a855f7 0, transparent 45%), radial-gradient(circle at 60% 80%, #f43f5e 0, transparent 45%), #0f172a",
  sunset: "linear-gradient(135deg, #f97316, #db2777 50%, #7c3aed)",
  ocean: "radial-gradient(circle at 30% 70%, #2dd4bf 0, transparent 40%), radial-gradient(circle at 75% 35%, #3b82f6 0, transparent 45%), #082f49",
  mint: "linear-gradient(160deg, #bbf7d0, #a5f3fc 50%, #c4b5fd)",
};
const IMAGE_SWATCH = "repeating-conic-gradient(rgb(128 128 128 / 0.35) 0% 25%, rgb(255 255 255 / 0.8) 0% 50%) 50% / 10px 10px";

type S = { tint: string; alpha: number; blur: number; sat: number; border: number; radius: number; shadow: number };
const PRESETS: Record<string, S> = {
  frosted: { tint: "#ffffff", alpha: 0.18, blur: 16, sat: 180, border: 0.3, radius: 20, shadow: 0.25 },
  clear: { tint: "#ffffff", alpha: 0.06, blur: 6, sat: 120, border: 0.2, radius: 16, shadow: 0.1 },
  heavy: { tint: "#ffffff", alpha: 0.35, blur: 30, sat: 200, border: 0.45, radius: 28, shadow: 0.3 },
  dark: { tint: "#0f172a", alpha: 0.35, blur: 18, sat: 160, border: 0.12, radius: 20, shadow: 0.4 },
};
const KEYS = Object.keys(PRESETS);
type G = S & { bgKey: string; textCol: string; fallback: boolean };
const INIT: G = { ...PRESETS.frosted, bgKey: "aurora", textCol: "#ffffff", fallback: true };
const glassStyle = (s: S) => {
  const tint = parseColor(s.tint) ?? fromHex("#fff");
  const filter = `blur(${s.blur}px) saturate(${s.sat}%)`;
  return { background: rgba(tint, s.alpha), backdropFilter: filter, WebkitBackdropFilter: filter, border: `1px solid rgb(255 255 255 / ${s.border})`, borderRadius: s.radius, boxShadow: `0 8px 32px rgb(0 0 0 / ${s.shadow})` };
};

/** A sample photo for the "your image" backdrop: soft shapes drawn on a canvas. */
async function samplePhoto(): Promise<File[]> {
  const cv = document.createElement("canvas");
  cv.width = 1200;
  cv.height = 800;
  const ctx = cv.getContext("2d")!;
  const g = ctx.createLinearGradient(0, 0, 1200, 800);
  g.addColorStop(0, "#0ea5e9");
  g.addColorStop(1, "#1e1b4b");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 1200, 800);
  for (const [x, y, r, col] of [
    [300, 260, 220, "#f59e0b"],
    [860, 520, 260, "#ec4899"],
    [700, 180, 140, "#22c55e"],
  ] as const) {
    const rg = ctx.createRadialGradient(x, y, 0, x, y, r);
    rg.addColorStop(0, col);
    rg.addColorStop(1, "transparent");
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, 1200, 800);
  }
  const blob = await new Promise<Blob>((res) => cv.toBlob((b) => res(b!), "image/jpeg", 0.9));
  return [new File([blob], "sample-backdrop.jpg", { type: "image/jpeg" })];
}

export default function GlassmorphismGenerator({ t, c }: ToolProps) {
  const u = useUndo<G>(INIT);
  const s = u.state;
  const [file, setFile] = useState<File | null>(null);
  const url = useObjectUrl(file);
  const set = (p: Partial<G>, merge?: string) => u.set((x) => ({ ...x, ...p }), merge ? { merge } : undefined);
  const quiet = (p: Partial<G>) => u.set((x) => ({ ...x, ...p }), { history: false });
  const num = (k: keyof S, lo: number, hi: number) => ({ value: s[k] as number, default: INIT[k] as number, set: (v: number) => quiet({ [k]: Math.min(hi, Math.max(lo, v)) } as Partial<G>) });
  useUrlState({
    bg: { value: s.bgKey, default: INIT.bgKey, set: (v) => (v in BGS || v === "image") && quiet({ bgKey: v }) },
    tint: { value: s.tint.slice(1), default: "ffffff", set: (v) => /^[0-9a-f]{6}$/i.test(v) && quiet({ tint: `#${v.toLowerCase()}` }) },
    a: num("alpha", 0, 1),
    b: num("blur", 0, 40),
    s: num("sat", 50, 250),
    bo: num("border", 0, 1),
    r: num("radius", 0, 48),
    sh: num("shadow", 0, 0.8),
    fg: { value: s.textCol.slice(1), default: "ffffff", set: (v) => /^[0-9a-f]{6}$/i.test(v) && quiet({ textCol: `#${v.toLowerCase()}` }) },
  });

  const tint = parseColor(s.tint) ?? fromHex("#fff");
  const filter = `blur(${s.blur}px) saturate(${s.sat}%)`;
  const lines = [
    `background: ${rgba(tint, s.alpha)};`,
    `-webkit-backdrop-filter: ${filter};`,
    `backdrop-filter: ${filter};`,
    `border: 1px solid rgb(255 255 255 / ${s.border});`,
    `border-radius: ${s.radius}px;`,
    `box-shadow: 0 8px 32px rgb(0 0 0 / ${s.shadow});`,
  ];
  let css = `.glass {\n  ${lines.join("\n  ")}\n}`;
  if (s.fallback) css += `\n\n/* ${t.fallbackComment} */\n@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {\n  .glass { background: ${rgba(tint, Math.min(0.92, s.alpha + 0.6))}; }\n}`;
  const needsImage = s.bgKey === "image" && !url;
  const stageBg = s.bgKey === "image" && url ? `center / cover no-repeat url("${url}")` : BGS[s.bgKey] ?? BGS.aurora;
  const look = KEYS.find((k) => (Object.keys(PRESETS[k]) as (keyof S)[]).every((f) => PRESETS[k][f] === s[f])) ?? null;

  const canvas = needsImage ? (
    <div className="h-full w-full">
      <FileDrop variant="surface" accept="image/*" c={c} onFiles={(f) => setFile(f[0])} title={t.yourImage} sample={samplePhoto} />
    </div>
  ) : (
    <div className="flex h-full w-full items-center justify-center overflow-hidden rounded-xl p-6 shadow-card ring-1 ring-black/5" style={{ background: stageBg }}>
      <div className="w-full max-w-sm p-6" style={{ ...glassStyle(s), color: s.textCol }}>
        <p className="text-lg font-semibold">{t.cardTitle}</p>
        <p className="mt-2 text-sm opacity-80">{t.cardBody}</p>
        <div className="mt-5 h-2 w-2/3 rounded-full" style={{ background: "currentColor", opacity: 0.3 }} />
        <div className="mt-2 h-2 w-1/2 rounded-full" style={{ background: "currentColor", opacity: 0.2 }} />
      </div>
    </div>
  );

  const toolbar = needsImage ? undefined : (
    <CanvasToolbar label={t.presets}>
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
      <InspectorSection label={t.presets}>
        <PresetGallery
          label={t.presets}
          value={look}
          onPick={(k) => set(PRESETS[k])}
          items={KEYS.map((k) => ({
            value: k,
            label: t[k] ?? k,
            preview: (
              <span className="absolute inset-0 grid place-items-center" style={{ background: BGS.aurora }}>
                <span className="h-1/2 w-2/3" style={{ ...glassStyle({ ...PRESETS[k], blur: PRESETS[k].blur / 3, radius: PRESETS[k].radius / 3 }) }} />
              </span>
            ),
          }))}
        />
      </InspectorSection>
      <InspectorSection label={t.backdrop}>
        <SwatchRow
          label={t.backdrop}
          value={s.bgKey}
          onChange={(v) => set({ bgKey: v })}
          options={[...Object.keys(BGS).map((k) => ({ value: k, color: BGS[k], label: t[k] ?? k })), { value: "image", color: url ? `center / cover url("${url}")` : IMAGE_SWATCH, label: t.yourImage }]}
        />
        {s.bgKey === "image" && url && (
          <FileDrop compact accept="image/*" c={c} onFiles={(f) => setFile(f[0])} hint={file?.name} />
        )}
      </InspectorSection>
      <InspectorSection label={t.tint} action={{ label: c.reset ?? "Reset", onClick: () => set({ ...PRESETS.frosted }), disabled: look === "frosted" }}>
        <HexField label={t.tint} value={s.tint} onChange={(v) => set({ tint: v }, "tint")} eyedropperLabel={c.pickScreenColor} />
        <ValueSlider label={t.transparency} value={s.alpha} onChange={(v) => set({ alpha: v }, "alpha")} onChangeEnd={u.commit} min={0} max={1} step={0.01} defaultValue={PRESETS.frosted.alpha} />
        <ValueSlider label={t.blur} value={s.blur} onChange={(v) => set({ blur: v }, "blur")} onChangeEnd={u.commit} min={0} max={40} unit="px" defaultValue={PRESETS.frosted.blur} />
        <ValueSlider label={t.saturation} value={s.sat} onChange={(v) => set({ sat: v }, "sat")} onChangeEnd={u.commit} min={50} max={250} unit="%" defaultValue={PRESETS.frosted.sat} />
        <ValueSlider label={t.border} value={s.border} onChange={(v) => set({ border: v }, "border")} onChangeEnd={u.commit} min={0} max={1} step={0.01} defaultValue={PRESETS.frosted.border} />
        <ValueSlider label={t.radius} value={s.radius} onChange={(v) => set({ radius: v }, "radius")} onChangeEnd={u.commit} min={0} max={48} unit="px" defaultValue={PRESETS.frosted.radius} />
        <ValueSlider label={t.shadow} value={s.shadow} onChange={(v) => set({ shadow: v }, "shadow")} onChangeEnd={u.commit} min={0} max={0.8} step={0.01} defaultValue={PRESETS.frosted.shadow} />
      </InspectorSection>
      <InspectorSection label={t.textColor}>
        <HexField label={t.textColor} value={s.textCol} onChange={(v) => set({ textCol: v }, "fg")} />
        <Check label={t.fallback} v={s.fallback} set={(v) => set({ fallback: v })} />
      </InspectorSection>
      <InspectorSection label="CSS" action={<InspectorAction onClick={() => copyText(css)}>{(c.copyX ?? "Copy {x}").replace("{x}", "CSS")}</InspectorAction>}>
        <CodeOut code={css} c={c} filename="glass.css" maxH="max-h-72" />
      </InspectorSection>
    </>
  );

  return <EditorLayout canvas={canvas} inspector={inspector} toolbar={toolbar} inspectorLabel={t.presets} height="min(680px, calc(100dvh - 8rem))" />;
}
