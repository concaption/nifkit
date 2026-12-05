"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Calendar, Link, MapPin } from "@/components/icons";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { Controls, Field, type ToolProps, MoreOptions } from "./kit";
import { CanvasView, ColorPick, ImagePick, LSeg, PngActions, canvasBlob, iconImages, Swatches } from "./_creator/ui";
import { SANS, avatar, canvas, contain, gradient, isLight, slugify } from "./_creator/draw";
import { decorate, drawLines, fitText, pill, type Pattern } from "./_creator/card";

type Theme = { a: string; b: string; fg: string; sub: string; accent: string };
const THEMES: Record<string, Theme> = {
  midnight: { a: "#0f172a", b: "#1e1b4b", fg: "#ffffff", sub: "#c7d2fe", accent: "#818cf8" },
  ocean: { a: "#0c4a6e", b: "#164e63", fg: "#f0f9ff", sub: "#bae6fd", accent: "#38bdf8" },
  forest: { a: "#052e16", b: "#14532d", fg: "#f0fdf4", sub: "#bbf7d0", accent: "#4ade80" },
  sunrise: { a: "#fff7ed", b: "#ffe4e6", fg: "#1c1917", sub: "#7c2d12", accent: "#f97316" },
  paper: { a: "#fafaf9", b: "#f1f0ee", fg: "#0c0a09", sub: "#57534e", accent: "#0c0a09" },
  ember: { a: "#18181b", b: "#27272a", fg: "#fafafa", sub: "#d4d4d8", accent: "#f43f5e" },
};
const SIZES: Record<string, [number, number]> = {
  x: [1200, 675],
  linkedin: [1200, 627],
  square: [1080, 1080],
  portrait: [1080, 1350],
  story: [1080, 1920],
};
type Layout = "split" | "center" | "minimal";
type Card = {
  eyebrow: string;
  title: string;
  speaker: string;
  role: string;
  date: string;
  venue: string;
  event: string;
  photo: HTMLImageElement | null;
  logo: HTMLImageElement | null;
  layout: Layout;
  theme: string;
  size: string;
  accent: string;
  pattern: Pattern;
};

