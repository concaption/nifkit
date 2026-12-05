"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Download } from "@/components/icons";
import { Check, MoreOptions, Segmented, baseName, download, type ToolProps } from "./kit";
import { AudioSource, Swatches, useAudioFile } from "./_media/ui";
import { toMono, type Pcm } from "./_media/audio";

type Style = "bars" | "mirror" | "line";
type Opts = { w: number; h: number; style: Style; bar: number; gap: number; round: boolean; color: string; color2: string; gradient: boolean; bg: string; transparent: boolean; split: boolean; normalize: boolean; rms: boolean };

/** Amplitude per column (0..1), from max |x| or RMS. */
function columns(c: Float32Array, n: number, useRms: boolean) {
  const out = new Float32Array(n);
  const span = c.length / n;
  for (let i = 0; i < n; i++) {
    const a = Math.floor(i * span);
    const b = Math.max(a + 1, Math.floor((i + 1) * span));
    let m = 0;
    let s = 0;
    for (let j = a; j < b && j < c.length; j++) {
      const v = Math.abs(c[j]);
      if (v > m) m = v;
      s += c[j] * c[j];
    }
    out[i] = useRms ? Math.sqrt(s / (b - a)) * 1.6 : m;
  }
  return out;
}

/** Shapes as SVG path strings for one lane (shared by canvas and SVG export). */
function lanePaths(amp: Float32Array, o: Opts, top: number, laneH: number) {
  const mid = top + laneH / 2;
  const half = laneH / 2 - 1;
  const step = o.bar + o.gap;
  if (o.style === "bars") {
    const r = o.round ? o.bar / 2 : 0;
    return Array.from(amp, (a, i) => {
      const h = Math.max(o.bar > 2 ? o.bar : 1, a * half * 2);
      const x = i * step;
      const y = mid - h / 2;
      return r ? `M${x + r},${y}h${o.bar - 2 * r}a${r},${r} 0 0 1 ${r},${r}v${h - 2 * r}a${r},${r} 0 0 1 -${r},${r}h-${o.bar - 2 * r}a${r},${r} 0 0 1 -${r},-${r}v-${h - 2 * r}a${r},${r} 0 0 1 ${r},-${r}z` : `M${x},${y}h${o.bar}v${h}h-${o.bar}z`;
    }).join("");
  }
  const xs = (i: number) => (i / Math.max(1, amp.length - 1)) * o.w;
  if (o.style === "mirror") {
    let d = `M0,${mid}`;
    amp.forEach((a, i) => (d += `L${xs(i).toFixed(1)},${(mid - a * half).toFixed(1)}`));
    for (let i = amp.length - 1; i >= 0; i--) d += `L${xs(i).toFixed(1)},${(mid + amp[i] * half).toFixed(1)}`;
    return d + "Z";
  }
  let d = "";
  amp.forEach((a, i) => (d += `${i ? "L" : "M"}${xs(i).toFixed(1)},${(mid - a * half).toFixed(1)}`));
  return d;
}

function build(p: Pcm, o: Opts) {
  const lanes = o.split && p.ch.length > 1 ? p.ch.slice(0, 2) : [toMono(p)];
  const n = o.style === "bars" ? Math.max(1, Math.floor((o.w + o.gap) / (o.bar + o.gap))) : Math.min(o.w, 4000);
  const amps = lanes.map((c) => columns(c, n, o.rms));
  if (o.normalize) {
    const m = Math.max(1e-6, ...amps.map((a) => Math.max(...a)));
    amps.forEach((a) => a.forEach((v, i) => (a[i] = Math.min(1, v / m))));
  } else amps.forEach((a) => a.forEach((v, i) => (a[i] = Math.min(1, v))));
  const laneH = o.h / amps.length;
  return amps.map((a, k) => lanePaths(a, o, k * laneH, laneH));
}

function svgOf(paths: string[], o: Opts) {
  const fill = o.gradient ? "url(#g)" : o.color;
  const grad = o.gradient ? `<defs><linearGradient id="g" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="${o.color}"/><stop offset="1" stop-color="${o.color2}"/></linearGradient></defs>` : "";
  const bg = o.transparent ? "" : `<rect width="100%" height="100%" fill="${o.bg}"/>`;
  const body = paths.map((d) => (o.style === "line" ? `<path d="${d}" fill="none" stroke="${fill}" stroke-width="1.5" stroke-linejoin="round"/>` : `<path d="${d}" fill="${fill}"/>`)).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${o.w}" height="${o.h}" viewBox="0 0 ${o.w} ${o.h}">${grad}${bg}${body}</svg>`;
}

