"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Check, Controls, Panel, Segmented, type ToolProps } from "./kit";
import { CodeTabs, SwatchRow } from "./_design/w2";
import { ColorField } from "./_design/ui";
import { Sl } from "./_design/a-ui";
import { wavePath } from "./_web-dev-3/data";

const W = 1440;
const PALETTES = [
  ["#f97316", "#fb923c"],
  ["#2563eb", "#60a5fa"],
  ["#0f766e", "#5eead4"],
  ["#7c3aed", "#c4b5fd"],
  ["#0f172a", "#64748b"],
  ["#db2777", "#f9a8d4"],
];

/** Blend two hex colours. */
function mix(a: string, b: string, k: number) {
  const p = (h: string) => {
    const x = h.replace("#", "");
    const v = x.length === 3 ? x.split("").map((ch) => ch + ch).join("") : x.padEnd(6, "0");
    return [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16) || 0);
  };
  const A = p(a), B = p(b);
  return "#" + A.map((x, i) => Math.round(x + (B[i] - x) * k).toString(16).padStart(2, "0")).join("");
}

export default function SvgWaveGenerator({ t, c }: ToolProps) {
  const [height, setHeight] = useState(320);
  const [amp, setAmp] = useState(50);
  const [points, setPoints] = useState(5);
  const [layers, setLayers] = useState(3);
  const [style, setStyle] = useState<"smooth" | "peaks" | "steps">("smooth");
  const [pos, setPos] = useState<"bottom" | "top">("bottom");
  const [c1, setC1] = useState(PALETTES[0][0]);
  const [c2, setC2] = useState(PALETTES[0][1]);
  const [fade, setFade] = useState(true);
  const [flipX, setFlipX] = useState(false);
  const [seed, setSeed] = useState(11);
  const [bg, setBg] = useState("#ffffff");

  const svg = useMemo(() => {
    const paths: string[] = [];
    for (let i = 0; i < layers; i++) {
      const k = layers > 1 ? i / (layers - 1) : 1;
      // Back layers sit higher (further from the edge) so every layer stays visible.
      const base = pos === "bottom" ? height * (0.3 + 0.45 * k) : height * (0.7 - 0.45 * k);
      const d = wavePath({ w: W, h: height, base, amp: (amp / 100) * height * 0.3, points, seed: seed * 31 + i * 7, style, bottom: pos === "bottom" });
      const color = mix(c2, c1, k);
      const op = fade && layers > 1 ? +(0.35 + 0.65 * k).toFixed(2) : 1;
      paths.push(`  <path d="${d}" fill="${color}"${op < 1 ? ` fill-opacity="${op}"` : ""}/>`);
    }
    const flip = flipX ? ` transform="translate(${W} 0) scale(-1 1)"` : "";
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${height}" preserveAspectRatio="none" width="100%" height="${height}">\n${flip ? `<g${flip}>\n` : ""}${paths.join("\n")}\n${flip ? "</g>\n" : ""}</svg>`;
  }, [height, amp, points, layers, style, pos, c1, c2, fade, flipX, seed]);

  const dataUri = `url("data:image/svg+xml,${encodeURIComponent(svg.replace(/\n\s*/g, ""))}")`;
  const css = `.wave-section {\n  position: relative;\n  padding-${pos}: ${height}px;\n  background-image: ${dataUri};\n  background-repeat: no-repeat;\n  background-position: ${pos} center;\n  background-size: 100% ${height}px;\n}`;

  return (
    <div className="space-y-4">
      <Controls>
        <Segmented label={t.position} showLabel value={pos} onChange={setPos} options={[{ value: "bottom", label: t.bottom }, { value: "top", label: t.top }]} />
        <Segmented
          label={t.style}
          showLabel
          value={style}
          onChange={setStyle}
          options={[
            { value: "smooth", label: t.smooth },
            { value: "peaks", label: t.peaks },
            { value: "steps", label: t.steps },
          ]}
        />
        <Button type="button" variant="primary" size="sm" onClick={() => setSeed((s) => s + 1)}>
          {t.randomize}
        </Button>
      </Controls>
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="min-w-0 overflow-hidden rounded-2xl border border-border" style={{ background: bg }}>
          <div className={pos === "bottom" ? "flex h-full min-h-72 flex-col justify-end" : "flex h-full min-h-72 flex-col"}>
            <div className="w-full" style={{ height: Math.min(height, 420) }} dangerouslySetInnerHTML={{ __html: svg.replace(`height="${height}"`, 'height="100%"') }} />
          </div>
        </div>
        <Panel className="min-w-0 space-y-4">
          <Sl label={t.height} v={height} set={setHeight} min={60} max={600} step={10} unit="px" />
          <Sl label={t.amplitude} v={amp} set={setAmp} min={0} max={100} unit="%" />
          <Sl label={t.complexity} v={points} set={setPoints} min={2} max={20} />
          <Sl label={t.layers} v={layers} set={setLayers} min={1} max={6} />
          <SwatchRow
            label={t.palette}
            colors={PALETTES.map((p) => p[0])}
            value={c1}
            onPick={(col) => {
              const p = PALETTES.find((x) => x[0] === col);
              if (p) (setC1(p[0]), setC2(p[1]));
            }}
          />
          <ColorField label={t.frontColor} value={c1} onChange={setC1} />
          <ColorField label={t.backColor} value={c2} onChange={setC2} />
          <ColorField label={t.background} value={bg} onChange={setBg} />
          <Check label={t.fade} v={fade} set={setFade} />
          <Check label={t.flip} v={flipX} set={setFlipX} />
        </Panel>
      </div>
      <CodeTabs
        c={c}
        tabs={[
          { id: "svg", label: "SVG", code: svg, filename: "wave.svg" },
          { id: "css", label: "CSS", code: css, filename: "wave.css" },
          { id: "uri", label: t.dataUri, code: dataUri },
        ]}
      />
    </div>
  );
}
