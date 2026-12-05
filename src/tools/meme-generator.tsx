"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Textarea } from "@/components/ui/Textarea";
import { Check, MoreOptions, type ToolProps } from "./kit";
import Studio from "./_image-2/Studio";
import { FONTS, ctx2d, newCanvas, wrapText } from "./_image-2/canvas";
import { BASIC, ColorField, Grow, Swatches } from "./_image-2/ui";

export default function MemeGenerator({ t, c }: ToolProps) {
  const [top, setTop] = useState(t.sampleTop);
  const [bottom, setBottom] = useState(t.sampleBottom);
  const [font, setFont] = useState(FONTS[0].value);
  const [size, setSize] = useState(10);
  const [upper, setUpper] = useState(true);
  const [fill, setFill] = useState("#ffffff");
  const [stroke, setStroke] = useState("#000000");
  const [outline, setOutline] = useState(12);
  const [margin, setMargin] = useState(3);

  return (
    <Studio
      t={t}
      c={c}
      suffix="meme"
      defaultFormat="image/jpeg"
      checker={false}
      deps={[top, bottom, font, size, upper, fill, stroke, outline, margin]}
      draw={(s) => {
        const out = newCanvas(s.w, s.h);
        const x = ctx2d(out);
        x.drawImage(s.cv, 0, 0);
        const px = (Math.min(s.w, s.h * 1.2) * size) / 100;
        x.font = `bold ${px}px ${font}`;
        x.textAlign = "center";
        x.lineJoin = "round";
        x.miterLimit = 2;
        x.fillStyle = fill;
        x.strokeStyle = stroke;
        x.lineWidth = (px * outline) / 100;
        const lh = px * 1.1;
        const m = (s.h * margin) / 100;
        const paint = (text: string, fromBottom: boolean) => {
          if (!text.trim()) return;
          const lines = wrapText(x, upper ? text.toUpperCase() : text, s.w * 0.94);
          lines.forEach((ln, i) => {
            const y = fromBottom ? s.h - m - (lines.length - 1 - i) * lh : m + px + i * lh - px * 0.1;
            x.textBaseline = "alphabetic";
            if (x.lineWidth > 0) x.strokeText(ln, s.w / 2, fromBottom ? y - px * 0.12 : y);
            x.fillText(ln, s.w / 2, fromBottom ? y - px * 0.12 : y);
          });
        };
        paint(top, false);
        paint(bottom, true);
        return out;
      }}
      controls={
        <>
          <div className="grid w-full gap-4">
            <Textarea label={t.topText} value={top} onChange={(e) => setTop(e.target.value)} rows={2} dir="auto" />
            <Textarea label={t.bottomText} value={bottom} onChange={(e) => setBottom(e.target.value)} rows={2} dir="auto" />
          </div>
          <Grow>
            <Slider label={t.textSize} value={size} onChange={setSize} min={4} max={20} step={0.5} showValue formatValue={(v) => `${v}%`} thumbLabel={t.textSize} />
          </Grow>
          <MoreOptions c={c} className="w-full">
            <Swatches label={t.textColor} value={fill} onChange={setFill} colors={BASIC} />
            <Select label={t.font} value={font} onChange={setFont} options={FONTS} containerClassName="w-40" />
            <Grow>
              <Slider label={t.outline} value={outline} onChange={setOutline} min={0} max={30} showValue formatValue={(v) => `${v}%`} thumbLabel={t.outline} />
            </Grow>
            <ColorField label={t.outlineColor} value={stroke} onChange={setStroke} />
            <Grow>
              <Slider label={t.margin} value={margin} onChange={setMargin} min={0} max={20} showValue formatValue={(v) => `${v}%`} thumbLabel={t.margin} />
            </Grow>
            <Check label={t.uppercase} v={upper} set={setUpper} />
          </MoreOptions>
        </>
      }
    />
  );
}
