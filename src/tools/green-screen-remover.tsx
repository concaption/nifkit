"use client";
import { useState } from "react";
import { Slider } from "@/components/ui/Slider";
import { Check, MoreOptions, type ToolProps } from "./kit";
import Studio from "./_image-2/Studio";
import { hexToRgb, rgbToHex } from "./_image-2/canvas";
import { chromaKey, onBackground, pickColor } from "./_image-2/filters";
import { Chips, ColorField, Grow } from "./_image-2/ui";

type Key = "green" | "blue" | "custom";
const KEYS: Record<Exclude<Key, "custom">, string> = { green: "#00b140", blue: "#0047bb" };

export default function GreenScreenRemover({ t, c }: ToolProps) {
  const [key, setKey] = useState<Key>("green");
  const [custom, setCustom] = useState("#00b140");
  const [tol, setTol] = useState(28);
  const [soft, setSoft] = useState(20);
  const [spill, setSpill] = useState(70);
  const [newBg, setNewBg] = useState(false);
  const [bg, setBg] = useState("#ffffff");
  const [src, setSrc] = useState<HTMLCanvasElement | null>(null);
  const color = key === "custom" ? custom : KEYS[key];

  return (
    <Studio
      t={t}
      c={c}
      suffix="keyed"
      sample="green"
      formats={["image/png", "image/webp", "image/jpeg"]}
      deps={[color, tol, soft, spill, newBg, bg]}
      onLoad={(s) => setSrc(s.cv)}
      onPointer={(p) => {
        if (p.type !== "down" || !src) return;
        setCustom(rgbToHex(...pickColor(src, p.fx, p.fy)));
        setKey("custom");
      }}
      draw={(s) => onBackground(chromaKey(s.cv, { color: hexToRgb(color), tol, soft, spill }), newBg ? bg : null)}
      below={<p className="text-xs text-text-tertiary">{t.pickHint}</p>}
      controls={
        <>
          <Chips label={t.keyColor} value={key} onChange={setKey} options={[{ value: "green", label: t.green }, { value: "blue", label: t.blue }, { value: "custom", label: t.custom }]} />
          {key === "custom" && <ColorField label={t.color} value={custom} onChange={setCustom} />}
          <Grow>
            <Slider label={t.tolerance} value={tol} onChange={setTol} min={0} max={100} showValue formatValue={(v) => `${v}%`} thumbLabel={t.tolerance} />
          </Grow>
          <MoreOptions c={c} className="w-full">
          <Grow>
            <Slider label={t.softness} value={soft} onChange={setSoft} min={0} max={100} showValue formatValue={(v) => `${v}%`} thumbLabel={t.softness} />
          </Grow>
          <Grow>
            <Slider label={t.spill} value={spill} onChange={setSpill} min={0} max={100} showValue formatValue={(v) => `${v}%`} thumbLabel={t.spill} />
          </Grow>
          <Check label={t.newBackground} v={newBg} set={setNewBg} />
          {newBg && <ColorField label={t.backgroundColor} value={bg} onChange={setBg} />}
          </MoreOptions>
        </>
      }
    />
  );
}
