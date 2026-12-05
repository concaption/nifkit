"use client";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Shuffle } from "@/components/icons";
import { Check, Controls, type ToolProps } from "./kit";
import { ColorField } from "./_design/ui";
import { CodeTabs } from "./_design/w2";
import { rng } from "./_design/color";
import { Sl } from "./_design/a-ui";

function shape(seed: number, spread: number) {
  const r = rng(seed);
  const v = () => Math.round(50 - spread / 2 + r() * spread);
  const [a, b, c, d] = [v(), v(), v(), v()];
  // Opposite pairs sum to 100 so the outline stays closed and organic.
  return `${a}% ${100 - a}% ${b}% ${100 - b}% / ${c}% ${d}% ${100 - d}% ${100 - c}%`;
}

export default function CssBlobGenerator({ t, c }: ToolProps) {
  const [seed, setSeed] = useState(7);
  const [spread, setSpread] = useState(50);
  const [size, setSize] = useState(280);
  const [c1, setC1] = useState("#8b5cf6");
  const [c2, setC2] = useState("#ec4899");
  const [grad, setGrad] = useState(true);
  const [animate, setAnimate] = useState(true);
  const [duration, setDuration] = useState(8);
  const r1 = shape(seed, spread);
  const r2 = shape(seed + 101, spread);
  const r3 = shape(seed + 202, spread);
  const bg = grad ? `linear-gradient(135deg, ${c1}, ${c2})` : c1;
  let css = `.blob {\n  width: ${size}px;\n  aspect-ratio: 1;\n  background: ${bg};\n  border-radius: ${r1};${animate ? `\n  animation: blob-morph ${duration}s ease-in-out infinite;` : ""}\n}`;
  if (animate) css += `\n\n@keyframes blob-morph {\n  0%, 100% { border-radius: ${r1}; }\n  33% { border-radius: ${r2}; }\n  66% { border-radius: ${r3}; }\n}\n\n@media (prefers-reduced-motion: reduce) {\n  .blob { animation: none; }\n}`;
  const svgish = `<div class="blob"></div>`;
  return (
    <div className="space-y-4">
      <Controls>
        <Button type="button" variant="primary" className="gap-1.5" onClick={() => setSeed(Math.floor(Math.random() * 1e6))}>
          <Shuffle size={15} aria-hidden="true" />
          {t.randomize}
        </Button>
        <Sl label={t.complexity} v={spread} set={setSpread} min={0} max={80} className="min-w-48 flex-1" />
        <Sl label={t.size} v={size} set={setSize} min={80} max={420} unit="px" className="min-w-48 flex-1" />
      </Controls>
      <style>{css.replace(/\.blob\b/g, ".cbx-blob").replace(/blob-morph/g, "cbx-morph")}</style>
      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="flex min-h-96 items-center justify-center overflow-hidden rounded-2xl border border-border bg-surface-section p-6">
          <div className="cbx-blob" style={{ maxWidth: "100%" }} />
        </div>
        <div className="panel space-y-4">
          <ColorField label={t.color} value={c1} onChange={setC1} />
          <Check label={t.gradient} v={grad} set={setGrad} />
          {grad && <ColorField label={t.color2} value={c2} onChange={setC2} />}
          <Check label={t.animate} v={animate} set={setAnimate} />
          {animate && <Sl label={t.duration} v={duration} set={setDuration} min={2} max={30} unit="s" />}
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <CodeTabs c={c} tabs={[{ id: "css", label: "CSS", code: css, filename: "blob.css" }, { id: "html", label: "HTML", code: svgish }]} />
      </div>
    </div>
  );
}
