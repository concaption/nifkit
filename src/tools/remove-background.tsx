"use client";
import { useState } from "react";
import { Slider } from "@/components/ui/Slider";
import { Check, MoreOptions, Segmented, type ToolProps } from "./kit";
import Studio from "./_image-2/Studio";
import { hexToRgb, rgbToHex } from "./_image-2/canvas";
import { cornerColor, onBackground, pickColor, removeColor } from "./_image-2/filters";
import { ColorField, Grow } from "./_image-2/ui";

export default function RemoveBackground({ t, c }: ToolProps) {
  const [color, setColor] = useState("#ffffff");
  const [tol, setTol] = useState(12);
  const [soft, setSoft] = useState(10);
  const [mode, setMode] = useState<"edges" | "all">("edges");
  const [deco, setDeco] = useState(true);
  const [newBg, setNewBg] = useState(false);
  const [bg, setBg] = useState("#ffffff");
  const [src, setSrc] = useState<HTMLCanvasElement | null>(null);

  return (
    <Studio
      t={t}
      c={c}
      suffix="no-bg"
      sample="product"
      formats={["image/png", "image/webp", "image/jpeg"]}
      deps={[color, tol, soft, mode, deco, newBg, bg]}
      onLoad={(s) => (setSrc(s.cv), setColor(rgbToHex(...cornerColor(s.cv))))}
      onPointer={(p) => p.type === "down" && src && setColor(rgbToHex(...pickColor(src, p.fx, p.fy)))}
      draw={(s) => onBackground(removeColor(s.cv, { color: hexToRgb(color), tol, soft, mode, decontaminate: deco }), newBg ? bg : null)}
      below={<p className="text-xs text-text-tertiary">{t.pickHint}</p>}
      controls={
        <>
          <ColorField label={t.bgColor} value={color} onChange={setColor} />
          <Grow>
            <Slider label={t.tolerance} value={tol} onChange={setTol} min={0} max={60} showValue formatValue={(v) => `${v}%`} thumbLabel={t.tolerance} />
          </Grow>
          <MoreOptions c={c} className="w-full">
          <Grow>
            <Slider label={t.softness} value={soft} onChange={setSoft} min={0} max={50} showValue formatValue={(v) => `${v}%`} thumbLabel={t.softness} />
          </Grow>
          <div>
            <span className="label">{t.area}</span>
            <Segmented label={t.area} value={mode} onChange={setMode} options={[{ value: "edges", label: t.connected }, { value: "all", label: t.everywhere }]} />
          </div>
          <Check label={t.cleanEdges} v={deco} set={setDeco} />
          <Check label={t.newBackground} v={newBg} set={setNewBg} />
          {newBg && <ColorField label={t.backgroundColor} value={bg} onChange={setBg} />}
          </MoreOptions>
        </>
      }
    />
  );
}
