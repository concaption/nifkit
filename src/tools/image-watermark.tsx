"use client";
import { useEffect, useRef, useState } from "react";
import { X } from "@/components/icons";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Check, Controls, MoreOptions, Presets, usePresets, type ToolProps } from "./kit";
import BatchZip from "./_image/BatchZip";
import { encode, fitSize, makeCanvas, openImage, sameType } from "./_image/img";
import { ColorField, FORMAT_OPTS, Stage } from "./_image/ui";

type Pos = "tl" | "tc" | "tr" | "ml" | "mc" | "mr" | "bl" | "bc" | "br" | "tile";
type Opts = {
  text: string;
  font: string;
  bold: boolean;
  size: number; // % of image width
  color: string;
  opacity: number;
  rotate: number;
  pos: Pos;
  margin: number; // % of the short side
  spacing: number; // tile gap, % of text width
  shadow: boolean;
  logoSize: number; // % of image width
};

const FONTS: Record<string, string> = { sans: "system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif", serif: "Georgia, 'Times New Roman', serif", mono: "ui-monospace, Menlo, Consolas, monospace" };

/** Draw the watermark (text and/or logo) onto a W x H context. */
function stamp(g: CanvasRenderingContext2D, W: number, H: number, o: Opts, logo: HTMLImageElement | null) {
  const fs = Math.max(6, (W * o.size) / 100);
  g.save();
  g.globalAlpha = o.opacity / 100;
  g.font = `${o.bold ? "700" : "400"} ${fs}px ${FONTS[o.font]}`;
  g.textBaseline = "middle";
  g.textAlign = "center";
  const tw = o.text ? g.measureText(o.text).width : 0;
  const lw = logo ? (W * o.logoSize) / 100 : 0;
  const lh = logo ? (lw * logo.naturalHeight) / logo.naturalWidth : 0;
  const gapL = logo && o.text ? fs * 0.4 : 0;
  // The mark is logo above text, centred on its own origin.
  const bw = Math.max(tw, lw),
    bh = lh + gapL + (o.text ? fs * 1.15 : 0);
  const drawMark = () => {
    if (o.shadow) {
      g.shadowColor = "rgba(0,0,0,0.45)";
      g.shadowBlur = fs * 0.15;
      g.shadowOffsetY = fs * 0.04;
    }
    if (logo) g.drawImage(logo, -lw / 2, -bh / 2, lw, lh);
    if (o.text) {
      g.fillStyle = o.color;
      g.fillText(o.text, 0, -bh / 2 + lh + gapL + (fs * 1.15) / 2);
    }
  };
  if (o.pos === "tile") {
    const stepX = bw * (1 + o.spacing / 100) + fs,
      stepY = bh * (1 + o.spacing / 100) + fs;
    const diag = Math.sqrt(W * W + H * H);
    g.translate(W / 2, H / 2);
    g.rotate((o.rotate * Math.PI) / 180);
    for (let y = -diag / 2, row = 0; y < diag / 2 + stepY; y += stepY, row++)
      for (let x = -diag / 2 + (row % 2 ? stepX / 2 : 0); x < diag / 2 + stepX; x += stepX) {
        g.save();
        g.translate(x, y);
        drawMark();
        g.restore();
      }
  } else {
    const m = (Math.min(W, H) * o.margin) / 100;
    const col = o.pos[1],
      row = o.pos[0];
    const x = col === "l" ? m + bw / 2 : col === "r" ? W - m - bw / 2 : W / 2;
    const y = row === "t" ? m + bh / 2 : row === "b" ? H - m - bh / 2 : H / 2;
    g.translate(x, y);
    g.rotate((o.rotate * Math.PI) / 180);
    drawMark();
  }
  g.restore();
}

const POSITIONS: Pos[] = ["tl", "tc", "tr", "ml", "mc", "mr", "bl", "bc", "br"];

