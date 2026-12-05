"use client";
import { useMemo, useState } from "react";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Check, Controls, Field, PaneHeader, type ToolProps, MoreOptions } from "./kit";
import { CanvasView, ColorPick, ImagePick, LSeg, PngActions, canvasBlob, Swatches } from "./_creator/ui";
import { CODE_THEMES, MONO, SANS, canvas, contain, gradient, isLight, rr, slugify, wrap } from "./_creator/draw";
import { guessLang, highlight } from "./_creator/highlight";
import { pill } from "./_creator/card";

const W = 1280, H = 720;
type Bg = { a: string; b: string; fg: string };
const BGS: Record<string, Bg> = {
  night: { a: "#0b1020", b: "#1b2550", fg: "#ffffff" },
  grape: { a: "#2e1065", b: "#6d28d9", fg: "#ffffff" },
  ember: { a: "#1c1917", b: "#7c2d12", fg: "#ffffff" },
  ocean: { a: "#042f2e", b: "#0e7490", fg: "#ffffff" },
  mono: { a: "#0a0a0a", b: "#262626", fg: "#ffffff" },
  light: { a: "#f8fafc", b: "#dbeafe", fg: "#0f172a" },
};
type Style = "gradient" | "grid" | "glow" | "solid";
type Layout = "codeRight" | "codeBottom" | "photo";
type Thumb = {
  title: string;
  highlight: string;
  badge: string;
  code: string;
  layout: Layout;
  bg: string;
  style: Style;
  accent: string;
  codeTheme: string;
  tilt: boolean;
  logo: HTMLImageElement | null;
  photo: HTMLImageElement | null;
  outline: boolean;
};

/** Draw the title, colouring words that appear in `hi`. Returns the block height. */
function title(ctx: CanvasRenderingContext2D, o: Thumb, x: number, y: number, maxW: number, maxH: number, fg: string) {
  // Substring match, so it also works in languages written without spaces (zh, ja).
  const words = o.highlight.split(/[\s,]+/).filter(Boolean).sort((a, b) => b.length - a.length);
  const re = words.length ? new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "giu") : null;
  let size = 120;
  let lines: string[] = [];
  for (; size >= 48; size -= 4) {
    ctx.font = `900 ${size}px ${SANS}`;
    lines = wrap(ctx, o.title.toUpperCase(), maxW);
    if (lines.length <= 4 && lines.length * size * 1.02 <= maxH) break;
  }
  ctx.font = `900 ${size}px ${SANS}`;
  ctx.textBaseline = "top";
  ctx.lineJoin = "round";
  const lh = size * 1.02;
  lines.forEach((line, i) => {
    const parts = re ? line.split(re) : [line];
    // Outline first for the whole line, then the fills, so strokes never cover a neighbouring glyph.
    for (const pass of o.outline ? ["stroke", "fill"] : ["fill"]) {
      let cx = x;
      for (let k = 0; k < parts.length; k++) {
        const part = parts[k];
        if (!part) continue;
        if (pass === "stroke") {
          ctx.strokeStyle = "rgba(0,0,0,0.55)";
          ctx.lineWidth = size * 0.12;
          ctx.strokeText(part, cx, y + i * lh);
        } else {
          ctx.fillStyle = k % 2 === 1 ? o.accent : fg;
          ctx.fillText(part, cx, y + i * lh);
        }
        cx += ctx.measureText(part).width;
      }
    }
  });
  return lines.length * lh;
}

