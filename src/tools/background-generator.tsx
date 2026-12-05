"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Plus, Shuffle, Trash2 } from "@/components/icons";
import { Controls, type ToolProps } from "./kit";
import { hex, mix, randomColor, rng, rotateHue } from "./_design/color";
import { ColorField, Swatch } from "./_design/ui";
import { PATTERNS, blobsSvg, gradientSvg, meshSvg, patternSvg, randomMesh, svgUri, wavesSvg, wrap, grain, esc, type PatternKind } from "./_design/c-art";
import { ExportBar, SizePicker } from "./_design/c-export";

type Style = "gradient" | "mesh" | "blobs" | "waves" | "pattern" | "noise";
const STYLES: Style[] = ["mesh", "gradient", "blobs", "waves", "pattern", "noise"];

function palette(seed: number) {
  const r = rng(seed);
  const base = randomColor(r);
  const step = 20 + r() * 50;
  const dark = r() > 0.6;
  return {
    bg: hex(dark ? mix(base, { r: 8, g: 8, b: 16, a: 1 }, 0.85) : mix(base, { r: 255, g: 255, b: 255, a: 1 }, 0.75)),
    colors: [0, 1, 2, 3].map((i) => hex(rotateHue(base, i * step))),
  };
}

export default function BackgroundGenerator({ t, c }: ToolProps) {
  const [style, setStyle] = useState<Style>("mesh");
  const [seed, setSeed] = useState(42);
  const p0 = palette(42);
  const [bg, setBg] = useState(p0.bg);
  const [colors, setColors] = useState<string[]>(p0.colors);
  const [w, setW] = useState(1920);
  const [h, setH] = useState(1080);
  const [angle, setAngle] = useState(135);
  const [blur, setBlur] = useState(55);
  const [grainAmt, setGrain] = useState(0.12);
  const [count, setCount] = useState(5);
  const [amp, setAmp] = useState(50);
  const [pattern, setPattern] = useState<PatternKind>("dots");
  const [pSize, setPSize] = useState(32);

  const svg = useMemo(() => {
    switch (style) {
      case "gradient":
        return gradientSvg(w, h, colors, angle, grainAmt);
      case "mesh":
        return meshSvg(w, h, bg, randomMesh(seed, colors, count), blur, grainAmt);
      case "blobs":
        return blobsSvg(w, h, bg, colors, seed, count, blur, grainAmt);
      case "waves":
        return wavesSvg(w, h, bg, colors, seed, count, amp, grainAmt);
      case "pattern":
        return patternSvg(w, h, pattern, pSize, Math.max(1, pSize / 12), colors[0] ?? "#000", bg, angle % 180, 0.8);
      case "noise": {
        const g = grain(w, h, Math.max(0.05, grainAmt * 2));
        return wrap(
          w,
          h,
          `<linearGradient id="nb" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${esc(bg)}"/><stop offset="1" stop-color="${esc(colors[0] ?? bg)}"/></linearGradient>${g.defs}`,
          `<rect width="${w}" height="${h}" fill="url(#nb)"/>${g.body}`,
        );
      }
    }
  }, [style, w, h, bg, colors, angle, blur, grainAmt, count, amp, pattern, pSize, seed]);

  const randomize = () => {
    const s = Math.floor(Math.random() * 1e9);
    const p = palette(s);
    setSeed(s);
    setBg(p.bg);
    setColors(p.colors.slice(0, Math.max(2, colors.length)));
  };

  return (
    <div className="space-y-4">
      <Controls>
        <Select label={t.style} value={style} onChange={(v) => setStyle(v as Style)} containerClassName="w-48" options={STYLES.map((s) => ({ value: s, label: t[s] }))} />
        <Button variant="secondary" className="gap-1.5" onClick={randomize}>
          <Shuffle size={15} aria-hidden="true" />
          {t.random}
        </Button>
        <Button variant="secondary" onClick={() => setSeed(seed + 1)}>
          {t.reshuffle}
        </Button>
        {style !== "gradient" && <ColorField label={t.background} value={bg} onChange={setBg} className="w-56" />}
        <div className="basis-full space-y-2 border-t border-border pt-4">
          <span className="label">{t.colors}</span>
          <div className="flex flex-wrap items-center gap-2">
            {colors.map((col, i) => (
              <div key={i} className="flex items-center gap-1">
                <Swatch label={`${t.color} ${i + 1}`} value={col} onChange={(v) => setColors(colors.map((x, j) => (j === i ? v : x)))} />
                <IconButton label={c.remove} size="sm" variant="danger" disabled={colors.length < 2} onClick={() => setColors(colors.filter((_, j) => j !== i))}>
                  <Trash2 size={14} />
                </IconButton>
              </div>
            ))}
            <IconButton label={t.addColor} variant="secondary" disabled={colors.length >= 8} onClick={() => setColors([...colors, hex(randomColor())])}>
              <Plus size={16} />
            </IconButton>
          </div>
        </div>
        <div className="flex basis-full flex-wrap items-end gap-4 border-t border-border pt-4">
          {(style === "gradient" || style === "pattern") && (
            <div className="w-48">
              <Slider label={t.angle} value={angle} onChange={setAngle} min={0} max={360} showValue formatValue={(v) => `${v}°`} thumbLabel={t.angle} />
            </div>
          )}
          {(style === "mesh" || style === "blobs") && (
            <div className="w-48">
              <Slider label={t.blur} value={blur} onChange={setBlur} min={0} max={100} showValue thumbLabel={t.blur} />
            </div>
          )}
          {(style === "mesh" || style === "blobs" || style === "waves") && (
            <div className="w-48">
              <Slider label={style === "waves" ? t.layers : t.shapes} value={count} onChange={setCount} min={2} max={10} showValue thumbLabel={t.shapes} />
            </div>
          )}
          {style === "waves" && (
            <div className="w-48">
              <Slider label={t.amplitude} value={amp} onChange={setAmp} min={0} max={100} showValue thumbLabel={t.amplitude} />
            </div>
          )}
          {style === "pattern" && (
            <>
              <Select label={t.pattern} value={pattern} onChange={(v) => setPattern(v as PatternKind)} containerClassName="w-44" options={PATTERNS.map((p) => ({ value: p, label: t["p_" + p] }))} />
              <div className="w-48">
                <Slider label={t.patternSize} value={pSize} onChange={setPSize} min={8} max={160} showValue formatValue={(v) => `${v}px`} thumbLabel={t.patternSize} />
              </div>
            </>
          )}
          {style !== "pattern" && (
            <div className="w-48">
              <Slider label={t.grain} value={grainAmt} onChange={setGrain} min={0} max={0.5} step={0.01} showValue formatValue={(v) => `${Math.round(v * 100)}%`} thumbLabel={t.grain} />
            </div>
          )}
        </div>
      </Controls>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={svgUri(svg)} alt={t.previewAlt} className="w-full rounded-2xl border border-border" style={{ aspectRatio: `${w} / ${h}`, maxHeight: 600, objectFit: "contain" }} />
      <Controls>
        <SizePicker t={t} w={w} h={h} setW={setW} setH={setH} />
        <div className="basis-full border-t border-border pt-4">
          <ExportBar svg={svg} w={w} h={h} name={`background-${style}`} c={c} t={t} jpgBg={bg} />
        </div>
      </Controls>
    </div>
  );
}