export default function ImageWatermark({ t, c }: ToolProps) {
  const [o, setO] = useState<Opts>({ text: t.defaultText ?? "", font: "sans", bold: true, size: 5, color: "#ffffff", opacity: 60, rotate: 0, pos: "br", margin: 4, spacing: 80, shadow: true, logoSize: 15 });
  const [logo, setLogo] = useState<HTMLImageElement | null>(null);
  const [type, setType] = useState("keep");
  const [sample, setSample] = useState<File | null>(null);
  const [sampleImg, setSampleImg] = useState<HTMLImageElement | null>(null);
  const view = useRef<HTMLCanvasElement>(null);
  const logoInput = useRef<HTMLInputElement>(null);
  const set = <K extends keyof Opts>(k: K, v: Opts[K]) => setO((cur) => ({ ...cur, [k]: v }));
  const bind = <K extends keyof Opts>(k: K) => [o[k], (v: Opts[K]) => set(k, v)] as const;
  const presets = usePresets(
    [
      { id: "signature", label: t.pSignature, hint: t.pSignatureHint, values: { pos: "br", size: 4, opacity: 70, rotate: 0, margin: 3 } },
      { id: "proof", label: t.pProof, hint: t.pProofHint, values: { pos: "tile", size: 5, opacity: 25, rotate: -30, spacing: 80 } },
      { id: "stamp", label: t.pStamp, hint: t.pStampHint, values: { pos: "mc", size: 12, opacity: 35, rotate: -30 } },
    ],
    { pos: bind("pos"), size: bind("size"), opacity: bind("opacity"), rotate: bind("rotate"), margin: bind("margin"), spacing: bind("spacing") },
  );

  useEffect(() => {
    if (!sample) return setSampleImg(null);
    openImage(sample).then(setSampleImg, () => setSampleImg(null));
  }, [sample]);

  useEffect(() => {
    const cv = view.current;
    if (!cv || !sampleImg) return;
    const s = fitSize(sampleImg.naturalWidth, sampleImg.naturalHeight, 1200);
    cv.width = s.w;
    cv.height = s.h;
    const g = cv.getContext("2d")!;
    g.drawImage(sampleImg, 0, 0, s.w, s.h);
    stamp(g, s.w, s.h, o, logo);
  }, [sampleImg, o, logo]);

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_24rem]">
      <div className="order-2 space-y-4 lg:order-1 lg:sticky lg:top-20 lg:self-start">
      {sampleImg && (
        <Stage>
          <canvas ref={view} role="img" aria-label={t.preview} className="block h-auto max-h-[60vh] max-w-full" />
        </Stage>
      )}
      <BatchZip
        t={t}
        c={c}
      settings={[o, logo ? logo.width : 0, type]}
        pattern="{name}-watermarked"
        zipName="watermarked-images.zip"
        onFiles={(f) => setSample(f[0] ?? null)}
        process={async (f) => {
          const img = await openImage(f);
          const s = fitSize(img.naturalWidth, img.naturalHeight);
          const cv = makeCanvas(s.w, s.h);
          const g = cv.getContext("2d")!;
          g.drawImage(img, 0, 0, s.w, s.h);
          stamp(g, s.w, s.h, o, logo);
          const tp = type === "keep" ? sameType(f) : type;
          return { blob: await encode(cv, tp, 0.92), w: s.w, h: s.h };
        }}
      />
      </div>
      <div className="order-1 space-y-4 lg:order-2">
      <Controls>
        <Presets ctl={presets} c={c} className="basis-full" />
        <div className="w-full">
          <Input label={t.text} value={o.text} onChange={(e) => set("text", e.target.value)} dir="auto" />
        </div>
        <ColorField label={t.color} value={o.color} onChange={(v) => set("color", v)} />
        <div className="min-w-44 flex-1">
          <Slider label={t.size} thumbLabel={t.size} value={o.size} onChange={(v) => set("size", v)} min={1} max={30} step={0.5} formatValue={(v) => `${v}%`} />
        </div>
        <div className="min-w-44 flex-1">
          <Slider label={t.opacity} thumbLabel={t.opacity} value={o.opacity} onChange={(v) => set("opacity", v)} min={5} max={100} formatValue={(v) => `${v}%`} />
        </div>
      </Controls>
      <Controls>
        <div>
          <span className="label">{t.position}</span>
          <div className="grid w-28 grid-cols-3 gap-1" dir="ltr" role="radiogroup" aria-label={t.position}>
            {POSITIONS.map((p) => (
              <button
                key={p}
                type="button"
                role="radio"
                aria-checked={o.pos === p}
                aria-label={t[`p_${p}`]}
                title={t[`p_${p}`]}
                onClick={() => set("pos", p)}
                className={`h-8 rounded-md border transition-colors ${o.pos === p ? "border-brand-primary bg-brand-primary" : "border-border bg-surface-section hover:border-border-hover"}`}
              />
            ))}
          </div>
        </div>
        <Check label={t.tile} v={o.pos === "tile"} set={(b) => set("pos", b ? "tile" : "br")} />
        {o.pos === "tile" ? (
          <div className="min-w-44 flex-1">
            <Slider label={t.spacing} thumbLabel={t.spacing} value={o.spacing} onChange={(v) => set("spacing", v)} min={0} max={300} formatValue={(v) => `${v}%`} />
          </div>
        ) : (
          <div className="min-w-44 flex-1">
            <Slider label={t.margin} thumbLabel={t.margin} value={o.margin} onChange={(v) => set("margin", v)} min={0} max={20} step={0.5} formatValue={(v) => `${v}%`} />
          </div>
        )}
        <div>
          <span className="label">{t.logo}</span>
          <div className="flex items-center gap-2">
            <Button size="md" variant="secondary" onClick={() => logoInput.current?.click()}>
              {logo ? t.changeLogo : t.addLogo}
            </Button>
            {logo && (
              <IconButton label={c.remove} variant="danger" size="sm" onClick={() => setLogo(null)}>
                <X aria-hidden="true" />
              </IconButton>
            )}
          </div>
          <input
            ref={logoInput}
            type="file"
            hidden
            accept="image/*"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) setLogo(await openImage(f).catch(() => null));
            }}
          />
        </div>
        {logo && (
          <div className="min-w-44 flex-1">
            <Slider label={t.logoSize} thumbLabel={t.logoSize} value={o.logoSize} onChange={(v) => set("logoSize", v)} min={2} max={60} formatValue={(v) => `${v}%`} />
          </div>
        )}
        <MoreOptions c={c} className="basis-full">
          <Select label={t.font} value={o.font} onChange={(v) => set("font", v)} containerClassName="w-36" options={["sans", "serif", "mono"].map((f) => ({ value: f, label: t[`f_${f}`] }))} />
          <Check label={t.bold} v={o.bold} set={(b) => set("bold", b)} />
          <Check label={t.shadow} v={o.shadow} set={(b) => set("shadow", b)} />
          <div className="w-full">
            <Slider label={t.rotate} thumbLabel={t.rotate} value={o.rotate} onChange={(v) => set("rotate", v)} min={-90} max={90} formatValue={(v) => `${v}°`} />
          </div>
          <Select label={t.format} value={type} onChange={setType} containerClassName="w-full" options={[{ value: "keep", label: t.keepFormat }, ...FORMAT_OPTS]} />
        </MoreOptions>
      </Controls>
      </div>
    </div>
  );
}
