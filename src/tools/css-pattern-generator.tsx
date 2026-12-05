"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Controls, type ToolProps } from "./kit";
import { CodeOut, ColorField } from "./_design/ui";
import { fromHex, parseColor, rgba } from "./_design/color";
import { Sl } from "./_design/a-ui";

type P = { image: string; size: string; position?: string };
type Kind = "dots" | "grid" | "lines" | "diagonal" | "checks" | "zigzag" | "polka" | "vertical" | "crosshatch" | "triangles" | "waves" | "boxes";

function build(k: Kind, fg: string, s: number, w: number): P {
  const h = s / 2;
  switch (k) {
    case "dots":
      return { image: `radial-gradient(${fg} ${w}px, transparent ${w}px)`, size: `${s}px ${s}px` };
    case "polka":
      return { image: `radial-gradient(${fg} ${w}px, transparent ${w}px), radial-gradient(${fg} ${w}px, transparent ${w}px)`, size: `${s}px ${s}px`, position: `0 0, ${h}px ${h}px` };
    case "grid":
      return { image: `linear-gradient(${fg} ${w}px, transparent ${w}px), linear-gradient(90deg, ${fg} ${w}px, transparent ${w}px)`, size: `${s}px ${s}px` };
    case "lines":
      return { image: `repeating-linear-gradient(0deg, ${fg} 0 ${w}px, transparent ${w}px ${s}px)`, size: "auto" };
    case "diagonal":
      return { image: `repeating-linear-gradient(45deg, ${fg} 0 ${w}px, transparent ${w}px ${s}px)`, size: "auto" };
    case "checks":
      return { image: `conic-gradient(${fg} 25%, transparent 0 50%, ${fg} 0 75%, transparent 0)`, size: `${s}px ${s}px` };
    case "zigzag":
      return { image: `linear-gradient(135deg, ${fg} 25%, transparent 25%), linear-gradient(225deg, ${fg} 25%, transparent 25%), linear-gradient(45deg, ${fg} 25%, transparent 25%), linear-gradient(315deg, ${fg} 25%, transparent 25%)`, size: `${s}px ${s}px`, position: `${h}px 0, ${h}px 0, 0 0, 0 0` };
    case "vertical":
      return { image: `repeating-linear-gradient(90deg, ${fg} 0 ${w}px, transparent ${w}px ${s}px)`, size: "auto" };
    case "crosshatch":
      return { image: `repeating-linear-gradient(45deg, ${fg} 0 ${w}px, transparent ${w}px ${s}px), repeating-linear-gradient(-45deg, ${fg} 0 ${w}px, transparent ${w}px ${s}px)`, size: "auto" };
    case "triangles":
      return { image: `linear-gradient(45deg, ${fg} 50%, transparent 50%)`, size: `${s}px ${s}px` };
    case "waves":
      return { image: `radial-gradient(circle at 50% 0, transparent ${h - w}px, ${fg} ${h - w}px ${h}px, transparent ${h}px)`, size: `${s}px ${h}px` };
    case "boxes":
      return { image: `linear-gradient(${fg} ${w}px, transparent ${w}px), linear-gradient(90deg, ${fg} ${w}px, transparent ${w}px), linear-gradient(${fg} ${w / 2}px, transparent ${w / 2}px), linear-gradient(90deg, ${fg} ${w / 2}px, transparent ${w / 2}px)`, size: `${s}px ${s}px, ${s}px ${s}px, ${s / 4}px ${s / 4}px, ${s / 4}px ${s / 4}px` };
  }
}

const KINDS: Kind[] = ["dots", "polka", "grid", "boxes", "lines", "diagonal", "checks", "vertical", "crosshatch", "zigzag", "triangles", "waves"];

export default function CssPatternGenerator({ t, c }: ToolProps) {
  const [kind, setKind] = useState<Kind>("dots");
  const [fgS, setFg] = useState("#6366f1");
  const [bg, setBg] = useState("#ffffff");
  const [opacity, setOpacity] = useState(0.5);
  const [size, setSize] = useState(24);
  const [w, setW] = useState(2);
  const fg = rgba(parseColor(fgS) ?? fromHex("#000"), opacity);
  const p = build(kind, fg, size, w);
  const decl: [string, string][] = [
    ["background-color", bg],
    ["background-image", p.image],
    ["background-size", p.size],
  ];
  if (p.position) decl.push(["background-position", p.position]);
  const css = decl.map(([k, v]) => `${k}: ${v};`).join("\n");
  const style = { backgroundColor: bg, backgroundImage: p.image, backgroundSize: p.size, backgroundPosition: p.position };
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
        {KINDS.map((k) => {
          const q = build(k, rgba(parseColor(fgS) ?? fromHex("#000"), 0.6), 16, 2);
          return (
            <Button key={k} type="button" variant={k === kind ? "primary" : "secondary"} size="sm" className="flex-col gap-1.5 py-2" onClick={() => setKind(k)}>
              <span className="block h-10 w-full rounded-md border border-border" style={{ backgroundColor: bg, backgroundImage: q.image, backgroundSize: q.size, backgroundPosition: q.position }} aria-hidden="true" />
              {t[k]}
            </Button>
          );
        })}
      </div>
      <Controls>
        <ColorField label={t.foreground} value={fgS} onChange={setFg} className="w-52" />
        <ColorField label={t.background} value={bg} onChange={setBg} className="w-52" />
        <Sl label={t.opacity} v={opacity} set={setOpacity} min={0.05} max={1} step={0.01} className="min-w-40 flex-1" />
        <Sl label={t.size} v={size} set={setSize} min={6} max={120} unit="px" className="min-w-40 flex-1" />
        <Sl label={t.thickness} v={w} set={setW} min={1} max={Math.max(2, Math.floor(size / 2))} unit="px" className="min-w-40 flex-1" />
      </Controls>
      <div className="min-h-80 rounded-2xl border border-border" style={style} />
      <CodeOut code={css} c={c} label="CSS" />
    </div>
  );
}
