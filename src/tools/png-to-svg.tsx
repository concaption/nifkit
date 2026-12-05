"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Wand2 } from "@/components/icons";
import { Check, Controls, CopyButton, DownloadButton, ErrorText, FileDrop, MoreOptions, Panel, Segmented, Stat, Stats, baseName, formatBytes, type ToolProps } from "./kit";
import { CHECKER, Sl, imagePixels, loadImage, useObjectUrl } from "./_frontend/ui";
import type { TraceJob, TraceResult } from "./_frontend/trace.worker";

type Mode = "color" | "gray" | "bw";
type Preset = { colors: number; detail: number; smooth: number; blur: number; mode: Mode };
const PRESETS: Record<string, Preset> = {
  logo: { colors: 8, detail: 8, smooth: 1, blur: 0, mode: "color" },
  detailed: { colors: 32, detail: 2, smooth: 0.5, blur: 0, mode: "color" },
  posterized: { colors: 6, detail: 16, smooth: 2, blur: 2, mode: "color" },
  soft: { colors: 12, detail: 12, smooth: 3, blur: 3, mode: "color" },
  grayscale: { colors: 8, detail: 8, smooth: 1, blur: 0, mode: "gray" },
  lineart: { colors: 2, detail: 6, smooth: 1, blur: 0, mode: "bw" },
};

let worker: Worker | null = null;
let seq = 0;
function trace(job: Omit<TraceJob, "id">): Promise<string> {
  worker ??= new Worker(new URL("./_frontend/trace.worker.ts", import.meta.url));
  const id = ++seq;
  return new Promise((res, rej) => {
    const w = worker!;
    const on = (e: MessageEvent<TraceResult>) => {
      if (e.data.id !== id) return;
      w.removeEventListener("message", on);
      if (e.data.error) rej(new Error(e.data.error));
      else res(e.data.svg!);
    };
    w.addEventListener("message", on);
    w.postMessage({ ...job, id }, [job.data.buffer]);
  });
}