function render(o: Card, icons: Record<string, Record<string, HTMLImageElement>>) {
  const [W, H] = SIZES[o.size];
  const th = { ...THEMES[o.theme], accent: o.accent || THEMES[o.theme].accent };
  const { cv, ctx } = canvas(W, H);
  ctx.fillStyle = gradient(ctx, W, H, th.a, th.b, 150);
  ctx.fillRect(0, 0, W, H);
  decorate(ctx, W, H, o.pattern, th.accent);
  const u = Math.min(W, H);
  const P = Math.round(u * 0.08);
  const tall = H / W > 1.05;
  const onAccent = isLight(th.accent) ? "#111111" : "#ffffff";
  const ic = (k: string) => icons[th.sub]?.[k];

  // Logo + event name, top start.
  const headH = u * 0.06;
  const head = (cx: number | null) => {
    let x = cx === null ? P : cx;
    ctx.font = `700 ${Math.round(u * 0.032)}px ${SANS}`;
    const ew = o.event ? ctx.measureText(o.event).width : 0;
    const lw = o.logo ? Math.min(headH * 3, (o.logo.naturalWidth / o.logo.naturalHeight || 1) * headH) : 0;
    const total = lw + (lw && ew ? u * 0.02 : 0) + ew;
    if (cx !== null) x = cx - total / 2;
    if (o.logo) {
      contain(ctx, o.logo, x, P, lw, headH);
      x += lw + u * 0.02;
    }
    if (o.event) {
      ctx.fillStyle = th.fg;
      ctx.textBaseline = "middle";
      ctx.textAlign = "left";
      ctx.fillText(o.event, x, P + headH / 2);
    }
  };

  // Meta row (date, venue) with icons.
  const metaSize = Math.round(u * 0.03);
  const meta = (x: number, y: number, align: "left" | "center", maxW: number) => {
    const items = [
      { k: "cal", t: o.date },
      { k: /^https?:|\.[a-z]{2,}(\/|$)/i.test(o.venue) ? "link" : "pin", t: o.venue },
    ].filter((i) => i.t.trim());
    ctx.font = `500 ${metaSize}px ${SANS}`;
    const gap = metaSize * 1.4, isz = metaSize * 1.1;
    const widths = items.map((i) => isz + metaSize * 0.5 + Math.min(maxW, ctx.measureText(i.t).width));
    const stacked = widths.reduce((a, b) => a + b, 0) + gap * (items.length - 1) > maxW;
    let cx = align === "center" && !stacked ? x - (widths.reduce((a, b) => a + b, 0) + gap * (items.length - 1)) / 2 : x;
    let cy = y;
    items.forEach((it, i) => {
      const w = widths[i];
      const sx = stacked && align === "center" ? x - w / 2 : cx;
      const img = ic(it.k);
      if (img) ctx.drawImage(img, sx, cy - isz / 2, isz, isz);
      ctx.fillStyle = th.sub;
      ctx.textBaseline = "middle";
      ctx.textAlign = "left";
      let s = it.t;
      while (s.length > 1 && ctx.measureText(s).width > maxW - isz) s = s.slice(0, -2) + "…";
      ctx.fillText(s, sx + isz + metaSize * 0.5, cy + 1);
      if (stacked) cy += metaSize * 1.7;
      else cx += w + gap;
    });
    return stacked ? cy - y : metaSize * 1.7;
  };

  const person = (x: number, y: number, _d: number, align: "left" | "center") => {
    const ns = Math.round(u * 0.04), rs = Math.round(u * 0.028);
    ctx.fillStyle = th.fg;
    ctx.font = `700 ${ns}px ${SANS}`;
    ctx.textAlign = align;
    ctx.textBaseline = "top";
    ctx.fillText(o.speaker, x, y);
    ctx.fillStyle = th.sub;
    ctx.font = `500 ${rs}px ${SANS}`;
    ctx.fillText(o.role, x, y + ns * 1.3);
    ctx.textAlign = "left";
    return ns * 1.3 + rs * 1.4;
  };

  const ring = (x: number, y: number, d: number) => {
    ctx.beginPath();
    ctx.arc(x + d / 2, y + d / 2, d / 2 + u * 0.016, 0, Math.PI * 2);
    ctx.fillStyle = th.accent;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x + d / 2, y + d / 2, d / 2 + u * 0.008, 0, Math.PI * 2);
    ctx.fillStyle = th.b;
    ctx.fill();
    avatar(ctx, o.photo, o.speaker, x, y, d, th.accent);
  };

  if (o.layout === "center") {
    head(W / 2);
    let y = P + headH + u * 0.06;
    if (o.eyebrow) {
      pill(ctx, o.eyebrow.toUpperCase(), W / 2, y, Math.round(u * 0.026), th.accent, onAccent, "center");
      y += u * 0.026 * 2 + u * 0.035;
    }
    const d = Math.round(u * (tall ? 0.22 : 0.16));
    const bottom = H - P - metaSize * 2 - d - u * 0.15;
    const ft = fitText(ctx, o.title, W - P * 2, bottom - y, Math.round(u * 0.095), Math.round(u * 0.045), 800, 1.1, 4);
    ctx.fillStyle = th.fg;
    drawLines(ctx, ft.lines, W / 2, y, ft.lh, ft.size, "center");
    y += ft.height + u * 0.05;
    const py = Math.max(y, H - P - metaSize * 2.4 - d - u * 0.13);
    ring(W / 2 - d / 2, py, d);
    person(W / 2, py + d + u * 0.03, d, "center");
    meta(W / 2, H - P - metaSize * 0.6, "center", W - P * 2);
  } else if (o.layout === "minimal") {
    head(null);
    let y = P + headH + u * 0.07;
    if (o.eyebrow) {
      ctx.font = `700 ${Math.round(u * 0.03)}px ${SANS}`;
      ctx.fillStyle = th.accent;
      ctx.textBaseline = "top";
      ctx.fillText(o.eyebrow.toUpperCase(), P, y);
      y += u * 0.06;
    }
    const d = Math.round(u * 0.12);
    const bottomBlock = d + u * 0.06;
    const ft = fitText(ctx, o.title, W - P * 2, H - P - bottomBlock - y - u * 0.05, Math.round(u * 0.11), Math.round(u * 0.045), 800, 1.06, 5);
    ctx.fillStyle = th.fg;
    drawLines(ctx, ft.lines, P, y, ft.lh, ft.size);
    const by = H - P - d;
    ctx.fillStyle = th.accent;
    ctx.fillRect(P, by - u * 0.04, W - P * 2, Math.max(2, u * 0.004));
    avatar(ctx, o.photo, o.speaker, P, by, d, th.accent);
    person(P + d + u * 0.03, by + d * 0.12, d, "left");
    if (!tall) {
      // Meta on the end side of the bottom row.
      ctx.save();
      const mw = (W - P * 2) * 0.4;
      meta(W - P - mw, by + d / 2 - metaSize * 0.4, "left", mw);
      ctx.restore();
    } else meta(P, by - u * 0.1, "left", W - P * 2);
  } else {
    head(null);
    const d = Math.round(tall ? u * 0.42 : Math.min(H * 0.5, W * 0.3));
    const textW = tall ? W - P * 2 : W - P * 3 - d;
    let y = P + headH + u * 0.06;
    if (tall) {
      ring(W - P - d, P + headH + u * 0.05, d);
      y = P + headH + d + u * 0.12;
    }
    if (o.eyebrow) {
      pill(ctx, o.eyebrow.toUpperCase(), P, y, Math.round(u * 0.026), th.accent, onAccent);
      y += u * 0.026 * 2 + u * 0.035;
    }
    const reserve = u * 0.04 * 1.3 + u * 0.028 * 1.4 + metaSize * 3 + u * 0.06;
    const ft = fitText(ctx, o.title, textW, H - P - reserve - y, Math.round(u * 0.1), Math.round(u * 0.045), 800, 1.08, 5);
    ctx.fillStyle = th.fg;
    drawLines(ctx, ft.lines, P, y, ft.lh, ft.size);
    y += ft.height + u * 0.045;
    person(P, y, d, "left");
    meta(P, H - P - metaSize * 0.6, "left", textW);
    if (!tall) ring(W - P - d, (H - d) / 2 + headH / 2, d);
  }
  return cv;
}

