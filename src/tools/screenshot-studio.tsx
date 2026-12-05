"use client";
import { useEffect, useRef, useState } from "react";
import { Copy, Download, Check as CheckIcon } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Slider } from "@/components/ui/Slider";
import { Controls, ErrorText, Segmented, baseName, download, type ToolProps } from "./kit";
import { canvasToBlob, makeCanvas, maxPixels } from "./_image/img";
import { Chips, ColorField, ImageSlot, Stage, useSingleImage } from "./_image/ui";
import { cn } from "@/lib/utils";

const GRADIENTS: Record<string, [string, string, number]> = {
  sunset: ["#f97316", "#db2777", 135],
  ocean: ["#0ea5e9", "#6366f1", 135],
  mint: ["#34d399", "#0ea5e9", 135],
  grape: ["#8b5cf6", "#ec4899", 135],
  peach: ["#fde68a", "#fb7185", 135],
  night: ["#0f172a", "#334155", 160],
  sky: ["#e0f2fe", "#c7d2fe", 160],
  lime: ["#bef264", "#22c55e", 135],
  ember: ["#7c2d12", "#ea580c", 135],
  paper: ["#f5f5f4", "#e7e5e4", 180],
};

type Frame = "none" | "macLight" | "macDark" | "browserLight" | "browserDark";
type Opts = { bg: string; solid: string; pad: number; radius: number; shadow: number; frame: Frame; url: string; ratio: string; inset: number };

function rr(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const k = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + k, y);
  g.arcTo(x + w, y, x + w, y + h, k);
  g.arcTo(x + w, y + h, x, y + h, k);
  g.arcTo(x, y + h, x, y, k);
  g.arcTo(x, y, x + w, y, k);
  g.closePath();
}

/** Compose the final image at `s` times the screenshot's own pixel size. */
function compose(img: HTMLImageElement, o: Opts, s: number) {
  const iw = img.naturalWidth * s,
    ih = img.naturalHeight * s;
  const unit = iw / 1000; // frame and radius sizes scale with the screenshot
  const bar = o.frame === "none" ? 0 : Math.max(22 * s, (o.frame.startsWith("browser") ? 44 : 34) * unit);
  const winW = iw,
    winH = ih + bar;
  const pad = (Math.max(winW, winH) * o.pad) / 100;
  let W = winW + pad * 2,
    H = winH + pad * 2;
  if (o.ratio !== "auto") {
    const [a, b] = o.ratio.split(":").map(Number);
    const r = a / b;
    if (W / H > r) H = W / r;
    else W = H * r;
  }
  const cv = makeCanvas(Math.round(W), Math.round(H));
  const g = cv.getContext("2d")!;
  g.imageSmoothingQuality = "high";
  // Background
  if (o.bg === "solid") {
    g.fillStyle = o.solid;
    g.fillRect(0, 0, W, H);
  } else if (o.bg !== "none") {
    const [c1, c2, deg] = GRADIENTS[o.bg] ?? GRADIENTS.sunset;
    const a = (deg * Math.PI) / 180,
      dx = Math.sin(a),
      dy = -Math.cos(a);
    const len = (Math.abs(W * dx) + Math.abs(H * dy)) / 2;
    const gr = g.createLinearGradient(W / 2 - dx * len, H / 2 - dy * len, W / 2 + dx * len, H / 2 + dy * len);
    gr.addColorStop(0, c1);
    gr.addColorStop(1, c2);
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);
  }
  const x = (W - winW) / 2,
    y = (H - winH) / 2;
  const rad = o.radius * unit;
  // Shadow under the window
  if (o.shadow > 0) {
    g.save();
    g.shadowColor = `rgba(0,0,0,${0.12 + o.shadow * 0.08})`;
    g.shadowBlur = (10 + o.shadow * 18) * unit;
    g.shadowOffsetY = (4 + o.shadow * 8) * unit;
    rr(g, x, y, winW, winH, rad);
    g.fillStyle = "#000";
    g.fill();
    g.restore();
  }
  g.save();
  rr(g, x, y, winW, winH, rad);
  g.clip();
  if (bar) {
    const dark = o.frame.endsWith("Dark");
    g.fillStyle = dark ? "#1f2023" : "#ececec";
    g.fillRect(x, y, winW, bar);
    g.fillStyle = dark ? "#2b2c30" : "#d9d9d9";
    g.fillRect(x, y + bar - Math.max(1, unit), winW, Math.max(1, unit));
    const dot = bar * 0.13;
    ["#ff5f57", "#febc2e", "#28c840"].forEach((col, i) => {
      g.beginPath();
      g.arc(x + bar * 0.5 + i * dot * 3.2, y + bar / 2, dot, 0, Math.PI * 2);
      g.fillStyle = col;
      g.fill();
    });
    if (o.frame.startsWith("browser")) {
      const pw = Math.min(winW * 0.56, winW - bar * 3),
        ph = bar * 0.58;
      const px = x + (winW - pw) / 2,
        py = y + (bar - ph) / 2;
      rr(g, px, py, pw, ph, ph / 2);
      g.fillStyle = dark ? "#2f3034" : "#ffffff";
      g.fill();
      if (o.url) {
        g.fillStyle = dark ? "#c4c4c8" : "#555";
        g.font = `${ph * 0.5}px system-ui, -apple-system, Segoe UI, Roboto, sans-serif`;
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText(o.url, px + pw / 2, py + ph / 2, pw - ph);
      }
    }
  }
  g.drawImage(img, x, y + bar, iw, ih);
  g.restore();
  return cv;
}

