"use client";
import { useState } from "react";
import { Slider } from "@/components/ui/Slider";
import { Check, MoreOptions, type ToolProps } from "./kit";
import Studio from "./_image-2/Studio";
import { ctx2d, newCanvas, roundRect } from "./_image-2/canvas";
import { BASIC, ColorField, Grow, Swatches } from "./_image-2/ui";

const PRESETS: { key: string; v: [number, number, number, number, boolean, number] }[] = [
  // padding%, border%, radius%, margin%, shadow, (unused)
  { key: "presetThin", v: [0, 0.6, 0, 0, false, 0] },
  { key: "presetPolaroid", v: [4, 0, 0, 0, false, 0] },
  { key: "presetCard", v: [0, 0, 3, 6, true, 0] },
  { key: "presetGallery", v: [8, 1, 0, 0, false, 0] },
];

export default function ImageBorder({ t, c }: ToolProps) {
  const [pad, setPad] = useState(0);
  const [padColor, setPadColor] = useState("#ffffff");
  const [border, setBorder] = useState(1.5);
  const [borderColor, setBorderColor] = useState("#111111");
  const [radius, setRadius] = useState(0);
  const [margin, setMargin] = useState(5);
  const [shadow, setShadow] = useState(true);
  const [shadowSize, setShadowSize] = useState(40);
  const [bgOn, setBgOn] = useState(true);
  const [bg, setBg] = useState("#eef1f5");

  return (
    <Studio
      t={t}
      c={c}
      suffix="framed"
      deps={[pad, padColor, border, borderColor, radius, margin, shadow, shadowSize, bgOn, bg]}
      draw={(s) => {
        const u = Math.min(s.w, s.h) / 100; // 1% of the shorter side
        const P = pad * u,
          B = border * u,
          R = radius * u,
          Mg = margin * u;
        const fw = s.w + 2 * (P + B),
          fh = s.h + 2 * (P + B);
        const out = newCanvas(fw + 2 * Mg, fh + 2 * Mg);
        const x = ctx2d(out);
        if (bgOn) {
          x.fillStyle = bg;
          x.fillRect(0, 0, out.width, out.height);
        }
        // Frame (border colour), with optional shadow.
        x.save();
        if (shadow && Mg > 0) {
          x.shadowColor = "rgba(0,0,0,0.35)";
          x.shadowBlur = (shadowSize / 100) * Mg * 1.2;
          x.shadowOffsetY = (shadowSize / 100) * Mg * 0.35;
        }
        roundRect(x, Mg, Mg, fw, fh, R);
        x.fillStyle = B > 0 ? borderColor : P > 0 ? padColor : "#000";
        x.fill();
        x.restore();
        // Mat (padding colour).
        const ir = Math.max(0, R - B);
        if (P > 0) {
          roundRect(x, Mg + B, Mg + B, fw - 2 * B, fh - 2 * B, ir);
          x.fillStyle = padColor;
          x.fill();
        }
        // Photo.
        x.save();
        roundRect(x, Mg + B + P, Mg + B + P, s.w, s.h, Math.max(0, ir - P));
        x.clip();
        x.clearRect(Mg + B + P, Mg + B + P, s.w, s.h);
        if (bgOn && P === 0 && B === 0) {
          x.fillStyle = bg;
          x.fillRect(Mg, Mg, s.w, s.h);
        }
        x.drawImage(s.cv, Mg + B + P, Mg + B + P);
        x.restore();
        return out;
      }}
      controls={
        <>
          <div className="flex w-full flex-wrap gap-2">
            {PRESETS.map((p) => (
              <button
                key={p.key}
                type="button"
                className="min-h-8 rounded-lg border border-border bg-surface-card px-2.5 text-[13px] font-medium text-text-secondary transition-colors hover:border-border-hover hover:text-text-primary focus-visible:shadow-focus focus-visible:outline-none touch:min-h-10"
                onClick={() => {
                  setPad(p.v[0]);
                  setBorder(p.v[1]);
                  setRadius(p.v[2]);
                  setMargin(p.v[3]);
                  setShadow(p.v[4]);
                }}
              >
                {t[p.key]}
              </button>
            ))}
          </div>
          <Grow>
            <Slider label={t.border} value={border} onChange={setBorder} min={0} max={10} step={0.1} showValue formatValue={(v) => `${v.toFixed(1)}%`} thumbLabel={t.border} />
          </Grow>
          <Swatches label={t.borderColor} value={borderColor} onChange={setBorderColor} colors={BASIC} />
          <MoreOptions c={c} className="w-full">
          <Grow>
            <Slider label={t.padding} value={pad} onChange={setPad} min={0} max={25} step={0.5} showValue formatValue={(v) => `${v}%`} thumbLabel={t.padding} />
          </Grow>
          <ColorField label={t.paddingColor} value={padColor} onChange={setPadColor} />
          <Grow>
            <Slider label={t.radius} value={radius} onChange={setRadius} min={0} max={25} step={0.5} showValue formatValue={(v) => `${v}%`} thumbLabel={t.radius} />
          </Grow>
          <Grow>
            <Slider label={t.margin} value={margin} onChange={setMargin} min={0} max={25} step={0.5} showValue formatValue={(v) => `${v}%`} thumbLabel={t.margin} />
          </Grow>
          <Check label={t.shadow} v={shadow} set={setShadow} />
          {shadow && (
            <Grow>
              <Slider label={t.shadowSize} value={shadowSize} onChange={setShadowSize} min={5} max={100} showValue formatValue={(v) => `${v}%`} thumbLabel={t.shadowSize} />
            </Grow>
          )}
          <Check label={t.background} v={bgOn} set={setBgOn} />
          {bgOn && <ColorField label={t.backgroundColor} value={bg} onChange={setBg} />}
          </MoreOptions>
        </>
      }
    />
  );
}
