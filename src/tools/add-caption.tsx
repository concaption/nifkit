"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Textarea } from "@/components/ui/Textarea";
import { Check, MoreOptions, Segmented, type ToolProps } from "./kit";
import Studio from "./_image-2/Studio";
import { FONTS, ctx2d, newCanvas, wrapText } from "./_image-2/canvas";
import { BASIC, Chips, Grow, Swatches } from "./_image-2/ui";

type Align = "start" | "center" | "end";

export default function AddCaption({ t, c }: ToolProps) {
  const [text, setText] = useState(t.sampleText);
  const [pos, setPos] = useState<"top" | "bottom">("bottom");
  const [font, setFont] = useState(FONTS[1].value);
  const [bold, setBold] = useState(false);
  const [size, setSize] = useState(4.5);
  const [pad, setPad] = useState(3);
  const [align, setAlign] = useState<Align>("center");
  const [bg, setBg] = useState("#ffffff");
  const [ink, setInk] = useState("#111111");
  const [overlay, setOverlay] = useState(false);

  return (
    <Studio
      t={t}
      c={c}
      suffix="caption"
      defaultFormat="keep"
      deps={[text, pos, font, bold, size, pad, align, bg, ink, overlay]}
      draw={(s) => {
        const px = (s.w * size) / 100;
        const p = (s.w * pad) / 100;
        const meas = ctx2d(newCanvas(1, 1));
        meas.font = `${bold ? "bold " : ""}${px}px ${font}`;
        const lines = text.trim() ? wrapText(meas, text, s.w - 2 * p) : [];
        const lh = px * 1.3;
        const barH = lines.length ? lines.length * lh + 2 * p - (lh - px) : 0;
        const out = newCanvas(s.w, overlay ? s.h : s.h + barH);
        const x = ctx2d(out);
        const imgY = overlay || pos === "bottom" ? 0 : barH;
        x.drawImage(s.cv, 0, imgY);
        if (!lines.length) return out;
        const barY = pos === "top" ? 0 : out.height - barH;
        x.fillStyle = bg;
        if (overlay) x.globalAlpha = 0.75;
        x.fillRect(0, barY, s.w, barH);
        x.globalAlpha = 1;
        x.font = meas.font;
        x.fillStyle = ink;
        x.textBaseline = "top";
        const rtl = /[\u0590-\u08FF]/.test(text);
        x.direction = rtl ? "rtl" : "ltr";
        const left = (align === "start") !== rtl;
        x.textAlign = align === "center" ? "center" : left ? "left" : "right";
        const tx = align === "center" ? s.w / 2 : left ? p : s.w - p;
        lines.forEach((ln, i) => x.fillText(ln, tx, barY + p + i * lh));
        return out;
      }}
      controls={
        <>
          <div className="w-full">
            <Textarea label={t.caption} value={text} onChange={(e) => setText(e.target.value)} rows={2} dir="auto" />
          </div>
          <Chips label={t.position} value={pos} onChange={setPos} options={[{ value: "top", label: t.top }, { value: "bottom", label: t.bottom }]} />
          <Swatches label={t.barColor} value={bg} onChange={setBg} colors={BASIC} />
          <MoreOptions c={c} className="w-full">
          <div>
            <span className="label">{t.align}</span>
            <Segmented label={t.align} value={align} onChange={setAlign} options={[{ value: "start", label: t.alignStart }, { value: "center", label: t.alignCenter }, { value: "end", label: t.alignEnd }]} />
          </div>
          <Select label={t.font} value={font} onChange={setFont} options={FONTS} containerClassName="w-40" />
          <Check label={t.bold} v={bold} set={setBold} />
          <Grow>
            <Slider label={t.textSize} value={size} onChange={setSize} min={1.5} max={12} step={0.5} showValue formatValue={(v) => `${v}%`} thumbLabel={t.textSize} />
          </Grow>
          <Grow>
            <Slider label={t.padding} value={pad} onChange={setPad} min={0} max={10} step={0.5} showValue formatValue={(v) => `${v}%`} thumbLabel={t.padding} />
          </Grow>
          <Swatches label={t.textColor} value={ink} onChange={setInk} colors={BASIC} />
          <Check label={t.overlay} v={overlay} set={setOverlay} />
          </MoreOptions>
        </>
      }
    />
  );
}
