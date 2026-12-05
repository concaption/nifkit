"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { NumberField } from "@/components/ui/NumberField";
import { Slider } from "@/components/ui/Slider";
import { Shuffle } from "@/components/icons";
import { Check, CopyButton, DownloadButton, PaneHeader, Segmented, formatBytes, fmt, type ToolProps } from "./kit";
import { parseColor } from "./_design/color";
import { CHECKER, ColorField, canvasBlob, useObjectUrl } from "./_design/ui";

type Kind = "grain" | "smooth" | "clouds";

function hash(x: number, y: number, seed: number) {
  let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Tileable fractal value noise in [0,1]. */
function valueNoise(w: number, h: number, cell: number, octaves: number, seed: number) {
  const out = new Float32Array(w * h);
  let amp = 1, total = 0, c = cell;
  for (let o = 0; o < octaves; o++) {
    const px = Math.max(1, Math.round(w / c)), py = Math.max(1, Math.round(h / c));
    const sx = px / w, sy = py / h;
    for (let y = 0; y < h; y++) {
      const fy = y * sy, y0 = Math.floor(fy), ty = fy - y0, vy = ty * ty * (3 - 2 * ty);
      const ya = y0 % py, yb = (y0 + 1) % py;
      for (let x = 0; x < w; x++) {
        const fx = x * sx, x0 = Math.floor(fx), tx = fx - x0, vx = tx * tx * (3 - 2 * tx);
        const xa = x0 % px, xb = (x0 + 1) % px;
        const a = hash(xa, ya, seed + o), b = hash(xb, ya, seed + o), cc = hash(xa, yb, seed + o), d = hash(xb, yb, seed + o);
        out[y * w + x] += amp * (a + (b - a) * vx + (cc - a + (a - b - cc + d) * vx) * vy);
      }
    }
    total += amp;
    amp *= 0.5;
    c = Math.max(1, c / 2);
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

export default function NoiseTextureGenerator({ t, c }: ToolProps) {
  const [w, setW] = useState(512);
  const [h, setH] = useState(512);
  const [kind, setKind] = useState<Kind>("grain");
  const [scale, setScale] = useState(32);
  const [octaves, setOctaves] = useState(4);
  const [intensity, setIntensity] = useState(60);
  const [contrastV, setContrastV] = useState(100);
  const [mono, setMono] = useState(true);
  const [transparent, setTransparent] = useState(false);
  const [base, setBase] = useState("#808080");
  const [seed, setSeed] = useState(7);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);
  const [dataUrl, setDataUrl] = useState("");
  const url = useObjectUrl(blob);
  const gen = useRef(0);

  useEffect(() => {
    const id = ++gen.current;
    setBusy(true);
    const timer = setTimeout(async () => {
      const W = Math.min(4096, Math.max(1, w)), H = Math.min(4096, Math.max(1, h));
      const cv = document.createElement("canvas");
      cv.width = W;
      cv.height = H;
      const ctx = cv.getContext("2d")!;
      const img = ctx.createImageData(W, H);
      const d = img.data;
      const bc = parseColor(base) ?? { r: 128, g: 128, b: 128, a: 1 };
      const k = intensity / 100, ct = contrastV / 100;
      const chan = mono ? 1 : 3;
      const fields: Float32Array[] = [];
      for (let ch = 0; ch < chan; ch++) {
        if (kind === "grain") {
          const f = new Float32Array(W * H);
          for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) f[y * W + x] = hash(x, y, seed * 31 + ch);
          fields.push(f);
        } else fields.push(valueNoise(W, H, kind === "smooth" ? scale : scale * 4, kind === "smooth" ? 1 : octaves, seed * 31 + ch * 101));
        await new Promise((r) => setTimeout(r, 0));
        if (id !== gen.current) return;
      }
      for (let i = 0, p = 0; i < W * H; i++, p += 4) {
        for (let ch = 0; ch < 3; ch++) {
          const n = (fields[mono ? 0 : ch][i] - 0.5) * ct;
          const v = transparent ? 0.5 + n : n;
          if (transparent) d[p + ch] = v > 0.5 ? 255 : 0;
          else d[p + ch] = Math.max(0, Math.min(255, [bc.r, bc.g, bc.b][ch] + n * 255 * k * 2));
        }
        if (transparent) {
          const n = Math.abs(fields[0][i] - 0.5) * 2 * ct;
          d[p + 3] = Math.max(0, Math.min(255, n * 255 * k));
        } else d[p + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
      const b = await canvasBlob(cv);
      if (id !== gen.current) return;
      setBlob(b);
      setDataUrl(W * H <= 256 * 256 ? cv.toDataURL("image/png") : "");
      setBusy(false);
    }, 150);
    return () => clearTimeout(timer);
  }, [w, h, kind, scale, octaves, intensity, contrastV, mono, transparent, base, seed]);

  const css = dataUrl ? `background-image: url("${dataUrl}");\nbackground-repeat: repeat;` : "";

  return (
    <div className="space-y-4">
      <div className="panel flex flex-wrap items-end gap-4">
        <div>
          <span className="label">{t.type}</span>
          <Segmented<Kind> label={t.type} value={kind} onChange={setKind} options={[{ value: "grain", label: t.grain }, { value: "smooth", label: t.smooth }, { value: "clouds", label: t.clouds }]} />
        </div>
        <NumberField className="w-36" label={t.width} value={w} min={8} max={4096} suffix="px" onChange={(v) => setW(v ?? 8)} />
        <NumberField className="w-36" label={t.height} value={h} min={8} max={4096} suffix="px" onChange={(v) => setH(v ?? 8)} />
        <Button type="button" variant="secondary" className="gap-1.5" onClick={() => setSeed(Math.floor(Math.random() * 100000))}>
          <Shuffle size={15} aria-hidden="true" />
          {t.randomize}
        </Button>
      </div>
      <div className="panel flex flex-wrap items-end gap-4">
        <div className="min-w-44 flex-1">
          <Slider label={t.intensity} value={intensity} onChange={setIntensity} min={1} max={100} showValue formatValue={(v) => `${v}%`} thumbLabel={t.intensity} />
        </div>
        <div className="min-w-44 flex-1">
          <Slider label={t.contrast} value={contrastV} onChange={setContrastV} min={10} max={300} showValue formatValue={(v) => `${v}%`} thumbLabel={t.contrast} />
        </div>
        {kind !== "grain" && (
          <div className="min-w-44 flex-1">
            <Slider label={t.scale} value={scale} onChange={setScale} min={2} max={256} showValue formatValue={(v) => `${v}px`} thumbLabel={t.scale} />
          </div>
        )}
        {kind === "clouds" && (
          <div className="min-w-44 flex-1">
            <Slider label={t.detail} value={octaves} onChange={setOctaves} min={1} max={8} showValue thumbLabel={t.detail} />
          </div>
        )}
      </div>
      <div className="panel flex flex-wrap items-end gap-4">
        <Check label={t.mono} v={mono} set={setMono} />
        <Check label={t.transparent} v={transparent} set={setTransparent} />
        {!transparent && <ColorField className="w-52" label={t.base} value={base} onChange={setBase} />}
      </div>
      <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
        <div className="overflow-hidden rounded-2xl border border-border" style={CHECKER}>
          {url && <div className="h-80 w-full sm:h-[420px]" style={{ backgroundImage: `url(${url})`, backgroundRepeat: "repeat" }} role="img" aria-label={t.preview} />}
        </div>
        <div className="panel space-y-3">
          <p className="text-sm text-text-secondary">{busy ? c.processing : blob ? fmt(t.info, { w, h, size: formatBytes(blob.size) }) : ""}</p>
          <DownloadButton size="md" variant="primary" data={blob} filename={`noise-${kind}-${w}x${h}.png`} c={c} label={t.downloadPng} />
          <p className="text-xs text-text-tertiary">{t.tileable}</p>
          {css ? (
            <div>
              <PaneHeader label="CSS">
                <CopyButton text={css} c={c} />
              </PaneHeader>
              <p className="text-xs text-text-tertiary">{t.cssHint}</p>
            </div>
          ) : (
            <p className="text-xs text-text-tertiary">{t.cssTooBig}</p>
          )}
        </div>
      </div>
    </div>
  );
}
