"use client";
import { useEffect, useRef, useState } from "react";
import { Pipette } from "./_converters-2/icons";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { cn } from "@/lib/utils";
import { CopyButton, ErrorText, FileDrop, PaneHeader, fmt, formatBytes, type ToolProps } from "./kit";
import { contrast, parseColor, rgbToHsl, toHex, toOklch, type RGB } from "./color";
import { safeGet, safeSet } from "./_converters-2/num";

const KEY = "nifkit:eyedropper:history";
type EyeDropperCtor = new () => { open: () => Promise<{ sRGBHex: string }> };

function hsv({ r, g, b }: RGB) {
  const R = r / 255,
    G = g / 255,
    B = b / 255;
  const max = Math.max(R, G, B),
    min = Math.min(R, G, B),
    d = max - min;
  let h = 0;
  if (d) h = max === R ? ((G - B) / d) % 6 : max === G ? (B - R) / d + 2 : (R - G) / d + 4;
  h = Math.round(((h * 60) + 360) % 360);
  return { h, s: Math.round(max ? (d / max) * 100 : 0), v: Math.round(max * 100) };
}
function cmyk({ r, g, b }: RGB) {
  const k = 1 - Math.max(r, g, b) / 255;
  if (k >= 1) return { c: 0, m: 0, y: 0, k: 100 };
  const f = (x: number) => Math.round(((1 - x / 255 - k) / (1 - k)) * 100);
  return { c: f(r), m: f(g), y: f(b), k: Math.round(k * 100) };
}

