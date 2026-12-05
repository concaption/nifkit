"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Slider } from "@/components/ui/Slider";
import { Download, Trash2 } from "@/components/icons";
import { IconButton } from "@/components/ui/IconButton";
import { Controls, Field, FileDrop, Output, Panel, Segmented, download, type ToolProps } from "./kit";

type Theme = { bg1: string; bg2: string; text: string; accent: string };
const THEMES: Record<string, Theme> = {
  midnight: { bg1: "#0f172a", bg2: "#312e81", text: "#ffffff", accent: "#f97316" },
  sunrise: { bg1: "#f97316", bg2: "#db2777", text: "#ffffff", accent: "#fde68a" },
  ocean: { bg1: "#0e7490", bg2: "#1e3a8a", text: "#ffffff", accent: "#5eead4" },
  forest: { bg1: "#064e3b", bg2: "#14532d", text: "#ecfdf5", accent: "#a3e635" },
  paper: { bg1: "#fafaf9", bg2: "#e7e5e4", text: "#1c1917", accent: "#ea580c" },
  mono: { bg1: "#111111", bg2: "#111111", text: "#fafafa", accent: "#a3a3a3" },
  grape: { bg1: "#4c1d95", bg2: "#be185d", text: "#ffffff", accent: "#fbcfe8" },
  sky: { bg1: "#e0f2fe", bg2: "#bae6fd", text: "#0c4a6e", accent: "#0284c7" },
};

const SIZES: Record<string, [number, number]> = { og: [1200, 630], x: [1200, 600], linkedin: [1200, 627], square: [1200, 1200] };
const FONTS: Record<string, string> = {
  sans: 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, "Noto Sans", sans-serif',
  serif: 'Georgia, "Times New Roman", "Noto Serif", serif',
  mono: 'ui-monospace, "SFMono-Regular", Menlo, Consolas, "Liberation Mono", monospace',
};

function lines(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    const words = para.split(/(\s+)/).filter((w) => w.length);
    let line = "";
    for (const w of words) {
      const test = line + w;
      if (ctx.measureText(test.trim()).width <= maxW || !line.trim()) {
        if (ctx.measureText(w).width > maxW) {
          // a single long word or CJK run: break by character
          for (const ch of w) {
            if (ctx.measureText(line + ch).width > maxW && line) {
              out.push(line);
              line = ch;
            } else line += ch;
          }
        } else line = test;
      } else {
        out.push(line.trim());
        line = w.trimStart();
      }
    }
    out.push(line.trim());
  }
  return out;
}

function loadImg(f: File): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = URL.createObjectURL(f);
  });
}

function cover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, W: number, H: number) {
  const s = Math.max(W / img.naturalWidth, H / img.naturalHeight);
  const w = img.naturalWidth * s;
  const h = img.naturalHeight * s;
  ctx.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
}

