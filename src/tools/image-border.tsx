"use client";
// Image border / frame, on the design-kit inspector (2026-12-06, design-adopt): Studio editor layout, frame looks
// gallery, ValueSlider / HexField / SwatchRow, undo/redo, URL state for every setting.
import { Check, InspectorSection, PresetGallery, HexField, useUndo, useUrlState, ValueSlider, type ToolProps } from "./kit";
import Studio from "./_image-2/Studio";
import { ctx2d, newCanvas, roundRect } from "./_image-2/canvas";
import { BASIC, Swatches } from "./_image-2/ui";
import { EditToolbar } from "./_image/editor";

type S = { pad: number; padColor: string; border: number; borderColor: string; radius: number; margin: number; shadow: boolean; shadowSize: number; bgOn: boolean; bg: string };
const INIT: S = { pad: 0, padColor: "#ffffff", border: 1.5, borderColor: "#111111", radius: 0, margin: 5, shadow: true, shadowSize: 40, bgOn: true, bg: "#eef1f5" };
const PRESETS: { key: string; v: Partial<S> }[] = [
  { key: "presetThin", v: { pad: 0, border: 0.6, radius: 0, margin: 0, shadow: false } },
  { key: "presetPolaroid", v: { pad: 4, border: 0, radius: 0, margin: 0, shadow: false } },
  { key: "presetCard", v: { pad: 0, border: 0, radius: 3, margin: 6, shadow: true } },
  { key: "presetGallery", v: { pad: 8, border: 1, radius: 0, margin: 0, shadow: false } },
];
const PHOTO = "linear-gradient(160deg, #7dd3fc 0%, #93c5fd 45%, #4d7c0f 46%, #365314 100%)";
const hex = (k: keyof S) => ({ value: (INIT[k] as string).slice(1), parse: (v: string) => (/^[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : null) });

export default function ImageBorder({ t, c }: ToolProps) {
  const u = useUndo<S>(INIT);
  const s = u.state;
  const set = (p: Partial<S>, merge?: string) => u.set((x) => ({ ...x, ...p }), merge ? { merge } : undefined);
  const quiet = (p: Partial<S>) => u.set((x) => ({ ...x, ...p }), { history: false });
  const num = (k: keyof S, lo: number, hi: number) => ({ value: s[k] as number, default: INIT[k] as number, set: (v: number) => quiet({ [k]: Math.min(hi, Math.max(lo, v)) } as Partial<S>) });
  const col = (k: keyof S) => ({ value: (s[k] as string).slice(1), default: hex(k).value, parse: hex(k).parse, set: (v: string) => quiet({ [k]: `#${v}` } as Partial<S>) });
  useUrlState({
    pad: num("pad", 0, 25),
    padc: col("padColor"),
    b: num("border", 0, 10),
    bc: col("borderColor"),
    r: num("radius", 0, 25),
    m: num("margin", 0, 25),
    sh: { value: s.shadow, default: INIT.shadow, set: (v: boolean) => quiet({ shadow: v }) },
    shs: num("shadowSize", 5, 100),
    bgon: { value: s.bgOn, default: INIT.bgOn, set: (v: boolean) => quiet({ bgOn: v }) },
    bg: col("bg"),
  });
  const look = PRESETS.find((p) => (Object.keys(p.v) as (keyof S)[]).every((k) => p.v[k] === s[k]))?.key ?? null;
  const slider = (k: keyof S, label: string, max: number, step: number, unit = "%") => (
    <ValueSlider label={label} value={s[k] as number} onChange={(v) => set({ [k]: v } as Partial<S>, k)} onChangeEnd={u.commit} min={k === "shadowSize" ? 5 : 0} max={max} step={step} unit={unit} defaultValue={INIT[k] as number} />
  );

  return (
    <Studio
      t={t}
      c={c}
      suffix="framed"
      editor={{ label: c.settings, toolbar: <EditToolbar c={c} u={u} onReset={() => set(INIT)} label={c.settings ?? "Settings"} /> }}
      deps={[s.pad, s.padColor, s.border, s.borderColor, s.radius, s.margin, s.shadow, s.shadowSize, s.bgOn, s.bg]}
      draw={(src) => {
        const un = Math.min(src.w, src.h) / 100; // 1% of the shorter side
        const P = s.pad * un,
          B = s.border * un,
          R = s.radius * un,
          Mg = s.margin * un;
        const fw = src.w + 2 * (P + B),
          fh = src.h + 2 * (P + B);
        const out = newCanvas(fw + 2 * Mg, fh + 2 * Mg);
        const x = ctx2d(out);
        if (s.bgOn) {
          x.fillStyle = s.bg;
          x.fillRect(0, 0, out.width, out.height);
        }
        // Frame (border colour), with optional shadow.
        x.save();
        if (s.shadow && Mg > 0) {
          x.shadowColor = "rgba(0,0,0,0.35)";
          x.shadowBlur = (s.shadowSize / 100) * Mg * 1.2;
          x.shadowOffsetY = (s.shadowSize / 100) * Mg * 0.35;
        }
        roundRect(x, Mg, Mg, fw, fh, R);
        x.fillStyle = B > 0 ? s.borderColor : P > 0 ? s.padColor : "#000";
        x.fill();
        x.restore();
        // Mat (padding colour).
        const ir = Math.max(0, R - B);
        if (P > 0) {
          roundRect(x, Mg + B, Mg + B, fw - 2 * B, fh - 2 * B, ir);
          x.fillStyle = s.padColor;
          x.fill();
        }
        // Photo.
        x.save();
        roundRect(x, Mg + B + P, Mg + B + P, src.w, src.h, Math.max(0, ir - P));
        x.clip();
        x.clearRect(Mg + B + P, Mg + B + P, src.w, src.h);
        if (s.bgOn && P === 0 && B === 0) {
          x.fillStyle = s.bg;
          x.fillRect(Mg, Mg, src.w, src.h);
        }
        x.drawImage(src.cv, Mg + B + P, Mg + B + P);
        x.restore();
        return out;
      }}
      controls={
        <>
          <InspectorSection label={c.presets ?? "Presets"}>
            <PresetGallery
              captions
              label={c.presets ?? "Presets"}
              value={look}
              onPick={(k) => set(PRESETS.find((p) => p.key === k)!.v)}
              items={PRESETS.map((p) => {
                const v = { ...s, ...p.v };
                return {
                  value: p.key,
                  label: t[p.key],
                  preview: (
                    <span className="absolute inset-0 grid place-items-center" style={{ background: v.bgOn ? v.bg : "transparent", padding: `${v.margin * 1.6}%` }}>
                      <span
                        className="block h-full w-full"
                        style={{
                          background: `${PHOTO} content-box, ${v.padColor}`,
                          padding: `${v.pad * 1.6}%`,
                          border: v.border ? `${Math.max(1, v.border * 1.2)}px solid ${v.borderColor}` : undefined,
                          borderRadius: `${v.radius * 1.6}%`,
                          boxShadow: v.shadow && v.margin ? "0 4px 10px rgb(0 0 0 / 0.3)" : undefined,
                        }}
                      />
                    </span>
                  ),
                };
              })}
            />
          </InspectorSection>
          <InspectorSection label={t.border}>
            {slider("border", t.border, 10, 0.1)}
            <Swatches label={t.borderColor} value={s.borderColor} onChange={(v) => set({ borderColor: v }, "bc")} colors={BASIC} />
          </InspectorSection>
          <InspectorSection label={t.padding}>
            {slider("pad", t.padding, 25, 0.5)}
            <HexField label={t.paddingColor} showLabel value={s.padColor} onChange={(v) => set({ padColor: v }, "pc")} />
            {slider("radius", t.radius, 25, 0.5)}
          </InspectorSection>
          <InspectorSection label={t.margin}>
            {slider("margin", t.margin, 25, 0.5)}
            <Check label={t.shadow} v={s.shadow} set={(v) => set({ shadow: v })} />
            {s.shadow && slider("shadowSize", t.shadowSize, 100, 1)}
            <Check label={t.background} v={s.bgOn} set={(v) => set({ bgOn: v })} />
            {s.bgOn && <HexField label={t.backgroundColor} showLabel value={s.bg} onChange={(v) => set({ bg: v }, "bg")} />}
          </InspectorSection>
        </>
      }
    />
  );
}