export default function TalkCardMaker({ t, c }: ToolProps) {
  const [o, setO] = useState<Card>(() => ({
    eyebrow: t.sampleEyebrow,
    title: t.sampleTitle,
    speaker: t.sampleSpeaker,
    role: t.sampleRole,
    date: t.sampleDate,
    venue: t.sampleVenue,
    event: "DevConf 2026",
    photo: null,
    logo: null,
    layout: "split",
    theme: "midnight",
    size: "x",
    accent: "",
    pattern: "dots",
  }));
  const set = <K extends keyof Card>(k: K, v: Card[K]) => setO((p) => ({ ...p, [k]: v }));
  const sprites = useRef<HTMLDivElement>(null);
  const [icons, setIcons] = useState<Record<string, Record<string, HTMLImageElement>>>({});
  const sub = THEMES[o.theme].sub;
  useEffect(() => {
    let live = true;
    iconImages(sprites.current, sub).then((m) => live && setIcons({ [sub]: m }));
    return () => {
      live = false;
    };
  }, [sub]);
  const deps = useMemo(() => [o, icons], [o, icons]);
  const [W, H] = SIZES[o.size];
  const accentValue = o.accent || THEMES[o.theme].accent;

  return (
    <div className="space-y-4">
      <div ref={sprites} hidden aria-hidden="true">
        <Calendar data-k="cal" strokeWidth={2} />
        <MapPin data-k="pin" strokeWidth={2} />
        <Link data-k="link" strokeWidth={2} />
      </div>
      <Controls>
        <LSeg
          label={t.layout}
          value={o.layout}
          onChange={(v) => set("layout", v)}
          options={[
            { value: "split", label: t.split },
            { value: "center", label: t.center },
            { value: "minimal", label: t.minimal },
          ]}
        />
        <Swatches label={t.theme} value={o.theme} onChange={(v) => setO((p) => ({ ...p, theme: v, accent: "" }))} options={Object.keys(THEMES).map((k) => ({ value: k, label: t["th_" + k] ?? k, css: `linear-gradient(135deg, ${THEMES[k].a}, ${THEMES[k].b} 60%, ${THEMES[k].accent} 60%)` }))} />
        <Select label={t.size} value={o.size} onChange={(v) => set("size", v)} containerClassName="w-60" options={Object.entries(SIZES).map(([k, [w, h]]) => ({ value: k, label: `${t["sz_" + k]} (${w}×${h})` }))} />
      </Controls>
      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-3 lg:sticky lg:top-20">
          <CanvasView label={t.previewAlt} deps={deps} draw={() => render(o, icons)} />
          <PngActions make={() => canvasBlob(render(o, icons))} filename={`${slugify(o.title, "talk")}-${W}x${H}.png`} t={t} c={c} />
        </div>
        <div className="space-y-4">
          <div className="panel space-y-3">
            <Input label={t.eyebrow} value={o.eyebrow} onChange={(e) => set("eyebrow", e.target.value)} dir="auto" />
            <Field label={t.title} htmlFor="tc-title">
              <textarea id="tc-title" className="field min-h-20 resize-y" dir="auto" value={o.title} onChange={(e) => set("title", e.target.value)} />
            </Field>
            <Input label={t.speaker} value={o.speaker} onChange={(e) => set("speaker", e.target.value)} dir="auto" />
            <Input label={t.role} value={o.role} onChange={(e) => set("role", e.target.value)} dir="auto" />
            <ImagePick label={t.photo} img={o.photo} onPick={(i) => set("photo", i)} onClear={() => set("photo", null)} change={t.upload} remove={c.remove} error={t.badImage} round />
          </div>
          <div className="panel space-y-3">
            <Input label={t.date} value={o.date} onChange={(e) => set("date", e.target.value)} dir="auto" />
            <Input label={t.venue} value={o.venue} onChange={(e) => set("venue", e.target.value)} dir="auto" />
            <Input label={t.event} value={o.event} onChange={(e) => set("event", e.target.value)} dir="auto" />
            <ImagePick label={t.logo} img={o.logo} onPick={(i) => set("logo", i)} onClear={() => set("logo", null)} change={t.upload} remove={c.remove} error={t.badImage} />
            <MoreOptions c={c}>
              <div className="w-full space-y-3">
                <div className="flex flex-wrap items-end gap-4">
                  <ColorPick label={t.accent} value={accentValue} onChange={(v) => set("accent", v)} />
                  <Select
                    label={t.pattern}
                    value={o.pattern}
                    onChange={(v) => set("pattern", v as Pattern)}
                    containerClassName="w-40"
                    options={(["dots", "rings", "grid", "none"] as const).map((k) => ({ value: k, label: t["pt_" + k] }))}
                  />
                </div>
              </div>
            </MoreOptions>
          </div>
        </div>
      </div>
    </div>
  );
}
