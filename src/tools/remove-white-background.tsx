"use client";
import { useState } from "react";
import { Slider } from "@/components/ui/Slider";
import { Check, MoreOptions, Segmented, type ToolProps } from "./kit";
import Studio from "./_image-2/Studio";
import { onBackground, removeWhite } from "./_image-2/filters";
import { ColorField, Grow } from "./_image-2/ui";

export default function RemoveWhiteBackground({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"smooth" | "cut">("smooth");
  const [threshold, setThreshold] = useState(20);
  const [soft, setSoft] = useState(20);
  const [newBg, setNewBg] = useState(false);
  const [bg, setBg] = useState("#1f2937");
  return (
    <Studio
      t={t}
      c={c}
      suffix="transparent"
      sample="logo"
      formats={["image/png", "image/webp", "image/jpeg"]}
      deps={[mode, threshold, soft, newBg, bg]}
      draw={(s) => onBackground(removeWhite(s.cv, { mode, threshold, soft }), newBg ? bg : null)}
      below={<p className="text-xs text-text-tertiary">{mode === "smooth" ? t.smoothHint : t.cutHint}</p>}
      controls={
        <>
          <Grow w="min-w-56">
            <Slider label={t.threshold} value={threshold} onChange={setThreshold} min={0} max={120} showValue thumbLabel={t.threshold} />
          </Grow>
          <MoreOptions c={c} className="w-full">
          <div>
            <span className="label">{t.method}</span>
            <Segmented label={t.method} value={mode} onChange={setMode} options={[{ value: "smooth", label: t.smooth }, { value: "cut", label: t.cut }]} />
          </div>
          {mode === "cut" && (
            <Grow>
              <Slider label={t.softness} value={soft} onChange={setSoft} min={0} max={80} showValue thumbLabel={t.softness} />
            </Grow>
          )}
          <Check label={t.newBackground} v={newBg} set={setNewBg} />
          {newBg && <ColorField label={t.backgroundColor} value={bg} onChange={setBg} />}
          </MoreOptions>
        </>
      }
    />
  );
}
