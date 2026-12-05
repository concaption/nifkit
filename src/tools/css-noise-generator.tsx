"use client";
import { useState } from "react";
import { Select } from "@/components/ui/Select";
import { Check, Controls, DownloadButton, Segmented, formatBytes, type ToolProps } from "./kit";
import { CodeOut, ColorField } from "./_design/ui";
import { Sl } from "./_design/a-ui";

export function noiseSvg(o: { freq: number; octaves: number; type: string; size: number; mono: boolean; seed: number; alpha: number }) {
  const cm = o.mono ? `<feColorMatrix type="saturate" values="0"/>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${o.size}" height="${o.size}"><filter id="n"><feTurbulence type="${o.type}" baseFrequency="${o.freq}" numOctaves="${o.octaves}" seed="${o.seed}" stitchTiles="stitch"/>${cm}</filter><rect width="100%" height="100%" filter="url(#n)" opacity="${o.alpha}"/></svg>`;
}
export const svgUrl = (svg: string) => `url("data:image/svg+xml,${encodeURIComponent(svg).replace(/%20/g, " ").replace(/%3D/g, "=").replace(/%3A/g, ":").replace(/%2F/g, "/").replace(/%22/g, "'")}")`;

export default function CssNoiseGenerator({ t, c }: ToolProps) {
  const [freq, setFreq] = useState(0.8);
  const [octaves, setOctaves] = useState(4);
  const [type, setType] = useState<"fractalNoise" | "turbulence">("fractalNoise");
  const [size, setSize] = useState(200);
  const [alpha, setAlpha] = useState(0.35);
  const [mono, setMono] = useState(true);
  const [seed, setSeed] = useState(2);
  const [blend, setBlend] = useState("overlay");
  const [base, setBase] = useState("#6366f1");
  const [base2, setBase2] = useState("#ec4899");
  const [grad, setGrad] = useState(true);
  const svg = noiseSvg({ freq, octaves, type, size, mono, seed, alpha });
  const url = svgUrl(svg.replace(/"/g, "'"));
  const under = grad ? `linear-gradient(135deg, ${base}, ${base2})` : base;
  const css = `.grain {\n  position: relative;\n  background: ${under};\n  isolation: isolate;\n}\n.grain::after {\n  content: "";\n  position: absolute;\n  inset: 0;\n  pointer-events: none;\n  background-image: ${url};\n  background-size: ${size}px;\n  mix-blend-mode: ${blend};\n}`;
  const bgOnly = `background-image: ${url}, ${under};`;
  return (
    <div className="space-y-4">
      <Controls>
        <div>
          <span className="label">{t.type}</span>
          <Segmented label={t.type} value={type} onChange={setType} options={[{ value: "fractalNoise", label: t.fractal }, { value: "turbulence", label: t.turbulence }]} />
        </div>
        <Select label={t.blend} value={blend} onChange={setBlend} containerClassName="w-40" options={["normal", "overlay", "soft-light", "multiply", "screen"].map((v) => ({ value: v, label: v }))} />
        <Check label={t.mono} v={mono} set={setMono} />
      </Controls>
      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="relative min-h-96 overflow-hidden rounded-2xl border border-border" style={{ background: under, isolation: "isolate" }}>
          <div className="pointer-events-none absolute inset-0" style={{ backgroundImage: url, backgroundSize: `${size}px`, mixBlendMode: blend as "overlay" }} />
        </div>
        <div className="panel space-y-4">
          <Sl label={t.frequency} v={freq} set={setFreq} min={0.05} max={2} step={0.01} />
          <Sl label={t.octaves} v={octaves} set={setOctaves} min={1} max={8} />
          <Sl label={t.opacity} v={alpha} set={setAlpha} min={0.02} max={1} step={0.01} />
          <Sl label={t.tile} v={size} set={setSize} min={50} max={500} step={10} unit="px" />
          <Sl label={t.seed} v={seed} set={setSeed} min={0} max={100} />
          <ColorField label={t.color} value={base} onChange={setBase} />
          <Check label={t.gradient} v={grad} set={setGrad} />
          {grad && <ColorField label={t.color2} value={base2} onChange={setBase2} />}
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <CodeOut code={css} c={c} label={t.overlayCss} filename="grain.css" />
        <div className="space-y-4">
          <CodeOut code={bgOnly} c={c} label={t.backgroundCss} />
          <div className="flex flex-wrap items-center gap-3">
            <DownloadButton data={svg} filename="noise.svg" type="image/svg+xml" c={c} label={t.downloadSvg} />
            <span className="text-xs text-text-tertiary">{t.svgSize} {formatBytes(new Blob([svg]).size)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