export default function OgImageMaker({ t, c }: ToolProps) {
  const [size, setSize] = useState("og");
  const [eyebrow, setEyebrow] = useState("Engineering blog");
  const [title, setTitle] = useState("How we cut our page load time in half");
  const [subtitle, setSubtitle] = useState("A practical guide to caching, image formats and code splitting.");
  const [site, setSite] = useState("example.com");
  const [themeKey, setThemeKey] = useState("midnight");
  const [theme, setTheme] = useState<Theme>(THEMES.midnight);
  const [gradient, setGradient] = useState("diagonal");
  const [pattern, setPattern] = useState("dots");
  const [font, setFont] = useState("sans");
  const [align, setAlign] = useState<"start" | "center">("start");
  const [titleSize, setTitleSize] = useState(76);
  const [bgImg, setBgImg] = useState<HTMLImageElement | null>(null);
  const [overlay, setOverlay] = useState(55);
  const [logo, setLogo] = useState<HTMLImageElement | null>(null);
  const [fmtOut, setFmtOut] = useState<"png" | "jpeg">("png");
  const canvas = useRef<HTMLCanvasElement>(null);
  const [W, H] = SIZES[size];

  useEffect(() => () => void (bgImg && URL.revokeObjectURL(bgImg.src)), [bgImg]);
  useEffect(() => () => void (logo && URL.revokeObjectURL(logo.src)), [logo]);

  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    cv.width = W;
    cv.height = H;
    const ctx = cv.getContext("2d")!;
    // background
    if (gradient === "none" || theme.bg1 === theme.bg2) ctx.fillStyle = theme.bg1;
    else {
      const g = gradient === "vertical" ? ctx.createLinearGradient(0, 0, 0, H) : gradient === "radial" ? ctx.createRadialGradient(W * 0.2, H * 0.1, 0, W * 0.2, H * 0.1, W) : ctx.createLinearGradient(0, 0, W, H);
      g.addColorStop(0, theme.bg1);
      g.addColorStop(1, theme.bg2);
      ctx.fillStyle = g;
    }
    ctx.fillRect(0, 0, W, H);
    if (bgImg) {
      cover(ctx, bgImg, W, H);
      ctx.fillStyle = theme.bg1;
      ctx.globalAlpha = overlay / 100;
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
    }
    if (pattern !== "none") {
      ctx.save();
      ctx.globalAlpha = 0.09;
      ctx.fillStyle = ctx.strokeStyle = theme.text;
      if (pattern === "dots") for (let x = 20; x < W; x += 32) for (let y = 20; y < H; y += 32) ctx.fillRect(x, y, 3, 3);
      else {
        ctx.lineWidth = 1;
        for (let x = 0; x < W; x += 48) ctx.fillRect(x, 0, 1, H);
        for (let y = 0; y < H; y += 48) ctx.fillRect(0, y, W, 1);
      }
      ctx.restore();
    }

    const pad = 80;
    const rtl = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/.test(title + subtitle + eyebrow);
    ctx.direction = rtl ? "rtl" : "ltr";
    ctx.textAlign = align === "center" ? "center" : "start";
    ctx.textBaseline = "top";
    const x = align === "center" ? W / 2 : rtl ? W - pad : pad;
    const maxW = W - pad * 2;
    const family = FONTS[font];

    // footer
    const footH = site || logo ? 56 : 0;
    const footY = H - pad - footH + 8;
    // accent bar
    ctx.fillStyle = theme.accent;
    const barW = 72;
    ctx.fillRect(align === "center" ? W / 2 - barW / 2 : rtl ? W - pad - barW : pad, pad - 4, barW, 8);

    let y = pad + 28;
    if (eyebrow.trim()) {
      ctx.font = `600 28px ${family}`;
      ctx.fillStyle = theme.accent;
      ctx.fillText(eyebrow.trim().toUpperCase(), x, y, maxW);
      y += 56;
    }

    // title: shrink until it fits
    const subSize = Math.round(titleSize * 0.42);
    ctx.font = `400 ${subSize}px ${family}`;
    const subLines = subtitle.trim() ? lines(ctx, subtitle.trim(), maxW).slice(0, 3) : [];
    const subBlock = subLines.length ? subLines.length * subSize * 1.35 + 28 : 0;
    const avail = footY - y - subBlock - 24;
    let ts = titleSize;
    let tl: string[] = [];
    for (; ts >= 28; ts -= 2) {
      ctx.font = `800 ${ts}px ${family}`;
      tl = lines(ctx, title.trim(), maxW);
      if (tl.length * ts * 1.12 <= avail) break;
    }
    ctx.fillStyle = theme.text;
    ctx.font = `800 ${ts}px ${family}`;
    tl.forEach((l, i) => ctx.fillText(l, x, y + i * ts * 1.12));
    y += tl.length * ts * 1.12 + 28;

    if (subLines.length) {
      ctx.font = `400 ${subSize}px ${family}`;
      ctx.globalAlpha = 0.82;
      subLines.forEach((l, i) => ctx.fillText(l, x, y + i * subSize * 1.35));
      ctx.globalAlpha = 1;
    }

    // footer: logo + site
    if (footH) {
      ctx.textBaseline = "middle";
      const cy = H - pad + 4;
      let fx = x;
      const logoH = 48;
      let logoW = 0;
      if (logo) logoW = (logo.naturalWidth / logo.naturalHeight) * logoH;
      ctx.font = `600 28px ${family}`;
      const siteW = site ? ctx.measureText(site).width : 0;
      const gap = logo && site ? 16 : 0;
      const total = logoW + gap + siteW;
      if (align === "center") fx = W / 2 - total / 2;
      else if (rtl) fx = W - pad - total;
      if (logo) ctx.drawImage(logo, fx, cy - logoH / 2, logoW, logoH);
      if (site) {
        ctx.fillStyle = theme.text;
        ctx.globalAlpha = 0.9;
        ctx.textAlign = "left";
        ctx.direction = "ltr";
        ctx.fillText(site, fx + logoW + gap, cy);
        ctx.globalAlpha = 1;
      }
    }
  }, [W, H, eyebrow, title, subtitle, site, theme, gradient, pattern, font, align, titleSize, bgImg, overlay, logo]);

  const save = () =>
    canvas.current?.toBlob(
      (b) => b && download(b, `og-image-${W}x${H}.${fmtOut === "png" ? "png" : "jpg"}`),
      `image/${fmtOut}`,
      0.92,
    );

  const meta = `<meta property="og:title" content="${title.replace(/"/g, "&quot;").replace(/\n/g, " ")}">
<meta property="og:description" content="${subtitle.replace(/"/g, "&quot;").replace(/\n/g, " ")}">
<meta property="og:image" content="https://${site || "example.com"}/og-image.${fmtOut === "png" ? "png" : "jpg"}">
<meta property="og:image:width" content="${W}">
<meta property="og:image:height" content="${H}">
<meta name="twitter:card" content="summary_large_image">`;

  const colorField = (k: keyof Theme, label: string) => (
    <Field label={label}>
      <input
        type="color"
        className="color-input w-14"
        value={theme[k]}
        aria-label={label}
        onChange={(e) => {
          setTheme((th) => ({ ...th, [k]: e.target.value }));
          setThemeKey("custom");
        }}
      />
    </Field>
  );

  return (
    <div className="space-y-4">
      <div className="grid gap-4 xl:grid-cols-[24rem_minmax(0,1fr)]">
        {/* Below xl this wrapper dissolves (contents) so phones get preview, then controls, then meta tags. */}
        <div className="min-w-0 self-start max-xl:contents xl:sticky xl:top-20 xl:order-2 xl:space-y-3">
          <div className="min-w-0 space-y-3 max-xl:order-1">
          <canvas ref={canvas} className="h-auto w-full rounded-xl border border-border shadow-card" role="img" aria-label={t.preview} />
          <div className="flex flex-wrap items-center justify-end gap-2">
            <span className="me-auto text-xs text-text-tertiary" dir="ltr">
              {W} × {H}
            </span>
            <Segmented
              value={fmtOut}
              onChange={setFmtOut}
              label={t.format}
              options={[
                { value: "png", label: "PNG" },
                { value: "jpeg", label: "JPG" },
              ]}
            />
            <Button className="gap-1.5" onClick={save}>
              <Download size={16} aria-hidden="true" />
              {c.download}
            </Button>
          </div>
          </div>
          <div className="min-w-0 max-xl:order-3">
            <Output value={meta} c={c} label={t.metaTags} rows={7} />
          </div>
        </div>
        <div className="min-w-0 space-y-4 max-xl:order-2 xl:order-1">
          <Panel className="space-y-3">
            <Input label={t.eyebrow} value={eyebrow} onChange={(e) => setEyebrow(e.target.value)} dir="auto" />
            <Field label={t.title}>
              <textarea className="field min-h-20 resize-y" value={title} onChange={(e) => setTitle(e.target.value)} dir="auto" aria-label={t.title} />
            </Field>
            <Field label={t.subtitle}>
              <textarea className="field min-h-16 resize-y" value={subtitle} onChange={(e) => setSubtitle(e.target.value)} dir="auto" aria-label={t.subtitle} />
            </Field>
            <Input label={t.site} value={site} onChange={(e) => setSite(e.target.value)} dir="ltr" />
            <Slider label={t.titleSize} value={titleSize} onChange={setTitleSize} min={40} max={120} showValue formatValue={(v) => `${v}px`} thumbLabel={t.titleSize} />
            <p className="text-xs text-text-tertiary">{t.autoFit}</p>
          </Panel>
        <Controls>
          <Select
            label={t.size}
            value={size}
            onChange={setSize}
            containerClassName="w-60"
            options={[
              { value: "og", label: "Open Graph 1200×630" },
              { value: "x", label: "X / Twitter 1200×600" },
              { value: "linkedin", label: "LinkedIn 1200×627" },
              { value: "square", label: `${t.square} 1200×1200` },
            ]}
          />
          <Select
            label={t.theme}
            value={themeKey}
            onChange={(v) => {
              setThemeKey(v);
              if (THEMES[v]) setTheme(THEMES[v]);
            }}
            containerClassName="w-44"
            options={[...Object.keys(THEMES).map((k) => ({ value: k, label: t[`th_${k}`] })), { value: "custom", label: t.th_custom }]}
          />
          {colorField("bg1", t.bg1)}
          {colorField("bg2", t.bg2)}
          {colorField("text", t.textColor)}
          {colorField("accent", t.accent)}
          <Select
            label={t.gradient}
            value={gradient}
            onChange={setGradient}
            containerClassName="w-40"
            options={[
              { value: "diagonal", label: t.g_diagonal },
              { value: "vertical", label: t.g_vertical },
              { value: "radial", label: t.g_radial },
              { value: "none", label: t.g_none },
            ]}
          />
          <Select
            label={t.pattern}
            value={pattern}
            onChange={setPattern}
            containerClassName="w-36"
            options={[
              { value: "none", label: t.p_none },
              { value: "dots", label: t.p_dots },
              { value: "grid", label: t.p_grid },
            ]}
          />
          <Select
            label={t.font}
            value={font}
            onChange={setFont}
            containerClassName="w-36"
            options={[
              { value: "sans", label: t.f_sans },
              { value: "serif", label: t.f_serif },
              { value: "mono", label: t.f_mono },
            ]}
          />
          <Field label={t.align}>
            <Segmented
              value={align}
              onChange={setAlign}
              label={t.align}
              options={[
                { value: "start", label: t.a_start },
                { value: "center", label: t.a_center },
              ]}
            />
          </Field>
        </Controls>

        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-1">
          <Panel className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-text-primary">{t.bgImage}</span>
              {bgImg && (
                <IconButton label={c.remove} variant="danger" size="sm" onClick={() => setBgImg(null)}>
                  <Trash2 size={15} aria-hidden="true" />
                </IconButton>
              )}
            </div>
            <FileDrop compact accept="image/*" c={c} onFiles={async (f) => f[0] && setBgImg(await loadImg(f[0]).catch(() => null))} />
            {bgImg && <Slider label={t.overlay} value={overlay} onChange={setOverlay} min={0} max={95} showValue formatValue={(v) => `${v}%`} thumbLabel={t.overlay} />}
          </Panel>
          <Panel className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-text-primary">{t.logo}</span>
              {logo && (
                <IconButton label={c.remove} variant="danger" size="sm" onClick={() => setLogo(null)}>
                  <Trash2 size={15} aria-hidden="true" />
                </IconButton>
              )}
            </div>
            <FileDrop compact accept="image/*" c={c} onFiles={async (f) => f[0] && setLogo(await loadImg(f[0]).catch(() => null))} />
          </Panel>
        </div>
        </div>
      </div>

      <p className="text-xs text-text-tertiary">{t.note}</p>
    </div>
  );
}