export default function ColorEyedropper({ t, c }: ToolProps) {
  const [color, setColor] = useState<RGB | null>(null);
  const [history, setHistory] = useState<string[]>([]);
  const [supported, setSupported] = useState<boolean | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [hoverHex, setHoverHex] = useState<string | null>(null);
  const [manual, setManual] = useState("");
  const src = useRef<HTMLCanvasElement | null>(null);
  const view = useRef<HTMLCanvasElement>(null);
  const loupe = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    setSupported("EyeDropper" in window);
    try {
      const h = JSON.parse(safeGet(KEY) ?? "[]");
      if (Array.isArray(h)) setHistory(h.filter((x) => typeof x === "string").slice(0, 40));
    } catch {
      /* ignore */
    }
  }, []);

  const choose = (rgb: RGB) => {
    setColor(rgb);
    const hex = toHex({ ...rgb, a: 1 }).toUpperCase();
    setHistory((h) => {
      const n = [hex, ...h.filter((x) => x !== hex)].slice(0, 40);
      safeSet(KEY, JSON.stringify(n));
      return n;
    });
  };

  const pickScreen = async () => {
    setErr(null);
    try {
      const ED = (window as unknown as { EyeDropper: EyeDropperCtor }).EyeDropper;
      const res = await new ED().open();
      const p = parseColor(res.sRGBHex);
      if (p) choose(p);
    } catch (e) {
      if ((e as Error)?.name !== "AbortError") setErr(t.pickFailed);
    }
  };

  // Load the image into a full-resolution canvas and a fitted preview.
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const s = document.createElement("canvas");
      s.width = img.naturalWidth;
      s.height = img.naturalHeight;
      s.getContext("2d", { willReadFrequently: true })!.drawImage(img, 0, 0);
      src.current = s;
      const v = view.current;
      if (v) {
        const maxW = Math.min(1600, img.naturalWidth);
        const scale = maxW / img.naturalWidth;
        v.width = Math.round(img.naturalWidth * scale);
        v.height = Math.round(img.naturalHeight * scale);
        const ctx = v.getContext("2d")!;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, 0, 0, v.width, v.height);
      }
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
      setErr(t.badImage);
      URL.revokeObjectURL(url);
    };
    img.src = url;
  }, [file, t.badImage]);

  const at = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const s = src.current;
    if (!s) return null;
    const r = e.currentTarget.getBoundingClientRect();
    const x = Math.min(s.width - 1, Math.max(0, Math.floor(((e.clientX - r.left) / r.width) * s.width)));
    const y = Math.min(s.height - 1, Math.max(0, Math.floor(((e.clientY - r.top) / r.height) * s.height)));
    const d = s.getContext("2d", { willReadFrequently: true })!.getImageData(x, y, 1, 1).data;
    return { x, y, rgb: { r: d[0], g: d[1], b: d[2], a: 1 } as RGB };
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = at(e);
    if (!p) return;
    setHoverHex(toHex(p.rgb).toUpperCase());
    const l = loupe.current;
    if (l && src.current) {
      const ctx = l.getContext("2d")!;
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, l.width, l.height);
      ctx.drawImage(src.current, p.x - 5, p.y - 5, 11, 11, 0, 0, l.width, l.height);
      ctx.strokeStyle = "#ff3b30";
      ctx.lineWidth = 2;
      ctx.strokeRect((5 * l.width) / 11, (5 * l.height) / 11, l.width / 11, l.height / 11);
    }
  };

  const formats = color
    ? (() => {
        const h = rgbToHsl(color);
        const v = hsv(color);
        const k = cmyk(color);
        const o = toOklch(color);
        return [
          ["HEX", toHex({ ...color, a: 1 }).toUpperCase()],
          ["RGB", `rgb(${color.r}, ${color.g}, ${color.b})`],
          ["HSL", `hsl(${h.h}, ${h.s}%, ${h.l}%)`],
          ["HSV", `hsv(${v.h}, ${v.s}%, ${v.v}%)`],
          ["CMYK", `cmyk(${k.c}%, ${k.m}%, ${k.y}%, ${k.k}%)`],
          ["OKLCH", `oklch(${(o.l * 100).toFixed(1)}% ${o.c.toFixed(3)} ${o.h.toFixed(1)})`],
        ];
      })()
    : [];
  const white = { r: 255, g: 255, b: 255, a: 1 },
    black = { r: 0, g: 0, b: 0, a: 1 };

  return (
    <div className="space-y-4">
      <div className="panel flex flex-wrap items-center gap-4">
        <Button variant="primary" size="lg" className="gap-2" onClick={pickScreen} disabled={!supported}>
          <Pipette size={18} aria-hidden="true" />
          {t.pickScreen}
        </Button>
        <p className="min-w-0 flex-1 basis-60 text-sm text-text-secondary">{supported === false ? t.unsupported : t.screenHint}</p>
      </div>
      <ErrorText msg={err} />

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-3">
          <PaneHeader label={t.fromImage}>
            {file && (
              <Button size="sm" variant="ghost" onClick={() => setFile(null)}>
                {c.change}
              </Button>
            )}
          </PaneHeader>
          {!file ? (
            <FileDrop accept="image/*" c={c} onFiles={(f) => (setErr(null), setFile(f[0]))} hint={t.imageHint} compact />
          ) : (
            <div className="space-y-2">
              <p className="truncate text-xs text-text-tertiary" dir="auto">
                {file.name} · {formatBytes(file.size)}
              </p>
              <div className="relative">
                <canvas
                  ref={view}
                  className="block max-h-[520px] w-full cursor-crosshair rounded-xl border border-border object-contain"
                  onPointerMove={onMove}
                  onPointerLeave={() => setHoverHex(null)}
                  onPointerDown={(e) => {
                    const p = at(e);
                    if (p) choose(p.rgb);
                  }}
                  aria-label={t.canvasLabel}
                  role="img"
                />
              </div>
              <div className="flex items-center gap-3">
                <canvas ref={loupe} width={110} height={110} className="rounded-lg border border-border bg-surface-section [image-rendering:pixelated]" aria-hidden="true" />
                <div className="text-sm text-text-secondary">
                  {hoverHex ? (
                    <span className="inline-flex items-center gap-2 font-mono text-text-primary" dir="ltr">
                      <span className="h-5 w-5 rounded-sm border border-border" style={{ background: hoverHex }} />
                      {hoverHex}
                    </span>
                  ) : (
                    t.hoverHint
                  )}
                </div>
              </div>
            </div>
          )}
          <div>
            <Input label={t.manual} value={manual} onChange={(e) => {
              setManual(e.target.value);
              const p = parseColor(e.target.value);
              if (p) setColor({ ...p, a: 1 });
            }} placeholder="#3B82F6, rgb(59 130 246), hsl(217 91% 60%)" dir="ltr" spellCheck={false} autoComplete="off" />
          </div>
        </div>

        <div className="min-w-0 space-y-4">
          <div className="panel space-y-3" aria-live="polite">
            <div className="h-28 rounded-xl border border-border" style={{ background: color ? toHex({ ...color, a: 1 }) : undefined }}>
              {!color && <div className="grid h-full place-items-center text-sm text-text-tertiary">{t.noColor}</div>}
            </div>
            {formats.map(([k, v]) => (
              <div key={k} className="flex items-center gap-2">
                <span className="w-14 shrink-0 text-xs font-medium text-text-secondary">{k}</span>
                <code className="min-w-0 flex-1 truncate font-mono text-[13px] text-text-primary" dir="ltr">
                  {v}
                </code>
                <CopyButton text={v} c={c} variant="ghost" />
              </div>
            ))}
            {color && (
              <p className="text-xs text-text-secondary">
                {fmt(t.contrast, { w: contrast(color, white).toFixed(2), b: contrast(color, black).toFixed(2) })}
              </p>
            )}
          </div>

          <div className="panel">
            <PaneHeader label={t.history}>
              <CopyButton text={history.join("\n")} c={c} />
              <Button size="sm" variant="ghost" disabled={!history.length} onClick={() => (setHistory([]), safeSet(KEY, null))}>
                {c.clear}
              </Button>
            </PaneHeader>
            {history.length ? (
              <div className="grid grid-cols-[repeat(auto-fill,minmax(2.5rem,1fr))] gap-1.5">
                {history.map((h) => (
                  <button
                    key={h}
                    type="button"
                    title={h}
                    aria-label={h}
                    onClick={() => setColor(parseColor(h))}
                    className={cn("h-10 rounded-lg border shadow-xs focus-visible:shadow-focus focus-visible:outline-none", color && toHex({ ...color, a: 1 }).toUpperCase() === h ? "border-brand-primary ring-2 ring-brand-primary" : "border-border")}
                    style={{ background: h }}
                  />
                ))}
              </div>
            ) : (
              <p className="text-sm text-text-tertiary">{t.historyEmpty}</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