export default function AudioWaveform({ t, c }: ToolProps) {
  const a = useAudioFile();
  const [size, setSize] = useState("1800x300");
  const [style, setStyle] = useState<Style>("bars");
  const [bar, setBar] = useState(4);
  const [gap, setGap] = useState(2);
  const [round, setRound] = useState(true);
  const [color, setColor] = useState("#f97316");
  const [color2, setColor2] = useState("#ef4444");
  const [gradient, setGradient] = useState(false);
  const [bg, setBg] = useState("#ffffff");
  const [transparent, setTransparent] = useState(true);
  const [split, setSplit] = useState(false);
  const [normalize, setNormalize] = useState(true);
  const [rms, setRms] = useState(false);
  const [w, h] = size.split("x").map(Number);
  const o: Opts = { w, h, style, bar, gap, round, color, color2, gradient, bg, transparent, split, normalize, rms };
  const svg = useMemo(() => (a.pcm ? svgOf(build(a.pcm, o), o) : ""), [a.pcm, w, h, style, bar, gap, round, color, color2, gradient, bg, transparent, split, normalize, rms]); // eslint-disable-line react-hooks/exhaustive-deps
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!svg) return setUrl(null);
    const u = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [svg]);
  const img = useRef<HTMLImageElement>(null);
  const name = a.file ? baseName(a.file.name) + "-waveform" : "waveform";

  async function png() {
    if (!img.current) return;
    const cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    cv.getContext("2d")!.drawImage(img.current, 0, 0, w, h);
    cv.toBlob((b) => b && download(b, `${name}.png`), "image/png");
  }

  return (
    <div className="space-y-4">
      <AudioSource a={a} t={t} c={c} />
      {a.pcm && (
        <>
          <div className="panel flex flex-wrap items-end gap-4">
            <div>
              <span className="label">{t.style}</span>
              <Segmented
                label={t.style}
                value={style}
                onChange={setStyle}
                options={[
                  { value: "bars", label: t.bars },
                  { value: "mirror", label: t.mirror },
                  { value: "line", label: t.line },
                ]}
              />
            </div>
            <Select
              label={t.imageSize}
              value={size}
              onChange={setSize}
              containerClassName="w-52"
              options={["1800x300", "1200x200", "3000x400", "1080x1080", "1080x1920", "1920x1080", "800x120", "600x60"].map((x) => ({ value: x, label: x.replace("x", " × ") }))}
            />
            <Swatches label={t.color} value={color} onChange={setColor} colors={["#f97316", "#ef4444", "#8e4ec6", "#0090ff", "#12a594", "#111111", "#ffffff"]} />
            <MoreOptions c={c} className="w-full">
            {style === "bars" && (
              <>
                <div className="min-w-40 flex-1">
                  <Slider label={t.barWidth} value={bar} onChange={setBar} min={1} max={30} showValue formatValue={(x) => `${x}px`} thumbLabel={t.barWidth} />
                </div>
                <div className="min-w-40 flex-1">
                  <Slider label={t.gap} value={gap} onChange={setGap} min={0} max={20} showValue formatValue={(x) => `${x}px`} thumbLabel={t.gap} />
                </div>
                <Check label={t.rounded} v={round} set={setRound} />
              </>
            )}
            <Check label={t.gradient} v={gradient} set={setGradient} />
            {gradient && (
              <label className="label">
                {t.color2}
                <input type="color" className="color-input mt-1.5 block" value={color2} onChange={(e) => setColor2(e.target.value)} aria-label={t.color2} />
              </label>
            )}
            <Check label={t.transparent} v={transparent} set={setTransparent} />
            {!transparent && (
              <label className="label">
                {t.background}
                <input type="color" className="color-input mt-1.5 block" value={bg} onChange={(e) => setBg(e.target.value)} aria-label={t.background} />
              </label>
            )}
            {a.pcm.ch.length > 1 && <Check label={t.split} v={split} set={setSplit} />}
            <Check label={t.normalize} v={normalize} set={setNormalize} />
            <Check label={t.rms} v={rms} set={setRms} />
            </MoreOptions>
          </div>
          {url && (
            <div className="panel space-y-3">
              <div className="overflow-auto rounded-xl border border-border p-2" style={{ backgroundImage: "repeating-conic-gradient(rgba(128,128,128,.15) 0% 25%, transparent 0% 50%)", backgroundSize: "16px 16px" }}>
                <img ref={img} src={url} alt={t.result} className="mx-auto block h-auto max-w-full" />
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                <Button variant="secondary" className="gap-1.5" onClick={() => download(svg, `${name}.svg`, "image/svg+xml")}>
                  <Download size={15} aria-hidden="true" />
                  SVG
                </Button>
                <Button variant="primary" className="gap-1.5" onClick={png}>
                  <Download size={15} aria-hidden="true" />
                  PNG
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