function codePanel(ctx: CanvasRenderingContext2D, o: Thumb, x: number, y: number, w: number, h: number) {
  const th = CODE_THEMES[o.codeTheme];
  const lines = highlight(o.code.replace(/\t/g, "  ").replace(/\s+$/, ""), guessLang(o.code)).slice(0, 14);
  const longest = Math.max(10, ...lines.map((l) => Array.from(l.map((t) => t.v).join("")).length));
  const head = 44;
  const ip = 26;
  ctx.font = `10px ${MONO}`;
  const cw10 = ctx.measureText("M").width;
  const fs = Math.max(12, Math.min(30, (w - ip * 2) / (longest * (cw10 / 10)), (h - head - ip * 2) / (lines.length * 1.5)));
  const ph = Math.min(h, head + ip * 1.6 + lines.length * fs * 1.5);
  y += (h - ph) / 2;
  h = ph;
  ctx.save();
  if (o.tilt) {
    ctx.translate(x + w / 2, y + h / 2);
    ctx.rotate((-4 * Math.PI) / 180);
    ctx.translate(-(x + w / 2), -(y + h / 2));
  }
  ctx.shadowColor = "rgba(0,0,0,0.5)";
  ctx.shadowBlur = 50;
  ctx.shadowOffsetY = 24;
  rr(ctx, x, y, w, h, 18);
  ctx.fillStyle = th.bg;
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.save();
  rr(ctx, x, y, w, h, 18);
  ctx.clip();
  ctx.fillStyle = th.bar;
  ctx.fillRect(x, y, w, head);
  ["#ff5f57", "#febc2e", "#28c840"].forEach((col, i) => {
    ctx.beginPath();
    ctx.arc(x + 26 + i * 22, y + head / 2, 7, 0, Math.PI * 2);
    ctx.fillStyle = col;
    ctx.fill();
  });
  ctx.font = `${fs}px ${MONO}`;
  ctx.textBaseline = "middle";
  const cw = ctx.measureText("M").width;
  lines.forEach((l, i) => {
    let cx = x + ip;
    const cy = y + head + ip * 0.8 + i * fs * 1.5 + fs * 0.75;
    for (const tk of l) {
      ctx.fillStyle = th[tk.t] ?? th.fg;
      ctx.fillText(tk.v, cx, cy);
      cx += Array.from(tk.v).length * cw;
    }
  });
  ctx.restore();
  ctx.restore();
}

function render(o: Thumb) {
  const bg = BGS[o.bg];
  const { cv, ctx } = canvas(W, H);
  ctx.fillStyle = o.style === "solid" ? bg.a : gradient(ctx, W, H, bg.a, bg.b, 120);
  ctx.fillRect(0, 0, W, H);
  if (o.style === "grid") {
    ctx.strokeStyle = isLight(bg.a) ? "rgba(15,23,42,0.08)" : "rgba(255,255,255,0.07)";
    ctx.lineWidth = 1;
    for (let x = 0; x <= W; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x + 0.5, 0);
      ctx.lineTo(x + 0.5, H);
      ctx.stroke();
    }
    for (let y = 0; y <= H; y += 48) {
      ctx.beginPath();
      ctx.moveTo(0, y + 0.5);
      ctx.lineTo(W, y + 0.5);
      ctx.stroke();
    }
  }
  if (o.style === "glow") {
    const g = ctx.createRadialGradient(W * 0.78, H * 0.4, 10, W * 0.78, H * 0.4, W * 0.55);
    g.addColorStop(0, o.accent + "88");
    g.addColorStop(1, o.accent + "00");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }
  const P = 64;
  const onAccent = isLight(o.accent) ? "#111111" : "#ffffff";
  let ty = P;
  if (o.logo) {
    contain(ctx, o.logo, P, P, 160, 72);
    ty += 96;
  }
  if (o.layout === "codeRight") {
    codePanel(ctx, o, 700, 150, 520, 430);
    if (o.badge) {
      pill(ctx, o.badge.toUpperCase(), P, ty, 26, o.accent, onAccent);
      ty += 76;
    }
    title(ctx, o, P, ty, 600, H - ty - P, bg.fg);
  } else if (o.layout === "codeBottom") {
    if (o.badge) {
      ctx.font = `700 26px ${SANS}`;
      pill(ctx, o.badge.toUpperCase(), W - P - ctx.measureText(o.badge.toUpperCase()).width - 26 * 1.6, P, 26, o.accent, onAccent);
    }
    const th = title(ctx, o, P, ty, W - P * 2 - (o.badge ? 220 : 0), 250, bg.fg);
    const cy = Math.max(ty + th + 40, 330);
    codePanel(ctx, o, P + 40, cy, W - P * 2 - 80, H - cy + 80);
  } else {
    if (o.photo) contain(ctx, o.photo, 690, 40, 560, H - 40);
    else codePanel(ctx, o, 740, 170, 480, 380);
    if (o.photo) codePanel(ctx, o, P, H - 250, 470, 200);
    if (o.badge) {
      pill(ctx, o.badge.toUpperCase(), P, ty, 26, o.accent, onAccent);
      ty += 76;
    }
    title(ctx, o, P, ty, 600, (o.photo ? H - 290 : H - P) - ty, bg.fg);
  }
  return cv;
}

