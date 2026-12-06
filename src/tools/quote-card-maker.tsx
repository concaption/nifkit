"use client";
// Quote card maker: a quote + author on a solid, gradient or photo background, text auto-fitted to the card,
// exported as PNG or JPG. Canvas only, nothing uploaded.
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Textarea } from "@/components/ui/Textarea";
import { Download, Trash2 } from "@/components/icons";
import { Check, ChipGroup, Field, FileDrop, Panel, Segmented, download, fmt, usePresets, Presets, type ToolProps } from "./kit";
import { FONT_STACKS, loadImage } from "./_social/render";
import { ColorField } from "./_social/ui";

type Bg = "solid" | "gradient" | "image";
type Align = "start" | "center";
const SIZES = [
  { id: "square", w: 1080, h: 1080 },
  { id: "portrait", w: 1080, h: 1350 },
  { id: "story", w: 1080, h: 1920 },
  { id: "wide", w: 1200, h: 675 },
] as const;
type SizeId = (typeof SIZES)[number]["id"];
const RTL = /[֐-ࣿיִ-﷿ﹰ-﻿]/;

type Scene = {
  w: number;
  h: number;
  quote: string;
  author: string;
  bg: Bg;
  c1: string;
  c2: string;
  angle: number;
  img: { img: CanvasImageSource; w: number; h: number } | null;
  dim: number;
  font: string;
  bold: boolean;
  italic: boolean;
  color: string;
  accent: string;
  align: Align;
  marks: boolean;
  pad: number;
};

/** Greedy word wrap; long words are broken by character. */
function wrap(ctx: CanvasRenderingContext2D, text: string, max: number): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) {
      out.push("");
      continue;
    }
    let line = "";
    for (let w of words) {
      while (ctx.measureText(w).width > max && w.length > 1) {
        let i = w.length - 1;
        while (i > 1 && ctx.measureText(w.slice(0, i)).width > max) i--;
        if (line) out.push(line), (line = "");
        out.push(w.slice(0, i));
        w = w.slice(i);
      }
      const next = line ? line + " " + w : w;
      if (ctx.measureText(next).width <= max || !line) line = next;
      else out.push(line), (line = w);
    }
    out.push(line);
  }
  return out;
}

function draw(cv: HTMLCanvasElement, s: Scene) {
  cv.width = s.w;
  cv.height = s.h;
  const ctx = cv.getContext("2d")!;
  // background
  if (s.bg === "solid") {
    ctx.fillStyle = s.c1;
    ctx.fillRect(0, 0, s.w, s.h);
  } else if (s.bg === "gradient" || !s.img) {
    const a = (s.angle * Math.PI) / 180,
      r = Math.hypot(s.w, s.h) / 2,
      dx = Math.cos(a) * r,
      dy = Math.sin(a) * r;
    const g = ctx.createLinearGradient(s.w / 2 - dx, s.h / 2 - dy, s.w / 2 + dx, s.h / 2 + dy);
    g.addColorStop(0, s.c1);
    g.addColorStop(1, s.c2);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s.w, s.h);
  } else {
    const k = Math.max(s.w / s.img.w, s.h / s.img.h);
    const iw = s.img.w * k,
      ih = s.img.h * k;
    ctx.drawImage(s.img.img, (s.w - iw) / 2, (s.h - ih) / 2, iw, ih);
    ctx.fillStyle = `rgba(0,0,0,${s.dim / 100})`;
    ctx.fillRect(0, 0, s.w, s.h);
  }
  const rtl = RTL.test(s.quote + s.author);
  ctx.direction = rtl ? "rtl" : "ltr";
  const pad = (Math.min(s.w, s.h) * s.pad) / 100;
  const boxW = s.w - pad * 2;
  const authorSize = Math.round(Math.min(s.w, s.h) * 0.036);
  const authorGap = s.author.trim() ? authorSize * 2.6 : 0;
  const markSize = s.marks ? Math.round(Math.min(s.w, s.h) * 0.16) : 0;
  const boxH = s.h - pad * 2 - authorGap - markSize * 0.7;
  const style = `${s.italic ? "italic " : ""}${s.bold ? "700" : "400"}`;
  const text = s.quote.trim() || " ";
  // largest size that fits (binary search)
  let lo = 14,
    hi = Math.round(Math.min(s.w, s.h) * 0.12),
    lines: string[] = [];
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    ctx.font = `${style} ${mid}px ${s.font}`;
    const ls = wrap(ctx, text, boxW);
    if (ls.length * mid * 1.3 <= boxH) lo = mid;
    else hi = mid - 1;
  }
  const size = lo;
  ctx.font = `${style} ${size}px ${s.font}`;
  lines = wrap(ctx, text, boxW);
  const lh = size * 1.3;
  const blockH = lines.length * lh + markSize * 0.7 + authorGap;
  let y = (s.h - blockH) / 2;
  const startX = rtl ? s.w - pad : pad;
  const x = s.align === "center" ? s.w / 2 : startX;
  ctx.textAlign = s.align === "center" ? "center" : "start";
  ctx.textBaseline = "top";
  if (s.marks) {
    ctx.fillStyle = s.accent;
    ctx.font = `700 ${markSize}px Georgia, "Times New Roman", serif`;
    ctx.fillText(rtl ? "”" : "“", x, y - markSize * 0.15);
    y += markSize * 0.7;
  }
  ctx.fillStyle = s.color;
  ctx.font = `${style} ${size}px ${s.font}`;
  for (const l of lines) {
    ctx.fillText(l, x, y);
    y += lh;
  }
  if (s.author.trim()) {
    y += authorSize * 1.2;
    ctx.fillStyle = s.accent;
    ctx.font = `600 ${authorSize}px ${s.font}`;
    ctx.fillText(s.author.trim(), x, y);
  }
}