export default function ScreenshotStudio({ t, c }: ToolProps) {
  const img = useSingleImage();
  const [o, setO] = useState<Opts>({ bg: "ocean", solid: "#f1f5f9", pad: 8, radius: 12, shadow: 2, frame: "macLight", url: "example.com", ratio: "auto", inset: 0 });
  const [scale, setScale] = useState<"1" | "2">("1");
  const [copied, setCopied] = useState(false);
  const [err, setErr] = useState("");
  const view = useRef<HTMLCanvasElement>(null);
  const set = <K extends keyof Opts>(k: K, v: Opts[K]) => setO((cur) => ({ ...cur, [k]: v }));

  useEffect(() => {
    const cv = view.current;
    if (!cv || !img.loaded) return;
    const id = setTimeout(() => {
      const k = Math.min(1, 1100 / Math.max(img.loaded!.w, img.loaded!.h));
      const out = compose(img.loaded!.img, o, k);
      cv.width = out.width;
      cv.height = out.height;
      cv.getContext("2d")!.drawImage(out, 0, 0);
    }, 16);
    return () => clearTimeout(id);
  }, [img.loaded, o]);

  const final = async () => {
    const l = img.loaded!;
    let s = +scale;
    // Stay inside the browser's canvas limit at 2x.
    const probe = compose(l.img, o, 0.1);
    const area = (probe.width / 0.1) * (probe.height / 0.1) * s * s;
    if (area > maxPixels()) s *= Math.sqrt(maxPixels() / area);
    return canvasToBlob(compose(l.img, o, s), "image/png");
  };

  const save = async () => {
    setErr("");
    try {
      download(await final(), `${baseName(img.loaded!.file.name)}-studio.png`);
    } catch {
      setErr(c.error);
    }
  };

  const copy = async () => {
    setErr("");
    try {
      // Safari wants the promise passed straight to ClipboardItem.
      await navigator.clipboard.write([new ClipboardItem({ "image/png": final() })]);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setErr(t.copyFailed);
    }
  };

  return (
    <div className="space-y-4">
      <ImageSlot
        c={c}
        t={t}
        {...img}
        extra={
          <Button size="sm" variant="primary" className="gap-1.5 lg:hidden" onClick={save}>
            <Download size={15} aria-hidden="true" />
            {t.downloadPng}
          </Button>
        }
      />
      {img.loaded && (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <Stage className="lg:sticky lg:top-20">
            <canvas ref={view} role="img" aria-label={t.preview} className="block h-auto max-h-[70vh] max-w-full" />
          </Stage>
          <div className="space-y-4">
          <div className="panel">
            <span className="label">{t.background}</span>
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t.background}>
              {Object.entries(GRADIENTS).map(([k, [a, b, d]]) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={o.bg === k}
                  aria-label={t[`g_${k}`] ?? k}
                  title={t[`g_${k}`] ?? k}
                  onClick={() => set("bg", k)}
                  className={cn("h-9 w-9 rounded-lg border-2 shadow-xs", o.bg === k ? "border-brand-primary" : "border-transparent")}
                  style={{ background: `linear-gradient(${d}deg, ${a}, ${b})` }}
                />
              ))}
              <button type="button" role="radio" aria-checked={o.bg === "solid"} onClick={() => set("bg", "solid")} className={cn("h-9 rounded-lg border-2 px-2 text-xs text-text-secondary", o.bg === "solid" ? "border-brand-primary" : "border-border")}>
                {t.solid}
              </button>
              <button type="button" role="radio" aria-checked={o.bg === "none"} onClick={() => set("bg", "none")} className={cn("h-9 rounded-lg border-2 px-2 text-xs text-text-secondary", o.bg === "none" ? "border-brand-primary" : "border-border")}>
                {t.transparent}
              </button>
            </div>
          </div>
          <Controls>
            {o.bg === "solid" && <ColorField label={t.color} value={o.solid} onChange={(v) => set("solid", v)} />}
            <div className="w-full">
              <span className="label">{t.frame}</span>
              <Chips label={t.frame} value={o.frame} onChange={(v) => set("frame", v as Frame)} options={(["none", "macLight", "macDark", "browserLight", "browserDark"] as const).map((f) => ({ value: f, label: t[`fr_${f}`] }))} />
            </div>
            {o.frame.startsWith("browser") && (
              <div className="w-full">
                <Input label={t.url} value={o.url} onChange={(e) => set("url", e.target.value)} dir="ltr" />
              </div>
            )}
            <div className="w-full">
              <span className="label">{t.ratio}</span>
              <Chips label={t.ratio} value={o.ratio} onChange={(v) => set("ratio", v)} options={["auto", "16:9", "4:3", "1:1", "4:5", "9:16", "3:2"].map((r) => ({ value: r, label: r === "auto" ? t.auto : r }))} />
            </div>
            <div className="min-w-44 flex-1">
              <Slider label={t.padding} thumbLabel={t.padding} value={o.pad} onChange={(v) => set("pad", v)} min={0} max={30} step={0.5} formatValue={(v) => `${v}%`} />
            </div>
            <div className="min-w-44 flex-1">
              <Slider label={t.radius} thumbLabel={t.radius} value={o.radius} onChange={(v) => set("radius", v)} min={0} max={60} />
            </div>
            <div className="min-w-44 flex-1">
              <Slider label={t.shadow} thumbLabel={t.shadow} value={o.shadow} onChange={(v) => set("shadow", v)} min={0} max={5} />
            </div>
          </Controls>
          <Controls>
            <Segmented
              label={t.exportSize}
              value={scale}
              onChange={setScale}
              options={[
                { value: "1", label: "1×" },
                { value: "2", label: "2×" },
              ]}
            />
            <Button variant="secondary" className="flex-1 gap-1.5" onClick={copy}>
              {copied ? <CheckIcon size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
              {copied ? c.copied : t.copyImage}
            </Button>
            <Button variant="primary" className="w-full gap-1.5" onClick={save}>
              <Download size={16} aria-hidden="true" />
              {t.downloadPng}
            </Button>
          </Controls>
          <ErrorText msg={err} />
          </div>
        </div>
      )}
    </div>
  );
}
