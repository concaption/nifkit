"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Textarea } from "@/components/ui/Textarea";
import { Plus, Trash2 } from "@/components/icons";
import { IconButton } from "@/components/ui/IconButton";
import { Check, MoreOptions, type ToolProps } from "./kit";
import Studio from "./_image-2/Studio";
import { FONTS, ctx2d, newCanvas } from "./_image-2/canvas";
import { BASIC, ColorField, Grow, Swatches } from "./_image-2/ui";
import { cn } from "@/lib/utils";

type Layer = {
  text: string;
  font: string;
  size: number;
  color: string;
  outline: number;
  outlineColor: string;
  x: number;
  y: number;
  rotate: number;
  opacity: number;
  bold: boolean;
  italic: boolean;
  shadow: boolean;
};

const make = (text: string, y = 0.5): Layer => ({
  text,
  font: FONTS[1].value,
  size: 8,
  color: "#ffffff",
  outline: 6,
  outlineColor: "#000000",
  x: 0.5,
  y,
  rotate: 0,
  opacity: 100,
  bold: true,
  italic: false,
  shadow: false,
});

export default function AddTextToImage({ t, c }: ToolProps) {
  const [layers, setLayers] = useState<Layer[]>([make(t.sampleText)]);
  const [sel, setSel] = useState(0);
  const L = layers[sel] ?? layers[0];
  const upd = (patch: Partial<Layer>) => setLayers((ls) => ls.map((l, i) => (i === sel ? { ...l, ...patch } : l)));
  const set = <K extends keyof Layer>(k: K) => (v: Layer[K]) => upd({ [k]: v } as Partial<Layer>);

  return (
    <Studio
      t={t}
      c={c}
      suffix="text"
      defaultFormat="keep"
      deps={[layers]}
      cursor="move"
      onPointer={(p) => p.type !== "up" && upd({ x: p.fx, y: p.fy })}
      draw={(s) => {
        const out = newCanvas(s.w, s.h);
        const x = ctx2d(out);
        x.drawImage(s.cv, 0, 0);
        for (const l of layers) {
          if (!l.text.trim()) continue;
          const px = (s.w * l.size) / 100;
          x.save();
          x.globalAlpha = l.opacity / 100;
          x.translate(l.x * s.w, l.y * s.h);
          x.rotate((l.rotate * Math.PI) / 180);
          x.font = `${l.italic ? "italic " : ""}${l.bold ? "bold " : ""}${px}px ${l.font}`;
          x.textAlign = "center";
          x.textBaseline = "middle";
          x.lineJoin = "round";
          const lines = l.text.split("\n");
          const lh = px * 1.2;
          lines.forEach((ln, i) => {
            const y = (i - (lines.length - 1) / 2) * lh;
            if (l.shadow) {
              x.shadowColor = "rgba(0,0,0,0.5)";
              x.shadowBlur = px * 0.15;
              x.shadowOffsetY = px * 0.06;
            }
            if (l.outline > 0) {
              x.lineWidth = (px * l.outline) / 100;
              x.strokeStyle = l.outlineColor;
              x.strokeText(ln, 0, y);
              x.shadowColor = "transparent";
            }
            x.fillStyle = l.color;
            x.fillText(ln, 0, y);
          });
          x.restore();
        }
        return out;
      }}
      below={<p className="text-xs text-text-tertiary">{t.dragHint}</p>}
      controls={
        <>
          <div className="flex w-full flex-wrap items-center gap-2">
            <span className="text-sm font-medium text-text-primary">{t.layers}</span>
            {layers.map((l, i) => (
              <button
                key={i}
                type="button"
                aria-pressed={i === sel}
                onClick={() => setSel(i)}
                className={cn(
                  "max-w-40 truncate rounded-xl border px-3 py-1.5 text-sm shadow-xs",
                  i === sel ? "border-brand-primary bg-brand-primary-light text-text-primary" : "border-border bg-surface-card text-text-secondary hover:border-border-hover",
                )}
              >
                {l.text.split("\n")[0] || "…"}
              </button>
            ))}
            <Button size="sm" variant="secondary" className="gap-1.5" onClick={() => (setLayers((ls) => [...ls, make(t.newText, 0.8)]), setSel(layers.length))}>
              <Plus size={15} aria-hidden="true" />
              {t.addText}
            </Button>
            <IconButton label={c.remove} variant="danger" size="sm" disabled={layers.length < 2} onClick={() => (setLayers((ls) => ls.filter((_, i) => i !== sel)), setSel(0))}>
              <Trash2 aria-hidden="true" />
            </IconButton>
          </div>
          <div className="w-full">
            <Textarea label={t.text} value={L.text} onChange={(e) => set("text")(e.target.value)} rows={2} dir="auto" />
          </div>
          <Swatches label={t.textColor} value={L.color} onChange={set("color")} colors={BASIC} />
          <Grow>
            <Slider label={t.textSize} value={L.size} onChange={set("size")} min={1} max={30} step={0.5} showValue formatValue={(v) => `${v}%`} thumbLabel={t.textSize} />
          </Grow>
          <MoreOptions c={c} className="w-full">
            <Select label={t.font} value={L.font} onChange={set("font")} options={FONTS} containerClassName="w-40" />
            <Check label={t.bold} v={L.bold} set={set("bold")} />
            <Check label={t.italic} v={L.italic} set={set("italic")} />
            <Check label={t.shadow} v={L.shadow} set={set("shadow")} />
            <ColorField label={t.outlineColor} value={L.outlineColor} onChange={set("outlineColor")} />
            <Grow>
              <Slider label={t.outline} value={L.outline} onChange={set("outline")} min={0} max={30} showValue formatValue={(v) => `${v}%`} thumbLabel={t.outline} />
            </Grow>
            <Grow>
              <Slider label={t.rotate} value={L.rotate} onChange={set("rotate")} min={-180} max={180} showValue formatValue={(v) => `${v}°`} thumbLabel={t.rotate} />
            </Grow>
            <Grow>
              <Slider label={t.opacity} value={L.opacity} onChange={set("opacity")} min={5} max={100} showValue formatValue={(v) => `${v}%`} thumbLabel={t.opacity} />
            </Grow>
            <Grow>
              <Slider label={t.posX} value={Math.round(L.x * 100)} onChange={(v) => upd({ x: v / 100 })} min={0} max={100} showValue formatValue={(v) => `${v}%`} thumbLabel={t.posX} />
            </Grow>
            <Grow>
              <Slider label={t.posY} value={Math.round(L.y * 100)} onChange={(v) => upd({ y: v / 100 })} min={0} max={100} showValue formatValue={(v) => `${v}%`} thumbLabel={t.posY} />
            </Grow>
          </MoreOptions>
        </>
      }
    />
  );
}