function preprocess(img: ImageData, mode: Mode, threshold: number) {
  const d = img.data;
  if (mode === "color") return img;
  for (let i = 0; i < d.length; i += 4) {
    const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    const v = mode === "bw" ? (l < threshold ? 0 : 255) : l;
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  return img;
}

export default function PngToSvg({ t, c }: ToolProps) {
  const [file, setFile] = useState<File | null>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [preset, setPreset] = useState("logo");
  const [p, setP] = useState<Preset>(PRESETS.logo);
  const [threshold, setThreshold] = useState(128);
  const [maxSide, setMaxSide] = useState("1000");
  const [stroke, setStroke] = useState(0);
  const [scale, setScale] = useState(1);
  const [corners, setCorners] = useState(true);
  const [svg, setSvg] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [view, setView] = useState<"split" | "svg" | "original">("split");
  const src = useObjectUrl(file);
  const svgBlob = useMemo(() => (svg ? new Blob([svg], { type: "image/svg+xml" }) : null), [svg]);
  const svgUrl = useObjectUrl(svgBlob);
  const auto = useRef(false);

  useEffect(() => {
    if (!src) return setImg(null);
    loadImage(src)
      .then((i) => {
        setImg(i);
        auto.current = true;
      })
      .catch(() => setErr(t.badImage));
  }, [src, t.badImage]);

  async function run() {
    if (!img) return;
    setBusy(true);
    setErr(null);
    try {
      const pix = preprocess(imagePixels(img, Number(maxSide)), p.mode, threshold);
      const out = await trace({
        width: pix.width,
        height: pix.height,
        data: pix.data,
        options: {
          numberofcolors: p.mode === "bw" ? 2 : p.colors,
          pathomit: p.detail,
          ltres: p.smooth,
          qtres: p.smooth,
          blurradius: p.blur,
          blurdelta: 20,
          strokewidth: stroke,
          scale: scale * (img.naturalWidth / pix.width),
          rightangleenhance: corners,
          colorsampling: 2,
          colorquantcycles: 3,
          roundcoords: 1,
          viewbox: true,
          linefilter: p.detail > 10,
        },
      });
      setSvg(out);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (img && auto.current) {
      auto.current = false;
      run();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [img]);

  const paths = svg ? (svg.match(/<path/g) ?? []).length : 0;
  const colors = svg ? new Set(svg.match(/fill="rgb\([^)]+\)"/g) ?? []).size : 0;

  return (
    <div className="space-y-4">
      <FileDrop c={c} accept="image/png,image/jpeg,image/webp,image/gif,image/bmp" compact={!!file} onFiles={(f) => (setFile(f[0]), setSvg(""))} hint={t.dropHint} />
      {img && (
        <>
          <Panel>
            <span className="label">{t.presets}</span>
            <div className="flex flex-wrap gap-1.5">
              {Object.keys(PRESETS).map((k) => (
                <button key={k} type="button" aria-pressed={preset === k} onClick={() => (setPreset(k), setP(PRESETS[k]))} className={`rounded-lg border px-2.5 py-1 text-[13px] font-medium ${preset === k ? "border-brand-primary bg-brand-primary-light text-brand-primary" : "border-border text-text-secondary hover:border-border-hover"}`}>
                  {t[k]}
                </button>
              ))}
            </div>
          </Panel>
          <Controls>
            <Segmented label={t.mode} showLabel value={p.mode} onChange={(mode) => (setP({ ...p, mode }), setPreset(""))} options={[{ value: "color", label: t.color }, { value: "gray", label: t.gray }, { value: "bw", label: t.bw }]} />
            {p.mode !== "bw" ? (
              <div className="w-52">
                <Sl label={t.colors} v={p.colors} set={(colors) => (setP({ ...p, colors }), setPreset(""))} min={2} max={64} />
              </div>
            ) : (
              <div className="w-52">
                <Sl label={t.threshold} v={threshold} set={setThreshold} min={1} max={254} />
              </div>
            )}
            <div className="w-52">
              <Sl label={t.detail} v={p.detail} set={(detail) => (setP({ ...p, detail }), setPreset(""))} min={0} max={40} />
            </div>
            <div className="w-52">
              <Sl label={t.smooth} v={p.smooth} set={(smooth) => (setP({ ...p, smooth }), setPreset(""))} min={0.1} max={5} step={0.1} />
            </div>
            <Button variant="primary" className="gap-1.5" isLoading={busy} onClick={run}>
              <Wand2 size={16} aria-hidden="true" />
              {t.trace}
            </Button>
            <MoreOptions c={c}>
              <div className="w-52">
                <Sl label={t.blur} v={p.blur} set={(blur) => (setP({ ...p, blur }), setPreset(""))} min={0} max={5} />
              </div>
              <div className="w-52">
                <Sl label={t.stroke} v={stroke} set={setStroke} min={0} max={4} step={0.5} unit="px" />
              </div>
              <div className="w-52">
                <Sl label={t.scale} v={scale} set={setScale} min={0.25} max={4} step={0.25} unit="x" />
              </div>
              <Select label={t.maxSide} value={maxSide} onChange={setMaxSide} options={["500", "1000", "1500", "2000"].map((v) => ({ value: v, label: `${v} px` }))} containerClassName="w-40" />
              <Check label={t.corners} v={corners} set={setCorners} />
            </MoreOptions>
          </Controls>
          <ErrorText msg={err} />
          {svg && (
            <Stats>
              <Stat label={t.svgSize} value={formatBytes(svgBlob!.size)} />
              <Stat label={t.original} value={file ? formatBytes(file.size) : ""} />
              <Stat label={t.paths} value={paths.toLocaleString()} />
              <Stat label={t.colorsUsed} value={colors} />
            </Stats>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Segmented label={t.view} value={view} onChange={setView} options={[{ value: "split", label: t.split }, { value: "svg", label: "SVG" }, { value: "original", label: t.original }]} />
            <div className="flex flex-wrap gap-2">
              <CopyButton text={svg} c={c} />
              <DownloadButton data={svgBlob} filename={`${baseName(file?.name ?? "image")}.svg`} c={c} variant="primary" />
            </div>
          </div>
          <div className={`grid gap-4 ${view === "split" ? "md:grid-cols-2" : ""}`}>
            {view !== "svg" && src && (
              <figure className="space-y-1">
                <figcaption className="text-xs text-text-tertiary">{t.original}</figcaption>
                <div className="grid min-h-48 place-items-center overflow-hidden rounded-2xl border border-border p-2" style={CHECKER}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={src} alt={t.original} className="max-h-[520px] max-w-full object-contain" />
                </div>
              </figure>
            )}
            {view !== "original" && (
              <figure className="space-y-1">
                <figcaption className="text-xs text-text-tertiary">SVG</figcaption>
                <div className="grid min-h-48 place-items-center overflow-hidden rounded-2xl border border-border p-2" style={CHECKER}>
                  {svgUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={svgUrl} alt="SVG" className="max-h-[520px] w-full object-contain" />
                  ) : (
                    <span className="text-sm text-text-tertiary">{busy ? c.processing : t.notYet}</span>
                  )}
                </div>
              </figure>
            )}
          </div>
        </>
      )}
    </div>
  );
}
