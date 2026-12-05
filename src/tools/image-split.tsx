"use client";
import { useEffect, useState } from "react";
import { Download } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Controls, ErrorText, Segmented, baseName, download, type ToolProps } from "./kit";
import { EXT, encode, makeCanvas, sameType, zipBlobs } from "./_image/img";
import { useObjectUrl } from "./_image/hooks";
import { FormatPicker, ImageSlot, Stage, useSingleImage } from "./_image/ui";

type Tile = { r: number; c: number; blob: Blob; url: string; w: number; h: number };

const PRESETS: Record<string, [number, number]> = { "3x1": [1, 3], "3x3": [3, 3], "2x2": [2, 2], "1x2": [2, 1], "4x4": [4, 4] };

export default function ImageSplit({ t, c }: ToolProps) {
  const img = useSingleImage();
  const url = useObjectUrl(img.loaded?.file);
  const [mode, setMode] = useState<"grid" | "size">("grid");
  const [rows, setRows] = useState<number | null>(3);
  const [cols, setCols] = useState<number | null>(3);
  const [tw, setTw] = useState<number | null>(512);
  const [th, setTh] = useState<number | null>(512);
  const [type, setType] = useState("keep");
  const [quality, setQuality] = useState(92);
  const [tiles, setTiles] = useState<Tile[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const W = img.loaded?.w ?? 1,
    H = img.loaded?.h ?? 1;

  const R = mode === "grid" ? Math.max(1, rows ?? 1) : Math.max(1, Math.ceil(H / Math.max(1, th ?? H)));
  const C = mode === "grid" ? Math.max(1, cols ?? 1) : Math.max(1, Math.ceil(W / Math.max(1, tw ?? W)));
  // Column / row edges in image pixels.
  const xs = Array.from({ length: C + 1 }, (_, i) => (mode === "grid" ? Math.round((W * i) / C) : Math.min(W, i * (tw ?? W))));
  const ys = Array.from({ length: R + 1 }, (_, i) => (mode === "grid" ? Math.round((H * i) / R) : Math.min(H, i * (th ?? H))));

  useEffect(
    () => () => {
      tiles.forEach((x) => URL.revokeObjectURL(x.url));
    },
    [tiles],
  );
  useEffect(() => setTiles([]), [img.loaded, R, C, mode, tw, th]);

  const tp = img.loaded ? (type === "keep" ? sameType(img.loaded.file) : type) : "image/png";
  const name = (x: Tile) => `${baseName(img.loaded!.file.name)}-r${x.r}-c${x.c}.${EXT[tp]}`;

  const split = async () => {
    if (!img.loaded) return;
    setBusy(true);
    setErr("");
    try {
      const out: Tile[] = [];
      for (let r = 0; r < R; r++)
        for (let cc = 0; cc < C; cc++) {
          const x = xs[cc],
            y = ys[r],
            w = xs[cc + 1] - x,
            h = ys[r + 1] - y;
          if (w < 1 || h < 1) continue;
          const cv = makeCanvas(w, h);
          cv.getContext("2d")!.drawImage(img.loaded.img, x, y, w, h, 0, 0, w, h);
          const blob = await encode(cv, tp, quality / 100);
          out.push({ r: r + 1, c: cc + 1, blob, url: URL.createObjectURL(blob), w, h });
        }
      setTiles(out);
    } catch (e) {
      setErr(e instanceof Error && e.message === "unsupported" ? t.unsupported : c.error);
    }
    setBusy(false);
  };

  return (
    <div className="space-y-4">
      <ImageSlot c={c} t={t} {...img} />
      {img.loaded && (
        <>
          <Controls>
            <Segmented
              label={t.splitBy}
              value={mode}
              onChange={setMode}
              options={[
                { value: "grid", label: t.byGrid },
                { value: "size", label: t.bySize },
              ]}
            />
            {mode === "grid" ? (
              <>
                <Select
                  label={t.preset}
                  value=""
                  placeholder={t.choose}
                  onChange={(v) => {
                    const p = PRESETS[v];
                    if (p) {
                      setRows(p[0]);
                      setCols(p[1]);
                    }
                  }}
                  containerClassName="w-48"
                  options={Object.keys(PRESETS).map((k) => ({ value: k, label: t[`p_${k}`] ?? k }))}
                />
                <NumberField label={t.rows} value={rows} onChange={setRows} min={1} max={30} className="w-32" />
                <NumberField label={t.cols} value={cols} onChange={setCols} min={1} max={30} className="w-32" />
              </>
            ) : (
              <>
                <NumberField label={t.tileW} value={tw} onChange={setTw} min={8} max={W} suffix="px" className="w-36" />
                <NumberField label={t.tileH} value={th} onChange={setTh} min={8} max={H} suffix="px" className="w-36" />
              </>
            )}
            <FormatPicker t={t} type={type} setType={setType} quality={quality} setQuality={setQuality} keep />
          </Controls>
          <Stage>
            <div className="relative inline-block max-w-full" dir="ltr">
              {url && <img src={url} alt="" className="block max-h-[70vh] max-w-full" />}
              <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
                {xs.slice(1, -1).map((x, i) => (
                  <line key={`x${i}`} x1={x} x2={x} y1={0} y2={H} stroke="white" strokeWidth={2} vectorEffect="non-scaling-stroke" strokeDasharray="6 4" />
                ))}
                {ys.slice(1, -1).map((y, i) => (
                  <line key={`y${i}`} y1={y} y2={y} x1={0} x2={W} stroke="white" strokeWidth={2} vectorEffect="non-scaling-stroke" strokeDasharray="6 4" />
                ))}
              </svg>
            </div>
          </Stage>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm text-text-secondary tabular-nums">
              {R} × {C} = {R * C} · {Math.round(W / C)}×{Math.round(H / R)}px
            </span>
            <div className="flex flex-wrap gap-2">
              <Button variant={tiles.length ? "secondary" : "primary"} isLoading={busy} onClick={split}>
                {t.split}
              </Button>
              <Button variant={tiles.length ? "primary" : "secondary"} className="gap-1.5" disabled={!tiles.length} onClick={async () => download(await zipBlobs(tiles.map((x) => ({ name: name(x), blob: x.blob }))), `${baseName(img.loaded!.file.name)}-tiles.zip`)}>
                <Download size={16} aria-hidden="true" />
                {t.downloadZip}
              </Button>
            </div>
          </div>
          <ErrorText msg={err} />
          {tiles.length > 0 && (
            <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.min(C, 6)}, minmax(0, 1fr))` }} dir="ltr">
              {tiles.map((x) => (
                <button key={`${x.r}-${x.c}`} type="button" onClick={() => download(x.blob, name(x))} className="group overflow-hidden rounded-lg border border-border bg-surface-card text-start hover:border-brand-primary" title={c.download}>
                  <img src={x.url} alt="" className="block aspect-square w-full bg-surface-section object-contain" />
                  <span className="block truncate px-1.5 py-0.5 text-[11px] text-text-secondary group-hover:text-brand-primary">
                    {x.r}-{x.c} · {x.w}×{x.h}
                  </span>
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