const THEMES = [
  { id: "ink", bg: "solid" as Bg, c1: "#111827", c2: "#111827", color: "#f9fafb", accent: "#f59e0b" },
  { id: "paper", bg: "solid" as Bg, c1: "#faf7f0", c2: "#faf7f0", color: "#1f2937", accent: "#b45309" },
  { id: "dusk", bg: "gradient" as Bg, c1: "#0f172a", c2: "#4f46e5", color: "#ffffff", accent: "#a5b4fc" },
  { id: "sunset", bg: "gradient" as Bg, c1: "#f97316", c2: "#db2777", color: "#ffffff", accent: "#fde68a" },
  { id: "mint", bg: "gradient" as Bg, c1: "#14b8a6", c2: "#0f766e", color: "#ffffff", accent: "#ccfbf1" },
];

export default function QuoteCardMaker({ t, c }: ToolProps) {
  const [quote, setQuote] = useState(t.sampleQuote ?? "");
  const [author, setAuthor] = useState(t.sampleAuthor ?? "");
  const [size, setSize] = useState<SizeId>("square");
  const [bg, setBg] = useState<Bg>("gradient");
  const [c1, setC1] = useState("#0f172a");
  const [c2, setC2] = useState("#4f46e5");
  const [angle, setAngle] = useState(135);
  const [img, setImg] = useState<Scene["img"]>(null);
  const [imgErr, setImgErr] = useState("");
  const [dim, setDim] = useState(45);
  const [font, setFont] = useState(FONT_STACKS[3].value);
  const [bold, setBold] = useState(false);
  const [italic, setItalic] = useState(false);
  const [color, setColor] = useState("#ffffff");
  const [accent, setAccent] = useState("#a5b4fc");
  const [align, setAlign] = useState<Align>("center");
  const [marks, setMarks] = useState(true);
  const [pad, setPad] = useState(10);
  const [fmtOut, setFmtOut] = useState<"png" | "jpeg">("png");
  const cv = useRef<HTMLCanvasElement>(null);

  const presets = usePresets(
    THEMES.map((th) => ({ id: th.id, label: t["th_" + th.id] ?? th.id, values: { bg: th.bg, c1: th.c1, c2: th.c2, color: th.color, accent: th.accent } })),
    { bg: [bg, setBg], c1: [c1, setC1], c2: [c2, setC2], color: [color, setColor], accent: [accent, setAccent] },
  );

  const dims = SIZES.find((x) => x.id === size) ?? SIZES[0];
  const scene: Scene = useMemo(
    () => ({ w: dims.w, h: dims.h, quote, author, bg, c1, c2, angle, img, dim, font, bold, italic, color, accent, align, marks, pad }),
    [dims, quote, author, bg, c1, c2, angle, img, dim, font, bold, italic, color, accent, align, marks, pad],
  );

  useEffect(() => {
    if (!cv.current) return;
    draw(cv.current, scene);
    // fonts can arrive after the first paint
    let off = false;
    document.fonts?.ready.then(() => !off && cv.current && draw(cv.current, scene));
    return () => {
      off = true;
    };
  }, [scene]);

  async function take(files: File[]) {
    const f = files[0];
    if (!f) return;
    try {
      setImg(await loadImage(f));
      setImgErr("");
      setBg("image");
    } catch {
      setImgErr(t.imgErr);
    }
  }

  function save() {
    const off = document.createElement("canvas");
    draw(off, scene);
    const type = fmtOut === "png" ? "image/png" : "image/jpeg";
    off.toBlob((b) => b && download(b, `quote-card-${dims.w}x${dims.h}.${fmtOut === "png" ? "png" : "jpg"}`, type), type, 0.92);
  }

  const canCopyImg = typeof window !== "undefined" && "ClipboardItem" in window;
  const [copied, setCopied] = useState(false);
  function copyImg() {
    const off = document.createElement("canvas");
    draw(off, scene);
    off.toBlob(async (b) => {
      if (!b) return;
      try {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": b })]);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      } catch {}
    }, "image/png");
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <div className="min-w-0 space-y-4">
        <Panel className="space-y-3">
          <Field label={t.quote}>
            <Textarea value={quote} onChange={(e) => setQuote(e.target.value)} rows={4} dir="auto" placeholder={t.quotePh} />
          </Field>
          <Field label={t.author}>
            <Input value={author} onChange={(e) => setAuthor(e.target.value)} dir="auto" placeholder={t.authorPh} />
          </Field>
          <ChipGroup size="sm" label={t.size} showLabel value={size} onChange={setSize} options={SIZES.map((s) => ({ value: s.id, label: fmt(t["sz_" + s.id], { w: s.w, h: s.h }) }))} />
        </Panel>
        <Panel className="space-y-3">
          <Presets ctl={presets} c={c} label={t.themes} />
          <Field label={t.background}>
            <Segmented
              value={bg}
              onChange={setBg}
              label={t.background}
              options={[
                { value: "solid", label: t.bgSolid },
                { value: "gradient", label: t.bgGradient },
                { value: "image", label: t.bgImage },
              ]}
            />
          </Field>
          {bg !== "image" && (
            <div className="flex flex-wrap items-end gap-4">
              <ColorField label={bg === "solid" ? t.bgColor : t.color1} value={c1} onChange={setC1} />
              {bg === "gradient" && <ColorField label={t.color2} value={c2} onChange={setC2} />}
              {bg === "gradient" && (
                <div className="min-w-44 flex-1">
                  <Slider label={t.angle} value={angle} onChange={setAngle} min={0} max={360} showValue formatValue={(v) => `${v}°`} thumbLabel={t.angle} />
                </div>
              )}
            </div>
          )}
          {bg === "image" && (
            <div className="space-y-3">
              <FileDrop accept="image/*" onFiles={take} c={c} compact hint={img ? t.replaceHint : t.imageHint} />
              {imgErr && <p className="text-sm text-semantic-error">{imgErr}</p>}
              {img && (
                <div className="flex flex-wrap items-end gap-3">
                  <div className="min-w-44 flex-1">
                    <Slider label={t.dim} value={dim} onChange={setDim} min={0} max={90} showValue formatValue={(v) => `${v}%`} thumbLabel={t.dim} />
                  </div>
                  <Button size="sm" variant="ghost" className="gap-1.5" onClick={() => (setImg(null), setBg("gradient"))}>
                    <Trash2 size={15} aria-hidden="true" />
                    {t.removeImage}
                  </Button>
                </div>
              )}
            </div>
          )}
        </Panel>
        <Panel className="space-y-3">
          <Field label={t.font}>
            <Select aria-label={t.font} value={font} onChange={setFont} options={FONT_STACKS.map((f) => ({ value: f.value, label: t[f.key] ?? f.key }))} />
          </Field>
          <div className="flex flex-wrap items-end gap-4">
            <ColorField label={t.textColor} value={color} onChange={setColor} />
            <ColorField label={t.accent} value={accent} onChange={setAccent} />
            <Field label={t.align}>
              <Segmented size="field" value={align} onChange={setAlign} label={t.align} options={[{ value: "start", label: t.alignStart }, { value: "center", label: t.alignCenter }]} />
            </Field>
          </div>
          <div className="flex flex-wrap gap-4">
            <Check v={bold} set={setBold} label={t.bold} />
            <Check v={italic} set={setItalic} label={t.italic} />
            <Check v={marks} set={setMarks} label={t.marks} />
          </div>
          <Slider label={t.padding} value={pad} onChange={setPad} min={4} max={20} showValue formatValue={(v) => `${v}%`} thumbLabel={t.padding} />
        </Panel>
      </div>
      <div className="min-w-0 space-y-3 lg:sticky lg:top-4 lg:self-start">
        <Panel className="flex justify-center bg-surface-section p-3">
          <canvas ref={cv} role="img" aria-label={fmt(t.previewAlt, { q: quote.slice(0, 80) })} className="h-auto max-h-[70vh] w-auto max-w-full rounded-md shadow-sm" style={{ aspectRatio: `${dims.w} / ${dims.h}` }} />
        </Panel>
        <div className="flex flex-wrap items-center gap-2">
          <Segmented size="sm" value={fmtOut} onChange={setFmtOut} label={t.format} options={[{ value: "png", label: "PNG" }, { value: "jpeg", label: "JPG" }]} />
          <Button variant="primary" className="gap-1.5" onClick={save} disabled={!quote.trim()}>
            <Download size={16} aria-hidden="true" />
            {c.download}
          </Button>
          {canCopyImg && (
            <Button variant="secondary" onClick={copyImg} disabled={!quote.trim()}>
              {copied ? c.copied : t.copyImage}
            </Button>
          )}
        </div>
        <p className="text-xs text-text-tertiary" dir="ltr">
          {dims.w} x {dims.h} px
        </p>
        <p className="text-xs leading-5 text-text-tertiary">{t.fontsNote}</p>
      </div>
    </div>
  );
}
