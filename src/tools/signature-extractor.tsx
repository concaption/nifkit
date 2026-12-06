"use client";
import { useEffect, useMemo, useState } from "react";
import { Copy, Download, Sparkles } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Slider } from "@/components/ui/Slider";
import { Check, Controls, ErrorText, Field, FileDrop, Panel, Segmented, baseName, download, formatBytes, type ToolProps } from "./kit";
import { extract, flatten, gray, otsu } from "./_business/signature";

const MAX = 2400;
type Src = { img: ImageData; name: string; size: number };
type ColorMode = "ink" | "black" | "blue" | "custom";

async function loadImage(file: File): Promise<ImageData> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const sc = Math.min(1, MAX / Math.max(img.naturalWidth, img.naturalHeight));
    const cv = document.createElement("canvas");
    cv.width = Math.max(1, Math.round(img.naturalWidth * sc));
    cv.height = Math.max(1, Math.round(img.naturalHeight * sc));
    const g = cv.getContext("2d", { willReadFrequently: true })!;
    g.fillStyle = "#fff";
    g.fillRect(0, 0, cv.width, cv.height);
    g.drawImage(img, 0, 0, cv.width, cv.height);
    return g.getImageData(0, 0, cv.width, cv.height);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** A synthetic "phone photo" of a signature: off-white paper, a soft shadow and grain, blue ink strokes. */
function sampleImage(): ImageData {
  const w = 900,
    h = 380;
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const g = cv.getContext("2d", { willReadFrequently: true })!;
  const paper = g.createLinearGradient(0, 0, w, h);
  paper.addColorStop(0, "#c9c4b8");
  paper.addColorStop(0.45, "#ece8df");
  paper.addColorStop(1, "#f6f3ec");
  g.fillStyle = paper;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = "#1f2f6b";
  g.lineCap = "round";
  g.lineJoin = "round";
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(140, 250);
  g.bezierCurveTo(150, 120, 230, 90, 220, 200);
  g.bezierCurveTo(210, 290, 160, 300, 190, 230);
  g.bezierCurveTo(240, 140, 300, 160, 300, 230);
  g.bezierCurveTo(300, 270, 340, 270, 360, 210);
  g.bezierCurveTo(380, 160, 400, 170, 395, 230);
  g.bezierCurveTo(390, 280, 440, 250, 460, 200);
  g.bezierCurveTo(480, 150, 520, 160, 515, 220);
  g.bezierCurveTo(510, 270, 560, 260, 590, 200);
  g.bezierCurveTo(620, 140, 660, 150, 650, 230);
  g.bezierCurveTo(645, 280, 700, 250, 760, 190);
  g.stroke();
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(120, 300);
  g.bezierCurveTo(300, 270, 520, 280, 780, 255);
  g.stroke();
  const img = g.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * 14;
    d[i] += n;
    d[i + 1] += n;
    d[i + 2] += n;
  }
  return img;
}

const checker = { backgroundColor: "#fff", backgroundImage: "linear-gradient(45deg,#e5e7eb 25%,transparent 25%,transparent 75%,#e5e7eb 75%),linear-gradient(45deg,#e5e7eb 25%,transparent 25%,transparent 75%,#e5e7eb 75%)", backgroundSize: "16px 16px", backgroundPosition: "0 0,8px 8px" };

