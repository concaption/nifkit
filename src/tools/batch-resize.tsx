"use client";
import { useState } from "react";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Check, type ToolProps } from "./kit";
import BatchZip from "./_image/BatchZip";
import { drawFit, encode, fitSize, openImage, sameType } from "./_image/img";
import { ColorField, FORMAT_OPTS } from "./_image/ui";

type Mode = "fit" | "exact" | "width" | "height" | "long" | "percent";

export default function BatchResize({ t, c }: ToolProps) {
  const [mode, setMode] = useState<Mode>("fit");
  const [w, setW] = useState<number | null>(1920);
  const [h, setH] = useState<number | null>(1080);
  const [side, setSide] = useState<number | null>(1600);
  const [pct, setPct] = useState<number | null>(50);
  const [fit, setFit] = useState<"stretch" | "cover" | "contain">("cover");
  const [bg, setBg] = useState("#ffffff");
  const [noUp, setNoUp] = useState(true);
  const [type, setType] = useState("keep");

  const target = (sw: number, sh: number): [number, number] => {
    let W = sw,
      H = sh;
    if (mode === "percent") [W, H] = [(sw * (pct ?? 100)) / 100, (sh * (pct ?? 100)) / 100];
    else if (mode === "width" && w) [W, H] = [w, (w * sh) / sw];
    else if (mode === "height" && h) [W, H] = [(h * sw) / sh, h];
    else if (mode === "long" && side) {
      const k = side / Math.max(sw, sh);
      [W, H] = [sw * k, sh * k];
    } else if (mode === "fit" && w && h) {
      const k = Math.min(w / sw, h / sh);
      [W, H] = [sw * k, sh * k];
    } else if (mode === "exact" && w && h) [W, H] = [w, h];
    if (noUp && mode !== "exact" && (W > sw || H > sh)) [W, H] = [sw, sh];
    return [Math.max(1, Math.round(W)), Math.max(1, Math.round(H))];
  };

  return (
    <BatchZip
      t={t}
      c={c}
      settings={[mode, w, h, side, pct, fit, bg, noUp, type]}
      pattern="{name}-{w}x{h}"
      zipName="resized-images.zip"
      controls={
        <>
          <Select label={t.mode} value={mode} onChange={(v) => setMode(v as Mode)} containerClassName="w-48" options={(["fit", "exact", "width", "height", "long", "percent"] as const).map((m) => ({ value: m, label: t[`m_${m}`] }))} />
          {(mode === "fit" || mode === "exact" || mode === "width") && <NumberField label={t.width} value={w} onChange={setW} min={1} max={20000} suffix="px" className="w-40" />}
          {(mode === "fit" || mode === "exact" || mode === "height") && <NumberField label={t.height} value={h} onChange={setH} min={1} max={20000} suffix="px" className="w-40" />}
          {mode === "long" && <NumberField label={t.longSide} value={side} onChange={setSide} min={1} max={20000} suffix="px" className="w-40" />}
          {mode === "percent" && <NumberField label={t.percent} value={pct} onChange={setPct} min={1} max={1000} suffix="%" className="w-32" />}
          {mode === "exact" && (
            <Select
              label={t.fit}
              value={fit}
              onChange={(v) => setFit(v as typeof fit)}
              containerClassName="w-44"
              options={(["cover", "contain", "stretch"] as const).map((m) => ({ value: m, label: t[`fit_${m}`] }))}
            />
          )}
          {mode === "exact" && fit === "contain" && <ColorField label={t.background} value={bg} onChange={setBg} />}
        </>
      }
      more={
        <>
          <Select label={t.format} value={type} onChange={setType} containerClassName="w-48" options={[{ value: "keep", label: t.keepFormat }, ...FORMAT_OPTS]} />
          {mode !== "exact" && <Check label={t.noUpscale} v={noUp} set={setNoUp} />}
        </>
      }
      process={async (f) => {
        const img = await openImage(f);
        const sw = img.naturalWidth,
          sh = img.naturalHeight;
        let [W, H] = target(sw, sh);
        const lim = fitSize(W, H);
        [W, H] = [lim.w, lim.h];
        const tp = type === "keep" ? sameType(f) : type;
        const cv = drawFit(img, sw, sh, W, H, mode === "exact" ? fit : "stretch", mode === "exact" && fit === "contain" ? bg : "");
        const blob = await encode(cv, tp, 0.9);
        return { blob, w: W, h: H, info: `${sw}×${sh} → ${W}×${H}` };
      }}
    />
  );
}
