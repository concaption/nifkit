"use client";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Slider } from "@/components/ui/Slider";
import { ArrowLeftRight, Shuffle } from "@/components/icons";
import { Check, Controls, type ToolProps } from "./kit";
import { hex, randomColor, readableOn, parseColor } from "./_design/color";
import { CodeTabs } from "./_design/w2";
import { ColorField } from "./_design/ui";
import { PATTERNS, cssSvgUri, patternSvg, svgUri, tile, tileSvg, type PatternKind } from "./_design/c-art";
import { ExportBar, SizePicker } from "./_design/c-export";
import { cn } from "@/lib/utils";

export default function PatternGenerator({ t, c }: ToolProps) {
  const [kind, setKind] = useState<PatternKind>("dots");
  const [fg, setFg] = useState("#6366f1");
  const [bg, setBg] = useState("#eef2ff");
  const [transparent, setTransparent] = useState(false);
  const [size, setSize] = useState(24);
  const [thick, setThick] = useState(2);
  const [rotate, setRotate] = useState(0);
  const [opacity, setOpacity] = useState(1);
  const [w, setW] = useState(1920);
  const [h, setH] = useState(1080);
  const bgc = transparent ? null : bg;

  const svg = useMemo(() => patternSvg(w, h, kind, size, thick, fg, bgc, rotate, opacity), [w, h, kind, size, thick, fg, bgc, rotate, opacity]);
  const tileStr = tileSvg(kind, size, thick, fg, null, opacity);
  const tl = tile(kind, size, thick, fg);
  const css = `.pattern {\n${bgc ? `  background-color: ${bgc};\n` : ""}  background-image: ${cssSvgUri(tileStr)};\n  background-size: ${tl.w}px ${tl.h}px;\n}${rotate ? `\n\n/* CSS backgrounds cannot rotate a tile; use the SVG or PNG export for rotated patterns. */` : ""}`;

  return (
    <div className="space-y-4">
      <div className="panel">
        <h2 className="mb-2 text-sm font-medium text-text-primary">{t.pattern}</h2>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5 lg:grid-cols-7">
          {PATTERNS.map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={kind === p}
              onClick={() => setKind(p)}
              className={cn("overflow-hidden rounded-xl border bg-surface-card text-start transition-colors", kind === p ? "border-brand-primary ring-2 ring-brand-primary/30" : "border-border hover:border-border-hover")}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={svgUri(patternSvg(120, 64, p, 16, 2, fg, bg, 0))} alt="" className="h-14 w-full" />
              <span className="block px-2 py-1 text-[12px] text-text-secondary">{t[p]}</span>
            </button>
          ))}
        </div>
      </div>
      <Controls>
        <ColorField label={t.foreground} value={fg} onChange={setFg} className="w-56" />
        <ColorField label={t.background} value={bg} onChange={setBg} className="w-56" />
        <Button variant="secondary" className="gap-1.5" onClick={() => (setFg(bg), setBg(fg))}>
          <ArrowLeftRight size={15} aria-hidden="true" />
          {t.swap}
        </Button>
        <Button
          variant="secondary"
          className="gap-1.5"
          onClick={() => {
            const a = randomColor();
            setFg(hex(a));
            setBg(readableOn(a) === "#000000" ? hex({ ...a, r: Math.min(255, a.r + 160), g: Math.min(255, a.g + 160), b: Math.min(255, a.b + 160) }) : "#111827");
            setKind(PATTERNS[Math.floor(Math.random() * PATTERNS.length)]);
          }}
        >
          <Shuffle size={15} aria-hidden="true" />
          {t.random}
        </Button>
        <Check label={t.transparent} v={transparent} set={setTransparent} />
        <div className="flex basis-full flex-wrap items-end gap-4 border-t border-border pt-4">
        <div className="min-w-44 flex-1"><Slider label={t.scale} value={size} onChange={setSize} min={6} max={120} showValue formatValue={(v) => `${v}px`} thumbLabel={t.scale} /></div>
        <div className="min-w-44 flex-1"><Slider label={t.thickness} value={thick} onChange={setThick} min={0.5} max={16} step={0.5} showValue thumbLabel={t.thickness} /></div>
        <div className="min-w-44 flex-1"><Slider label={t.rotation} value={rotate} onChange={setRotate} min={0} max={180} showValue formatValue={(v) => `${v}°`} thumbLabel={t.rotation} /></div>
        <div className="min-w-44 flex-1"><Slider label={t.opacity} value={opacity} onChange={setOpacity} min={0.05} max={1} step={0.05} showValue formatValue={(v) => `${Math.round(v * 100)}%`} thumbLabel={t.opacity} /></div>
        </div>
      </Controls>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={svgUri(svg)} alt={t.previewAlt} className="w-full rounded-2xl border border-border" style={{ aspectRatio: `${w} / ${h}`, maxHeight: 560, objectFit: "cover", background: transparent ? "repeating-conic-gradient(#e5e5e5 0 25%, #fff 0 50%) 0 0 / 16px 16px" : undefined }} />
      <Controls>
        <SizePicker t={t} w={w} h={h} setW={setW} setH={setH} />
        <div className="basis-full border-t border-border pt-4">
          <ExportBar svg={svg} w={w} h={h} name={`pattern-${kind}`} c={c} t={t} jpgBg={parseColor(bg) ? bg : "#ffffff"} />
        </div>
      </Controls>
      <div className="grid gap-4 lg:grid-cols-2">
        <CodeTabs c={c} tabs={[{ id: "css", label: t.css, code: css, filename: "pattern.css" }, { id: "tile", label: t.tile, code: tileStr, filename: `pattern-${kind}-tile.svg` }]} />
      </div>
    </div>
  );
}
