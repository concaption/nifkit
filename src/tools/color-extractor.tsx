"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Slider } from "@/components/ui/Slider";
import { MousePointerClick as Pipette } from "@/components/icons";
import { CopyButton, FileDrop, Segmented, formatBytes, fmt, type ToolProps } from "./kit";
import { dominantColors, hex, rgbToHsl, type RGB } from "./_design/color";
import { ColorChip, fileBitmap, imageData } from "./_design/ui";
import { samplePhoto } from "./_design/sample";

type Fmt = "hex" | "rgb" | "hsl";
const show = (c: RGB, f: Fmt) => {
  if (f === "hex") return hex({ ...c, a: 1 });
  if (f === "rgb") return `rgb(${c.r} ${c.g} ${c.b})`;
  const h = rgbToHsl(c);
  return `hsl(${h.h} ${h.s}% ${h.l}%)`;
};

export default function ColorExtractor({ t, c }: ToolProps) {
  const [file, setFile] = useState<File | null>(null);
  const [k, setK] = useState(6);
  const [f, setF] = useState<Fmt>("hex");
  const [cols, setCols] = useState<{ color: RGB; share: number }[]>([]);
  const [picked, setPicked] = useState<RGB[]>([]);
  const [hover, setHover] = useState<RGB | null>(null);
  const [busy, setBusy] = useState(false);
  const [dims, setDims] = useState("");
  const cv = useRef<HTMLCanvasElement>(null);
  const px = useRef<ImageData | null>(null);

  useEffect(() => {
    if (!file) return;
    let live = true;
    (async () => {
      const bmp = await fileBitmap(file);
      if (!live || !cv.current) return bmp.close();
      const s = Math.min(1, 900 / Math.max(bmp.width, bmp.height));
      const el = cv.current;
      el.width = Math.max(1, Math.round(bmp.width * s));
      el.height = Math.max(1, Math.round(bmp.height * s));
      const ctx = el.getContext("2d", { willReadFrequently: true })!;
      ctx.drawImage(bmp, 0, 0, el.width, el.height);
      px.current = ctx.getImageData(0, 0, el.width, el.height);
      setDims(`${bmp.width} x ${bmp.height}`);
      bmp.close();
    })().catch(() => setDims(""));
    return () => {
      live = false;
    };
  }, [file]);

  useEffect(() => {
    if (!file) return;
    let live = true;
    setBusy(true);
    const id = setTimeout(async () => {
      try {
        const d = await imageData(file, 220);
        if (live) setCols(dominantColors(d.data.data, k));
      } finally {
        if (live) setBusy(false);
      }
    }, 30);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [file, k]);

  const at = (e: React.MouseEvent<HTMLCanvasElement>): RGB | null => {
    const el = cv.current, d = px.current;
    if (!el || !d) return null;
    const r = el.getBoundingClientRect();
    const x = Math.floor(((e.clientX - r.left) / r.width) * el.width), y = Math.floor(((e.clientY - r.top) / r.height) * el.height);
    if (x < 0 || y < 0 || x >= el.width || y >= el.height) return null;
    const i = (y * el.width + x) * 4;
    return { r: d.data[i], g: d.data[i + 1], b: d.data[i + 2], a: 1 };
  };
  const all = cols.map((x) => show(x.color, f)).join("\n");

  return (
    <div className="space-y-4">
      {!file ? (
        <>
          <FileDrop accept="image/*" c={c} hint={t.dropHint} onFiles={(fs) => (setFile(fs[0]), setPicked([]))} sample={async () => [await samplePhoto()]} sampleLabel={t.trySample} />
        </>
      ) : (
        <>
          <div className="panel flex flex-wrap items-end gap-4">
            <div className="min-w-48 flex-1">
              <Slider label={t.count} value={k} onChange={setK} min={2} max={16} showValue thumbLabel={t.count} />
            </div>
            <div>
              <span className="label">{t.format}</span>
              <Segmented<Fmt> label={t.format} value={f} onChange={setF} options={[{ value: "hex", label: "HEX" }, { value: "rgb", label: "RGB" }, { value: "hsl", label: "HSL" }]} />
            </div>
            <Button type="button" variant="secondary" onClick={() => (setFile(null), setCols([]), setPicked([]))}>
              {c.change}
            </Button>
          </div>
          <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
            <div className="min-w-0 space-y-2">
              <div className="relative overflow-hidden rounded-2xl border border-border bg-surface-section">
                <canvas
                  ref={cv}
                  className="block h-auto w-full cursor-crosshair"
                  aria-label={t.pickHint}
                  onMouseMove={(e) => setHover(at(e))}
                  onMouseLeave={() => setHover(null)}
                  onClick={(e) => {
                    const p = at(e);
                    if (p) setPicked((l) => [p, ...l.filter((x) => hex(x) !== hex(p))].slice(0, 12));
                  }}
                />
                {hover && (
                  <div className="pointer-events-none absolute end-2 top-2 flex items-center gap-2 rounded-lg border border-border bg-surface-card px-2 py-1 font-mono text-xs shadow-card" dir="ltr">
                    <span className="h-4 w-4 rounded-sm border border-border" style={{ background: hex(hover) }} />
                    {show(hover, f)}
                  </div>
                )}
              </div>
              <p className="flex items-center gap-1.5 text-xs text-text-tertiary">
                <Pipette size={14} aria-hidden="true" />
                {t.pickHint} {file.name} ({formatBytes(file.size)}{dims ? `, ${dims}` : ""})
              </p>
            </div>
            <div className="space-y-4">
              <div className="panel space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-medium text-text-primary">{busy ? c.processing : fmt(t.dominant, { n: cols.length })}</h2>
                  <CopyButton text={all} c={c} />
                </div>
                <div className="flex h-10 overflow-hidden rounded-xl border border-border">
                  {cols.map((x, i) => (
                    <div key={i} style={{ background: hex(x.color), width: `${x.share * 100}%` }} title={`${Math.round(x.share * 100)}%`} />
                  ))}
                </div>
                {cols.map((x, i) => (
                  <ColorChip key={i} color={show(x.color, f)} c={c} label={`${Math.round(x.share * 100)}%`} />
                ))}
              </div>
              {picked.length > 0 && (
                <div className="panel space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-medium text-text-primary">{t.picked}</h2>
                    <Button type="button" size="sm" variant="ghost" onClick={() => setPicked([])}>
                      {c.clear}
                    </Button>
                  </div>
                  {picked.map((p, i) => (
                    <ColorChip key={i} color={show(p, f)} c={c} />
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
