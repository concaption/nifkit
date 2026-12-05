"use client";
import { useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Slider } from "@/components/ui/Slider";
import { Plus, Shuffle, Trash2 } from "@/components/icons";
import { Controls, type ToolProps } from "./kit";
import { hex, mix, parseColor, randomColor, rng, rotateHue, type RGB } from "./_design/color";
import { CodeOut, ColorField, Swatch } from "./_design/ui";
import { meshCss, meshSvg, randomMesh, svgUri, type MeshPoint } from "./_design/c-art";
import { ExportBar, SizePicker } from "./_design/c-export";

function harmonyPalette(seed: number): { bg: string; colors: string[] } {
  const r = rng(seed);
  const base = randomColor(r);
  const spread = 25 + r() * 60;
  const colors = [0, 1, 2, 3, 4].map((i) => hex(rotateHue(base, (i - 2) * spread)));
  const white: RGB = { r: 255, g: 255, b: 255, a: 1 };
  const bg = hex(r() > 0.3 ? mix(base, white, 0.7) : mix(base, { r: 10, g: 10, b: 20, a: 1 }, 0.8));
  return { bg, colors };
}

export default function MeshGradientGenerator({ t, c }: ToolProps) {
  const [seed, setSeed] = useState(7);
  const init = harmonyPalette(7);
  const [bg, setBg] = useState(init.bg);
  const [pts, setPts] = useState<MeshPoint[]>(() => randomMesh(7, init.colors, 5));
  const [blur, setBlur] = useState(60);
  const [grainAmt, setGrain] = useState(0.15);
  const [w, setW] = useState(1920);
  const [h, setH] = useState(1080);
  const [active, setActive] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);

  const svg = useMemo(() => meshSvg(w, h, bg, pts, blur, grainAmt), [w, h, bg, pts, blur, grainAmt]);
  const css = meshCss(bg, pts);
  const set = (i: number, p: Partial<MeshPoint>) => setPts((list) => list.map((x, j) => (j === i ? { ...x, ...p } : x)));

  const randomize = () => {
    const s = Math.floor(Math.random() * 1e9);
    const pal = harmonyPalette(s);
    setSeed(s);
    setBg(pal.bg);
    setPts(randomMesh(s, pal.colors, pts.length));
  };
  const move = (e: React.PointerEvent, i: number) => {
    const r = box.current!.getBoundingClientRect();
    set(i, { x: Math.round(Math.min(100, Math.max(0, ((e.clientX - r.left) / r.width) * 100))), y: Math.round(Math.min(100, Math.max(0, ((e.clientY - r.top) / r.height) * 100))) });
  };

  return (
    <div className="space-y-4">
      <Controls>
        <Button variant="secondary" className="gap-1.5" onClick={randomize}>
          <Shuffle size={15} aria-hidden="true" />
          {t.random}
        </Button>
        <ColorField label={t.background} value={bg} onChange={setBg} className="w-60" />
        <div className="w-48"><Slider label={t.blur} value={blur} onChange={setBlur} min={0} max={100} showValue thumbLabel={t.blur} /></div>
        <div className="w-48"><Slider label={t.grain} value={grainAmt} onChange={setGrain} min={0} max={0.6} step={0.01} showValue formatValue={(v) => `${Math.round(v * 100)}%`} thumbLabel={t.grain} /></div>
      </Controls>
      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-2">
          <div ref={box} dir="ltr" className="relative w-full touch-none select-none overflow-hidden rounded-2xl border border-border" style={{ aspectRatio: `${w} / ${h}`, maxHeight: 560 }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={svgUri(svg)} alt={t.previewAlt} className="absolute inset-0 h-full w-full" draggable={false} />
            {pts.map((p, i) => (
              <button
                key={i}
                type="button"
                aria-label={`${t.point} ${i + 1}`}
                className="absolute h-6 w-6 touch:after:absolute touch:after:-inset-2.5 touch:after:rounded-full touch:after:content-[''] -translate-x-1/2 -translate-y-1/2 cursor-grab rounded-full border-2 border-white shadow-elevated outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
                style={{ left: `${p.x}%`, top: `${p.y}%`, background: p.color, scale: active === i ? "1.2" : undefined }}
                onPointerDown={(e) => {
                  (e.target as HTMLElement).setPointerCapture(e.pointerId);
                  setActive(i);
                }}
                onPointerMove={(e) => active === i && move(e, i)}
                onPointerUp={() => setActive(null)}
                onKeyDown={(e) => {
                  const d = e.shiftKey ? 10 : 2;
                  const k: Record<string, [number, number]> = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] };
                  if (k[e.key]) {
                    e.preventDefault();
                    set(i, { x: Math.min(100, Math.max(0, p.x + k[e.key][0])), y: Math.min(100, Math.max(0, p.y + k[e.key][1])) });
                  }
                }}
              />
            ))}
          </div>
          <p className="text-xs text-text-tertiary">{t.dragHint}</p>
        </div>
        <div className="panel space-y-3">
          <h2 className="text-sm font-medium text-text-primary">{t.points}</h2>
          {pts.map((p, i) => (
            <div key={i} className="flex items-center gap-2">
              <Swatch label={`${t.color} ${i + 1}`} value={p.color} onChange={(v) => set(i, { color: v })} />
              <div className="min-w-0 flex-1">
                <Slider value={p.r} onChange={(v) => set(i, { r: v })} min={10} max={100} thumbLabel={`${t.size} ${i + 1}`} />
              </div>
              <IconButton label={c.remove} variant="danger" size="sm" disabled={pts.length < 2} onClick={() => setPts(pts.filter((_, j) => j !== i))}>
                <Trash2 size={14} />
              </IconButton>
            </div>
          ))}
          <Button
            variant="secondary"
            className="w-full gap-1.5"
            disabled={pts.length >= 10}
            onClick={() => {
              const r = rng(seed + pts.length);
              setPts([...pts, { x: Math.round(r() * 100), y: Math.round(r() * 100), r: 50, color: hex(parseColor(pts[pts.length - 1]?.color ?? "#888") ? rotateHue(parseColor(pts[pts.length - 1].color)!, 40) : randomColor()) }]);
            }}
          >
            <Plus size={15} aria-hidden="true" />
            {t.addPoint}
          </Button>
        </div>
      </div>
      <Controls>
        <SizePicker t={t} w={w} h={h} setW={setW} setH={setH} />
        <div className="basis-full border-t border-border pt-4">
          <ExportBar svg={svg} w={w} h={h} name="mesh-gradient" c={c} t={t} />
        </div>
      </Controls>
      <CodeOut code={css} c={c} label={t.css} />
    </div>
  );
}
