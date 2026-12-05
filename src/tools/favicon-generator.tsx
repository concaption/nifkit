"use client";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Slider } from "@/components/ui/Slider";
import { Check, ErrorText, FileDrop, Segmented, formatBytes, type ToolProps } from "./kit";
import { ColorField, loadImage } from "./_design/ui";
import { shapePath, type Painter, type Shape } from "./_design/b-ico";
import { FaviconResult } from "./_design/b-favicon";
import { previewable } from "./_design/b-svg";
import { sampleLogo } from "./_design/sample";

export default function FaviconGenerator({ t, c }: ToolProps) {
  const [file, setFile] = useState<File | null>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [svgText, setSvgText] = useState<string | undefined>();
  const [err, setErr] = useState<string | null>(null);
  const [pad, setPad] = useState(0);
  const [useBg, setUseBg] = useState(false);
  const [bg, setBg] = useState("#ffffff");
  const [shape, setShape] = useState<Shape>("square");
  const [appName, setAppName] = useState("My App");
  const [theme, setTheme] = useState("#ffffff");

  useEffect(() => {
    if (!file) return;
    let url = "";
    let live = true;
    setErr(null);
    (async () => {
      let blob: Blob = file;
      if (file.type === "image/svg+xml" || /\.svg$/i.test(file.name)) {
        const txt = previewable(await file.text());
        if (!txt) throw new Error("svg");
        setSvgText(await file.text());
        blob = new Blob([txt], { type: "image/svg+xml" });
      } else setSvgText(undefined);
      url = URL.createObjectURL(blob);
      const im = await loadImage(url);
      if (live) setImg(im);
    })().catch(() => live && (setErr(t.loadFail), setImg(null)));
    return () => {
      live = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [file, t.loadFail]);

  const painter: Painter | null = useMemo(() => {
    if (!img) return null;
    return (ctx, size, opaque) => {
      const fill = useBg || opaque;
      ctx.save();
      shapePath(ctx, size, fill ? shape : "square");
      ctx.clip();
      if (fill) {
        ctx.fillStyle = useBg ? bg : "#ffffff";
        ctx.fillRect(0, 0, size, size);
      }
      const inner = size * (1 - (2 * pad) / 100);
      const iw = img.naturalWidth || img.width || 1,
        ih = img.naturalHeight || img.height || 1;
      const s = Math.min(inner / iw, inner / ih);
      const w = iw * s,
        h = ih * s;
      ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
      ctx.restore();
    };
  }, [img, pad, useBg, bg, shape]);

  return (
    <div className="space-y-4">
      {!file ? (
        <>
          <FileDrop accept="image/png,image/jpeg,image/webp,image/svg+xml,.svg" c={c} hint={t.dropHint} onFiles={(f) => setFile(f[0])} sample={() => [sampleLogo()]} sampleLabel={t.trySample} />
        </>
      ) : (
        <>
          <div className="panel space-y-4">
            <div className="flex items-center gap-3 border-b border-border pb-3">
              {img && <img src={img.src} alt="" className="h-10 w-10 shrink-0 rounded-lg border border-border object-contain" />}
              <p className="min-w-0 flex-1 truncate text-sm text-text-secondary">
                {file.name} ({formatBytes(file.size)})
              </p>
              <Button type="button" variant="secondary" size="sm" onClick={() => (setFile(null), setImg(null))}>
                {c.change}
              </Button>
            </div>
            <div className="flex flex-wrap items-end gap-4">
              <div className="min-w-48 flex-1">
                <Slider label={t.padding} value={pad} onChange={setPad} min={0} max={30} showValue formatValue={(v) => `${v}%`} thumbLabel={t.padding} />
              </div>
              <Check label={t.fillBg} v={useBg} set={setUseBg} />
              {useBg && <ColorField className="w-52" label={t.bgColor} value={bg} onChange={setBg} />}
              {useBg && (
                <div>
                  <span className="label">{t.shape}</span>
                  <Segmented<Shape>
                    label={t.shape}
                    value={shape}
                    onChange={setShape}
                    options={[
                      { value: "square", label: t.square },
                      { value: "rounded", label: t.rounded },
                      { value: "circle", label: t.circle },
                    ]}
                  />
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-end gap-4">
              <div className="w-56">
                <Input label={t.appName} value={appName} onChange={(e) => setAppName(e.target.value)} dir="auto" />
              </div>
              <ColorField className="w-52" label={t.themeColor} value={theme} onChange={setTheme} />
            </div>
          </div>
          <ErrorText msg={err} />
          <FaviconResult painter={painter} deps={[painter]} t={t} c={c} appName={appName} themeColor={theme} svg={svgText} />
          <p className="text-xs text-text-tertiary">{t.tip}</p>
        </>
      )}
    </div>
  );
}
