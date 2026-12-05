"use client";
import { useEffect, useMemo, useState } from "react";
import { Input } from "@/components/ui/Input";
import { NumberField } from "@/components/ui/NumberField";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Check, CopyButton, DownloadButton, PaneHeader, formatBytes, fmt, type ToolProps } from "./kit";
import { CHECKER, ColorField, canvasBlob, useObjectUrl } from "./_design/ui";

const PRESETS: [string, number, number][] = [
  ["1200x630", 1200, 630], ["1080x1080", 1080, 1080], ["1080x1920", 1080, 1920], ["1920x1080", 1920, 1080], ["1280x720", 1280, 720],
  ["800x600", 800, 600], ["640x480", 640, 480], ["300x250", 300, 250], ["728x90", 728, 90], ["160x600", 160, 600], ["150x150", 150, 150], ["64x64", 64, 64],
];
type F = "png" | "jpeg" | "webp" | "svg";
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export default function PlaceholderImage({ t, c }: ToolProps) {
  const [w, setW] = useState(1200);
  const [h, setH] = useState(630);
  const [bg, setBg] = useState("#e5e7eb");
  const [fg, setFg] = useState("#6b7280");
  const [text, setText] = useState("");
  const [auto, setAuto] = useState(true);
  const [fs, setFs] = useState(48);
  const [f, setF] = useState<F>("png");
  const [cross, setCross] = useState(false);
  const [blob, setBlob] = useState<Blob | null>(null);
  const url = useObjectUrl(blob);

  const label = text.trim() || `${w} x ${h}`;
  const size = auto ? Math.max(8, Math.round(Math.min(w / Math.max(4, label.length * 0.62), h * 0.3))) : fs;
  const svg = useMemo(
    () =>
      `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="100%" height="100%" fill="${bg}"/>${
        cross ? `<path d="M0 0L${w} ${h}M${w} 0L0 ${h}" stroke="${fg}" stroke-opacity=".25" stroke-width="${Math.max(1, Math.min(w, h) / 200)}"/>` : ""
      }<text x="50%" y="50%" dominant-baseline="central" text-anchor="middle" font-family="system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif" font-weight="600" font-size="${size}" fill="${fg}">${esc(label)}</text></svg>`,
    [w, h, bg, fg, cross, size, label],
  );

  useEffect(() => {
    let live = true;
    const id = setTimeout(async () => {
      if (f === "svg") return setBlob(new Blob([svg], { type: "image/svg+xml" }));
      if (w * h > 100_000_000) return setBlob(null);
      const cv = document.createElement("canvas");
      cv.width = w;
      cv.height = h;
      const ctx = cv.getContext("2d")!;
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      if (cross) {
        ctx.globalAlpha = 0.25;
        ctx.strokeStyle = fg;
        ctx.lineWidth = Math.max(1, Math.min(w, h) / 200);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(w, h);
        ctx.moveTo(w, 0);
        ctx.lineTo(0, h);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
      ctx.fillStyle = fg;
      ctx.font = `600 ${size}px system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, w / 2, h / 2);
      const b = await canvasBlob(cv, `image/${f}`, 0.92);
      if (live) setBlob(b);
    }, 120);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [w, h, bg, fg, cross, size, label, f, svg]);

  const ext = f === "jpeg" ? "jpg" : f;
  const dataUri = `data:image/svg+xml,${encodeURIComponent(svg)}`;

  return (
    <div className="space-y-4">
      <div className="panel flex flex-wrap items-end gap-4">
        <NumberField className="w-40" label={t.width} value={w} min={1} max={10000} suffix="px" onChange={(v) => setW(v ?? 1)} />
        <NumberField className="w-40" label={t.height} value={h} min={1} max={10000} suffix="px" onChange={(v) => setH(v ?? 1)} />
        <Select
          label={t.preset}
          value={PRESETS.find((p) => p[1] === w && p[2] === h)?.[0] ?? ""}
          placeholder={t.custom}
          onChange={(v) => {
            const p = PRESETS.find((x) => x[0] === v);
            if (p) (setW(p[1]), setH(p[2]));
          }}
          containerClassName="w-44"
          options={PRESETS.map(([k]) => ({ value: k, label: k.replace("x", " x ") }))}
        />
        <Select label={t.format} value={f} onChange={(v) => setF(v as F)} containerClassName="w-32" options={[{ value: "png", label: "PNG" }, { value: "jpeg", label: "JPG" }, { value: "webp", label: "WebP" }, { value: "svg", label: "SVG" }]} />
      </div>
      <div className="panel flex flex-wrap items-end gap-4">
        <ColorField className="w-52" label={t.bgColor} value={bg} onChange={setBg} />
        <ColorField className="w-52" label={t.textColor} value={fg} onChange={setFg} />
        <div className="min-w-48 flex-1">
          <Input label={t.text} value={text} placeholder={`${w} x ${h}`} onChange={(e) => setText(e.target.value)} dir="auto" />
        </div>
        <Check label={t.autoSize} v={auto} set={setAuto} />
        {!auto && (
          <div className="w-48">
            <Slider label={t.fontSize} value={fs} onChange={setFs} min={8} max={400} showValue formatValue={(v) => `${v}px`} thumbLabel={t.fontSize} />
          </div>
        )}
        <Check label={t.cross} v={cross} set={setCross} />
      </div>
      <div className="flex max-h-[560px] items-center justify-center overflow-auto rounded-2xl border border-border p-4" style={CHECKER}>
        {url ? <img src={url} alt={label} className="max-h-[520px] max-w-full object-contain" /> : <span className="rounded-lg bg-surface-card px-3 py-1.5 text-sm text-text-tertiary">{t.tooBig}</span>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <DownloadButton size="md" variant="primary" data={blob} filename={`placeholder-${w}x${h}.${ext}`} c={c} label={blob ? fmt(t.download, { f: ext.toUpperCase(), size: formatBytes(blob.size) }) : undefined} />
      </div>
      <div className="panel">
        <PaneHeader label={t.svgUri}>
          <CopyButton text={dataUri} c={c} />
        </PaneHeader>
        <code dir="ltr" className="block max-h-28 overflow-auto break-all rounded-xl bg-surface-section p-3 font-mono text-xs text-text-secondary">{dataUri}</code>
      </div>
    </div>
  );
}
