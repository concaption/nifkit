"use client";
import { useState } from "react";
import { Check, Controls, Segmented, type ToolProps } from "./kit";
import { ColorField } from "./_design/ui";
import { CodeTabs } from "./_design/w2";
import { fromHex, mixRgb, parseColor, rgba, hex } from "./_design/color";
import { arb, LayerBar, Presets, Sl } from "./_design/a-ui";

type L = { x: number; y: number; blur: number; color: string; opacity: number };
const mk = (x: number, y: number, blur: number, color: string, opacity = 1): L => ({ x, y, blur, color, opacity });

const PRESETS: Record<string, { layers: L[]; text: string; bg: string }> = {
  soft: { layers: [mk(0, 2, 6, "#0f172a", 0.25)], text: "#0f172a", bg: "#f8fafc" },
  neon: { layers: [mk(0, 0, 4, "#ffffff", 1), mk(0, 0, 10, "#22d3ee", 1), mk(0, 0, 20, "#22d3ee", 1), mk(0, 0, 40, "#0891b2", 1)], text: "#ecfeff", bg: "#0b1120" },
  brutal: { layers: [mk(5, 5, 0, "#000000", 1)], text: "#facc15", bg: "#ffffff" },
  outline: { layers: [mk(-2, -2, 0, "#111827"), mk(2, -2, 0, "#111827"), mk(-2, 2, 0, "#111827"), mk(2, 2, 0, "#111827")], text: "#ffffff", bg: "#fde68a" },
  retro: { layers: [mk(3, 3, 0, "#f472b6"), mk(6, 6, 0, "#38bdf8")], text: "#1e293b", bg: "#fef3c7" },
  emboss: { layers: [mk(-1, -1, 0, "#ffffff", 0.8), mk(1, 1, 0, "#000000", 0.25)], text: "#cbd5e1", bg: "#cbd5e1" },
  fire: { layers: [mk(0, 0, 4, "#fef08a"), mk(0, -5, 10, "#f97316"), mk(0, -10, 20, "#dc2626", 0.8)], text: "#fff7ed", bg: "#1c1917" },
};

const layerCss = (l: L) => `${l.x}px ${l.y}px ${l.blur}px ${rgba(parseColor(l.color) ?? fromHex("#000"), l.opacity)}`;