const SAMPLE = `const cache = new Map();
async function get(url) {
  if (cache.has(url))
    return cache.get(url);
  const res = await fetch(url);
  cache.set(url, await res.json());
  return cache.get(url);
}`;

export default function CodeThumbnailMaker({ t, c }: ToolProps) {
  const [o, setO] = useState<Thumb>(() => ({
    title: t.sampleTitle,
    highlight: t.sampleHighlight,
    badge: t.sampleBadge,
    code: SAMPLE,
    layout: "codeRight",
    bg: "night",
    style: "glow",
    accent: "#facc15",
    codeTheme: "midnight",
    tilt: true,
    logo: null,
    photo: null,
    outline: false,
  }));
  const set = <K extends keyof Thumb>(k: K, v: Thumb[K]) => setO((p) => ({ ...p, [k]: v }));
  const deps = useMemo(() => [o], [o]);
  return (
    <div className="space-y-4">
      <Controls>
        <LSeg
          label={t.layout}
          value={o.layout}
          onChange={(v) => set("layout", v)}
          options={[
            { value: "codeRight", label: t.codeRight },
            { value: "codeBottom", label: t.codeBottom },
            { value: "photo", label: t.withPhoto },
          ]}
        />
        <Swatches label={t.background} value={o.bg} onChange={(v) => set("bg", v)} options={Object.keys(BGS).map((k) => ({ value: k, label: t["bg_" + k] ?? k, css: `linear-gradient(135deg, ${BGS[k].a}, ${BGS[k].b})` }))} />
        <Select label={t.style} value={o.style} onChange={(v) => set("style", v as Style)} containerClassName="w-36" options={(["gradient", "glow", "grid", "solid"] as const).map((k) => ({ value: k, label: t["st_" + k] }))} />
        <ColorPick label={t.accent} value={o.accent} onChange={(v) => set("accent", v)} />
      </Controls>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-3 lg:sticky lg:top-20">
          <CanvasView label={t.previewAlt} deps={deps} draw={() => render(o)} />
          <PngActions make={() => canvasBlob(render(o))} filename={`${slugify(o.title, "thumbnail")}-1280x720.png`} t={t} c={c} />
        </div>
        <div className="space-y-4">
          <div className="panel space-y-3">
            <Field label={t.title} htmlFor="ct-title" hint={t.titleHint}>
              <textarea id="ct-title" className="field min-h-20 resize-y" dir="auto" value={o.title} onChange={(e) => set("title", e.target.value)} />
            </Field>
            <Input label={t.highlight} value={o.highlight} onChange={(e) => set("highlight", e.target.value)} dir="auto" />
            <Input label={t.badge} value={o.badge} onChange={(e) => set("badge", e.target.value)} dir="auto" />
            {o.layout === "photo" && <ImagePick label={t.photo} img={o.photo} onPick={(i) => set("photo", i)} onClear={() => set("photo", null)} change={t.upload} remove={c.remove} error={t.badImage} />}
            <ImagePick label={t.logo} img={o.logo} onPick={(i) => set("logo", i)} onClear={() => set("logo", null)} change={t.upload} remove={c.remove} error={t.badImage} />
          </div>
          <div className="panel space-y-3">
            <PaneHeader label={t.code} htmlFor="ct-code" />
            <textarea id="ct-code" className="code-field min-h-44" dir="ltr" wrap="off" spellCheck={false} value={o.code} onChange={(e) => set("code", e.target.value)} />
            <p className="text-xs text-text-tertiary">{t.codeHint}</p>
            <MoreOptions c={c}>
              <div className="w-full space-y-3">
                <div className="space-y-3">
                  <Select label={t.codeTheme} value={o.codeTheme} onChange={(v) => set("codeTheme", v)} containerClassName="w-44" options={Object.keys(CODE_THEMES).map((k) => ({ value: k, label: t["th_" + k] ?? k }))} />
                  <Check label={t.tilt} v={o.tilt} set={(v) => set("tilt", v)} />
                  <Check label={t.outline} v={o.outline} set={(v) => set("outline", v)} />
                </div>
              </div>
            </MoreOptions>
          </div>
        </div>
      </div>
    </div>
  );
}
