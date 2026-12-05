"use client";
import { useState } from "react";
import { Controls, Segmented, type ToolProps } from "./kit";
import { CodeOut, ColorField } from "./_design/ui";
import { fromHex, hex, mixRgb, parseColor } from "./_design/color";
import { Sl } from "./_design/a-ui";

type Shape = "flat" | "concave" | "convex" | "pressed";
type Dir = "tl" | "tr" | "br" | "bl";
const DIRS: Record<Dir, [number, number]> = { tl: [1, 1], tr: [-1, 1], br: [-1, -1], bl: [1, -1] };

export default function NeumorphismGenerator({ t, c }: ToolProps) {
  const [base, setBase] = useState("#e0e5ec");
  const [size, setSize] = useState(220);
  const [radius, setRadius] = useState(40);
  const [dist, setDist] = useState(18);
  const [intensity, setIntensity] = useState(0.18);
  const [blur, setBlur] = useState(36);
  const [shape, setShape] = useState<Shape>("flat");
  const [dir, setDir] = useState<Dir>("tl");
  const col = parseColor(base) ?? fromHex("#e0e5ec");
  const dark = hex(mixRgb(col, fromHex("#000000"), intensity));
  const light = hex(mixRgb(col, fromHex("#ffffff"), Math.min(1, intensity * 2.2)));
  const [sx, sy] = DIRS[dir];
  const d = dist;
  const ins = shape === "pressed" ? "inset " : "";
  const shadow = `${ins}${sx * d}px ${sy * d}px ${blur}px ${dark}, ${ins}${-sx * d}px ${-sy * d}px ${blur}px ${light}`;
  const angle = { tl: 145, tr: 225, br: 315, bl: 45 }[dir];
  const darker = hex(mixRgb(col, fromHex("#000000"), 0.08));
  const lighter = hex(mixRgb(col, fromHex("#ffffff"), 0.25));
  const background = shape === "concave" ? `linear-gradient(${angle}deg, ${darker}, ${lighter})` : shape === "convex" ? `linear-gradient(${angle}deg, ${lighter}, ${darker})` : hex(col);
  const css = `border-radius: ${radius}px;\nbackground: ${background};\nbox-shadow: ${shadow};`;
  return (
    <div className="space-y-4">
      <Controls>
        <div>
          <span className="label">{t.shape}</span>
          <Segmented label={t.shape} value={shape} onChange={setShape} options={(["flat", "concave", "convex", "pressed"] as Shape[]).map((v) => ({ value: v, label: t[v] }))} />
        </div>
        <div>
          <span className="label">{t.light}</span>
          <Segmented label={t.light} value={dir} onChange={setDir} options={(["tl", "tr", "br", "bl"] as Dir[]).map((v) => ({ value: v, label: t[v] }))} />
        </div>
      </Controls>
      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="flex min-h-96 items-center justify-center overflow-hidden rounded-2xl border border-border p-10" style={{ background: hex(col) }}>
          <div style={{ width: size, height: size, maxWidth: "100%", borderRadius: radius, background, boxShadow: shadow }} />
        </div>
        <div className="panel space-y-4">
          <ColorField label={t.color} value={base} onChange={setBase} />
          <Sl label={t.size} v={size} set={setSize} min={60} max={360} unit="px" />
          <Sl label={t.radius} v={radius} set={setRadius} min={0} max={180} unit="px" />
          <Sl label={t.distance} v={dist} set={setDist} min={2} max={50} unit="px" />
          <Sl label={t.intensity} v={intensity} set={setIntensity} min={0.02} max={0.6} step={0.01} />
          <Sl label={t.blur} v={blur} set={setBlur} min={0} max={100} unit="px" />
        </div>
      </div>
      <CodeOut code={css} c={c} label="CSS" />
      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