export default function TextShadowGenerator({ t, c }: ToolProps) {
  const [mode, setMode] = useState<"layers" | "extrude">("layers");
  const [layers, setLayers] = useState<L[]>(PRESETS.retro.layers);
  const [i, setI] = useState(0);
  const [text, setText] = useState("Shadow");
  const [size, setSize] = useState(88);
  const [weight, setWeight] = useState(800);
  const [fg, setFg] = useState(PRESETS.retro.text);
  const [bg, setBg] = useState(PRESETS.retro.bg);
  // extrude
  const [depth, setDepth] = useState(12);
  const [angle, setAngle] = useState(45);
  const [ex1, setEx1] = useState("#7c3aed");
  const [ex2, setEx2] = useState("#1e1b4b");
  const [fade, setFade] = useState(true);
  const [castBlur, setCastBlur] = useState(12);

  const cur = layers[Math.min(i, layers.length - 1)];
  const upd = (p: Partial<L>) => setLayers(layers.map((l, j) => (j === i ? { ...l, ...p } : l)));

  let parts: string[];
  if (mode === "layers") parts = layers.map(layerCss);
  else {
    const a = (angle * Math.PI) / 180, dx = Math.cos(a), dy = Math.sin(a);
    const c1 = parseColor(ex1) ?? fromHex("#000"), c2 = parseColor(ex2) ?? fromHex("#000");
    parts = Array.from({ length: depth }, (_, k) => {
      const col = fade ? mixRgb(c1, c2, depth > 1 ? k / (depth - 1) : 0) : c1;
      return `${+(dx * (k + 1)).toFixed(2)}px ${+(dy * (k + 1)).toFixed(2)}px 0 ${hex(col)}`;
    });
    if (castBlur > 0) parts.push(`${+(dx * (depth + 2)).toFixed(2)}px ${+(dy * (depth + 2)).toFixed(2)}px ${castBlur}px rgb(0 0 0 / 0.35)`);
  }
  const value = parts.join(", ");
  const css = `color: ${fg};\ntext-shadow:\n    ${parts.join(",\n    ")};`;
  return (
    <div className="space-y-4">
      <Controls>
        <Segmented label={t.mode} value={mode} onChange={setMode} options={[{ value: "layers", label: t.layers }, { value: "extrude", label: t.extrude }]} />
        {mode === "layers" && (
          <Presets
            label={t.presets}
            items={Object.keys(PRESETS).map((k) => ({ name: t[k] ?? k, v: k }))}
            onPick={(k) => {
              const p = PRESETS[k];
              setLayers(p.layers);
              setFg(p.text);
              setBg(p.bg);
              setI(0);
            }}
          />
        )}
      </Controls>
      <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
        <div className="flex min-h-80 items-center justify-center overflow-hidden rounded-2xl border border-border p-8" style={{ background: bg }}>
          <p dir="auto" className="break-words text-center leading-tight" style={{ fontSize: size, fontWeight: weight, color: fg, textShadow: value, maxWidth: "100%" }}>
            {text}
          </p>
        </div>
        <div className="panel space-y-4">
          {mode === "layers" ? (
            <>
              <LayerBar count={layers.length} active={i} setActive={setI} onAdd={() => (setLayers([...layers, { ...cur }]), setI(layers.length))} onRemove={() => (setLayers(layers.filter((_, j) => j !== i)), setI(Math.max(0, i - 1)))} layerLabel={t.layer} addLabel={t.addLayer} removeLabel={c.remove} />
              <Sl label={t.offsetX} v={cur.x} set={(x) => upd({ x })} min={-50} max={50} unit="px" />
              <Sl label={t.offsetY} v={cur.y} set={(y) => upd({ y })} min={-50} max={50} unit="px" />
              <Sl label={t.blur} v={cur.blur} set={(blur) => upd({ blur })} min={0} max={80} unit="px" />
              <Sl label={t.opacity} v={cur.opacity} set={(opacity) => upd({ opacity })} min={0} max={1} step={0.01} />
              <ColorField label={t.shadowColor} value={cur.color} onChange={(color) => upd({ color })} />
            </>
          ) : (
            <>
              <Sl label={t.depth} v={depth} set={setDepth} min={1} max={60} unit="px" />
              <Sl label={t.angle} v={angle} set={setAngle} min={0} max={360} unit="°" />
              <ColorField label={t.startColor} value={ex1} onChange={setEx1} />
              <Check label={t.fade} v={fade} set={setFade} />
              {fade && <ColorField label={t.endColor} value={ex2} onChange={setEx2} />}
              <Sl label={t.castShadow} v={castBlur} set={setCastBlur} min={0} max={40} unit="px" />
            </>
          )}
        </div>
      </div>
      <Controls>
        <div className="min-w-48 flex-1">
          <label className="label" htmlFor="ts-text">
            {t.text}
          </label>
          <input id="ts-text" className="field" dir="auto" value={text} onChange={(e) => setText(e.target.value)} />
        </div>
        <Sl label={t.fontSize} v={size} set={setSize} min={16} max={200} unit="px" className="min-w-40 flex-1" />
        <Sl label={t.fontWeight} v={weight} set={setWeight} min={100} max={900} step={100} className="min-w-40 flex-1" />
        <ColorField label={t.textColor} value={fg} onChange={setFg} className="w-52" />
        <ColorField label={t.background} value={bg} onChange={setBg} className="w-52" />
      </Controls>
      <div className="grid gap-4 lg:grid-cols-2">
        <CodeTabs c={c} tabs={[{ id: "css", label: "CSS", code: css }, { id: "tw", label: "Tailwind", code: arb("text-shadow", value) }]} />
      </div>
    </div>
  );
}
