"use client";
import { useState } from "react";
import { Check, MoreOptions, type ToolProps } from "./kit";
import { ColorField } from "./_design/ui";
import { CodeTabs } from "./_design/w2";
import { parseColor, rgba } from "./_design/color";
import { LayerBar, Presets, Sl, tw } from "./_design/a-ui";

type L = { x: number; y: number; blur: number; spread: number; color: string; opacity: number; inset: boolean };
const mk = (x: number, y: number, blur: number, spread: number, opacity: number, color = "#0f172a", inset = false): L => ({ x, y, blur, spread, color, opacity, inset });

export const PRESETS: Record<string, L[]> = {
  soft: [mk(0, 1, 2, 0, 0.06), mk(0, 4, 12, -2, 0.1)],
  layered: [mk(0, 1, 1, 0, 0.08), mk(0, 2, 2, 0, 0.08), mk(0, 4, 4, 0, 0.08), mk(0, 8, 8, 0, 0.08), mk(0, 16, 16, 0, 0.08)],
  elevated: [mk(0, 10, 15, -3, 0.12), mk(0, 4, 6, -4, 0.1)],
  floating: [mk(0, 25, 50, -12, 0.3)],
  sharp: [mk(6, 6, 0, 0, 1)],
  inner: [mk(0, 2, 6, 0, 0.18, "#0f172a", true)],
  glow: [mk(0, 0, 24, 4, 0.55, "#6366f1")],
};

export function layerCss(l: L) {
  const col = parseColor(l.color) ?? { r: 0, g: 0, b: 0, a: 1 };
  return `${l.inset ? "inset " : ""}${l.x}px ${l.y}px ${l.blur}px ${l.spread}px ${rgba(col, l.opacity)}`;
}

export default function CssShadow({ t, c }: ToolProps) {
  const [layers, setLayers] = useState<L[]>(PRESETS.layered);
  const [i, setI] = useState(0);
  const [box, setBox] = useState("#ffffff");
  const [bg, setBg] = useState("#f1f5f9");
  const [radius, setRadius] = useState(16);
  const cur = layers[Math.min(i, layers.length - 1)];
  const upd = (p: Partial<L>) => setLayers(layers.map((l, j) => (j === i ? { ...l, ...p } : l)));
  const value = layers.map(layerCss).join(",\n    ");
  const css = `box-shadow:\n    ${value};`;
  const tail = tw("shadow", layers.map(layerCss).join(", "));
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
      <div className="contents lg:block lg:min-w-0 lg:space-y-4">
        <div className="order-1 flex min-h-72 items-center justify-center rounded-2xl border border-border p-10" style={{ background: bg }}>
          <div className="h-40 w-40 sm:h-48 sm:w-64" style={{ background: box, borderRadius: radius, boxShadow: layers.map(layerCss).join(", ") }} />
        </div>
        <div className="order-2 min-w-0 lg:order-none">
          <Presets
            label={t.presets}
            items={Object.keys(PRESETS).map((k) => ({ name: t[k] ?? k, v: k }))}
            onPick={(k) => (setLayers(PRESETS[k]), setI(0))}
            thumb={(k) => <span className="block h-4 w-4 rounded-[4px] bg-white" style={{ boxShadow: PRESETS[k].map((l) => layerCss({ ...l, x: l.x / 3, y: l.y / 3, blur: l.blur / 3, spread: l.spread / 3 })).join(", ") }} />}
          />
        </div>
        <CodeTabs
          c={c}
          className="order-4"
          tabs={[
            { id: "css", label: "CSS", code: css },
            { id: "tw", label: "Tailwind", code: tail },
          ]}
        />
      </div>
      <div className="panel order-3 space-y-4 lg:col-start-2 lg:row-start-1 lg:sticky lg:top-20 lg:self-start">
        <LayerBar count={layers.length} active={i} setActive={setI} onAdd={() => (setLayers([...layers, { ...cur }]), setI(layers.length))} onRemove={() => (setLayers(layers.filter((_, j) => j !== i)), setI(Math.max(0, i - 1)))} layerLabel={t.layer} addLabel={t.addLayer} removeLabel={c.remove} />
        <Sl label={t.offsetX} v={cur.x} set={(x) => upd({ x })} min={-100} max={100} unit="px" />
        <Sl label={t.offsetY} v={cur.y} set={(y) => upd({ y })} min={-100} max={100} unit="px" />
        <Sl label={t.blur} v={cur.blur} set={(blur) => upd({ blur })} min={0} max={150} unit="px" />
        <Sl label={t.spread} v={cur.spread} set={(spread) => upd({ spread })} min={-60} max={60} unit="px" />
        <Sl label={t.opacity} v={cur.opacity} set={(opacity) => upd({ opacity })} min={0} max={1} step={0.01} />
        <div className="flex items-end gap-3">
          <ColorField label={t.color} value={cur.color} onChange={(color) => upd({ color })} className="min-w-0 flex-1" />
        </div>
        <Check label={t.inset} v={cur.inset} set={(inset) => upd({ inset })} />
        <MoreOptions c={c}>
          <ColorField label={t.boxColor} value={box} onChange={setBox} className="w-full" />
          <ColorField label={t.background} value={bg} onChange={setBg} className="w-full" />
          <Sl label={t.radius} v={radius} set={setRadius} min={0} max={120} unit="px" className="w-full" />
        </MoreOptions>
      </div>
    </div>
  );
}