export default function SignatureExtractor({ t, c }: ToolProps) {
  const [src, setSrc] = useState<Src | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [fix, setFix] = useState(true);
  const [threshold, setThreshold] = useState(160);
  const [soft, setSoft] = useState(24);
  const [specks, setSpecks] = useState(12);
  const [mode, setMode] = useState<ColorMode>("ink");
  const [custom, setCustom] = useState("#1d3a8a");
  const [crop, setCrop] = useState(true);
  const [out, setOut] = useState<{ url: string; blob: Blob; w: number; h: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const g = useMemo(() => {
    if (!src) return null;
    const raw = gray(src.img.data);
    return fix ? flatten(raw, src.img.width, src.img.height) : raw;
  }, [src, fix]);

  // Pick a threshold automatically for each new image or lighting mode.
  useEffect(() => {
    if (g) setThreshold(Math.min(235, Math.max(40, otsu(g) + 10)));
  }, [g]);

  useEffect(() => {
    if (!src || !g) return;
    setBusy(true);
    let live = true;
    const id = setTimeout(async () => {
      const color = mode === "ink" ? "ink" : mode === "black" ? "#000000" : mode === "blue" ? "#1d3a8a" : custom;
      const res = extract(src.img, g, { threshold, soft, flatten: fix, specks, color, crop, pad: Math.round(Math.min(src.img.width, src.img.height) / 50) });
      if (!live) return;
      if (!res) {
        setOut(null);
        setErr(t.nothing);
        setBusy(false);
        return;
      }
      const cv = document.createElement("canvas");
      cv.width = res.width;
      cv.height = res.height;
      cv.getContext("2d")!.putImageData(res, 0, 0);
      const blob = await new Promise<Blob | null>((r) => cv.toBlob(r, "image/png"));
      if (!live || !blob) return;
      setErr(null);
      setOut((prev) => {
        if (prev) URL.revokeObjectURL(prev.url);
        return { url: URL.createObjectURL(blob), blob, w: res.width, h: res.height };
      });
      setBusy(false);
    }, 80);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [src, g, threshold, soft, specks, mode, custom, crop, fix, t.nothing]);

  useEffect(() => () => {
    if (out) URL.revokeObjectURL(out.url);
  }, [out]);

  const take = async (files: File[]) => {
    const f = files[0];
    if (!f) return;
    try {
      setErr(null);
      setSrc({ img: await loadImage(f), name: f.name, size: f.size });
    } catch {
      setErr(t.badImage);
    }
  };

  if (!src)
    return (
      <div className="space-y-4">
        <FileDrop accept="image/*" onFiles={take} c={c} hint={t.dropHint} />
        <div className="flex justify-center">
          <Button variant="secondary" className="gap-1.5" onClick={() => setSrc({ img: sampleImage(), name: "sample-signature.png", size: 0 })}>
            <Sparkles size={15} aria-hidden="true" />
            {t.trySample}
          </Button>
        </div>
        <ErrorText msg={err} />
        <p className="text-sm text-text-tertiary">{t.tips}</p>
      </div>
    );

  return (
    <div className="space-y-4">
      <Controls>
        <div className="me-auto min-w-0">
          <div className="truncate text-sm font-medium text-text-primary">{src.name}</div>
          <div className="text-xs text-text-tertiary">
            {src.size > 0 && `${formatBytes(src.size)} - `}{src.img.width} x {src.img.height}
          </div>
        </div>
        <Button variant="secondary" onClick={() => setSrc(null)}>
          {c.change}
        </Button>
      </Controls>
      <Controls>
        <div className="min-w-48 flex-1">
          <Slider label={t.threshold} value={threshold} onChange={setThreshold} min={10} max={250} showValue thumbLabel={t.threshold} />
        </div>
        <div className="min-w-48 flex-1">
          <Slider label={t.soft} value={soft} onChange={setSoft} min={1} max={80} showValue thumbLabel={t.soft} />
        </div>
        <div className="min-w-48 flex-1">
          <Slider label={t.specks} value={specks} onChange={setSpecks} min={0} max={200} showValue thumbLabel={t.specks} />
        </div>
      </Controls>
      <Controls>
        <Field label={t.color}>
          <Segmented size="field"
            value={mode}
            onChange={setMode}
            label={t.color}
            options={[
              { value: "ink", label: t.ink },
              { value: "black", label: t.black },
              { value: "blue", label: t.blue },
              { value: "custom", label: t.custom },
            ]}
          />
        </Field>
        {mode === "custom" && (
          <Field label={t.custom} htmlFor="sig-color">
            <input id="sig-color" type="color" className="color-input w-16" value={custom} onChange={(e) => setCustom(e.target.value)} />
          </Field>
        )}
        <Check label={t.fix} v={fix} set={setFix} />
        <Check label={t.crop} v={crop} set={setCrop} />
      </Controls>
      <ErrorText msg={err} />
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel className="space-y-2">
          <div className="text-sm font-medium text-text-primary">{t.original}</div>
          <OriginalPreview img={src.img} />
        </Panel>
        <Panel className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-text-primary">{t.result}</span>
            {out && (
              <span className="text-xs text-text-tertiary" dir="ltr">
                {out.w} x {out.h} - {formatBytes(out.blob.size)}
              </span>
            )}
          </div>
          <div className="grid min-h-40 place-items-center overflow-hidden rounded-xl border border-border p-2" style={checker} aria-busy={busy}>
            {out && <img src={out.url} alt={t.result} className="max-h-80 max-w-full object-contain" />}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button className="gap-1.5" disabled={!out} onClick={() => out && download(out.blob, `${baseName(src.name)}-signature.png`)}>
              <Download size={15} aria-hidden="true" />
              PNG
            </Button>
            <Button
              variant="secondary"
              className="gap-1.5"
              disabled={!out}
              onClick={async () => {
                if (!out) return;
                try {
                  await navigator.clipboard.write([new ClipboardItem({ "image/png": out.blob })]);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                } catch {
                  setErr(t.copyFailed);
                }
              }}
            >
              <Copy size={15} aria-hidden="true" />
              {copied ? c.copied : t.copyImage}
            </Button>
          </div>
        </Panel>
      </div>
      <p className="text-xs text-text-tertiary">{t.tips}</p>
    </div>
  );
}

function OriginalPreview({ img }: { img: ImageData }) {
  const url = useMemo(() => {
    const cv = document.createElement("canvas");
    cv.width = img.width;
    cv.height = img.height;
    cv.getContext("2d")!.putImageData(img, 0, 0);
    return cv.toDataURL("image/jpeg", 0.8);
  }, [img]);
  return <img src={url} alt="" className="max-h-80 w-full rounded-xl border border-border object-contain" />;
}
